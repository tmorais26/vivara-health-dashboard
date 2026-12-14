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
  onIrServicos,
}: {
  ano: ResumoAno;
  onEsconder?: () => void;
  onIrServicos?: () => void;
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
  const [aEditarPreco, setAEditarPreco] = useState(false);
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
  const diasMes = horario && horario.dias ? horario.dias * SEMANAS_MES : 21;
  const porDia = necessarias / diasMes;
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

  const metas = [5000, 7500, 10000, 15000];
  const horarioChega = ocupacao !== null && ocupacao <= 1;
  const redondo = (v: number) => euros(Math.round(v)).replace(",00", "");
  const ideias: string[] = [
    to.iPreco(redondo(precoUsado * 1.1), necessarias - com10),
    to.iDia(redondo(umaPorDia)),
    ...(base.faltasMes > 0 && recuperavel >= 1 ? [to.iFaltas(redondo(recuperavel))] : []),
    ...sugestoes,
  ].slice(0, 5);

  return (
    <section className="rounded-2xl border border-border bg-surface-raised p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-medium text-foreground">
          <Target className="h-4 w-4 text-chart-1" />
          {to.titulo}
        </h2>
        {onEsconder && (
          <button
            type="button"
            onClick={onEsconder}
            className="text-[11px] text-muted-foreground underline hover:text-foreground"
          >
            {to.esconder}
          </button>
        )}
      </div>

      {/* 1. A meta */}
      <div className="mt-4">
        <div className="text-sm text-foreground">{to.pergunta}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {metas.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={meta === v}
              onClick={() => mudarMeta(v)}
              className={`tabular rounded-full px-3.5 py-1.5 text-sm ${meta === v ? "bg-chart-1 text-white" : "border border-border text-foreground hover:bg-accent"}`}
            >
              {euros(v).replace(",00", "")}
            </button>
          ))}
          <label className="flex items-center gap-1 text-xs text-muted-foreground">
            {to.outroValor}
            <input
              type="number"
              min={500}
              step={500}
              value={metas.includes(meta) ? "" : meta}
              placeholder="—"
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v > 0) mudarMeta(v);
              }}
              className="tabular w-24 rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground"
            />
            €
          </label>
        </div>
        <p className="mt-2 flex items-start gap-1.5 text-[11px] text-muted-foreground">
          <Info className="mt-0.5 h-3 w-3 shrink-0" />
          {to.notaBruto}
        </p>
      </div>

      {/* 2. A resposta */}
      <div className="mt-4 rounded-xl bg-chart-1/10 p-4">
        <p className="text-base text-foreground">
          {to.resposta1(euros(meta).replace(",00", ""))}{" "}
          <strong className="tabular text-chart-1">{to.resposta2(fmt(porDia, 0))}</strong>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {to.respostaSub(necessarias, euros(precoUsado).replace(",00", ""))}{" "}
          {preco === null ? to.valorMedioReal : to.valorSimulado}{" "}
          {aEditarPreco ? (
            <span className="inline-flex items-center gap-1">
              <input
                type="number"
                min={1}
                autoFocus
                value={precoUsado}
                onChange={(e) => setPreco(Math.max(1, Number(e.target.value) || 1))}
                className="tabular w-16 rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground"
              />
              €
              <button type="button" className="underline" onClick={() => setAEditarPreco(false)}>
                {to.ok}
              </button>
            </span>
          ) : (
            <button type="button" className="underline" onClick={() => setAEditarPreco(true)}>
              {to.simularPreco}
            </button>
          )}
          {preco !== null && !aEditarPreco && (
            <>
              {" · "}
              <button type="button" className="underline" onClick={() => setPreco(null)}>
                {to.repor}
              </button>
            </>
          )}
        </p>
      </div>

      {/* 3. Onde está e se o horário chega */}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-background p-4">
          <div className="text-xs text-muted-foreground">{to.agora}</div>
          <div className="mt-1 text-sm text-foreground">
            {to.agoraTxt(fmt(base.consultasMes), redondo(base.faturadoMes))}
          </div>
          <div className="mt-3 flex justify-between text-[11px] text-muted-foreground">
            <span>{to.esteMes}</span>
            <span className="tabular">
              {euros(base.esteMes)} · {Math.round(progresso * 100)}%
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-accent">
            <div className="h-2 rounded-full bg-chart-1" style={{ width: `${progresso * 100}%` }} />
          </div>
        </div>
        <div className="rounded-xl border border-border bg-background p-4">
          <div className="text-xs text-muted-foreground">{to.horario}</div>
          {ocupacao === null ? (
            <p className="mt-1 text-sm text-muted-foreground">{to.semHorario}</p>
          ) : horarioChega ? (
            <p className="mt-1 text-sm text-foreground">
              <span className="text-state-ok">✓ </span>
              {to.chega(Math.round(ocupacao * 100))}
            </p>
          ) : (
            <p className="mt-1 text-sm text-foreground">
              <span className="text-state-alert">! </span>
              {to.naoChega(fmt(horasExtraSemana, 0), euros(precoMinimo ?? 0).replace(",00", ""))}
            </p>
          )}
        </div>
      </div>

      {/* 4. Ideias */}
      <div className="mt-4">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lightbulb className="h-3.5 w-3.5 text-chart-5" />
          {to.ideias}
        </div>
        <ul className="mt-2 space-y-1.5">
          {ideias.map((t) => (
            <li key={t} className="flex gap-2 text-sm text-foreground">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-chart-5" />
              <span>{t}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[11px] text-muted-foreground">
          {to.leituraNota}
          {onIrServicos && (
            <>
              {" "}
              <button type="button" className="underline" onClick={onIrServicos}>
                {to.irServicos}
              </button>
            </>
          )}
        </p>
      </div>
    </section>
  );
}
