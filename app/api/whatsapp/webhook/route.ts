// app/api/whatsapp/webhook/route.ts
//
// POST: recebido toda vez que um cliente manda mensagem no WhatsApp.
//
// IMPORTANTE: para validar a assinatura (X-Hub-Signature-256) precisamos do
// corpo BRUTO da requisição, então lemos com `request.text()` antes de
// fazer JSON.parse — nunca use request.json() diretamente aqui.

import { NextRequest, NextResponse } from "next/server";
import {
  verifyWebhookSignature,
  parseIncomingMessages,
  sendWhatsAppMessage,
} from "@/lib/whatsapp";
import {
  confirmNotifiedEntryByPhone,
  isConfirmationText,
  claimOfferedSlotByPhone,
} from "@/lib/queue";
import { enviarMenu, tratarInteracao } from "@/lib/conversation";
import { prisma } from "@/lib/prisma";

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

  // A validação pode lançar exceção se WHATSAPP_APP_SECRET estiver ausente;
  // isolamos num try/catch pra não derrubar o handler sem resposta.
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

      // Toque em botão ou lista: o roteador da conversa decide o próximo passo.
      if (message.interactiveId) {
        console.log(`[webhook] clique: ${message.interactiveId} (final ${message.from.slice(-4)})`);
        const tratou = await tratarInteracao({
          establishmentId: establishment.id,
          timezone: establishment.timezone,
          config: {
          durationMins: establishment.defaultDurationMins,
          maxAvisos: establishment.maxWaitRequestsPerPhone,
          maxAgendamentos: establishment.maxAppointmentsPerPhone,
          windowDays: establishment.bookingWindowDays,
          },
          phoneNumberId: message.phoneNumberId,
          from: message.from,
          name: message.name,
          interactiveId: message.interactiveId,
          title: message.text,
        });
        if (!tratou) {
          await sendWhatsAppMessage(
            message.phoneNumberId,
            message.from,
            `Recebi a sua escolha: ${message.text}. Essa etapa ainda está em construção. Mande "oi" para ver o menu de novo.`
          );
        }
        continue;
      }

      // "sim" para uma vaga oferecida ou para uma entrada já chamada.
      if (isConfirmationText(message.text)) {
        const handled = await claimOfferedSlotByPhone(establishment.id, message.from);
        if (handled) continue;
        const confirmResult = await confirmNotifiedEntryByPhone(establishment.id, message.from);
        if (confirmResult) continue;
      }

      // Qualquer outro texto: saudação com o menu de botões.
      await enviarMenu(message.phoneNumberId, message.from, establishment.timezone);
    } catch (err) {
      console.error("Erro ao processar mensagem do WhatsApp:", err);
      // Não retorna erro pra Meta — ela reenviaria a mesma mensagem várias vezes.
    }
  }

  // A Meta exige resposta 200 rápida; se demorar demais ela reenvia o evento.
  return NextResponse.json({ ok: true });
}