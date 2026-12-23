import { useEffect, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Target,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { euros } from "@/lib/faturacao";
import { useIdioma, useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";
import { ObjetivoFaturacao, type ResumoAno } from "@/components/gestao/Objetivo";

/** Períodos rápidos, ou um mês específico no formato AAAA-MM. */
export type PeriodoInsights = "mes" | "mesPassado" | "trimestre" | "ano" | `${number}-${number}`;

type Resumo = {
  faturado?: number;
  realizadas?: number;
  faltas?: number;
  canceladas?: number;
  minutos?: number;
  perdido_faltas?: number;
  utentes?: number;
  sem_valor?: number;
};
type Dados = {
  atual: Resumo;
  antes: Resumo;
  novos_utentes: number;
  agendado_futuro: number;
  por_mes: { mes: string; valor: number; consultas: number }[];
  por_servico: { nome: string; consultas: number; valor: number | null }[];
  por_tipo: Record<string, { consultas: number; valor: number }>;
  por_dia_semana: { dia: number; consultas: number; valor: number }[];
};

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function intervaloInsights(p: PeriodoInsights) {
  const h = new Date();
  const a = h.getFullYear();
  const m = h.getMonth();
  if (p === "mes") return { de: iso(new Date(a, m, 1)), ate: iso(new Date(a, m + 1, 0)) };
  if (p === "mesPassado") return { de: iso(new Date(a, m - 1, 1)), ate: iso(new Date(a, m, 0)) };
  if (p === "trimestre") return { de: iso(new Date(a, m - 2, 1)), ate: iso(new Date(a, m + 1, 0)) };
  const mm = /^(\d{4})-(\d{2})$/.exec(p);
  if (mm) {
    const [ano, mes] = [Number(mm[1]), Number(mm[2]) - 1];
    return { de: iso(new Date(ano, mes, 1)), ate: iso(new Date(ano, mes + 1, 0)) };
  }
  return { de: `${a}-01-01`, ate: `${a}-12-31` };
}

const n = (v: number | undefined) => Number(v ?? 0);
const CORES = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

// Insights financeiros (médico individual): a partir das consultas realizadas e dos preços.
export function Insights({
  periodo,
  onIrServicos,
}: {
  periodo: PeriodoInsights;
  /** Abre o separador «Serviços e preços» (onde se definem os preços das consultas). */
  onIrServicos?: () => void;
}) {
  const ti = useT().insights;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [d, setD] = useState<Dados | null>(null);
  const [ano, setAno] = useState<ResumoAno | null>(null);
  // O objetivo de faturação é opcional: cada médico liga-o se quiser (guardado neste browser).
  const chaveObjetivo = `vivara.objetivo.ativo.${atual?.espaco_id ?? ""}`;
  const [objetivo, setObjetivo] = useState(false);
  useEffect(() => {
    try {
      setObjetivo(window.localStorage.getItem(chaveObjetivo) === "1");
    } catch {
      setObjetivo(false);
    }
  }, [chaveObjetivo]);
  function mudarObjetivo(v: boolean) {
    setObjetivo(v);
    try {
      window.localStorage.setItem(chaveObjetivo, v ? "1" : "0");
    } catch {
      // sem armazenamento local: vale só nesta visita
    }
  }

  // Últimos 12 meses (mês atual incluído): gráfico mensal e objetivo, seja qual for o período.
  useEffect(() => {
    if (!atual) return;
    const h = new Date();
    void supabase
      .rpc("insights_financeiros", {
        p_espaco: atual.espaco_id,
        p_de: iso(new Date(h.getFullYear(), h.getMonth() - 11, 1)),
        p_ate: iso(new Date(h.getFullYear(), h.getMonth() + 1, 0)),
      })
      .then(({ data }) => setAno((data as unknown as ResumoAno) ?? null));
  }, [atual]);

  useEffect(() => {
    if (!atual) return;
    const { de, ate } = intervaloInsights(periodo);
    setD(null);
    void supabase
      .rpc("insights_financeiros", { p_espaco: atual.espaco_id, p_de: de, p_ate: ate })
      .then(({ data }) => setD((data as unknown as Dados) ?? null));
  }, [atual, periodo]);

  if (!d)
    return (
      <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
    );

  const a = d.atual;
  const b = d.antes;
  const realizadas = n(a.realizadas);
  const marcadas = realizadas + n(a.faltas);
  const ticket = realizadas ? n(a.faturado) / realizadas : 0;
  const horas = n(a.minutos) / 60;
  const porHora = horas ? n(a.faturado) / horas : 0;
  const variacao = (x: number, y: number) => {
    if (!y) return null;
    return Math.round(((x - y) / y) * 100);
  };
  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const mesRotulo = (m: string) => {
    const [ano, mes] = m.split("-").map(Number);
    return new Date(ano, mes - 1, 1).toLocaleDateString(local, { month: "short" });
  };
  const maxDia = Math.max(1, ...d.por_dia_semana.map((x) => x.consultas));
  // Últimos 12 meses seguidos (meses sem consultas a 0); a média conta os meses já fechados,
  // a partir do primeiro com faturação.
  const hojeM = new Date();
  const chaveMes = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  const serie12 = ano
    ? Array.from({ length: 12 }, (_, i) => {
        const dt = new Date(hojeM.getFullYear(), hojeM.getMonth() - 11 + i, 1);
        const m = ano.por_mes.find((x) => x.mes === chaveMes(dt));
        return {
          mes: chaveMes(dt),
          rotulo: mesRotulo(chaveMes(dt)),
          valor: n(m?.valor),
          consultas: m?.consultas ?? 0,
          atual: i === 11,
        };
      })
    : null;
  const primeiro = serie12 ? serie12.findIndex((x) => x.valor > 0) : -1;
  const fechados = serie12 && primeiro >= 0 ? serie12.slice(primeiro, 11) : [];
  const media = fechados.length ? fechados.reduce((t, x) => t + x.valor, 0) / fechados.length : 0;

  if (realizadas === 0 && n(a.faltas) === 0 && !d.agendado_futuro)
    return (
      <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-10 text-center text-sm text-muted-foreground">
        {ti.semDados}
      </p>
    );

  return (
    <div className="space-y-4">
      {n(a.sem_valor) > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-border bg-surface-raised px-4 py-3 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {ti.semValor(n(a.sem_valor))}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Cartao
          rotulo={ti.faturado}
          valor={euros(n(a.faturado))}
          variacao={variacao(n(a.faturado), n(b.faturado))}
          ti={ti}
        />
        <Cartao
          rotulo={ti.consultas}
          valor={String(realizadas)}
          sub={ti.horas(horas.toLocaleString(local, { maximumFractionDigits: 1 }))}
          variacao={variacao(realizadas, n(b.realizadas))}
          ti={ti}
        />
        <Cartao
          rotulo={ti.ticket}
          valor={euros(ticket)}
          sub={`${ti.porHora}: ${euros(porHora)}`}
          ti={ti}
        />
        <Cartao
          rotulo={ti.utentes}
          valor={String(n(a.utentes))}
          sub={ti.novos(d.novos_utentes)}
          variacao={variacao(n(a.utentes), n(b.utentes))}
          ti={ti}
        />
        <Cartao
          rotulo={ti.faltas}
          valor={String(n(a.faltas))}
          sub={
            marcadas
              ? `${ti.taxaFaltas(Math.round((n(a.faltas) / marcadas) * 100))}${n(a.perdido_faltas) ? ` · ${ti.perdido(euros(n(a.perdido_faltas)))}` : ""}`
              : undefined
          }
          alerta={n(a.faltas) > 0}
          ti={ti}
        />
        <Cartao rotulo={ti.agendado} valor={euros(n(d.agendado_futuro))} ti={ti} />
      </div>

      {serie12 && serie12.some((x) => x.valor > 0) && (
        <section className="rounded-2xl border border-border bg-surface-raised p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {ti.porMesAno}
            </h2>
            {media > 0 && (
              <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="inline-block h-0 w-4 border-t-2 border-dashed border-chart-5" />
                {ti.mediaMensal(euros(media))}
              </span>
            )}
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={serie12} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="faturadoArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" vertical={false} />
                <XAxis
                  dataKey="rotulo"
                  stroke="var(--muted-foreground)"
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border)" }}
                />
                <YAxis
                  stroke="var(--muted-foreground)"
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={64}
                  tickFormatter={(v: number) => euros(v)}
                />
                <Tooltip
                  formatter={(v: number, _n, item) => [
                    `${euros(v)} · ${ti.consultasN((item?.payload as { consultas: number })?.consultas ?? 0)}`,
                    ti.faturado,
                  ]}
                  labelFormatter={(_l, p) =>
                    (p?.[0]?.payload as { atual?: boolean })?.atual
                      ? `${p?.[0]?.payload?.rotulo} (${ti.emCurso})`
                      : String(p?.[0]?.payload?.rotulo ?? "")
                  }
                />
                {media > 0 && (
                  <ReferenceLine
                    y={media}
                    stroke="var(--chart-5)"
                    strokeDasharray="5 4"
                    strokeWidth={1.5}
                  />
                )}
                <Area
                  type="linear"
                  dataKey="valor"
                  stroke="var(--chart-1)"
                  strokeWidth={2.5}
                  fill="url(#faturadoArea)"
                  isAnimationActive={false}
                  dot={{
                    r: 3,
                    fill: "var(--surface-raised)",
                    stroke: "var(--chart-1)",
                    strokeWidth: 2,
                  }}
                  activeDot={{ r: 5, fill: "var(--chart-1)" }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-border bg-surface-raised p-5">
          <h2 className="mb-3 text-[11px] uppercase tracking-wider text-muted-foreground">
            {ti.porServico}
          </h2>
          <ul className="space-y-2 text-sm">
            {d.por_servico.map((x, i) => (
              <li key={x.nome} className="flex items-start justify-between gap-3">
                <span className="flex min-w-0 items-start gap-2">
                  <span
                    className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                    style={{ background: CORES[i % CORES.length] }}
                  />
                  <span className="min-w-0">
                    <span className="block text-foreground">
                      {x.nome === "—" ? ti.semServico : x.nome}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {ti.consultasN(x.consultas)}
                    </span>
                  </span>
                </span>
                <span className="tabular shrink-0 text-foreground">{euros(n(x.valor ?? 0))}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border border-border bg-surface-raised p-5">
          <h2 className="mb-3 text-[11px] uppercase tracking-wider text-muted-foreground">
            {ti.porTipo}
          </h2>
          <ul className="space-y-2 text-sm">
            {(["presencial", "video"] as const).map((k) => (
              <li key={k} className="flex justify-between gap-3">
                <span className="flex items-center gap-2 text-foreground">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: k === "video" ? "var(--chart-2)" : "var(--chart-1)" }}
                  />
                  {ti[k]}{" "}
                  <span className="text-[11px] text-muted-foreground">
                    · {ti.consultasN(d.por_tipo[k]?.consultas ?? 0)}
                  </span>
                </span>
                <span className="tabular text-foreground">{euros(n(d.por_tipo[k]?.valor))}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border border-border bg-surface-raised p-5">
          <h2 className="mb-3 text-[11px] uppercase tracking-wider text-muted-foreground">
            {ti.porDia}
          </h2>
          <ul className="space-y-1.5 text-sm">
            {d.por_dia_semana.map((x) => (
              <li key={x.dia} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2">
                <span className="text-foreground">{ti.dias[x.dia]}</span>
                <span className="h-2 rounded-full bg-accent">
                  <span
                    className="block h-2 rounded-full bg-chart-1"
                    style={{ width: `${(x.consultas / maxDia) * 100}%` }}
                  />
                </span>
                <span className="tabular text-[11px] text-muted-foreground">{x.consultas}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {ano &&
        (objetivo ? (
          <ObjetivoFaturacao
            ano={ano}
            onEsconder={() => mudarObjetivo(false)}
            onIrServicos={onIrServicos}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-border bg-surface-raised px-5 py-4">
            <div className="flex items-start gap-2">
              <Target className="mt-0.5 h-4 w-4 text-muted-foreground" />
              <div>
                <div className="text-sm font-medium text-foreground">{ti.objetivo.titulo}</div>
                <p className="mt-0.5 max-w-xl text-xs text-muted-foreground">
                  {ti.objetivo.convite}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => mudarObjetivo(true)}
              className="rounded-full border border-border px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent"
            >
              {ti.objetivo.ativar}
            </button>
          </div>
        ))}
    </div>
  );
}

function Cartao({
  rotulo,
  valor,
  sub,
  variacao,
  alerta,
  ti,
}: {
  rotulo: string;
  valor: string;
  sub?: string;
  variacao?: number | null;
  alerta?: boolean;
  ti: ReturnType<typeof useT>["insights"];
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface-raised px-5 py-4">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{rotulo}</div>
      <div className={`tabular mt-1 text-2xl ${alerta ? "text-state-alert" : "text-foreground"}`}>
        {valor}
      </div>
      {sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
      {variacao !== undefined && (
        <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
          {variacao === null ? (
            ti.semComparacao
          ) : (
            <>
              {variacao >= 0 ? (
                <ArrowUpRight className="h-3 w-3 text-state-ok" />
              ) : (
                <ArrowDownRight className="h-3 w-3 text-state-alert" />
              )}
              {ti.vsAnterior(`${variacao > 0 ? "+" : ""}${variacao}%`)}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Escolha de um mês específico, em grelha (ano e 12 meses).
export function EscolherMes({
  valor,
  onEscolher,
}: {
  valor: PeriodoInsights;
  onEscolher: (p: PeriodoInsights) => void;
}) {
  const ti = useT().insights;
  const hoje = new Date();
  const escolhido = /^\d{4}-\d{2}$/.test(valor) ? valor : null;
  const [aberto, setAberto] = useState(false);
  const [ano, setAno] = useState(escolhido ? Number(escolhido.slice(0, 4)) : hoje.getFullYear());
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);
  const rotulo = escolhido
    ? `${ti.meses[Number(escolhido.slice(5, 7)) - 1]} ${escolhido.slice(0, 4)}`
    : ti.escolherMes;
  return (
    <div ref={caixa} className="relative">
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto((x) => !x)}
        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs ${escolhido ? "border-foreground bg-foreground text-background" : "border-border text-foreground hover:bg-accent"}`}
      >
        {rotulo}
        <ChevronDown className="h-3 w-3" />
      </button>
      {aberto && (
        <div className="absolute left-0 z-20 mt-1 w-60 rounded-xl border border-border bg-background p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="−1"
              onClick={() => setAno((a) => a - 1)}
              className="rounded-full p-1 hover:bg-accent"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="tabular text-sm font-medium text-foreground">{ano}</span>
            <button
              type="button"
              aria-label="+1"
              disabled={ano >= hoje.getFullYear()}
              onClick={() => setAno((a) => a + 1)}
              className="rounded-full p-1 hover:bg-accent disabled:opacity-30"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {ti.meses.map((nome, i) => {
              const chave = `${ano}-${String(i + 1).padStart(2, "0")}` as PeriodoInsights;
              const futuro = new Date(ano, i, 1) > hoje;
              return (
                <button
                  key={chave}
                  type="button"
                  disabled={futuro}
                  onClick={() => {
                    onEscolher(chave);
                    setAberto(false);
                  }}
                  className={`rounded-lg px-2 py-1.5 text-xs ${chave === escolhido ? "bg-foreground text-background" : "text-foreground hover:bg-accent"} disabled:opacity-30`}
                >
                  {nome}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
