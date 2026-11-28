// app/api/help/route.ts
// Lista os pedidos de ajuda em aberto do estabelecimento do usuário logado.

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";

export async function GET() {
  let staff;
  try {
    staff = await requireStaff();
  } catch {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const requests = await prisma.helpRequest.findMany({
    where: { establishmentId: staff.establishmentId, status: "OPEN" },
    orderBy: { createdAt: "asc" },
    select: { id: true, customerName: true, customerPhone: true, createdAt: true },
  });

  return NextResponse.json({ requests });
}