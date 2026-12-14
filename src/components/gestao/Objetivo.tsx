import { useEffect, useMemo, useState } from "react";
import { Info, Lightbulb, Target } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { euros } from "@/lib/faturacao";
import { useIdioma, useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";

export type ResumoAno = {
  atual: {
    faturado?: number;
    realizadas?: number;
    faltas?: number;
    minutos?: number;
    sem_valor?: number;
  };
  por_mes: { mes: string; valor: number; consultas: number }[];
  por_tipo: Record<string, { consultas: number; valor: number }>;
  por_dia_semana: { dia: number; consultas: number; valor: number }[];
};

const SEMANAS_MES = 52 / 12;
const n = (v: number | undefined | null) => Number(v ?? 0);
const mesAtual = () => {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}`;
};
const lerMinutos = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};

function chaveMeta(espaco: string) {
  return `vivara.objetivo.${espaco}`;
}

// Objetivo de faturação: quantas consultas faltam para chegar à meta mensal, se o horário chega,
// e o que mais mexe no resultado. Tudo calculado no browser a partir dos dados do próprio espaço.
export function ObjetivoFaturacao({
  ano,
  onEsconder,
}: {
  ano: ResumoAno;
  onEsconder?: () => void;
}) {
  const ti = useT().insights;
  const to = ti.objetivo;
  const idioma = useIdioma();
  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const { atual } = useSessao();
  const espaco = atual?.espaco_id ?? "";

  const [horario, setHorario] = useState<{ minSemana: number; dias: number } | null>(null);
  useEffect(() => {
    if (!espaco) return;
    void supabase
      .from("horarios")
      .select("dia_semana, inicio, fim")
      .eq("espaco_id", espaco)
      .then(({ data }) => {
        const linhas = data ?? [];
        setHorario({
          minSemana: linhas.reduce(
            (t, h) => t + Math.max(0, lerMinutos(h.fim) - lerMinutos(h.inicio)),
            0,
          ),
          dias: new Set(linhas.map((h) => h.dia_semana)).size,
        });
      });
  }, [espaco]);

  // Ritmo atual: média dos últimos 3 meses fechados com consultas (ou o que houver).
  const base = useMemo(() => {
    const atualMes = mesAtual();
    const fechados = ano.por_mes.filter((m) => m.mes < atualMes && m.consultas > 0);
    const amostra = (fechados.length ? fechados : ano.por_mes).slice(-3);
    const meses = Math.max(1, amostra.length);
    const consultasMes = amostra.reduce((t, m) => t + m.consultas, 0) / meses;
    const faturadoMes = amostra.reduce((t, m) => t + n(m.valor), 0) / meses;
    const realizadas = n(ano.atual.realizadas);
    const ticket = realizadas ? n(ano.atual.faturado) / realizadas : 0;
    const duracao = realizadas && n(ano.atual.minutos) ? n(ano.atual.minutos) / realizadas : 45;
    const mesesAno = Math.max(1, ano.por_mes.length);
    const faltasMes = n(ano.atual.faltas) / mesesAno;
    const marcadas = realizadas + n(ano.atual.faltas);
    const taxaFaltas = marcadas ? n(ano.atual.faltas) / marcadas : 0;
    const este = ano.por_mes.find((m) => m.mes === atualMes);
    return {
      consultasMes,
      faturadoMes,
      ticket,
      duracao,
      faltasMes,
      taxaFaltas,
      esteMes: n(este?.valor),
      meses: amostra.length,
    };
  }, [ano]);

  const [meta, setMeta] = useState(10000);
  const [preco, setPreco] = useState<number | null>(null);
  useEffect(() => {
    if (!espaco) return;
    try {
      const v = Number(window.localStorage.getItem(chaveMeta(espaco)));
      if (v > 0) setMeta(v);
    } catch {
      // sem armazenamento local: fica o valor por omissão
    }
  }, [espaco]);
  function mudarMeta(v: number) {
    setMeta(v);
    try {
      window.localStorage.setItem(chaveMeta(espaco), String(v));
    } catch {
      // ignora
    }
  }

  const precoUsado = preco ?? Math.round(base.ticket);
  if (!precoUsado) return null;

  const necessarias = Math.ceil(meta / precoUsado);
  const porSemana = necessarias / SEMANAS_MES;
  const diasMes = horario && horario.dias ? horario.dias * SEMANAS_MES : 21;
  const porDia = necessarias / diasMes;
  const faltam = Math.max(0, necessarias - base.consultasMes);
  const progresso = Math.min(1, base.esteMes / meta);
  const capacidade =
    horario && horario.minSemana
      ? Math.floor((horario.minSemana * SEMANAS_MES) / base.duracao)
      : null;
  const ocupacao = capacidade ? necessarias / capacidade : null;
  const precoMinimo = capacidade ? Math.ceil(meta / capacidade) : null;
  const horasExtraSemana =
    capacidade && necessarias > capacidade
      ? ((necessarias - capacidade) * base.duracao) / 60 / SEMANAS_MES
      : 0;
  const com10 = Math.ceil(meta / (precoUsado * 1.1));
  const recuperavel = base.faltasMes * precoUsado * 0.5;
  const umaPorDia = diasMes * precoUsado;
  const fmt = (v: number, casas = 0) => v.toLocaleString(local, { maximumFractionDigits: casas });

  // Leitura automática: regras simples sobre os dados do espaço.
  const sugestoes: string[] = [];
  if (base.taxaFaltas >= 0.08)
    sugestoes.push(to.sFaltas(Math.round(base.taxaFaltas * 100), euros(recuperavel)));
  if (ocupacao !== null && ocupacao > 1)
    sugestoes.push(to.sSemCapacidade(euros(precoMinimo ?? 0), fmt(horasExtraSemana, 1)));
  else if (ocupacao !== null && ocupacao < 0.7)
    sugestoes.push(to.sFolga(Math.round(ocupacao * 100)));
  if (horario && horario.dias) {
    const dias = ano.por_dia_semana.filter((d) => d.consultas > 0);
    if (dias.length >= 2) {
      const fraco = dias.reduce((a, b) => (b.consultas < a.consultas ? b : a));
      const forte = dias.reduce((a, b) => (b.consultas > a.consultas ? b : a));
      if (forte.consultas >= fraco.consultas * 2)
        sugestoes.push(to.sDiaFraco(ti.dias[fraco.dia], ti.dias[forte.dia]));
    }
  }
  const video = ano.por_tipo.video?.consultas ?? 0;
  const totalTipo = video + (ano.por_tipo.presencial?.consultas ?? 0);
  if (totalTipo >= 10 && video / totalTipo < 0.1) sugestoes.push(to.sVideo);
  if (n(ano.atual.sem_valor) > 0) sugestoes.push(to.sSemPreco(n(ano.atual.sem_valor)));
  if (preco === null && base.ticket && base.ticket < meta / 200) sugestoes.push(to.sPreco);

  return (
    <section className="rounded-2xl border border-border bg-surface-raised p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <Target className="h-3.5 w-3.5" />
            {to.titulo}
          </h2>
          <p className="mt-1 max-w-xl text-xs text-muted-foreground">{to.sub}</p>
          {onEsconder && (
            <button
              type="button"
              onClick={onEsconder}
              className="mt-1 text-[11px] text-muted-foreground underline hover:text-foreground"
            >
              {to.esconder}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="text-[11px] text-muted-foreground">
            {to.meta}
            <div className="mt-1 flex items-center gap-1">
              <input
                type="number"
                min={500}
                step={500}
                value={meta}
                onChange={(e) => mudarMeta(Math.max(0, Number(e.target.value) || 0))}
                className="tabular w-28 rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground"
              />
              <span>€</span>
            </div>
          </label>
          <label className="text-[11px] text-muted-foreground">
            {to.preco}
            <div className="mt-1 flex items-center gap-1">
              <input
                type="number"
                min={1}
                value={precoUsado}
                onChange={(e) => setPreco(Math.max(1, Number(e.target.value) || 1))}
                className="tabular w-20 rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground"
              />
              <span>€</span>
              {preco !== null && (
                <button
                  type="button"
                  onClick={() => setPreco(null)}
                  className="ml-1 text-[11px] underline"
                >
                  {to.repor}
                </button>
              )}
            </div>
          </label>
        </div>
      </div>
      <p className="mt-2 flex items-start gap-1.5 text-[11px] text-muted-foreground">
        <Info className="mt-0.5 h-3 w-3 shrink-0" />
        {to.notaBruto}
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-background p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
            {to.precisa}
          </div>
          <div className="tabular mt-1 text-3xl text-foreground">{necessarias}</div>
          <div className="text-[11px] text-muted-foreground">
            {to.consultasMes} · {to.porSemana(fmt(porSemana, 1))} · {to.porDia(fmt(porDia, 1))}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-background p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
            {to.ritmo}
          </div>
          <div className="tabular mt-1 text-3xl text-foreground">{fmt(base.consultasMes)}</div>
          <div className="text-[11px] text-muted-foreground">
            {to.ritmoSub(euros(base.faturadoMes), base.meses)}
          </div>
          <div className={`mt-1 text-xs ${faltam > 0 ? "text-state-alert" : "text-state-ok"}`}>
            {faltam > 0 ? to.faltam(Math.ceil(faltam), euros(faltam * precoUsado)) : to.acima}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-background p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
            {to.agenda}
          </div>
          {capacidade !== null && ocupacao !== null ? (
            <>
              <div
                className={`tabular mt-1 text-3xl ${ocupacao > 1 ? "text-state-alert" : "text-foreground"}`}
              >
                {Math.round(ocupacao * 100)}%
              </div>
              <div className="text-[11px] text-muted-foreground">
                {to.agendaSub(capacidade, fmt(base.duracao))}
              </div>
            </>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">{to.semHorario}</p>
          )}
        </div>
      </div>

      <div className="mt-4">
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span>{to.esteMes}</span>
          <span className="tabular">
            {euros(base.esteMes)} / {euros(meta)} · {Math.round(progresso * 100)}%
          </span>
        </div>
        <div className="mt-1 h-2 rounded-full bg-accent">
          <div
            className="h-2 rounded-full bg-foreground"
            style={{ width: `${progresso * 100}%` }}
          />
        </div>
      </div>

      <h3 className="mt-6 text-[11px] uppercase tracking-wider text-muted-foreground">
        {to.alavancas}
      </h3>
      <ul className="mt-2 grid gap-2 sm:grid-cols-3">
        <li className="rounded-xl border border-border bg-background p-3 text-xs text-foreground">
          <div className="font-medium">{to.aPreco}</div>
          <div className="mt-1 text-muted-foreground">
            {to.aPrecoTxt(euros(precoUsado * 1.1), com10, necessarias - com10)}
          </div>
        </li>
        <li className="rounded-xl border border-border bg-background p-3 text-xs text-foreground">
          <div className="font-medium">{to.aDia}</div>
          <div className="mt-1 text-muted-foreground">{to.aDiaTxt(euros(umaPorDia))}</div>
        </li>
        <li className="rounded-xl border border-border bg-background p-3 text-xs text-foreground">
          <div className="font-medium">{to.aFaltas}</div>
          <div className="mt-1 text-muted-foreground">
            {base.faltasMes > 0
              ? to.aFaltasTxt(fmt(base.faltasMes, 1), euros(recuperavel))
              : to.aFaltasZero}
          </div>
        </li>
      </ul>

      {sugestoes.length > 0 && (
        <>
          <h3 className="mt-6 flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <Lightbulb className="h-3.5 w-3.5" />
            {to.leitura}
          </h3>
          <ul className="mt-2 space-y-1.5">
            {sugestoes.map((s) => (
              <li
                key={s}
                className="rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground"
              >
                {s}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-muted-foreground">{to.leituraNota}</p>
        </>
      )}
    </section>
  );
}
