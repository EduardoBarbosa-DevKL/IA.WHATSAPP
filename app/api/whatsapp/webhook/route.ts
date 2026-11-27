// app/api/whatsapp/webhook/route.ts
//
// POST: recebido toda vez que um cliente manda mensagem no WhatsApp.
// A verificação GET (usada só na configuração do webhook no Meta Developers)
// fica a cargo do seu amigo, no mesmo arquivo.
//
// IMPORTANTE: para validar a assinatura (X-Hub-Signature-256) precisamos do
// corpo BRUTO da requisição, então lemos com `request.text()` antes de
// fazer JSON.parse — nunca use request.json() diretamente aqui.

import { NextRequest, NextResponse } from "next/server";
import {
  verifyWebhookSignature,
  parseIncomingMessages,
  sendWhatsAppMessage,
  sendWhatsAppButtons,
  sendWhatsAppList,
} from "@/lib/whatsapp";
import { enterQueue, confirmNotifiedEntryByPhone, isConfirmationText, claimOfferedSlotByPhone } from "@/lib/queue";
import { prisma } from "@/lib/prisma";
function saudacao(): string {
  const hora = Number(
    new Intl.DateTimeFormat("pt-BR", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "America/Sao_Paulo",
    }).format(new Date())
  );
  if (hora < 12) return "Bom dia";
  if (hora < 18) return "Boa tarde";
  return "Boa noite";
}

const MENU_BOTOES = [
  { id: "menu:agendar", title: "Agendar horário" },
  { id: "menu:avisar", title: "Ser avisado" },
  { id: "menu:ajuda", title: "Falar c/ atendente" },
];

function proximosDias(qtd: number) {
  const tz = "America/Sao_Paulo";
  const dias = [];
  for (let i = 1; i <= qtd; i++) {
    const d = new Date(Date.now() + i * 24 * 60 * 60 * 1000);
    const iso = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d); // AAAA-MM-DD
    const titulo = new Intl.DateTimeFormat("pt-BR", {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      timeZone: tz,
    }).format(d);
    dias.push({ id: `avisar:dia:${iso}`, title: titulo });
  }
  return dias;
}
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;

  if (!verifyToken) {
    console.error("Webhook WhatsApp: WHATSAPP_VERIFY_TOKEN ausente do ambiente.");
    return new NextResponse("erro interno de configuração", { status: 500 });
  }

  if (mode === "subscribe" && token === verifyToken) {
    return new NextResponse(challenge, { status: 200 });
  }

  return new NextResponse("token de verificação inválido", { status: 403 });
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");

  // A validação em si pode lançar exceção se WHATSAPP_APP_SECRET estiver
  // ausente do ambiente — isolamos isso num try/catch próprio pra não
  // derrubar o handler inteiro sem resposta (a Meta reenviaria o evento
  // repetidamente achando que falhou por timeout).
  let signatureValid: boolean;
  try {
    signatureValid = verifyWebhookSignature(rawBody, signature);
  } catch (err) {
    console.error("Webhook WhatsApp: erro ao validar assinatura (env var ausente?):", err);
    return NextResponse.json({ error: "erro interno de configuração" }, { status: 500 });
  }

  if (!signatureValid) {
    console.warn("Webhook WhatsApp: assinatura inválida, requisição ignorada.");
    return NextResponse.json({ error: "assinatura inválida" }, { status: 401 });
  }

    let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "payload inválido" }, { status: 400 });
  }

  // Log dos status de entrega que a Meta manda de volta (sent/delivered/failed)
  try {
    for (const entry of payload?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        for (const status of change?.value?.statuses ?? []) {
          if (status.status === "failed" || status.errors) {
            console.error(
              "WhatsApp ENTREGA FALHOU:",
              JSON.stringify({ para: status.recipient_id, errors: status.errors })
            );
          } else {
            console.log(`WhatsApp status: ${status.status} para ${status.recipient_id}`);
          }
        }
      }
    }
  } catch (err) {
    console.error("Erro ao ler statuses do WhatsApp:", err);
  }

  const messages = parseIncomingMessages(payload);
  for (const message of messages) {
    try {
      // Cada número da Meta pertence a UM estabelecimento (whatsappPhoneId é @unique).
      const establishment = await prisma.establishment.findUnique({
        where: { whatsappPhoneId: message.phoneNumberId },
      });

      if (!establishment) {
        console.warn(`Webhook WhatsApp: nenhum estabelecimento para phone_number_id ${message.phoneNumberId}`);
        continue;
      }

      // Toque em botão/lista: por enquanto só responde que a etapa está em construção.
      if (message.interactiveId) {
                if (message.interactiveId === "menu:avisar") {
          await sendWhatsAppList(
            message.phoneNumberId,
            message.from,
            "Para qual dia você quer ser avisado se um horário vagar?",
            "Escolher o dia",
            proximosDias(7),
            "Próximos dias"
          );
          continue;
        }

        if (message.interactiveId.startsWith("avisar:dia:")) {
          await sendWhatsAppMessage(
            message.phoneNumberId,
            message.from,
            `Dia escolhido: ${message.text}. Na próxima etapa vou mostrar os horários ocupados desse dia.`
          );
          continue;
        }
        console.log(`[webhook] clique: ${message.interactiveId} (final ${message.from.slice(-4)})`);
        await sendWhatsAppMessage(
          message.phoneNumberId,
          message.from,
          `Recebi a sua escolha: ${message.text}. Essa etapa ainda está em construção. Mande "oi" para ver o menu de novo.`
        );
        continue;
      }

      // "sim" para uma vaga oferecida ou para uma entrada já chamada.
      if (isConfirmationText(message.text)) {
        const handled = await claimOfferedSlotByPhone(establishment.id, message.from);
        if (handled) continue;
        const confirmResult = await confirmNotifiedEntryByPhone(establishment.id, message.from);
        if (confirmResult) {
          continue;
        }
      }

      // Qualquer outro texto: manda a saudação com o menu de botões.
      await sendWhatsAppButtons(
        message.phoneNumberId,
        message.from,
        `${saudacao()}! Como posso ajudar?`,
        MENU_BOTOES
      );
    } catch (err) {
      console.error("Erro ao processar mensagem do WhatsApp:", err);
      // Não interrompe o loop nem retorna erro pra Meta — ela reenviaria a
      // mesma mensagem várias vezes. Só logamos e seguimos.
    }
  }

  // A Meta exige resposta 200 rápida; se demorar demais ela reenvia o evento.
  return NextResponse.json({ ok: true });
}