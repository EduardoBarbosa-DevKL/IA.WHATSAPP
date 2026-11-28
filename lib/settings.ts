// lib/settings.ts
// Lê as configurações de um estabelecimento (usado pela página e pela API).

import { prisma } from "@/lib/prisma";

export type DiaConfig = {
  weekday: number; // 0 = domingo ... 6 = sábado
  open: boolean;
  opensAt: string; // "HH:MM"
  closesAt: string; // "HH:MM"
};

export type Configuracoes = {
  name: string;
  timezone: string;
  defaultDurationMins: number;
  maxWaitRequestsPerPhone: number;
  maxAppointmentsPerPhone: number;
  bookingWindowDays: number;
  hours: DiaConfig[]; // sempre 7 itens, um por dia da semana
};

function normalizarHora(valor: string, padrao: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(valor.trim());
  if (!m) return padrao;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

export async function carregarConfiguracoes(
  establishmentId: string
): Promise<Configuracoes | null> {
  const est = await prisma.establishment.findUnique({
    where: { id: establishmentId },
    select: {
      name: true,
      timezone: true,
      defaultDurationMins: true,
      maxWaitRequestsPerPhone: true,
      maxAppointmentsPerPhone: true,
      bookingWindowDays: true,
      businessHours: { select: { weekday: true, opensAt: true, closesAt: true } },
    },
  });
  if (!est) return null;

  const hours: DiaConfig[] = Array.from({ length: 7 }, (_, weekday) => {
    const h = est.businessHours.find((b) => b.weekday === weekday);
    return h
      ? {
          weekday,
          open: true,
          opensAt: normalizarHora(h.opensAt, "09:00"),
          closesAt: normalizarHora(h.closesAt, "18:00"),
        }
      : { weekday, open: false, opensAt: "09:00", closesAt: "18:00" };
  });

  return {
    name: est.name,
    timezone: est.timezone,
    defaultDurationMins: est.defaultDurationMins,
    maxWaitRequestsPerPhone: est.maxWaitRequestsPerPhone,
    maxAppointmentsPerPhone: est.maxAppointmentsPerPhone,
    bookingWindowDays: est.bookingWindowDays,
    hours,
  };
}