// Vista de indicadores das análises: resumo no topo e um cartão por marcador
// (valor, posição na referência, evolução e diferença para a medição anterior).
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import type { Tables } from "@/integrations/supabase/types";
import { estadoReferencia, foraDoAlvo, formatarNumero, type EstadoRef } from "@/lib/marcadores";
import { soData } from "@/lib/dados";
import { useT } from "@/lib/i18n";

type ResultadoDb = Tables<"resultados">;
type AlvoDb = Tables<"alvos_marcador">;

export type SerieIndicador = {
  chave: string;
  nome: string;
  unidade: string | null;
  grupo: string;
  pontos: (ResultadoDb & { data: string })[];
  alvo: AlvoDb | null;
};

// Distância à zona de referência (0 = dentro). Normalizada pela amplitude, para comparar medições.
function distancia(v: number, min: number | null, max: number | null) {
  const amp =
    min !== null && max !== null ? Math.max(max - min, 1e-9) : Math.abs(min ?? max ?? 1) || 1;
  if (min !== null && v < min) return (min - v) / amp;
  if (max !== null && v > max) return (v - max) / amp;
  return 0;
}

export type Evolucao = "melhorou" | "piorou" | "estavel" | "subiu" | "desceu" | null;

// Compara a última medição com a anterior. Com referência: aproximou-se ou afastou-se da zona.
// Sem referência: só sobe/desce.
export function evolucaoDe(s: SerieIndicador): {
  tipo: Evolucao;
  delta: number | null;
  desde: string | null;
} {
  const num = s.pontos.filter((p) => p.valor !== null);
  if (num.length < 2) return { tipo: null, delta: null, desde: null };
  const a = num[num.length - 2];
  const b = num[num.length - 1];
  const va = a.valor as number;
  const vb = b.valor as number;
  const delta = vb - va;
  const min = s.alvo ? s.alvo.alvo_min : b.ref_min;
  const max = s.alvo ? s.alvo.alvo_max : b.ref_max;
  let tipo: Evolucao;
  if (min === null && max === null) tipo = delta > 0 ? "subiu" : delta < 0 ? "desceu" : "estavel";
  else {
    const da = distancia(va, min, max);
    const db = distancia(vb, min, max);
    tipo = db < da - 1e-9 ? "melhorou" : db > da + 1e-9 ? "piorou" : "estavel";
  }
  return { tipo, delta, desde: a.data };
}

export function estadoDe(s: SerieIndicador): EstadoRef {
  const u = s.pontos[s.pontos.length - 1];
  return estadoReferencia(u.valor, u.ref_min, u.ref_max);
}

// O que se mostra em destaque: o alvo definido pelo médico manda, se existir;
// senão, a referência do laboratório. A referência continua visível como informação.
export type EstadoVisivel = EstadoRef | "no_alvo" | "fora_alvo";

export function temAlvo(alvo: AlvoDb | null): alvo is AlvoDb {
  return !!alvo && (alvo.alvo_min !== null || alvo.alvo_max !== null);
}

export function estadoPonto(
  valor: number | null,
  refMin: number | null,
  refMax: number | null,
  alvo: AlvoDb | null,
): EstadoVisivel {
  if (valor !== null && temAlvo(alvo))
    return foraDoAlvo(valor, alvo.alvo_min, alvo.alvo_max) ? "fora_alvo" : "no_alvo";
  return estadoReferencia(valor, refMin, refMax);
}

export function estadoVisivel(s: SerieIndicador): EstadoVisivel {
  const u = s.pontos[s.pontos.length - 1];
  return estadoPonto(u.valor, u.ref_min, u.ref_max, s.alvo);
}

export const eFora = (e: EstadoVisivel) => e === "alto" || e === "baixo" || e === "fora_alvo";

const COR: Record<EstadoVisivel, { texto: string; fundo: string; traco: string }> = {
  no_alvo: { texto: "text-state-ok", fundo: "bg-state-ok-soft", traco: "var(--state-ok)" },
  fora_alvo: { texto: "text-foreground", fundo: "bg-state-warn-soft", traco: "var(--state-warn)" },
  alto: { texto: "text-state-alert", fundo: "bg-state-alert-soft", traco: "var(--state-alert)" },
  baixo: { texto: "text-state-alert", fundo: "bg-state-alert-soft", traco: "var(--state-alert)" },
  normal: { texto: "text-state-ok", fundo: "bg-state-ok-soft", traco: "var(--state-ok)" },
  sem_ref: { texto: "text-muted-foreground", fundo: "bg-muted", traco: "var(--muted-foreground)" },
};

export function EtiquetaEstado({ estado }: { estado: EstadoVisivel }) {
  const ta = useT().analises;
  const c = COR[estado];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${c.fundo} ${c.texto}`}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.traco }} />
      {ta.estados[estado]}
    </span>
  );
}

export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground ${className}`}
    >
      {children}
    </div>
  );
}

// ---------- Resumo ----------

export function ResumoIndicadores({
  series,
  nAnalises,
  primeira,
  ultima,
  idioma,
}: {
  idioma: "pt" | "en";
  series: SerieIndicador[];
  nAnalises: number;
  primeira: { data: string } | null;
  ultima: { data: string; laboratorio: string | null } | null;
}) {
  const ta = useT().analises;
  const fora = series.filter((s) => {
    const e = estadoDe(s);
    return e === "alto" || e === "baixo";
  });
  const evol = series.map(evolucaoDe);
  const melhoraram = evol.filter((e) => e.tipo === "melhorou").length;
  const pioraram = evol.filter((e) => e.tipo === "piorou").length;
  const meses = ultima
    ? Math.max(0, Math.round((Date.now() - new Date(ultima.data).getTime()) / (30.44 * 864e5)))
    : null;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile titulo={ta.kpiMarcadores}>
        <Numero valor={String(series.length)} />
        <p className="mt-1 text-xs text-muted-foreground">
          {ta.kpiMarcadoresSub(nAnalises, primeira ? soData(primeira.data, idioma) : "—")}
        </p>
      </Tile>
      <Tile titulo={ta.kpiFora} destaque={fora.length > 0 ? "alerta" : "ok"}>
        <Numero valor={String(fora.length)} sufixo={`/ ${series.length}`} />
        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
          {fora.length ? fora.map((s) => s.nome).join(", ") : ta.kpiForaNenhum}
        </p>
      </Tile>
      <Tile titulo={ta.kpiEvolucao}>
        <div className="flex items-end gap-5">
          <div>
            <div className="flex items-center gap-1">
              <ArrowUpRight className="h-4 w-4 text-state-ok" />
              <span className="text-[28px] font-medium leading-none tabular-nums text-foreground">
                {melhoraram}
              </span>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{ta.kpiMelhoraram}</div>
          </div>
          <div>
            <div className="flex items-center gap-1">
              <ArrowDownRight className="h-4 w-4 text-state-alert" />
              <span className="text-[28px] font-medium leading-none tabular-nums text-foreground">
                {pioraram}
              </span>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{ta.kpiPioraram}</div>
          </div>
        </div>
      </Tile>
      <Tile titulo={ta.kpiUltima}>
        <div className="text-[22px] font-medium leading-tight text-foreground">
          {ultima ? soData(ultima.data, idioma) : "—"}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {[ultima?.laboratorio, meses !== null ? ta.haMeses(meses) : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </Tile>
    </div>
  );
}

function Tile({
  titulo,
  children,
  destaque,
}: {
  titulo: string;
  children: ReactNode;
  destaque?: "alerta" | "ok";
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-surface-raised px-4 py-3.5">
      {destaque && (
        <span
          className={`absolute inset-y-0 left-0 w-[3px] ${destaque === "alerta" ? "bg-state-alert" : "bg-state-ok"}`}
        />
      )}
      <Eyebrow>{titulo}</Eyebrow>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function Numero({ valor, sufixo }: { valor: string; sufixo?: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-[28px] font-medium leading-none tabular-nums text-foreground">
        {valor}
      </span>
      {sufixo && <span className="text-sm text-muted-foreground">{sufixo}</span>}
    </div>
  );
}

// ---------- Cartão de marcador ----------

export function CartaoMarcador({
  serie,
  ativo,
  onAbrir,
  idioma,
}: {
  serie: SerieIndicador;
  ativo: boolean;
  onAbrir: () => void;
  idioma: "pt" | "en";
}) {
  const ta = useT().analises;
  const ultimo = serie.pontos[serie.pontos.length - 1];
  const estadoRef = estadoDe(serie);
  const estado = estadoVisivel(serie);
  const evol = evolucaoDe(serie);
  const comAlvo = temAlvo(serie.alvo);
  const foraRef = estadoRef === "alto" || estadoRef === "baixo";

  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-expanded={ativo}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-surface-raised p-4 text-left transition hover:-translate-y-px hover:shadow-[0_6px_24px_-12px_rgba(15,23,42,0.25)] ${
        ativo ? "border-foreground/40 ring-1 ring-foreground/20" : "border-border"
      }`}
    >
      {eFora(estado) && (
        <span
          className={`absolute inset-y-0 left-0 w-[3px] ${estado === "fora_alvo" ? "bg-state-warn" : "bg-state-alert"}`}
        />
      )}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Eyebrow>{serie.grupo}</Eyebrow>
          <div className="mt-1 truncate text-[15px] font-medium text-foreground">{serie.nome}</div>
        </div>
        <EtiquetaEstado estado={estado} />
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[30px] font-medium leading-none tracking-tight tabular-nums text-foreground">
            {ultimo.valor !== null ? formatarNumero(ultimo.valor) : ultimo.valor_texto}
          </span>
          <span className="text-xs text-muted-foreground">{serie.unidade}</span>
        </div>
        <MiniEvolucao serie={serie} />
      </div>

      <BarraReferencia
        valor={ultimo.valor}
        min={ultimo.ref_min}
        max={ultimo.ref_max}
        alvo={serie.alvo}
        estado={estado}
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2.5 text-[11.5px]">
        <Delta evol={evol} unidade={serie.unidade} idioma={idioma} />
        <span className="text-muted-foreground">
          {soData(ultimo.data, idioma)}
          {comAlvo && foraRef && <span className="ml-2">· {ta.estados[estadoRef]}</span>}
        </span>
      </div>
    </button>
  );
}

function Delta({
  evol,
  unidade,
  idioma,
}: {
  evol: ReturnType<typeof evolucaoDe>;
  unidade: string | null;
  idioma: "pt" | "en";
}) {
  const ta = useT().analises;
  if (evol.tipo === null || evol.delta === null || !evol.desde)
    return <span className="text-muted-foreground">{ta.primeiraMedicao}</span>;
  const sinal = evol.delta > 0 ? "+" : evol.delta < 0 ? "−" : "±";
  const Icone = evol.delta > 0 ? ArrowUpRight : evol.delta < 0 ? ArrowDownRight : ArrowRight;
  const cor =
    evol.tipo === "melhorou"
      ? "text-state-ok"
      : evol.tipo === "piorou"
        ? "text-state-alert"
        : "text-muted-foreground";
  return (
    <span className={`inline-flex items-center gap-1 tabular-nums ${cor}`}>
      <Icone className="h-3.5 w-3.5" />
      {sinal}
      {formatarNumero(Math.abs(evol.delta))} {unidade ?? ""}
      <span className="text-muted-foreground">
        {" "}
        {ta.desde(soData(evol.desde, idioma))}
        {evol.tipo === "melhorou" || evol.tipo === "piorou" ? ` · ${ta.evolucoes[evol.tipo]}` : ""}
      </span>
    </span>
  );
}

// Barra horizontal: zona de referência a verde e o valor atual como ponto.
export function BarraReferencia({
  valor,
  min,
  max,
  alvo,
  estado,
}: {
  valor: number | null;
  min: number | null;
  max: number | null;
  alvo: AlvoDb | null;
  estado: EstadoVisivel;
}) {
  const ta = useT().analises;
  // Com alvo, a zona verde é o alvo e a referência fica tracejada a cinzento.
  const comAlvo = temAlvo(alvo);
  const refMin = min;
  const refMax = max;
  if (comAlvo) {
    min = alvo.alvo_min;
    max = alvo.alvo_max;
  }
  if (valor === null || (min === null && max === null)) {
    return (
      <div className="mt-3 h-[22px] text-[11px] text-muted-foreground">{ta.semReferencia}</div>
    );
  }
  let lo: number;
  let hi: number;
  if (min !== null && max !== null) {
    const amp = max - min || Math.abs(max) || 1;
    lo = min - amp * 0.6;
    hi = max + amp * 0.6;
  } else if (max !== null) {
    lo = Math.min(0, valor);
    hi = max * 1.5;
  } else {
    lo = (min as number) * 0.4;
    hi = (min as number) * 1.8;
  }
  lo = Math.min(lo, valor - Math.abs(valor) * 0.05);
  hi = Math.max(hi, valor + Math.abs(valor) * 0.05);
  if (comAlvo) {
    for (const r of [refMin, refMax]) {
      if (r !== null) {
        lo = Math.min(lo, r);
        hi = Math.max(hi, r);
      }
    }
  }
  if (min === null && lo < 0 && valor >= 0) lo = 0;
  const pct = (x: number) => `${(((x - lo) / (hi - lo)) * 100).toFixed(2)}%`;
  const zIni = min ?? lo;
  const zFim = max ?? hi;
  const cor = COR[estado].traco;

  return (
    <div className="mt-3">
      <div className="relative h-1.5 rounded-full bg-muted">
        <div
          className="absolute inset-y-0 rounded-full bg-state-ok/25"
          style={{ left: pct(zIni), width: `calc(${pct(zFim)} - ${pct(zIni)})` }}
        />
        {comAlvo && (refMin !== null || refMax !== null) && (
          <div
            className="absolute -inset-y-[3px] rounded-sm border border-dashed border-muted-foreground/50"
            style={{
              left: pct(Math.max(lo, refMin ?? lo)),
              width: `calc(${pct(Math.min(hi, refMax ?? hi))} - ${pct(Math.max(lo, refMin ?? lo))})`,
            }}
          />
        )}
        <div
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface-raised shadow"
          style={{ left: pct(valor), background: cor }}
        />
      </div>
      <div className="relative mt-1 h-3.5 text-[11px] tabular-nums text-muted-foreground">
        {min !== null && (
          <span className="absolute -translate-x-1/2" style={{ left: pct(min) }}>
            {formatarNumero(min)}
          </span>
        )}
        {max !== null && (
          <span className="absolute -translate-x-1/2" style={{ left: pct(max) }}>
            {formatarNumero(max)}
          </span>
        )}
      </div>
    </div>
  );
}

// Mini-gráfico (SVG): linha da evolução, zona de referência e pontos fora a vermelho.
function MiniEvolucao({ serie }: { serie: SerieIndicador }) {
  const pts = serie.pontos.filter((p) => p.valor !== null);
  if (pts.length < 2) return <div className="h-9 w-[112px]" />;
  const W = 112;
  const H = 36;
  const P = 4;
  const ultimo = pts[pts.length - 1];
  const vals = pts.map((p) => p.valor as number);
  const comAlvo = temAlvo(serie.alvo);
  const zMin = comAlvo ? serie.alvo!.alvo_min : ultimo.ref_min;
  const zMax = comAlvo ? serie.alvo!.alvo_max : ultimo.ref_max;
  const refs = [zMin, zMax].filter((x): x is number => x !== null);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  // Inclui a referência só se estiver perto dos valores (para não achatar a linha).
  for (const r of refs) {
    const amp = hi - lo || Math.abs(hi) || 1;
    if (r >= lo - amp && r <= hi + amp) {
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
    }
  }
  if (hi === lo) {
    hi += 1;
    lo -= 1;
  }
  const x = (i: number) => P + (i / (pts.length - 1)) * (W - 2 * P);
  const y = (v: number) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
  const d = pts
    .map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.valor as number).toFixed(1)}`)
    .join(" ");
  const area = `${d} L${x(pts.length - 1).toFixed(1)},${H} L${x(0).toFixed(1)},${H} Z`;
  const yMin = zMin !== null ? y(Math.max(lo, zMin)) : H;
  const yMax = zMax !== null ? y(Math.min(hi, zMax)) : 0;
  const id = `g-${serie.chave.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      aria-hidden
      className="shrink-0 overflow-visible"
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--foreground)" stopOpacity="0.12" />
          <stop offset="100%" stopColor="var(--foreground)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {refs.length > 0 && yMin > yMax && (
        <rect
          x={0}
          width={W}
          y={yMax}
          height={yMin - yMax}
          fill="var(--state-ok)"
          opacity={0.1}
          rx={3}
        />
      )}
      <path d={area} fill={`url(#${id})`} />
      <path
        d={d}
        fill="none"
        stroke="var(--foreground)"
        strokeOpacity={0.7}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      {pts.map((p, i) => {
        const e = estadoPonto(p.valor, p.ref_min, p.ref_max, serie.alvo);
        const foraP = eFora(e);
        const corFora = e === "fora_alvo" ? "var(--state-warn)" : "var(--state-alert)";
        const ult = i === pts.length - 1;
        return (
          <circle
            key={p.id}
            cx={x(i)}
            cy={y(p.valor as number)}
            r={ult ? 3 : 2}
            fill={foraP ? corFora : ult ? "var(--foreground)" : "var(--surface-raised)"}
            stroke={foraP ? corFora : "var(--foreground)"}
            strokeOpacity={0.8}
            strokeWidth={1.25}
          />
        );
      })}
    </svg>
  );
}

// ---------- Tabela cumulativa ----------
// Um marcador por linha e uma análise por coluna (as mais recentes à direita), como se
// leem análises seguidas no papel. Valores fora da referência a vermelho, com seta.

export function TabelaCumulativa({
  series,
  analises,
  idioma,
}: {
  series: SerieIndicador[];
  analises: { id: string; data_colheita: string }[];
  idioma: "pt" | "en";
}) {
  const ta = useT().analises;
  // As 8 análises mais recentes, da mais antiga para a mais recente.
  const colunas = [...analises]
    .sort((a, b) => a.data_colheita.localeCompare(b.data_colheita))
    .slice(-8);
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-surface-raised">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="sticky left-0 bg-surface-raised px-4 py-2.5 font-medium">
              {ta.marcadores}
            </th>
            <th className="px-3 py-2.5 font-medium">{ta.referencia}</th>
            {colunas.map((c) => (
              <th key={c.id} className="whitespace-nowrap px-3 py-2.5 text-right font-medium">
                {soData(c.data_colheita, idioma)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {series.map((s) => {
            const ult = s.pontos[s.pontos.length - 1];
            const ref =
              ult && (ult.ref_min !== null || ult.ref_max !== null)
                ? ult.ref_min !== null && ult.ref_max !== null
                  ? `${formatarNumero(ult.ref_min)}–${formatarNumero(ult.ref_max)}`
                  : ult.ref_min !== null
                    ? `≥ ${formatarNumero(ult.ref_min)}`
                    : `≤ ${formatarNumero(ult.ref_max)}`
                : "—";
            return (
              <tr key={s.chave}>
                <th
                  scope="row"
                  className="sticky left-0 bg-surface-raised px-4 py-2 text-left font-normal text-foreground"
                >
                  {s.nome}
                  {s.unidade && (
                    <span className="ml-1 text-xs text-muted-foreground">{s.unidade}</span>
                  )}
                </th>
                <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">{ref}</td>
                {colunas.map((c) => {
                  const p = s.pontos.find((x) => x.analise_id === c.id);
                  if (!p || p.valor === null)
                    return (
                      <td key={c.id} className="px-3 py-2 text-right text-muted-foreground">
                        {p?.valor_texto ?? "·"}
                      </td>
                    );
                  const e = estadoReferencia(p.valor, p.ref_min, p.ref_max);
                  const fora = e === "alto" || e === "baixo";
                  return (
                    <td
                      key={c.id}
                      className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${fora ? "font-medium text-state-alert" : "text-foreground"}`}
                    >
                      {fora ? (e === "alto" ? "↑ " : "↓ ") : ""}
                      {formatarNumero(p.valor)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
