import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Info } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { euros } from "@/lib/faturacao";
import { useIdioma, useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";
import { ObjetivoFaturacao, type ResumoAno } from "@/components/gestao/Objetivo";

export type PeriodoInsights = "mes" | "mesPassado" | "trimestre" | "ano";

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
  return { de: `${a}-01-01`, ate: `${a}-12-31` };
}

const n = (v: number | undefined) => Number(v ?? 0);

// Insights financeiros (médico individual): a partir das consultas realizadas e dos preços.
export function Insights({ periodo }: { periodo: PeriodoInsights }) {
  const ti = useT().insights;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [d, setD] = useState<Dados | null>(null);
  const [ano, setAno] = useState<ResumoAno | null>(null);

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

      {ano && <ObjetivoFaturacao ano={ano} />}

      {ano && ano.por_mes.length > 1 && (
        <section className="rounded-2xl border border-border bg-surface-raised p-5">
          <h2 className="mb-3 text-[11px] uppercase tracking-wider text-muted-foreground">
            {ti.porMesAno}
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={ano.por_mes.map((x) => ({ ...x, rotulo: mesRotulo(x.mes) }))}
                margin={{ top: 4, right: 8, bottom: 0, left: 0 }}
              >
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
                  width={56}
                  tickFormatter={(v: number) => euros(v)}
                />
                <Tooltip formatter={(v: number) => euros(v)} cursor={{ fill: "var(--accent)" }} />
                <Bar
                  dataKey="valor"
                  fill="var(--foreground)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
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
            {d.por_servico.map((x) => (
              <li key={x.nome} className="flex justify-between gap-3">
                <span className="min-w-0 truncate text-foreground">
                  {x.nome === "—" ? ti.semServico : x.nome}{" "}
                  <span className="text-[11px] text-muted-foreground">
                    · {ti.consultasN(x.consultas)}
                  </span>
                </span>
                <span className="tabular text-foreground">{euros(n(x.valor ?? 0))}</span>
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
                <span className="text-foreground">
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
                    className="block h-2 rounded-full bg-foreground"
                    style={{ width: `${(x.consultas / maxDia) * 100}%` }}
                  />
                </span>
                <span className="tabular text-[11px] text-muted-foreground">{x.consultas}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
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
