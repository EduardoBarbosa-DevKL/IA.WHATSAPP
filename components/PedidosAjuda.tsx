"use client";

import { useCallback, useEffect, useState } from "react";

type Pedido = {
  id: string;
  customerName: string | null;
  customerPhone: string;
  createdAt: string;
};

function fmt(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function PedidosAjuda() {
  const [items, setItems] = useState<Pedido[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/help");
      if (!res.ok) return;
      const data = await res.json();
      setItems(data.requests);
    } catch {}
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, [load]);

  async function resolver(id: string) {
    const res = await fetch(`/api/help/${id}`, { method: "PATCH" });
    if (!res.ok) {
      window.alert("Não foi possível marcar como resolvido.");
    }
    load();
  }

  // Sem pedidos abertos, o bloco nem aparece: o painel fica limpo.
  if (items.length === 0) return null;

  return (
    <div className="mb-6">
      <h2 className="mb-3 text-xl font-semibold text-ink">
        Pedidos de ajuda ({items.length})
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        {items.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">
                {p.customerName || p.customerPhone}
              </p>
              <p className="text-xs text-inkMuted">
                {p.customerPhone} · pediu em {fmt(p.createdAt)}
              </p>
            </div>
            <a
              href={`https://wa.me/${p.customerPhone.replace(/\D/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-lg bg-[#0E7490] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B5F75]"
            >
              Abrir WhatsApp
            </a>
            <button
              type="button"
              onClick={() => resolver(p.id)}
              className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium text-inkMuted transition-colors hover:bg-border"
            >
              Resolvido
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}