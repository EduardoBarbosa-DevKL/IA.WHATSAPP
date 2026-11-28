// app/api/help/[id]/route.ts
// PATCH: marca um pedido de ajuda como resolvido.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";

export async function PATCH(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  let staff;
  try {
    staff = await requireStaff();
  } catch {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  // O estabelecimento vem da sessão: não dá pra resolver pedido de outro salão.
  const result = await prisma.helpRequest.updateMany({
    where: { id: params.id, establishmentId: staff.establishmentId, status: "OPEN" },
    data: { status: "RESOLVED", resolvedAt: new Date() },
  });

  if (result.count === 0) {
    return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}