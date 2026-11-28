// lib/conversation.ts
// Roteador do menu de WhatsApp. Cada opção carrega a escolha dentro do próprio id
// (ex.: "avisar:dia:2026-11-27"), então não precisa guardar estado no banco.
// Todas as datas e horas são interpretadas no fuso do estabelecimento.

import { prisma } from "@/lib/prisma";
import { registrarPedidoAjuda } from "@/lib/help";
import { cancelAppointment } from "@/lib/appointments";
import {
  sendWhatsAppMessage,
  sendWhatsAppButtons,
  sendWhatsAppList,
} from "@/lib/whatsapp";

const FUSO_PADRAO = "America/Sao_Paulo";
export type ConfigSalao = {
  durationMins: number; // duração padrão de cada atendimento
  maxAvisos: number; // pedidos de aviso ativos por telefone
  maxAgendamentos: number; // agendamentos futuros por telefone
  windowDays: number; // quantos dias à frente a agenda aceita
};

export const CONFIG_PADRAO: ConfigSalao = {
  durationMins: 30,
  maxAvisos: 3,
  maxAgendamentos: 3,
  windowDays: 7,
};
const MAX_LINHAS_LISTA = 10; // limite da lista do WhatsApp

// ---------- utilitários de data (sempre no fuso do estabelecimento) ----------

function fusoValido(tz?: string | null): string {
  if (!tz) return FUSO_PADRAO;
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: tz });
    return tz;
  } catch {
    return FUSO_PADRAO;
  }
}

// Diferença (em ms) entre a hora local do fuso e o UTC, naquele instante.
function offsetDoFuso(data: Date, tz: string): number {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(data);
  const pega = (tipo: string) => Number(partes.find((p) => p.type === tipo)!.value);
  const comoUTC = Date.UTC(
    pega("year"),
    pega("month") - 1,
    pega("day"),
    pega("hour"),
    pega("minute"),
    pega("second")
  );
  return comoUTC - Math.floor(data.getTime() / 1000) * 1000;
}

// "AAAA-MM-DD" + minutos desde 00:00 no fuso do salão -> instante UTC.
function dataHoraNoFuso(iso: string, minutos: number, tz: string): Date {
  const hh = String(Math.floor(minutos / 60)).padStart(2, "0");
  const mm = String(minutos % 60).padStart(2, "0");
  const palpite = new Date(`${iso}T${hh}:${mm}:00Z`);
  const off1 = offsetDoFuso(palpite, tz);
  let utc = new Date(palpite.getTime() - off1);
  const off2 = offsetDoFuso(utc, tz);
  if (off2 !== off1) utc = new Date(palpite.getTime() - off2);
  return utc;
}

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function dataISO(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d); // AAAA-MM-DD
}

// Dia da semana (0 = domingo) de uma data de calendário AAAA-MM-DD.
function weekdayDe(iso: string): number {
  return new Date(`${iso}T12:00:00Z`).getUTCDay();
}

function minutosDe(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatarHora(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  }).format(d);
}

function formatarDataHora(d: Date, tz: string): string {
  const dia = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: tz,
  }).format(d);
  return `${dia} às ${formatarHora(d, tz)}`;
}

function sobrepoe(aIni: Date, aFim: Date, bIni: Date, bFim: Date): boolean {
  return aIni < bFim && aFim > bIni;
}

export function saudacao(tz?: string | null): string {
  const hora = Number(
    new Intl.DateTimeFormat("pt-BR", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: fusoValido(tz),
    }).format(new Date())
  );
  if (hora < 12) return "Bom dia";
  if (hora < 18) return "Boa tarde";
  return "Boa noite";
}

// ---------- menu ----------

const MENU_OPCOES = [
  { id: "menu:agendar", title: "Agendar horário" },
  { id: "menu:avisar", title: "Ser avisado" },
  { id: "menu:meus", title: "Meus horários" },
  { id: "menu:ajuda", title: "Falar c/ atendente" },
];

export async function enviarMenu(phoneNumberId: string, to: string, timezone?: string | null) {
  await sendWhatsAppList(
    phoneNumberId,
    to,
    `${saudacao(timezone)}! Como posso ajudar?`,
    "Ver opções",
    MENU_OPCOES,
    "Menu"
  );
}

function proximosDias(qtd: number, prefix: string, tz: string, diasAbertos?: Set<number>) {
  const dias: { id: string; title: string }[] = [];
  const vistos = new Set<string>();
    // qtd = quantos dias à frente a agenda aceita; a lista do WhatsApp mostra no máximo 10.
  for (let i = 1; i <= qtd && dias.length < MAX_LINHAS_LISTA; i++) {
    const d = new Date(Date.now() + i * 24 * 60 * 60 * 1000);
    const iso = dataISO(d, tz);
    if (vistos.has(iso)) continue;
    vistos.add(iso);
    if (diasAbertos && !diasAbertos.has(weekdayDe(iso))) continue;
    const titulo = new Intl.DateTimeFormat("pt-BR", {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      timeZone: tz,
    }).format(d);
    dias.push({ id: `${prefix}:dia:${iso}`, title: titulo });
  }
  return dias;
}

// Agendamentos ativos e vagas ainda em oferta (reservadas a quem pediu aviso)
// que ocupam o período. Quem agenda direto não "fura" a fila de interessados.
async function ocupacoesDoPeriodo(establishmentId: string, inicio: Date, fim: Date) {
  const [agendamentos, vagas] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        establishmentId,
        status: "SCHEDULED",
        startsAt: { lt: fim },
        endsAt: { gt: inicio },
      },
      select: { startsAt: true, endsAt: true },
    }),
    prisma.slot.findMany({
      where: {
        establishmentId,
        claimedByEntry: null,
        offerClosesAt: { gt: new Date() },
        startsAt: { lt: fim },
        endsAt: { gt: inicio },
      },
      select: { id: true, startsAt: true, endsAt: true },
    }),
  ]);

  // Uma vaga só fica reservada se alguém foi realmente avisado dela.
  // Sem ofertas enviadas, o horário já volta para a lista de livres.
  let vagasReservadas: { startsAt: Date; endsAt: Date }[] = [];
  if (vagas.length > 0) {
    const ofertas = await prisma.slotOffer.findMany({
      where: { slotId: { in: vagas.map((v) => v.id) } },
      select: { slotId: true },
    });
    const comOferta = new Set(ofertas.map((o) => o.slotId));
    vagasReservadas = vagas.filter((v) => comOferta.has(v.id));
  }

  return [...agendamentos, ...vagasReservadas];
}

type Contexto = {
  establishmentId: string;
  timezone?: string | null;
  config?: Partial<ConfigSalao>;
  phoneNumberId: string;
  from: string;
  name?: string;
  interactiveId: string;
  title: string;
};

/** Devolve true se tratou o toque, false se a opção ainda não existe. */
export async function tratarInteracao(ctx: Contexto): Promise<boolean> {
  const { establishmentId, phoneNumberId, from, name, interactiveId, title } = ctx;
  const tz = fusoValido(ctx.timezone);
  const cfg: ConfigSalao = { ...CONFIG_PADRAO, ...ctx.config };
  const responder = (texto: string) => sendWhatsAppMessage(phoneNumberId, from, texto);

  if (interactiveId === "menu:voltar") {
    await enviarMenu(phoneNumberId, from, tz);
    return true;
  }
    // =====================  FALAR COM ATENDENTE  =====================

  if (interactiveId === "menu:ajuda") {
    const resultado = await registrarPedidoAjuda({
      establishmentId,
      customerPhone: from,
      customerName: name,
    });
    await responder(
      resultado === "ja-aberto"
        ? "Seu pedido de ajuda já está aberto. O responsável vai falar com você por aqui. Para voltar ao menu, mande \"oi\"."
        : "Chamei o responsável. Ele vai falar com você por este WhatsApp assim que possível. Para voltar ao menu, mande \"oi\"."
    );
    return true;
  }
    // =====================  MEUS HORÁRIOS / CANCELAR  =====================

  // 1) Listar os próximos horários do próprio cliente
  if (interactiveId === "menu:meus") {
    const meus = await prisma.appointment.findMany({
      where: {
        establishmentId,
        customerPhone: from,
        status: "SCHEDULED",
        startsAt: { gt: new Date() },
      },
      orderBy: { startsAt: "asc" },
      take: MAX_LINHAS_LISTA,
    });

    if (meus.length === 0) {
      await sendWhatsAppButtons(
        phoneNumberId,
        from,
        "Você não tem horários marcados.",
        [
          { id: "menu:agendar", title: "Agendar horário" },
          { id: "menu:voltar", title: "Voltar ao menu" },
        ]
      );
      return true;
    }

    await sendWhatsAppList(
      phoneNumberId,
      from,
      "Estes são os seus horários. Escolha o que você quer cancelar:",
      "Escolher horário",
      meus.map((a) => ({
        id: `cancelar:sel:${a.id}`,
        title: formatarDataHora(a.startsAt, tz),
        description: "Toque para cancelar",
      })),
      "Seus horários"
    );
    return true;
  }

  // 2) Pedir confirmação
  if (interactiveId.startsWith("cancelar:sel:")) {
    const id = interactiveId.slice("cancelar:sel:".length);
    const appt = await prisma.appointment.findFirst({
      where: { id, establishmentId, customerPhone: from, status: "SCHEDULED" },
    });
    if (!appt) {
      await responder("Esse horário não está mais ativo. Mande \"oi\" para ver o menu.");
      return true;
    }
    await sendWhatsAppButtons(
      phoneNumberId,
      from,
      `Cancelar o horário de ${formatarDataHora(appt.startsAt, tz)}?`,
      [
        { id: `cancelar:ok:${appt.id}`, title: "Sim, cancelar" },
        { id: "menu:voltar", title: "Manter o horário" },
      ]
    );
    return true;
  }

  // 3) Cancelar de verdade (e avisar quem estava esperando)
  if (interactiveId.startsWith("cancelar:ok:")) {
    const id = interactiveId.slice("cancelar:ok:".length);
    const resultado = await cancelAppointment(establishmentId, id, { customerPhone: from });
    if ("error" in resultado) {
      await responder("Esse horário não está mais ativo. Mande \"oi\" para ver o menu.");
      return true;
    }
    await responder("Horário cancelado. Quando quiser, mande \"oi\" para agendar outro.");
    return true;
  }
  

  // =====================  SER AVISADO  =====================

  // 1) Escolher o dia
    if (interactiveId === "menu:avisar") {
    // Só oferece os dias em que o estabelecimento abre (mesma regra do "Agendar horário").
    const horarios = await prisma.businessHours.findMany({ where: { establishmentId } });
    const dias = proximosDias(
      cfg.windowDays,
      "avisar",
      tz,
      horarios.length > 0 ? new Set(horarios.map((h) => h.weekday)) : undefined
    );

    if (dias.length === 0) {
      await responder("Não há dias disponíveis para os próximos dias. Mande \"oi\" para ver o menu.");
      return true;
    }

    await sendWhatsAppList(
      phoneNumberId,
      from,
      "Para qual dia você quer ser avisado se um horário vagar?",
      "Escolher o dia",
      dias,
      "Próximos dias"
    );
    return true;
  }

  // 2) Mostrar os horários ocupados do dia
  if (interactiveId.startsWith("avisar:dia:")) {
    const dia = interactiveId.slice("avisar:dia:".length);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) {
      await enviarMenu(phoneNumberId, from, tz);
      return true;
    }

    const inicio = dataHoraNoFuso(dia, 0, tz);
    const fim = dataHoraNoFuso(somarDias(dia, 1), 0, tz);

    const ocupados = await prisma.appointment.findMany({
      where: {
        establishmentId,
        status: "SCHEDULED",
        startsAt: { gte: inicio, lt: fim },
      },
      orderBy: { startsAt: "asc" },
      take: MAX_LINHAS_LISTA,
    });

    if (ocupados.length === 0) {
      await sendWhatsAppButtons(
        phoneNumberId,
        from,
        `Não há horários ocupados em ${title}: está tudo livre nesse dia.`,
        [
          { id: "menu:agendar", title: "Agendar horário" },
          { id: "menu:voltar", title: "Voltar ao menu" },
        ]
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
        title: formatarHora(a.startsAt, tz),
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
      await enviarMenu(phoneNumberId, from, tz);
      return true;
    }
    await sendWhatsAppButtons(
      phoneNumberId,
      from,
      `Você quer ser avisado se o horário de ${formatarDataHora(startsAt, tz)} vagar?`,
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
      await enviarMenu(phoneNumberId, from, tz);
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
    if (total >= cfg.maxAvisos) {
      await responder(`Você já está em ${cfg.maxAvisos} listas de aviso, que é o limite por enquanto.`);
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
      `Pronto! Se o horário de ${formatarDataHora(startsAt, tz)} vagar, eu aviso você aqui. Quando eu avisar, é só responder SIM.`
    );
    return true;
  }

  // =====================  AGENDAR HORÁRIO  =====================

  // 1) Escolher o dia (só dias em que o salão abre)
  if (interactiveId === "menu:agendar") {
    const horarios = await prisma.businessHours.findMany({ where: { establishmentId } });
    if (horarios.length === 0) {
      await responder("O salão ainda não configurou os horários de funcionamento. Mande \"oi\" e escolha Falar c/ atendente.");
      return true;
    }
    const dias = proximosDias(
      cfg.windowDays,
      "agendar",
      tz,
      new Set(horarios.map((h) => h.weekday))
    
    );
        if (dias.length === 0) {
      await responder("Não há dias disponíveis para os próximos dias. Mande \"oi\" para ver o menu.");
      return true;
    }
    await sendWhatsAppList(
      phoneNumberId,
      from,
      "Para qual dia você quer agendar?",
      "Escolher o dia",
      dias,
      "Próximos dias"
    );
    return true;
  }

  // 2) Mostrar os horários livres do dia
  if (interactiveId.startsWith("agendar:dia:")) {
    const dia = interactiveId.slice("agendar:dia:".length);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) {
      await enviarMenu(phoneNumberId, from, tz);
      return true;
    }

    const expediente = await prisma.businessHours.findFirst({
      where: { establishmentId, weekday: weekdayDe(dia) },
    });
    const abre = expediente ? minutosDe(expediente.opensAt) : null;
    const fecha = expediente ? minutosDe(expediente.closesAt) : null;
    if (abre === null || fecha === null) {
      await sendWhatsAppButtons(
        phoneNumberId,
        from,
        `O salão não abre em ${title}.`,
        [{ id: "menu:voltar", title: "Voltar ao menu" }]
      );
      return true;
    }

    const inicioDia = dataHoraNoFuso(dia, 0, tz);
    const fimDia = dataHoraNoFuso(somarDias(dia, 1), 0, tz);
    const ocupacoes = await ocupacoesDoPeriodo(establishmentId, inicioDia, fimDia);

    const agora = new Date();
    const livres: Date[] = [];
    for (let m = abre; m + cfg.durationMins <= fecha; m += cfg.durationMins) {
      const ini = dataHoraNoFuso(dia, m, tz);
      if (ini <= agora) continue;
      const fim = new Date(ini.getTime() + cfg.durationMins * 60 * 1000);
      if (!ocupacoes.some((o) => sobrepoe(ini, fim, o.startsAt, o.endsAt))) {
        livres.push(ini);
      }
    }

    if (livres.length === 0) {
      await sendWhatsAppButtons(
        phoneNumberId,
        from,
        `Não há horários livres em ${title}. Quer ser avisado se algum vagar?`,
        [
          { id: "menu:avisar", title: "Ser avisado" },
          { id: "menu:voltar", title: "Voltar ao menu" },
        ]
      );
      return true;
    }

    const mostrar = livres.slice(0, MAX_LINHAS_LISTA);
    const temMais = livres.length > MAX_LINHAS_LISTA;
    await sendWhatsAppList(
      phoneNumberId,
      from,
      `Horários livres em ${title}.${temMais ? " Mostrando os 10 primeiros." : ""}`,
      "Escolher horário",
      mostrar.map((d) => ({
        id: `agendar:hora:${d.toISOString()}`,
        title: formatarHora(d, tz),
        description: "Livre",
      })),
      "Horários livres"
    );
    return true;
  }

  // 3) Confirmar
  if (interactiveId.startsWith("agendar:hora:")) {
    const iso = interactiveId.slice("agendar:hora:".length);
    const startsAt = new Date(iso);
    if (isNaN(startsAt.getTime())) {
      await enviarMenu(phoneNumberId, from, tz);
      return true;
    }
    await sendWhatsAppButtons(
      phoneNumberId,
      from,
      `Confirmar o agendamento para ${formatarDataHora(startsAt, tz)}?`,
      [
        { id: `agendar:ok:${iso}`, title: "Confirmar" },
        { id: "menu:voltar", title: "Voltar ao menu" },
      ]
    );
    return true;
  }

  // 4) Criar o agendamento
  if (interactiveId.startsWith("agendar:ok:")) {
    const iso = interactiveId.slice("agendar:ok:".length);
    const startsAt = new Date(iso);
    if (isNaN(startsAt.getTime()) || startsAt <= new Date()) {
      await responder("Esse horário não é mais válido. Mande \"oi\" para ver o menu.");
      return true;
    }
    const endsAt = new Date(startsAt.getTime() + cfg.durationMins * 60 * 1000);

    // Confere de novo, no último instante, se o horário está dentro do expediente.
    const dia = dataISO(startsAt, tz);
    const expediente = await prisma.businessHours.findFirst({
      where: { establishmentId, weekday: weekdayDe(dia) },
    });
    const abre = expediente ? minutosDe(expediente.opensAt) : null;
    const fecha = expediente ? minutosDe(expediente.closesAt) : null;
    const minutoInicio = minutosDe(formatarHora(startsAt, tz));
    if (
      abre === null || fecha === null || minutoInicio === null ||
      minutoInicio < abre || minutoInicio + cfg.durationMins > fecha
    ) {
      await responder("Esse horário está fora do expediente. Mande \"oi\" para ver o menu.");
      return true;
    }

    // ...e se ainda está livre.
    const ocupacoes = await ocupacoesDoPeriodo(establishmentId, startsAt, endsAt);
    if (ocupacoes.length > 0) {
      await responder("Ops, esse horário acabou de ser ocupado. Escolha outro: mande \"oi\" e toque em Agendar horário.");
      return true;
    }

    const futuros = await prisma.appointment.count({
      where: {
        establishmentId,
        customerPhone: from,
        status: "SCHEDULED",
        startsAt: { gt: new Date() },
      },
    });
    if (futuros >= cfg.maxAgendamentos) {
      await responder(`Você já tem ${cfg.maxAgendamentos} horários marcados, que é o limite por enquanto.`);
      return true;
    }

    await prisma.appointment.create({
      data: {
        establishmentId,
        customerPhone: from,
        customerName: name,
        startsAt,
        endsAt,
        status: "SCHEDULED",
      },
    });

    await responder(
      `Agendado! Seu horário é ${formatarDataHora(startsAt, tz)}. Se precisar cancelar, fale com o salão.`
    );
    return true;
  }

  return false;
}