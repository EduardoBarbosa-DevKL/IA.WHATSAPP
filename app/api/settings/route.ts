// app/api/settings/route.ts
// GET: devolve as configurações do salão. PUT: salva (só o proprietário).
// O establishmentId vem SEMPRE da sessão, nunca do corpo da requisição.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { carregarConfiguracoes } from "@/lib/settings";

const NOMES_DIAS = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

const hhmm = z
  .string({ invalid_type_error: "Horário inválido." })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido. Use o formato HH:MM.");

const numero = (min: number, max: number, mensagem: string) =>
  z
    .number({ invalid_type_error: "Preencha todos os números.", required_error: "Preencha todos os números." })
    .int(mensagem)
    .min(min, mensagem)
    .max(max, mensagem);

function fusoValido(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const settingsSchema = z.object({
  timezone: z.string().refine(fusoValido, "Fuso horário inválido."),
  defaultDurationMins: numero(5, 480, "A duração deve ficar entre 5 e 480 minutos."),
  maxWaitRequestsPerPhone: numero(1, 20, "O limite de avisos deve ficar entre 1 e 20."),
  maxAppointmentsPerPhone: numero(1, 20, "O limite de agendamentos deve ficar entre 1 e 20."),
  bookingWindowDays: numero(1, 60, "A janela da agenda deve ficar entre 1 e 60 dias."),
  hours: z
    .array(
      z.object({
        weekday: z.number().int().min(0).max(6),
        open: z.boolean(),
        opensAt: hhmm,
        closesAt: hhmm,
      })
    )
    .length(7, "Informe os 7 dias da semana."),
});

const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

export async function GET() {
  let staff;
  try {
    staff = await requireStaff();
  } catch {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  if (staff.role !== "OWNER") {
    return NextResponse.json({ error: "Apenas o proprietário acessa as configurações." }, { status: 403 });
  }

  const config = await carregarConfiguracoes(staff.establishmentId);
  if (!config) {
    return NextResponse.json({ error: "Estabelecimento não encontrado." }, { status: 404 });
  }
  return NextResponse.json({ settings: config });
}

export async function PUT(req: NextRequest) {
  let staff;
  try {
    staff = await requireStaff();
  } catch {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  if (staff.role !== "OWNER") {
    return NextResponse.json({ error: "Apenas o proprietário pode alterar as configurações." }, { status: 403 });
  }
  const establishmentId = staff.establishmentId;

  const limit = await rateLimit(`settings:staff:${staff.id}`, 30, 60 * 60);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo da requisição inválido (JSON malformado)." }, { status: 400 });
  }

  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }
  const d = parsed.data;

  if (new Set(d.hours.map((h) => h.weekday)).size !== 7) {
    return NextResponse.json({ error: "Informe cada dia da semana uma única vez." }, { status: 400 });
  }

  for (const h of d.hours) {
    if (!h.open) continue;
    const nome = NOMES_DIAS[h.weekday];
    if (minutos(h.closesAt) <= minutos(h.opensAt)) {
      return NextResponse.json({ error: `${nome}: a abertura deve ser antes do fechamento.` }, { status: 400 });
    }
    if (minutos(h.closesAt) - minutos(h.opensAt) < d.defaultDurationMins) {
      return NextResponse.json(
        { error: `${nome}: o expediente é menor que a duração do atendimento.` },
        { status: 400 }
      );
    }
  }

  const abertos = d.hours.filter((h) => h.open);
  const fechados = d.hours.filter((h) => !h.open).map((h) => h.weekday);

  await prisma.$transaction([
    prisma.establishment.update({
      where: { id: establishmentId },
      data: {
        timezone: d.timezone,
        defaultDurationMins: d.defaultDurationMins,
        maxWaitRequestsPerPhone: d.maxWaitRequestsPerPhone,
        maxAppointmentsPerPhone: d.maxAppointmentsPerPhone,
        bookingWindowDays: d.bookingWindowDays,
      },
    }),
    ...abertos.map((h) =>
      prisma.businessHours.upsert({
        where: { establishmentId_weekday: { establishmentId, weekday: h.weekday } },
        create: { establishmentId, weekday: h.weekday, opensAt: h.opensAt, closesAt: h.closesAt },
        update: { opensAt: h.opensAt, closesAt: h.closesAt },
      })
    ),
    prisma.businessHours.deleteMany({
      where: { establishmentId, weekday: { in: fechados } },
    }),
  ]);

  return NextResponse.json({ ok: true });
}