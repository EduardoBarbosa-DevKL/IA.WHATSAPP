// lib/conversation.ts
// Roteador do menu de WhatsApp. Cada opção carrega a escolha dentro do próprio id
// (ex.: "avisar:dia:2026-11-27"), então não precisa guardar estado no banco.

import { prisma } from "@/lib/prisma";
import {
  sendWhatsAppMessage,
  sendWhatsAppButtons,
  sendWhatsAppList,
} from "@/lib/whatsapp";

const TZ = "America/Sao_Paulo";
const MAX_AVISOS_POR_TELEFONE = 3;

export function saudacao(): string {
  const hora = Number(
    new Intl.DateTimeFormat("pt-BR", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: TZ,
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

export async function enviarMenu(phoneNumberId: string, to: string) {
  await sendWhatsAppButtons(
    phoneNumberId,
    to,
    `${saudacao()}! Como posso ajudar?`,
    MENU_BOTOES
  );
}

function proximosDias(qtd: number) {
  const dias = [];
  for (let i = 1; i <= qtd; i++) {
    const d = new Date(Date.now() + i * 24 * 60 * 60 * 1000);
    const iso = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d); // AAAA-MM-DD
    const titulo = new Intl.DateTimeFormat("pt-BR", {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      timeZone: TZ,
    }).format(d);
    dias.push({ id: `avisar:dia:${iso}`, title: titulo });
  }
  return dias;
}

function formatarHora(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: TZ,
  }).format(d);
}

function formatarDataHora(d: Date): string {
  const dia = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: TZ,
  }).format(d);
  return `${dia} às ${formatarHora(d)}`;
}

type Contexto = {
  establishmentId: string;
  phoneNumberId: string;
  from: string;
  name?: string;
  interactiveId: string;
  title: string;
};

/** Devolve true se tratou o toque, false se a opção ainda não existe. */
export async function tratarInteracao(ctx: Contexto): Promise<boolean> {
  const { establishmentId, phoneNumberId, from, name, interactiveId, title } = ctx;
  const responder = (texto: string) => sendWhatsAppMessage(phoneNumberId, from, texto);

  if (interactiveId === "menu:voltar") {
    await enviarMenu(phoneNumberId, from);
    return true;
  }

  // 1) Escolher o dia
  if (interactiveId === "menu:avisar") {
    await sendWhatsAppList(
      phoneNumberId,
      from,
      "Para qual dia você quer ser avisado se um horário vagar?",
      "Escolher o dia",
      proximosDias(7),
      "Próximos dias"
    );
    return true;
  }

  // 2) Mostrar os horários ocupados do dia
  if (interactiveId.startsWith("avisar:dia:")) {
    const dia = interactiveId.slice("avisar:dia:".length);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) {
      await enviarMenu(phoneNumberId, from);
      return true;
    }

    // Brasil não tem horário de verão desde 2019, então -03:00 fixo.
    const inicio = new Date(`${dia}T00:00:00-03:00`);
    const fim = new Date(`${dia}T23:59:59.999-03:00`);

    const ocupados = await prisma.appointment.findMany({
      where: {
        establishmentId,
        status: "SCHEDULED",
        startsAt: { gte: inicio, lte: fim },
      },
      orderBy: { startsAt: "asc" },
      take: 10, // a lista do WhatsApp aceita no máximo 10 linhas
    });

    if (ocupados.length === 0) {
      await sendWhatsAppButtons(
        phoneNumberId,
        from,
        `Não há horários ocupados em ${title}: está tudo livre nesse dia.`,
        [{ id: "menu:voltar", title: "Voltar ao menu" }]
      );
      return true;
    }

    await sendWhatsAppList(
      phoneNumberId,
      from,
      `Horários ocupados em ${title}. Escolha o que você quer ser avisado se vagar:`,
      "Escolher horário",
      ocupados.map((a) => ({
        id: `avisar:hora:${a.startsAt.toISOString()}`,
        title: formatarHora(a.startsAt),
        description: "Ocupado",
      })),
      "Horários ocupados"
    );
    return true;
  }

  // 3) Confirmar
  if (interactiveId.startsWith("avisar:hora:")) {
    const iso = interactiveId.slice("avisar:hora:".length);
    const startsAt = new Date(iso);
    if (isNaN(startsAt.getTime())) {
      await enviarMenu(phoneNumberId, from);
      return true;
    }
    await sendWhatsAppButtons(
      phoneNumberId,
      from,
      `Você quer ser avisado se o horário de ${formatarDataHora(startsAt)} vagar?`,
      [
        { id: `avisar:ok:${iso}`, title: "Sim, me avise" },
        { id: "menu:voltar", title: "Voltar ao menu" },
      ]
    );
    return true;
  }

  // 4) Gravar o pedido de aviso
  if (interactiveId.startsWith("avisar:ok:")) {
    const iso = interactiveId.slice("avisar:ok:".length);
    const startsAt = new Date(iso);
    if (isNaN(startsAt.getTime())) {
      await enviarMenu(phoneNumberId, from);
      return true;
    }

    const agendamento = await prisma.appointment.findFirst({
      where: { establishmentId, status: "SCHEDULED", startsAt },
    });
    if (!agendamento || startsAt <= new Date()) {
      await responder("Esse horário não está mais disponível para aviso. Mande \"oi\" para ver o menu.");
      return true;
    }

    const jaExiste = await prisma.queueEntry.findFirst({
      where: { establishmentId, customerPhone: from, desiredDate: startsAt, status: "WAITING" },
    });
    if (jaExiste) {
      await responder("Você já está na lista de aviso desse horário. Pode ficar tranquilo!");
      return true;
    }

    const total = await prisma.queueEntry.count({
      where: {
        establishmentId,
        customerPhone: from,
        status: "WAITING",
        desiredDate: { not: null },
      },
    });
    if (total >= MAX_AVISOS_POR_TELEFONE) {
      await responder(`Você já está em ${MAX_AVISOS_POR_TELEFONE} listas de aviso, que é o limite por enquanto.`);
      return true;
    }

    await prisma.queueEntry.create({
      data: {
        establishmentId,
        customerPhone: from,
        customerName: name,
        status: "WAITING",
        desiredDate: startsAt,
      },
    });

    await responder(
      `Pronto! Se o horário de ${formatarDataHora(startsAt)} vagar, eu aviso você aqui. Quando eu avisar, é só responder SIM.`
    );
    return true;
  }

  return false;
}