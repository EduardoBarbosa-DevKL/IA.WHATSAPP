import { describe, it, expect, vi, beforeEach } from "vitest";

const tx = vi.hoisted(() => ({
  appointment: { updateMany: vi.fn() },
  slot: { create: vi.fn() },
}));

const prisma = vi.hoisted(() => ({
  appointment: { findFirst: vi.fn() },
  slotOffer: { create: vi.fn() },
  queueEntry: { findMany: vi.fn() },
  establishment: { findUniqueOrThrow: vi.fn() },
  $transaction: vi.fn(),
}));
const send = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({ prisma }));
vi.mock("@/lib/whatsapp", () => ({ sendWhatsAppMessage: send }));

import { cancelAppointment } from "@/lib/appointments";

const appt = {
  id: "a1",
  status: "SCHEDULED",
  customerPhone: "559999",
  startsAt: new Date("2030-01-01T14:00:00Z"),
  endsAt: new Date("2030-01-01T14:30:00Z"),
};

describe("cancelAppointment", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.appointment.findFirst.mockResolvedValue(appt);
    prisma.establishment.findUniqueOrThrow.mockResolvedValue({
      whatsappPhoneId: "pid",
      notifyWindowMins: 15,
      timezone: "America/Sao_Paulo",
    });
    // A transação executa a função recebida, com o "tx" falso.
    prisma.$transaction.mockImplementation(async (fn: any) => fn(tx));
    tx.appointment.updateMany.mockResolvedValue({ count: 1 });
    tx.slot.create.mockResolvedValue({ id: "s1" });
    prisma.queueEntry.findMany.mockResolvedValue([]);
    send.mockResolvedValue(undefined);
  });

  it("404 se o agendamento não existe (ou é de outro estabelecimento)", async () => {
    prisma.appointment.findFirst.mockResolvedValue(null);
    expect(await cancelAppointment("est1", "x")).toEqual(
      expect.objectContaining({ status: 404 })
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("404 se o agendamento é de outro telefone (cancelamento pelo WhatsApp)", async () => {
    const r = await cancelAppointment("est1", "a1", { customerPhone: "550000" });
    expect(r).toEqual(expect.objectContaining({ status: 404 }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("409 se o agendamento já foi cancelado", async () => {
    prisma.appointment.findFirst.mockResolvedValue({ ...appt, status: "CANCELLED" });
    expect(await cancelAppointment("est1", "a1")).toEqual(
      expect.objectContaining({ status: 409 })
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("409 se outra requisição cancelou no meio (updateMany sem linhas): não cria Slot nem avisa", async () => {
    tx.appointment.updateMany.mockResolvedValue({ count: 0 });
    prisma.queueEntry.findMany.mockResolvedValue([{ id: "e1", customerPhone: "551111" }]);

    const r = await cancelAppointment("est1", "a1");

    expect(r).toEqual(expect.objectContaining({ status: 409 }));
    expect(tx.slot.create).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("sem interessados: cancela só se ainda estiver SCHEDULED, libera o horário e avisa 0 pessoas", async () => {
    const r = await cancelAppointment("est1", "a1");

    expect(r).toEqual({ ok: true, notified: 0 });
    expect(tx.appointment.updateMany.mock.calls[0][0].where).toEqual({
      id: "a1",
      establishmentId: "est1",
      status: "SCHEDULED",
    });
    expect(tx.slot.create).toHaveBeenCalledOnce();
    expect(tx.slot.create.mock.calls[0][0].data.startsAt).toEqual(appt.startsAt);
    expect(tx.slot.create.mock.calls[0][0].data.offerClosesAt).toBeInstanceOf(Date);
    expect(send).not.toHaveBeenCalled();
  });

  it("cancelamento pelo dono do horário (telefone igual) funciona", async () => {
    const r = await cancelAppointment("est1", "a1", { customerPhone: "559999" });
    expect(r).toEqual({ ok: true, notified: 0 });
  });

  it("avisa só quem pediu exatamente aquele horário e registra a oferta no Slot criado", async () => {
    prisma.queueEntry.findMany.mockResolvedValue([
      { id: "e1", customerPhone: "551111" },
      { id: "e2", customerPhone: "552222" },
    ]);
    const r = await cancelAppointment("est1", "a1");

    const where = prisma.queueEntry.findMany.mock.calls[0][0].where;
    expect(where.desiredDate).toEqual(appt.startsAt);
    expect(where.status).toBe("WAITING");
    expect(where.establishmentId).toBe("est1");

    expect(send).toHaveBeenCalledTimes(2);
    expect(prisma.slotOffer.create).toHaveBeenCalledTimes(2);
    expect(prisma.slotOffer.create.mock.calls[0][0].data.slotId).toBe("s1");
    expect(r).toEqual({ ok: true, notified: 2 });
  });

  it("falha ao avisar um cliente não impede de avisar os outros", async () => {
    prisma.queueEntry.findMany.mockResolvedValue([
      { id: "e1", customerPhone: "551111" },
      { id: "e2", customerPhone: "552222" },
    ]);
    send.mockRejectedValueOnce(new Error("130497")).mockResolvedValueOnce(undefined);
    const r = await cancelAppointment("est1", "a1");
    expect(r).toEqual({ ok: true, notified: 1 });
    expect(prisma.slotOffer.create).toHaveBeenCalledOnce();
  });

  it("clique duplo: duas chamadas ao mesmo tempo criam só UM Slot e avisam só uma vez", async () => {
    prisma.queueEntry.findMany.mockResolvedValue([{ id: "e1", customerPhone: "551111" }]);
    // O banco só deixa a primeira cancelar: a segunda encontra o status já mudado.
    tx.appointment.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const [r1, r2] = await Promise.all([
      cancelAppointment("est1", "a1"),
      cancelAppointment("est1", "a1"),
    ]);

    expect(r1).toEqual({ ok: true, notified: 1 });
    expect(r2).toEqual(expect.objectContaining({ status: 409 }));
    expect(tx.slot.create).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });
});