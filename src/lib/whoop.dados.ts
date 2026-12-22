// Dados da Whoop na Vivara: o formato compacto que se guarda na conta e as
// contas simples que os ecrãs mostram (séries por dia, médias). Puro: corre no
// servidor e na app. Guarda-se só o necessário (minimização), nunca o registo
// inteiro da Whoop. Mostram-se valores e tendências, sem interpretação médica.

export type TipoWhoop = "recovery" | "sleep" | "cycle" | "workout";

export interface WRecovery { /** id do ciclo da Whoop a que pertence */ id: string; /** id do sono a que se refere */ sid?: string; t: string; recovery: number | null; hrv: number | null; rhr: number | null; spo2: number | null; skinTemp: number | null }
export interface WSleep {
  id: string; start: string; end: string; nap: boolean;
  /** minutos */ light: number | null; deep: number | null; rem: number | null; awake: number | null; inBed: number | null; need: number | null;
  /** % */ performance: number | null; efficiency: number | null; consistency: number | null;
  respRate: number | null; disturbances: number | null;
}
export interface WCycle { id: string; start: string; end: string | null; strain: number | null; kj: number | null; avgHr: number | null; maxHr: number | null }
export interface WWorkout {
  id: string; start: string; end: string; sport: string;
  strain: number | null; avgHr: number | null; maxHr: number | null; kj: number | null; distM: number | null;
  /** minutos nas zonas 0–5 */ zones: number[];
}

export interface WhoopDados { recovery: WRecovery[]; sleep: WSleep[]; cycle: WCycle[]; workout: WWorkout[] }
export const DADOS_VAZIOS: WhoopDados = { recovery: [], sleep: [], cycle: [], workout: [] };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const num = (v: unknown, casas = 0): number | null => {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const f = 10 ** casas;
  return Math.round(v * f) / f;
};
const min = (milli: unknown): number | null => (typeof milli === "number" && milli >= 0 ? Math.round(milli / 60000) : null);
const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const iso = (v: unknown): string | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

/** Registo da API v2 → formato guardado. null se faltar o essencial (id, datas). */
export function compactar(tipo: "recovery", r: unknown): WRecovery | null;
export function compactar(tipo: "sleep", r: unknown): WSleep | null;
export function compactar(tipo: "cycle", r: unknown): WCycle | null;
export function compactar(tipo: "workout", r: unknown): WWorkout | null;
export function compactar(tipo: TipoWhoop, r: unknown): WRecovery | WSleep | WCycle | WWorkout | null {
  const o = obj(r), s = obj(o.score);
  if (tipo === "recovery") {
    const id = str(o.cycle_id), t = iso(o.created_at);
    if (!id || !t) return null;
    return { id, ...(o.sleep_id ? { sid: str(o.sleep_id) } : {}), t, recovery: num(s.recovery_score), hrv: num(s.hrv_rmssd_milli), rhr: num(s.resting_heart_rate), spo2: num(s.spo2_percentage, 1), skinTemp: num(s.skin_temp_celsius, 1) };
  }
  if (tipo === "sleep") {
    const id = str(o.id), start = iso(o.start), end = iso(o.end);
    if (!id || !start || !end) return null;
    const st = obj(s.stage_summary), need = obj(s.sleep_needed);
    const needParts = [need.baseline_milli, need.need_from_sleep_debt_milli, need.need_from_recent_strain_milli, need.need_from_recent_nap_milli]
      .filter((x): x is number => typeof x === "number");
    return {
      id, start, end, nap: o.nap === true,
      light: min(st.total_light_sleep_time_milli), deep: min(st.total_slow_wave_sleep_time_milli), rem: min(st.total_rem_sleep_time_milli),
      awake: min(st.total_awake_time_milli), inBed: min(st.total_in_bed_time_milli),
      need: needParts.length ? min(needParts.reduce((a, b) => a + b, 0)) : null,
      performance: num(s.sleep_performance_percentage), efficiency: num(s.sleep_efficiency_percentage), consistency: num(s.sleep_consistency_percentage),
      respRate: num(s.respiratory_rate, 1), disturbances: num(st.disturbance_count),
    };
  }
  if (tipo === "cycle") {
    const id = str(o.id), start = iso(o.start);
    if (!id || !start) return null;
    return { id, start, end: iso(o.end), strain: num(s.strain, 1), kj: num(s.kilojoule), avgHr: num(s.average_heart_rate), maxHr: num(s.max_heart_rate) };
  }
  const id = str(o.id), start = iso(o.start), end = iso(o.end);
  if (!id || !start || !end) return null;
  const z = obj(s.zone_durations);
  const zones = ["zone_zero_milli", "zone_one_milli", "zone_two_milli", "zone_three_milli", "zone_four_milli", "zone_five_milli"].map((k) => min(z[k]) ?? 0);
  return {
    id, start, end, sport: str(o.sport_name) || "atividade",
    strain: num(s.strain, 1), avgHr: num(s.average_heart_rate), maxHr: num(s.max_heart_rate), kj: num(s.kilojoule), distM: num(s.distance_meter), zones,
  };
}

/** Data em que o registo conta (fuso de Lisboa): o fim do sono, a hora da recuperação, o início do resto. */
export function inicioDe(tipo: TipoWhoop, d: WRecovery | WSleep | WCycle | WWorkout): string {
  if (tipo === "recovery") return (d as WRecovery).t;
  return (d as WSleep | WCycle | WWorkout).start;
}

const FMT = typeof Intl !== "undefined" ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit" }) : null;
/** "AAAA-MM-DD" no fuso de Lisboa. */
export function diaLisboa(isoStr: string): string {
  const d = new Date(isoStr);
  return FMT ? FMT.format(d) : d.toISOString().slice(0, 10);
}

/** Dia a que um registo pertence: sono → dia em que acordou; recuperação → dia em que foi calculada; resto → dia em que começou. */
export function diaDe(item: WRecovery | WSleep | WCycle | WWorkout): string {
  if ("t" in item) return diaLisboa(item.t);
  if ("nap" in item) return diaLisboa(item.end);
  return diaLisboa(item.start);
}

export const sonoTotal = (s: WSleep): number | null =>
  s.light == null && s.deep == null && s.rem == null ? null : (s.light ?? 0) + (s.deep ?? 0) + (s.rem ?? 0);

/** Últimos `dias` dias (até `hoje`, inclusive): um valor por dia, ou null. Vários no mesmo dia → o mais recente. */
export function seriePorDia<T extends WRecovery | WSleep | WCycle | WWorkout>(itens: T[], pick: (x: T) => number | null, dias: number, hoje: string): Array<{ dia: string; v: number | null }> {
  const porDia = new Map<string, { quando: number; v: number | null }>();
  for (const it of itens) {
    const k = diaDe(it), q = Date.parse("t" in it ? it.t : it.start);
    const cur = porDia.get(k);
    if (!cur || q > cur.quando) porDia.set(k, { quando: q, v: pick(it) });
  }
  const out: Array<{ dia: string; v: number | null }> = [];
  const base = Date.parse(`${hoje}T12:00:00Z`);
  for (let i = dias - 1; i >= 0; i--) {
    const dia = new Date(base - i * 86_400_000).toISOString().slice(0, 10);
    out.push({ dia, v: porDia.get(dia)?.v ?? null });
  }
  return out;
}

export type Agrupamento = "dia" | "semana" | "mes";
/** Dia, semana ou mês, conforme o período: barras que ainda se leem num ecrã de telemóvel. */
export const agrupamentoPara = (dias: number): Agrupamento => (dias <= 90 ? "dia" : dias <= 400 ? "semana" : "mes");

/** Junta a série por dia em semanas (a começar à segunda) ou meses: média de cada uma. */
export function agrupar(serie: Array<{ dia: string; v: number | null }>, modo: Agrupamento): Array<{ dia: string; ate: string; v: number | null }> {
  if (modo === "dia") return serie.map((x) => ({ dia: x.dia, ate: x.dia, v: x.v }));
  const chave = (dia: string) => {
    if (modo === "mes") return `${dia.slice(0, 7)}-01`;
    const d = new Date(`${dia}T12:00:00Z`);
    const dow = (d.getUTCDay() + 6) % 7; // segunda = 0
    return new Date(d.getTime() - dow * 86_400_000).toISOString().slice(0, 10);
  };
  const grupos = new Map<string, { ate: string; vals: Array<number | null> }>();
  for (const x of serie) {
    const k = chave(x.dia);
    const g = grupos.get(k) ?? { ate: x.dia, vals: [] };
    g.vals.push(x.v); g.ate = x.dia;
    grupos.set(k, g);
  }
  return [...grupos.entries()].map(([dia, g]) => ({ dia, ate: g.ate, v: media(g.vals, 1) }));
}

/** Primeiro dia com registos (para o período «Tudo»). */
export function primeiroDia(d: WhoopDados): string | null {
  const todos = [...d.recovery, ...d.sleep, ...d.cycle, ...d.workout].map(diaDe).sort();
  return todos[0] ?? null;
}

/** Média dos valores existentes (null se não houver nenhum). */
export function media(vals: Array<number | null>, casas = 0): number | null {
  const v = vals.filter((x): x is number => typeof x === "number");
  if (!v.length) return null;
  const f = 10 ** casas;
  return Math.round((v.reduce((a, b) => a + b, 0) / v.length) * f) / f;
}

/** Sono principal (sem sestas), do mais recente para o mais antigo. */
export const sonosPrincipais = (d: WhoopDados): WSleep[] => d.sleep.filter((s) => !s.nap).sort((a, b) => Date.parse(b.end) - Date.parse(a.end));

export interface Resumo30 {
  dias: number; recovery: number | null; hrv: number | null; rhr: number | null; spo2: number | null; skinTemp: number | null;
  sonoMin: number | null; respRate: number | null; strain: number | null; treinos: number;
}

/** Médias dos últimos `dias` dias, para o ecrã e para levar à consulta. */
export function resumo(d: WhoopDados, hoje: string, dias = 30): Resumo30 {
  const r = (p: (x: WRecovery) => number | null, c = 0) => media(seriePorDia(d.recovery, p, dias, hoje).map((x) => x.v), c);
  const sp = sonosPrincipais(d);
  return {
    dias,
    recovery: r((x) => x.recovery), hrv: r((x) => x.hrv), rhr: r((x) => x.rhr), spo2: r((x) => x.spo2, 1), skinTemp: r((x) => x.skinTemp, 1),
    sonoMin: media(seriePorDia(sp, sonoTotal, dias, hoje).map((x) => x.v)),
    respRate: media(seriePorDia(sp, (x) => x.respRate, dias, hoje).map((x) => x.v), 1),
    strain: media(seriePorDia(d.cycle, (x) => x.strain, dias, hoje).map((x) => x.v), 1),
    treinos: d.workout.filter((w) => {
      const k = diaDe(w);
      const ini = new Date(Date.parse(`${hoje}T12:00:00Z`) - (dias - 1) * 86_400_000).toISOString().slice(0, 10);
      return k >= ini && k <= hoje;
    }).length,
  };
}

/**
 * Recuperação a mostrar como «hoje»: a do ciclo atual da Whoop (é a da app da
 * Whoop). Se o ciclo atual ainda não tem recuperação, devolve a última, marcada.
 */
export function recuperacaoAtual(d: WhoopDados): { rec: WRecovery | null; doCicloAtual: boolean } {
  const ord = [...d.recovery].sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
  const ciclo = [...d.cycle].sort((a, b) => Date.parse(b.start) - Date.parse(a.start))[0];
  if (!ciclo) return { rec: ord[0] ?? null, doCicloAtual: !!ord[0] };
  const atual = ord.find((r) => r.id === ciclo.id);
  return atual ? { rec: atual, doCicloAtual: true } : { rec: ord[0] ?? null, doCicloAtual: false };
}

/** Valores de um dia (para o calendário do ciclo). */
export function doDia(d: WhoopDados, dia: string): { hrv: number | null; rhr: number | null; skinTemp: number | null; sonoMin: number | null } {
  const rec = d.recovery.filter((x) => diaDe(x) === dia).sort((a, b) => Date.parse(b.t) - Date.parse(a.t))[0];
  const sono = sonosPrincipais(d).find((s) => diaDe(s) === dia);
  return { hrv: rec?.hrv ?? null, rhr: rec?.rhr ?? null, skinTemp: rec?.skinTemp ?? null, sonoMin: sono ? sonoTotal(sono) : null };
}

/** «7 h 25 min» / «7h 25m» */
export function fmtMin(m: number | null, lang: "pt" | "en" = "pt"): string {
  if (m == null) return "—";
  const h = Math.floor(m / 60), r = m % 60;
  return lang === "en" ? `${h}h ${r}m` : `${h} h ${String(r).padStart(2, "0")} min`;
}

const SPORTS_PT: Record<string, string> = {
  running: "Corrida", cycling: "Ciclismo", walking: "Caminhada", swimming: "Natação", "functional-fitness": "Treino funcional",
  weightlifting: "Musculação", yoga: "Ioga", hiit: "HIIT", tennis: "Ténis", padel: "Padel", soccer: "Futebol", basketball: "Basquetebol",
  hiking: "Caminhada na natureza", rowing: "Remo", pilates: "Pilates", boxing: "Boxe", spin: "Spinning", stretching: "Alongamentos",
  elliptical: "Elíptica", "strength-trainer": "Treino de força", activity: "Atividade", atividade: "Atividade",
};
/** Nome do desporto para mostrar (a Whoop dá-o em inglês, minúsculas, com hífenes). */
export function nomeDesporto(sport: string, lang: "pt" | "en" = "pt"): string {
  const k = sport.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (lang === "pt" && SPORTS_PT[k]) return SPORTS_PT[k];
  const t = k.replace(/-/g, " ");
  return t ? t[0].toUpperCase() + t.slice(1) : "—";
}

/**
 * Hoje face à mediana dos dias anteriores (só factos, sem interpretação).
 * `serie` em ordem cronológica, com hoje no fim. Precisa de 3 dias anteriores.
 */
export function faceAMediana(serie: number[]): { hoje: number; mediana: number; difPct: number; dif: number } | null {
  if (serie.length < 4) return null;
  const hoje = serie[serie.length - 1];
  const ant = [...serie.slice(0, -1)].sort((a, b) => a - b);
  const m = ant.length % 2 ? ant[(ant.length - 1) / 2] : (ant[ant.length / 2 - 1] + ant[ant.length / 2]) / 2;
  if (!m) return null;
  return { hoje, mediana: Math.round(m * 10) / 10, dif: Math.round((hoje - m) * 10) / 10, difPct: Math.round(((hoje - m) / m) * 100) };
}
