"use client";

import { useState } from "react";
import type { Configuracoes, DiaConfig } from "@/lib/settings";

const FUSOS: { value: string; label: string }[] = [
  { value: "America/Sao_Paulo", label: "Brasília (UTC-3)" },
  { value: "America/Bahia", label: "Bahia (UTC-3)" },
  { value: "America/Fortaleza", label: "Fortaleza (UTC-3)" },
  { value: "America/Recife", label: "Recife (UTC-3)" },
  { value: "America/Belem", label: "Belém (UTC-3)" },
  { value: "America/Cuiaba", label: "Cuiabá (UTC-4)" },
  { value: "America/Campo_Grande", label: "Campo Grande (UTC-4)" },
  { value: "America/Manaus", label: "Manaus (UTC-4)" },
  { value: "America/Porto_Velho", label: "Porto Velho (UTC-4)" },
  { value: "America/Boa_Vista", label: "Boa Vista (UTC-4)" },
  { value: "America/Rio_Branco", label: "Rio Branco (UTC-5)" },
  { value: "America/Noronha", label: "Fernando de Noronha (UTC-2)" },
];

const NOMES_DIAS = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];
const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0]; // semana começando na segunda

const campo =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0E7490] focus:outline-none focus:ring-1 focus:ring-[#0E7490] disabled:bg-slate-100 disabled:text-slate-400";
const cartao = "mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm";

export default function FormConfiguracoes({ inicial }: { inicial: Configuracoes }) {
  const [timezone, setTimezone] = useState(inicial.timezone);
  const [duracao, setDuracao] = useState(String(inicial.defaultDurationMins));
  const [maxAvisos, setMaxAvisos] = useState(String(inicial.maxWaitRequestsPerPhone));
  const [maxAgend, setMaxAgend] = useState(String(inicial.maxAppointmentsPerPhone));
  const [janela, setJanela] = useState(String(inicial.bookingWindowDays));
  const [dias, setDias] = useState<DiaConfig[]>(inicial.hours);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  const fusos = FUSOS.some((f) => f.value === inicial.timezone)
    ? FUSOS
    : [...FUSOS, { value: inicial.timezone, label: inicial.timezone }];

  function atualizarDia(weekday: number, patch: Partial<DiaConfig>) {
    setDias((atual) => atual.map((d) => (d.weekday === weekday ? { ...d, ...patch } : d)));
  }

  async function salvar() {
    setSalvando(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timezone,
          defaultDurationMins: duracao.trim() === "" ? NaN : Number(duracao),
          maxWaitRequestsPerPhone: maxAvisos.trim() === "" ? NaN : Number(maxAvisos),
          maxAppointmentsPerPhone: maxAgend.trim() === "" ? NaN : Number(maxAgend),
          bookingWindowDays: janela.trim() === "" ? NaN : Number(janela),
          hours: dias,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ tipo: "erro", texto: data.error ?? "Não foi possível salvar." });
      } else {
        setMsg({ tipo: "ok", texto: "Configurações salvas! O WhatsApp já usa os novos valores." });
      }
    } catch {
      setMsg({ tipo: "erro", texto: "Falha de conexão. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div>
      <section className={cartao}>
        <h2 className="text-lg font-semibold text-slate-900">Funcionamento</h2>
        <p className="mb-4 mt-1 text-sm text-slate-600">
          Marque os dias em que o estabelecimento abre e defina o horário. Dias
          desmarcados não aparecem para o cliente agendar.
        </p>

        <div className="space-y-3">
          {ORDEM_DIAS.map((w) => {
            const dia = dias.find((d) => d.weekday === w)!;
            return (
              <div
                key={w}
                className="flex flex-wrap items-center gap-3 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0"
              >
                <label className="flex w-44 items-center gap-2 text-sm font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={dia.open}
                    onChange={(e) => atualizarDia(w, { open: e.target.checked })}
                    className="h-4 w-4 accent-[#0E7490]"
                  />
                  {NOMES_DIAS[w]}
                </label>
                <input
                  type="time"
                  aria-label={`Abertura de ${NOMES_DIAS[w]}`}
                  value={dia.opensAt}
                  disabled={!dia.open}
                  onChange={(e) => atualizarDia(w, { opensAt: e.target.value })}
                  className={`${campo} w-32`}
                />
                <span className="text-sm text-slate-500">até</span>
                <input
                  type="time"
                  aria-label={`Fechamento de ${NOMES_DIAS[w]}`}
                  value={dia.closesAt}
                  disabled={!dia.open}
                  onChange={(e) => atualizarDia(w, { closesAt: e.target.value })}
                  className={`${campo} w-32`}
                />
                {!dia.open && <span className="text-sm text-slate-500">Fechado</span>}
              </div>
            );
          })}
        </div>
      </section>

      <section className={cartao}>
        <h2 className="text-lg font-semibold text-slate-900">Agendamento</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="duracao" className="mb-1 block text-sm font-medium text-slate-800">
              Duração do atendimento (minutos)
            </label>
            <input
              id="duracao"
              type="number"
              min={5}
              max={480}
              value={duracao}
              onChange={(e) => setDuracao(e.target.value)}
              className={campo}
            />
            <p className="mt-1 text-xs text-slate-500">Vale para os novos agendamentos.</p>
          </div>

          <div>
            <label htmlFor="janela" className="mb-1 block text-sm font-medium text-slate-800">
              Quantos dias à frente a agenda aceita
            </label>
            <input
              id="janela"
              type="number"
              min={1}
              max={60}
              value={janela}
              onChange={(e) => setJanela(e.target.value)}
              className={campo}
            />
            <p className="mt-1 text-xs text-slate-500">
              A lista do WhatsApp mostra no máximo 10 dias.
            </p>
          </div>

          <div>
            <label htmlFor="maxAgend" className="mb-1 block text-sm font-medium text-slate-800">
              Máximo de horários marcados por cliente
            </label>
            <input
              id="maxAgend"
              type="number"
              min={1}
              max={20}
              value={maxAgend}
              onChange={(e) => setMaxAgend(e.target.value)}
              className={campo}
            />
          </div>

          <div>
            <label htmlFor="maxAvisos" className="mb-1 block text-sm font-medium text-slate-800">
              Máximo de pedidos de aviso por cliente
            </label>
            <input
              id="maxAvisos"
              type="number"
              min={1}
              max={20}
              value={maxAvisos}
              onChange={(e) => setMaxAvisos(e.target.value)}
              className={campo}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="fuso" className="mb-1 block text-sm font-medium text-slate-800">
              Fuso horário
            </label>
            <select
              id="fuso"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className={campo}
            >
              {fusos.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              Os horários de funcionamento acima valem neste fuso.
            </p>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={salvar}
          disabled={salvando}
          className="rounded-lg bg-[#0E7490] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0B5F75] disabled:opacity-60"
        >
          {salvando ? "Salvando..." : "Salvar configurações"}
        </button>
        {msg && (
          <p
            role="status"
            className={`text-sm font-medium ${msg.tipo === "ok" ? "text-emerald-700" : "text-red-700"}`}
          >
            {msg.texto}
          </p>
        )}
      </div>
    </div>
  );
}