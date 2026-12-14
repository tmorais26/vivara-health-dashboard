// Ciclo menstrual (parte pura, testável). Só regista e descreve: dias de
// período, fluxo e sintomas, duração dos ciclos. Não calcula janela fértil
// nem ovulação: uma app para evitar ou conseguir gravidez é dispositivo médico.
// A única estimativa é o «próximo período provável», pela média dos ciclos.

export type Fluxo = "spotting" | "leve" | "medio" | "abundante";
export const FLUXOS: Fluxo[] = ["spotting", "leve", "medio", "abundante"];

export interface DiaCiclo { fluxo?: Fluxo; sintomas: string[]; nota?: string }
/** Dias registados, por data "AAAA-MM-DD". */
export type DiasCiclo = Record<string, DiaCiclo>;

export const SINTOMAS_CICLO: { id: string; pt: string; en: string; grupo: "corpo" | "humor" | "outro" }[] = [
  { id: "colicas", pt: "Cólicas", en: "Cramps", grupo: "corpo" },
  { id: "dor-cabeca", pt: "Dor de cabeça", en: "Headache", grupo: "corpo" },
  { id: "mamas", pt: "Sensibilidade mamária", en: "Breast tenderness", grupo: "corpo" },
  { id: "inchaco", pt: "Inchaço", en: "Bloating", grupo: "corpo" },
  { id: "acne", pt: "Acne", en: "Acne", grupo: "corpo" },
  { id: "fadiga", pt: "Fadiga", en: "Fatigue", grupo: "corpo" },
  { id: "nauseas", pt: "Náuseas", en: "Nausea", grupo: "corpo" },
  { id: "dor-lombar", pt: "Dor lombar", en: "Lower back pain", grupo: "corpo" },
  { id: "afrontamentos", pt: "Afrontamentos", en: "Hot flushes", grupo: "corpo" },
  { id: "suores", pt: "Suores noturnos", en: "Night sweats", grupo: "corpo" },
  { id: "irritabilidade", pt: "Irritabilidade", en: "Irritability", grupo: "humor" },
  { id: "ansiedade", pt: "Ansiedade", en: "Anxiety", grupo: "humor" },
  { id: "tristeza", pt: "Tristeza", en: "Low mood", grupo: "humor" },
  { id: "sono", pt: "Sono alterado", en: "Disturbed sleep", grupo: "humor" },
  { id: "corrimento", pt: "Corrimento", en: "Discharge", grupo: "outro" },
];
const SINTOMA_IDS = new Set(SINTOMAS_CICLO.map((s) => s.id));

const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const toMs = (k: string) => Date.parse(`${k}T00:00:00Z`);
const toKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDias = (k: string, n: number) => toKey(toMs(k) + n * 864e5);
export const diasEntre = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / 864e5);

/** Lê o que está guardado, deitando fora o que não faz sentido. */
export function parseDias(v: unknown): DiasCiclo {
  const out: DiasCiclo = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!KEY_RE.test(k) || Number.isNaN(toMs(k)) || !raw || typeof raw !== "object") continue;
    const o = raw as Record<string, unknown>;
    const fluxo = typeof o.fluxo === "string" && (FLUXOS as string[]).includes(o.fluxo) ? (o.fluxo as Fluxo) : undefined;
    const sintomas = Array.isArray(o.sintomas) ? [...new Set(o.sintomas.filter((s): s is string => typeof s === "string" && SINTOMA_IDS.has(s)))] : [];
    const nota = typeof o.nota === "string" && o.nota.trim() ? o.nota.trim().slice(0, 300) : undefined;
    if (!fluxo && sintomas.length === 0 && !nota) continue;
    out[k] = { ...(fluxo ? { fluxo } : {}), sintomas, ...(nota ? { nota } : {}) };
  }
  return out;
}

/** Grava (ou limpa) um dia. Um dia sem nada deixa de existir. */
export function comDia(dias: DiasCiclo, k: string, d: DiaCiclo): DiasCiclo {
  const next = { ...dias };
  const limpo = parseDias({ [k]: d })[k];
  if (limpo) next[k] = limpo; else delete next[k];
  return next;
}

export interface Periodo { inicio: string; fim: string; dias: number }

/**
 * Períodos: dias seguidos com fluxo (leve, médio ou abundante). Um dia sem
 * registo no meio (esquecimento) não parte o período; «spotting» sozinho não
 * conta como período.
 */
export function periodos(dias: DiasCiclo): Periodo[] {
  const ks = Object.keys(dias).filter((k) => dias[k].fluxo && dias[k].fluxo !== "spotting").sort();
  const out: Periodo[] = [];
  for (const k of ks) {
    const last = out[out.length - 1];
    if (last && diasEntre(last.fim, k) <= 2) { last.fim = k; last.dias = diasEntre(last.inicio, k) + 1; }
    else out.push({ inicio: k, fim: k, dias: 1 });
  }
  return out;
}

export interface Ciclo { inicio: string; dias: number; periodo: number }

/** Ciclos completos: do início de um período ao início do seguinte. */
export function ciclos(ps: Periodo[]): Ciclo[] {
  const out: Ciclo[] = [];
  for (let i = 0; i + 1 < ps.length; i++) {
    const d = diasEntre(ps[i].inicio, ps[i + 1].inicio);
    // Intervalos impossíveis (registo partido ou meses sem registo) não entram na média.
    if (d >= 10 && d <= 90) out.push({ inicio: ps[i].inicio, dias: d, periodo: ps[i].dias });
  }
  return out;
}

export interface Resumo { n: number; media: number | null; min: number | null; max: number | null; periodoMedio: number | null }

/** Médias dos últimos 6 ciclos. Só factos: quanto duraram e quanto variaram. */
export function resumo(cs: Ciclo[], ps: Periodo[]): Resumo {
  const ult = cs.slice(-6);
  const pm = ps.slice(-6);
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  return {
    n: ult.length,
    media: avg(ult.map((c) => c.dias)),
    min: ult.length ? Math.min(...ult.map((c) => c.dias)) : null,
    max: ult.length ? Math.max(...ult.map((c) => c.dias)) : null,
    periodoMedio: avg(pm.map((p) => p.dias)),
  };
}

/** Dia do ciclo numa data (1 = primeiro dia do período). Null se não houver período antes ou se passou muito tempo. */
export function diaDoCiclo(ps: Periodo[], k: string): number | null {
  const antes = ps.filter((p) => p.inicio <= k);
  const ult = antes[antes.length - 1];
  if (!ult) return null;
  const d = diasEntre(ult.inicio, k) + 1;
  return d >= 1 && d <= 90 ? d : null;
}

/** Próximo período provável = último início + duração média. Precisa de pelo menos 2 ciclos. */
export function proximoProvavel(ps: Periodo[], r: Resumo): { inicio: string; dias: number } | null {
  if (r.n < 2 || r.media == null || ps.length === 0) return null;
  return { inicio: addDias(ps[ps.length - 1].inicio, r.media), dias: r.periodoMedio ?? 5 };
}

/** Marcadores cujo valor varia com a fase do ciclo: aí, o dia do ciclo da colheita importa. */
export const MARCADORES_CICLO = new Set(["Estradiol", "Progesterona", "LH", "FSH", "Prolactina", "Testosterona total", "Testosterona livre"]);
