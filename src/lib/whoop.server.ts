import { createServerFn } from "@tanstack/react-start";
import {
  getCookie,
  setCookie,
  deleteCookie,
  getRequestUrl,
  getRequest,
} from "@tanstack/react-start/server";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { acessoValido, apagarWhoop, guardarLigacao, lerAoVivo, lerDados, ligacaoDe, sincronizar, type Tokens } from "./whoop.conta.server";
import { DADOS_VAZIOS, sonosPrincipais, sonoTotal, type WhoopDados } from "./whoop.dados";

// ─── Whoop OAuth + Data (API v2) ─────────────────────
// Ativa-se quando WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET estiverem definidos.
// Registe a app em https://developer.whoop.com e defina o redirect URI como
// `${origin}/app-v2` (ou WHOOP_REDIRECT_URI). Sem credenciais, tudo devolve
// { configured: false } e a app funciona na mesma.

const AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const API_BASE = "https://api.prod.whoop.com/developer/v2";
// "read:profile" é propositadamente omitido: a Vivara não precisa do nome nem
// do email da conta Whoop. "read:workout" traz os treinos.
const SCOPES = "read:recovery read:sleep read:cycles read:workout read:body_measurement offline";
// O que pediam as ligações feitas antes dos treinos (cookies antigos).
const SCOPES_ANTIGOS = "read:recovery read:sleep read:cycles read:body_measurement offline";

const C_ACCESS = "whoop_at";
const C_REFRESH = "whoop_rt";
const C_EXPIRES = "whoop_exp";
const C_STATE = "whoop_state";

interface WhoopHistory {
  hrv: number[];          // ms, cronológico (mais antigo → mais recente), até 7 pontos
  restingHr: number[];    // bpm
  deepSleepMin: number[]; // min de sono profundo (slow-wave)
}

interface WhoopBody {
  heightCm: number | null;
  weightKg: number | null;
  imc: number | null;
}

interface WhoopMetrics {
  recovery: number | null;   // %
  hrv: number | null;        // ms
  restingHr: number | null;  // bpm
  sleepHours: number | null; // h, sono total da última noite
  strain: number | null;     // 0–21
  lastSyncISO: string;
  history: WhoopHistory;
  body: WhoopBody;
}

export interface WhoopStatus {
  configured: boolean;      // credenciais presentes no servidor
  connected: boolean;       // utilizador autorizou (na conta, ou cookie na demonstração)
  metrics: WhoopMetrics | null;
  /** Ligação guardada na conta (e não num cookie deste navegador). */
  conta?: boolean;
  /** A autorização inclui os treinos. Ligações antigas precisam de autorizar de novo. */
  treinos?: boolean;
  /** A Whoop deixou de aceitar a ligação: é preciso ligar de novo. */
  reautorizar?: boolean;
  error?: string;
}

function clientId() {
  return process.env.WHOOP_CLIENT_ID?.trim() || "";
}
function clientSecret() {
  return process.env.WHOOP_CLIENT_SECRET?.trim() || "";
}
function isConfigured() {
  return clientId().length > 0 && clientSecret().length > 0;
}

function redirectUri() {
  const explicit = process.env.WHOOP_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  try {
    const url = new URL(getRequestUrl());
    return `${url.origin}/app-v2`;
  } catch {
    return "";
  }
}

function cookieBase() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    path: "/",
  };
}

async function exchangeToken(params: Record<string, string>) {
  const body = new URLSearchParams({
    client_id: clientId(),
    client_secret: clientSecret(),
    ...params,
  });
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`token ${res.status}: ${text.slice(0, 200)}`);
  }
  return (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };
}

const paraTokens = (t: { access_token: string; refresh_token?: string; expires_in: number; scope?: string }, scopePorOmissao = SCOPES): Tokens => ({
  access: t.access_token, refresh: t.refresh_token ?? null, exp: Date.now() + (t.expires_in - 60) * 1000, scope: t.scope || scopePorOmissao,
});
const renovar = async (refresh: string) => paraTokens(await exchangeToken({ grant_type: "refresh_token", refresh_token: refresh, scope: SCOPES }));

/** Utente com sessão (conta real), ou null (demonstração / sem sessão). */
async function utenteDoPedido(): Promise<string | null> {
  try {
    const h = getRequest()?.headers.get("authorization") ?? "";
    if (!h.startsWith("Bearer ")) return null;
    const { data, error } = await supabaseAdmin.auth.getUser(h.slice(7));
    return error ? null : data.user?.id ?? null;
  } catch { return null; }
}

function apagarCookies() {
  deleteCookie(C_ACCESS, cookieBase());
  deleteCookie(C_REFRESH, cookieBase());
  deleteCookie(C_EXPIRES, cookieBase());
}

/** Métricas do cartão (hoje + 7 dias) a partir do histórico guardado. */
function metricasDe(d: WhoopDados, corpo: Record<string, unknown> | null, sincronizadaEm: string | null): WhoopMetrics {
  const recOrd = [...d.recovery].sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
  const sonos = sonosPrincipais(d);
  const ciclo = [...d.cycle].sort((a, b) => Date.parse(b.start) - Date.parse(a.start))[0];
  // Hoje = a recuperação do ciclo atual; sem ela (ainda por calcular), não se usa a de outro dia.
  const daHoje = ciclo ? recOrd.find((r) => r.id === ciclo.id) : recOrd[0];
  const rec = daHoje ? [daHoje, ...recOrd.filter((r) => r !== daHoje)] : [{ id: "", t: "", recovery: null, hrv: null, rhr: null, spo2: null, skinTemp: null }, ...recOrd];
  const ult7 = <T,>(xs: T[], pick: (x: T) => number | null) => xs.slice(0, 7).reverse().map(pick).filter((v): v is number => typeof v === "number");
  const tot = sonos[0] ? sonoTotal(sonos[0]) : null;
  const heightM = typeof corpo?.height_meter === "number" ? corpo.height_meter : null;
  const weightKg = typeof corpo?.weight_kilogram === "number" ? corpo.weight_kilogram : null;
  return {
    recovery: rec[0]?.recovery ?? null, hrv: rec[0]?.hrv ?? null, restingHr: rec[0]?.rhr ?? null,
    sleepHours: tot != null ? Math.round((tot / 60) * 10) / 10 : null,
    strain: ciclo?.strain ?? null,
    lastSyncISO: sincronizadaEm ?? new Date().toISOString(),
    history: { hrv: ult7(recOrd, (x) => x.hrv), restingHr: ult7(recOrd, (x) => x.rhr), deepSleepMin: ult7(sonos, (x) => x.deep) },
    body: {
      heightCm: heightM != null ? Math.round(heightM * 100) : null,
      weightKg: weightKg != null ? Math.round(weightKg * 10) / 10 : null,
      imc: heightM && weightKg ? Math.round((weightKg / (heightM * heightM)) * 10) / 10 : null,
    },
  };
}

/** Estado na conta: passa o cookie antigo para a conta, renova, sincroniza e lê. */
async function estadoNaConta(uid: string): Promise<WhoopStatus> {
  let l = await ligacaoDe(uid);
  if (!l) {
    const access = getCookie(C_ACCESS), refresh = getCookie(C_REFRESH);
    if (!access && !refresh) return { configured: true, connected: false, metrics: null, conta: true };
    await guardarLigacao(uid, { access: access ?? "", refresh: refresh ?? null, exp: Number(getCookie(C_EXPIRES) || 0), scope: SCOPES_ANTIGOS });
    apagarCookies();
    l = await ligacaoDe(uid);
    if (!l) return { configured: true, connected: false, metrics: null, conta: true };
  }
  const token = await acessoValido(uid, l, renovar);
  const treinos = /\bread:workout\b/.test(l.scopes);
  // Sem acesso: mostra o que já está guardado e pede para ligar de novo.
  const soGuardado = async (): Promise<WhoopStatus> => ({
    configured: true, connected: false, conta: true, treinos, reautorizar: true,
    metrics: metricasDe(await lerDados(uid, 10), l!.corpo, l!.sincronizada_em),
  });
  if (!token) return soGuardado();
  let erro: string | undefined;
  try { await sincronizar(uid, l, token); }
  catch (e) {
    erro = e instanceof Error ? e.message : "sync_failed";
    console.warn("[whoop] sincronizar", erro);
    if ((e as { status?: number }).status === 401) return soGuardado();
  }
  const l2 = (await ligacaoDe(uid)) ?? l;
  const dados = await lerDados(uid, 10);
  return { configured: true, connected: true, metrics: metricasDe(dados, l2.corpo, l2.sincronizada_em), conta: true, treinos, error: erro };
}

function persistTokens(t: { access_token: string; refresh_token?: string; expires_in: number }) {
  const maxAge = 60 * 60 * 24 * 30; // 30 dias (cobre o refresh token)
  setCookie(C_ACCESS, t.access_token, { ...cookieBase(), maxAge });
  if (t.refresh_token) setCookie(C_REFRESH, t.refresh_token, { ...cookieBase(), maxAge });
  const expMs = Date.now() + (t.expires_in - 60) * 1000; // margem de 60s
  setCookie(C_EXPIRES, String(expMs), { ...cookieBase(), maxAge });
}

async function validAccessToken(): Promise<string | null> {
  const access = getCookie(C_ACCESS);
  const exp = Number(getCookie(C_EXPIRES) || 0);
  if (access && Date.now() < exp) return access;

  const refresh = getCookie(C_REFRESH);
  if (!refresh) return access || null; // sem refresh, tenta o que houver
  try {
    const t = await exchangeToken({
      grant_type: "refresh_token",
      refresh_token: refresh,
      scope: SCOPES,
    });
    persistTokens(t);
    return t.access_token;
  } catch {
    return access || null;
  }
}

async function apiGet(path: string, token: string) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

function firstRecord(data: unknown): Record<string, unknown> | null {
  return recordsList(data)[0] ?? null;
}

function recordsList(data: unknown): Array<Record<string, unknown>> {
  if (data && typeof data === "object") {
    const recs = (data as { records?: unknown[] }).records;
    if (Array.isArray(recs)) {
      return recs.filter((r): r is Record<string, unknown> => !!r && typeof r === "object");
    }
  }
  return [];
}

function deepSleepMinutes(sleepRecord: Record<string, unknown> | undefined): number | null {
  const score = (sleepRecord?.score ?? {}) as Record<string, unknown>;
  const stages = (score.stage_summary ?? {}) as Record<string, number>;
  const milli = stages.total_slow_wave_sleep_time_milli;
  return typeof milli === "number" && milli > 0 ? Math.round(milli / 60000) : null;
}

function totalSleepHours(sleepRecord: Record<string, unknown> | undefined): number | null {
  const score = (sleepRecord?.score ?? {}) as Record<string, unknown>;
  const stages = (score.stage_summary ?? {}) as Record<string, number>;
  const asleepMilli =
    (stages.total_light_sleep_time_milli ?? 0) +
    (stages.total_slow_wave_sleep_time_milli ?? 0) +
    (stages.total_rem_sleep_time_milli ?? 0);
  return asleepMilli > 0 ? Math.round((asleepMilli / 3_600_000) * 10) / 10 : null;
}

// Extrai um campo numérico de cada registo, em ordem cronológica (a API
// devolve do mais recente para o mais antigo), até `limit` pontos.
function historyOf(records: Array<Record<string, unknown>>, pick: (r: Record<string, unknown>) => number | null, limit = 7): number[] {
  return records
    .slice(0, limit)
    .reverse()
    .map(pick)
    .filter((v): v is number => typeof v === "number");
}

async function fetchMetrics(token: string): Promise<WhoopMetrics> {
  const [recovery, sleep, cycle, body] = await Promise.all([
    apiGet("/recovery?limit=7", token),
    apiGet("/activity/sleep?limit=7", token),
    apiGet("/cycle?limit=1", token),
    apiGet("/user/measurement/body", token),
  ]);

  // A lista da Whoop não vem pela ordem do dia: ordena-se pela data de cada
  // registo, do mais recente para o mais antigo.
  const quando = (r: Record<string, unknown>, k: string) => Date.parse(String(r[k] ?? "")) || 0;
  const recRecords = recordsList(recovery).sort((a, b) => quando(b, "created_at") - quando(a, "created_at"));
  const sleepRecords = recordsList(sleep).filter((r) => r.nap !== true).sort((a, b) => quando(b, "end") - quando(a, "end"));
  const ciclo = firstRecord(cycle);
  const cycleScore = (ciclo?.score ?? {}) as Record<string, number>;
  // A recuperação de hoje é a do ciclo atual (é a que a app da Whoop mostra).
  // Se esse ciclo ainda não tem recuperação calculada, não se mostra a de outro dia.
  let recHoje: Record<string, unknown> | null = null;
  if (ciclo?.id != null) {
    recHoje = recRecords.find((r) => String(r.cycle_id) === String(ciclo.id)) ?? null;
    if (!recHoje) {
      const direta = await apiGet(`/cycle/${ciclo.id}/recovery`, token);
      if (direta && typeof direta === "object") recHoje = direta as Record<string, unknown>;
    }
  } else recHoje = recRecords[0] ?? null;
  const recScore = (recHoje?.score_state === "SCORED" || recHoje?.score ? (recHoje?.score ?? {}) : {}) as Record<string, number>;

  const history: WhoopHistory = {
    hrv: historyOf(recRecords, (r) => {
      const s = (r.score ?? {}) as Record<string, number>;
      return typeof s.hrv_rmssd_milli === "number" ? Math.round(s.hrv_rmssd_milli) : null;
    }),
    restingHr: historyOf(recRecords, (r) => {
      const s = (r.score ?? {}) as Record<string, number>;
      return typeof s.resting_heart_rate === "number" ? Math.round(s.resting_heart_rate) : null;
    }),
    deepSleepMin: historyOf(sleepRecords, deepSleepMinutes),
  };

  const b = (body ?? {}) as Record<string, unknown>;
  const heightM = typeof b.height_meter === "number" ? b.height_meter : null;
  const weightKg = typeof b.weight_kilogram === "number" ? b.weight_kilogram : null;
  const bodyInfo: WhoopBody = {
    heightCm: heightM != null ? Math.round(heightM * 100) : null,
    weightKg: weightKg != null ? Math.round(weightKg * 10) / 10 : null,
    imc: heightM && weightKg ? Math.round((weightKg / (heightM * heightM)) * 10) / 10 : null,
  };

  return {
    recovery: typeof recScore.recovery_score === "number" ? Math.round(recScore.recovery_score) : null,
    hrv: typeof recScore.hrv_rmssd_milli === "number" ? Math.round(recScore.hrv_rmssd_milli) : null,
    restingHr: typeof recScore.resting_heart_rate === "number" ? Math.round(recScore.resting_heart_rate) : null,
    sleepHours: totalSleepHours(sleepRecords[0]),
    strain: typeof cycleScore.strain === "number" ? Math.round(cycleScore.strain * 10) / 10 : null,
    lastSyncISO: new Date().toISOString(),
    history,
    body: bodyInfo,
  };
}

// ─── Server functions ────────────────────────────────
export const whoopAuthUrl = createServerFn({ method: "POST" }).handler(async () => {
  if (!isConfigured()) return { configured: false, url: "" };
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  setCookie(C_STATE, state, { ...cookieBase(), maxAge: 600 });
  const url = new URL(AUTH_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId());
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("scope", SCOPES);
  url.searchParams.set("state", state);
  return { configured: true, url: url.toString() };
});

const validateExchange = (input: unknown) => {
  const i = (input ?? {}) as Record<string, unknown>;
  const code = typeof i.code === "string" ? i.code : "";
  const state = typeof i.state === "string" ? i.state : "";
  if (!code) throw new Error("code em falta");
  return { code, state };
};

export const whoopExchange = createServerFn({ method: "POST" })
  .middleware([attachSupabaseAuth])
  .inputValidator(validateExchange)
  .handler(async ({ data }) => {
    if (!isConfigured()) return { ok: false, error: "not_configured" };
    const expected = getCookie(C_STATE);
    if (expected && data.state && expected !== data.state) {
      return { ok: false, error: "state_mismatch" };
    }
    deleteCookie(C_STATE, cookieBase());
    try {
      const t = await exchangeToken({
        grant_type: "authorization_code",
        code: data.code,
        redirect_uri: redirectUri(),
        scope: SCOPES,
      });
      const uid = await utenteDoPedido();
      if (uid) { await guardarLigacao(uid, paraTokens(t)); apagarCookies(); }
      else persistTokens(t);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "exchange_failed" };
    }
  });

export const whoopStatus = createServerFn({ method: "GET" }).middleware([attachSupabaseAuth]).handler(async (): Promise<WhoopStatus> => {
  if (!isConfigured()) return { configured: false, connected: false, metrics: null };
  const uid = await utenteDoPedido();
  if (uid) {
    try { return await estadoNaConta(uid); }
    catch (e) { return { configured: true, connected: false, metrics: null, conta: true, error: e instanceof Error ? e.message : "conta_failed" }; }
  }
  // Demonstração (sem conta): ligação neste navegador, como antes.
  const token = await validAccessToken();
  if (!token) return { configured: true, connected: false, metrics: null };
  try {
    const metrics = await fetchMetrics(token);
    return { configured: true, connected: true, metrics };
  } catch (e) {
    return { configured: true, connected: true, metrics: null, error: e instanceof Error ? e.message : "fetch_failed" };
  }
});

export const whoopDisconnect = createServerFn({ method: "POST" }).middleware([attachSupabaseAuth]).handler(async () => {
  const uid = await utenteDoPedido();
  if (uid) await apagarWhoop(uid);
  apagarCookies();
  return { ok: true };
});

/** Histórico guardado na conta, para os ecrãs de Dados (todo o que a Whoop tiver). */
export const whoopDados = createServerFn({ method: "GET" })
  .middleware([attachSupabaseAuth])
  .inputValidator((raw: unknown) => {
    const d = Number((raw as { dias?: unknown })?.dias);
    return { dias: Number.isFinite(d) ? Math.min(Math.max(Math.round(d), 1), 5000) : 30 };
  })
  .handler(async ({ data }): Promise<{ dados: WhoopDados; ligada: boolean; treinos: boolean; sincronizadaEm: string | null }> => {
    const uid = await utenteDoPedido();
    if (!uid) {
      // Demonstração: Whoop ligada só neste navegador → lê da Whoop, sem guardar.
      if (!isConfigured()) return { dados: DADOS_VAZIOS, ligada: false, treinos: false, sincronizadaEm: null };
      const token = await validAccessToken();
      if (!token) return { dados: DADOS_VAZIOS, ligada: false, treinos: false, sincronizadaEm: null };
      try {
        const r = await lerAoVivo(token, data.dias);
        return { dados: r.dados, ligada: true, treinos: r.treinos, sincronizadaEm: new Date().toISOString() };
      } catch {
        return { dados: DADOS_VAZIOS, ligada: false, treinos: false, sincronizadaEm: null };
      }
    }
    const l = await ligacaoDe(uid);
    if (!l) return { dados: DADOS_VAZIOS, ligada: false, treinos: false, sincronizadaEm: null };
    return { dados: await lerDados(uid, data.dias), ligada: true, treinos: /\bread:workout\b/.test(l.scopes), sincronizadaEm: l.sincronizada_em };
  });
