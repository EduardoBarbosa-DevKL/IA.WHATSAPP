// lib/queue-view.ts
// Regra única do que o painel mostra na lista de espera.
// Quem aguarda aparece sempre; quem conseguiu o horário (CONFIRMED) só nas últimas 24h.

import type { Prisma, QueueStatus } from "@prisma/client";

export const HORAS_CONFIRMADOS = 24;

export function filtroDaFila(
  establishmentId: string,
  statuses: QueueStatus[] = ["WAITING", "NOTIFIED", "CONFIRMED"]
): Prisma.QueueEntryWhereInput {
  const desde = new Date(Date.now() - HORAS_CONFIRMADOS * 60 * 60 * 1000);

  const ativos = statuses.filter((s) => s !== "CONFIRMED");
  const ou: Prisma.QueueEntryWhereInput[] = [];

  if (ativos.length > 0) {
    ou.push({ status: { in: ativos } });
  }
  if (statuses.includes("CONFIRMED")) {
    ou.push({ status: "CONFIRMED", updatedAt: { gte: desde } });
  }

  return { establishmentId, OR: ou };
}