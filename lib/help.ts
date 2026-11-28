// lib/help.ts
// Pedidos de ajuda feitos pelo cliente no WhatsApp ("Falar c/ atendente").

import { prisma } from "@/lib/prisma";

export async function registrarPedidoAjuda(params: {
  establishmentId: string;
  customerPhone: string;
  customerName?: string;
}): Promise<"criado" | "ja-aberto"> {
  const { establishmentId, customerPhone, customerName } = params;

  // Um pedido aberto por cliente: evita encher o painel se ele tocar várias vezes.
  const aberto = await prisma.helpRequest.findFirst({
    where: { establishmentId, customerPhone, status: "OPEN" },
    select: { id: true },
  });
  if (aberto) return "ja-aberto";

  await prisma.helpRequest.create({
    data: { establishmentId, customerPhone, customerName },
  });
  return "criado";
}