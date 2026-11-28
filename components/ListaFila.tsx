// components/ListaFila.tsx
"use client";

import { useEffect, useMemo, useState, useCallback } from "react";

type Entrada = {
  id: string;
  customerName: string | null;
  customerPhone: string;
  status: "WAITING" | "NOTIFIED" | "CONFIRMED" | "EXPIRED" | "CANCELLED";
  desiredDate?: string | Date | null; // horário que a pessoa quer ser avisada
  createdAt?: string | Date | null;
  service?: { name: string } | null;
};

type Filtro = "ESPERANDO" | "CONFIRMADOS" | null;

const STATUS_LABEL: Record<string, string> = {
  WAITING: "Aguardando",
  NOTIFIED: "Chamado",
  CONFIRMED: "Confirmado",
  EXPIRED: "Expirado",
  CANCELLED: "Cancelado",
};

const STATUS_STYLE: Record<string, string> = {
  WAITING: "bg-accentSoft text-accent",
  NOTIFIED: "bg-warningSoft text-warning",
  CONFIRMED: "bg-successSoft text-success",
  EXPIRED: "bg-dangerSoft text-danger",
  CANCELLED: "bg-surfaceMuted text-inkMuted",
};

// ---------- Ícones ----------

function IconClock() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function IconCheck() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.8 2.8L16 9.5" />
    </svg>
  );
}

function IconUsers() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
      <path d="M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
    </svg>
  );
}

const FILTROS: {
  key: Exclude<Filtro, null>;
  label: string;
  Icon: () => JSX.Element;
  barra: string;
  icone: string;
  ativo: string;
}[] = [
  {
    key: "ESPERANDO",
    label: "Aguardando um horário",
    Icon: IconClock,
    barra: "bg-accent",
    icone: "bg-accentSoft text-accent",
    ativo: "border-accent bg-accentSoft",
  },
  {
    key: "CONFIRMADOS",
    label: "Conseguiram o horário (24h)",
    Icon: IconCheck,
    barra: "bg-success",
    icone: "bg-successSoft text-success",
    ativo: "border-success bg-successSoft",
  },
];

// ---------- Helpers ----------

const AVATAR_CORES = [
  "bg-indigo-100 text-indigo-700",
  "bg-emerald-100 text-emerald-700",
  "bg-amber-100 text-amber-700",
  "bg-rose-100 text-rose-700",
  "bg-sky-100 text-sky-700",
  "bg-violet-100 text-violet-700",
  "bg-teal-100 text-teal-700",
];

function corDoAvatar(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_CORES[hash % AVATAR_CORES.length];
}

function initialsFrom(name: string | null, phone: string) {
  if (name && name.trim().length > 0) {
    const parts = name
      .replace(/\(.*?\)/g, "")
      .trim()
      .split(/\s+/)
      .map((p) => p.replace(/[^A-Za-zÀ-ÿ0-9]/g, ""))
      .filter(Boolean);
    if (parts.length > 0) {
      return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
    }
  }
  return phone.slice(-2);
}

// 556222222222  -> +55 62 2222-2222
// 5562999999999 -> +55 62 99999-9999
function formatPhone(raw: string) {
  const d = raw.replace(/\D/g, "");
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) {
    const ddd = d.slice(2, 4);
    const local = d.slice(4);
    const corte = local.length - 4;
    return `+55 ${ddd} ${local.slice(0, corte)}-${local.slice(corte)}`;
  }
  return raw;
}

function toMs(value: string | Date | null | undefined) {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

function formatHorario(value: string | Date | null | undefined) {
  const ms = toMs(value);
  if (ms === null) return null;
  return new Date(ms).toLocaleString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDuration(minutes: number) {
  if (minutes < 1) return "menos de 1 min";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
}

function pediuHa(entry: Entrada, now: number) {
  const inicio = toMs(entry.createdAt);
  if (inicio === null) return null;
  const min = Math.max(0, Math.floor((now - inicio) / 60000));
  return `pediu há ${formatDuration(min)}`;
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        STATUS_STYLE[status] ?? "bg-surfaceMuted text-inkMuted"
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

// ---------- Componente ----------

export default function ListaFila({
  initialEntries,
}: {
  initialEntries: Entrada[];
  establishmentId?: string; // o dashboard ainda envia; o servidor usa a sessão
}) {
  const [entries, setEntries] = useState<Entrada[]>(initialEntries);
  const [filtro, setFiltro] = useState<Filtro>(null);
  const [now, setNow] = useState(() => Date.now());
  const [aoVivo, setAoVivo] = useState(false);

  // Atualiza os "pediu há X min" a cada 30s.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const refetch = useCallback(async () => {
    try {
      const res = await fetch("/api/queue");
      if (!res.ok) {
        setAoVivo(false);
        return;
      }
      const data = await res.json();
      setEntries(data.entries);
      setAoVivo(true);
    } catch {
      setAoVivo(false);
    }
  }, []);

  // Atualiza a cada 5s (só com a aba visível) e ao voltar para a aba.
  useEffect(() => {
    refetch();
    const id = setInterval(() => {
      if (!document.hidden) refetch();
    }, 5000);
    const aoVoltar = () => {
      if (!document.hidden) refetch();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [refetch]);

  const esperando = useMemo(
    () => entries.filter((e) => e.status === "WAITING" || e.status === "NOTIFIED"),
    [entries]
  );
  const confirmados = useMemo(
    () => entries.filter((e) => e.status === "CONFIRMED"),
    [entries]
  );

  const contagem: Record<Exclude<Filtro, null>, number> = {
    ESPERANDO: esperando.length,
    CONFIRMADOS: confirmados.length,
  };

  // Ordena pelo horário desejado (quem quer o mais cedo primeiro); sem horário vai pro fim.
  const visiveis = useMemo(() => {
    const base =
      filtro === "ESPERANDO" ? esperando : filtro === "CONFIRMADOS" ? confirmados : entries;
    return [...base].sort((a, b) => {
      const da = toMs(a.desiredDate) ?? Number.MAX_SAFE_INTEGER;
      const db = toMs(b.desiredDate) ?? Number.MAX_SAFE_INTEGER;
      if (da !== db) return da - db;
      return (toMs(a.createdAt) ?? 0) - (toMs(b.createdAt) ?? 0);
    });
  }, [entries, esperando, confirmados, filtro]);

  function toggleFiltro(f: Filtro) {
    setFiltro((atual) => (atual === f ? null : f));
  }

  async function remover(id: string) {
    if (!window.confirm("Remover este cliente da lista de espera? Ele não será mais avisado.")) return;
    await fetch(`/api/queue/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel" }),
    });
    refetch();
  }

  const n = esperando.length;

  return (
    <div>
      {/* Cabeçalho */}
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold text-ink">
              Lista de espera por horário
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${
                aoVivo ? "bg-successSoft text-success" : "bg-surfaceMuted text-inkMuted"
              }`}
              title={aoVivo ? "Atualizando automaticamente" : "Reconectando…"}
            >
              <span className="relative flex h-2 w-2">
                {aoVivo && (
                  <span className="absolute inline-flex h-full w-full rounded-full bg-success opacity-60 motion-safe:animate-ping" />
                )}
                <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
              </span>
              {aoVivo ? "Ao vivo" : "Conectando"}
            </span>
          </div>
          <p className="mt-1 text-sm text-inkMuted">
            {n === 0
              ? "Ninguém esperando um horário vagar"
              : n === 1
              ? "1 pessoa esperando um horário vagar"
              : `${n} pessoas esperando um horário vagar`}
          </p>
        </div>

        {filtro && (
          <button
            type="button"
            onClick={() => setFiltro(null)}
            className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accentSoft focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            ← Ver todos
          </button>
        )}
      </div>

      {/* Cards de filtro */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {FILTROS.map(({ key, label, Icon, barra, icone, ativo }) => {
          const selecionado = filtro === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggleFiltro(key)}
              aria-pressed={selecionado}
              className={`relative flex items-center gap-4 overflow-hidden rounded-2xl border p-4 text-left shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                selecionado ? ativo : "border-border bg-surface hover:bg-surfaceMuted"
              }`}
            >
              <span className={`absolute inset-x-0 top-0 h-1 ${barra}`} aria-hidden="true" />
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${icone}`}>
                <Icon />
              </span>
              <span>
                <span className="block text-3xl font-bold leading-none text-ink">
                  {contagem[key]}
                </span>
                <span className="mt-1 block text-sm text-inkSecondary">{label}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Lista */}
      {visiveis.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-borderStrong bg-surface px-6 py-14 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-surfaceMuted text-inkMuted">
            <IconUsers />
          </span>
          <p className="text-sm font-medium text-ink">
            {filtro ? "Nenhum cliente nesse grupo" : "Ninguém na lista de espera"}
          </p>
          <p className="mt-1 max-w-sm text-sm text-inkMuted">
            Quando um cliente pedir, pelo WhatsApp, para ser avisado de um horário
            ocupado, ele aparece aqui. Se o horário vagar, ele é avisado na hora.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          {visiveis.map((entry) => {
            const horario = formatHorario(entry.desiredDate);
            const tempo = entry.status === "WAITING" ? pediuHa(entry, now) : null;

            return (
              <li
                key={entry.id}
                className="flex flex-wrap items-center gap-4 px-5 py-4 transition-colors hover:bg-surfaceMuted/60"
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${corDoAvatar(
                    entry.customerName || entry.customerPhone
                  )}`}
                >
                  {initialsFrom(entry.customerName, entry.customerPhone)}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {entry.customerName || formatPhone(entry.customerPhone)}
                  </p>
                  <p className="truncate text-xs text-inkMuted">
                    {entry.customerName ? `${formatPhone(entry.customerPhone)} · ` : ""}
                    {tempo ?? ""}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="text-xs text-inkMuted">
                    {entry.status === "CONFIRMED" ? "Horário" : "Quer o horário"}
                  </p>
                  <p className="text-sm font-semibold text-ink">
                    {horario ?? "Fila antiga (sem horário)"}
                  </p>
                </div>

                {(entry.status === "WAITING" || entry.status === "NOTIFIED") && (
                  <button
                    type="button"
                    onClick={() => remover(entry.id)}
                    className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium text-danger transition-colors hover:bg-dangerSoft"
                  >
                    Remover
                  </button>
                )}

                <StatusBadge status={entry.status} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}