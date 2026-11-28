import { describe, it, expect, vi, afterEach } from "vitest";
import { filtroDaFila } from "@/lib/queue-view";

describe("filtroDaFila", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("aguardando sem limite de tempo; confirmados só das últimas 24h", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-02T12:00:00Z"));

    const where: any = filtroDaFila("est1");

    expect(where.establishmentId).toBe("est1");
    expect(where.OR).toHaveLength(2);
    expect(where.OR[0]).toEqual({ status: { in: ["WAITING", "NOTIFIED"] } });
    expect(where.OR[1].status).toBe("CONFIRMED");
    expect(where.OR[1].updatedAt.gte).toEqual(new Date("2030-01-01T12:00:00Z"));
  });

  it("sem CONFIRMED no pedido, não filtra por data", () => {
    const where: any = filtroDaFila("est1", ["WAITING"]);
    expect(where.OR).toEqual([{ status: { in: ["WAITING"] } }]);
  });

  it("só CONFIRMED no pedido: apenas a condição de 24h", () => {
    const where: any = filtroDaFila("est1", ["CONFIRMED"]);
    expect(where.OR).toHaveLength(1);
    expect(where.OR[0].status).toBe("CONFIRMED");
    expect(where.OR[0].updatedAt.gte).toBeInstanceOf(Date);
  });
});