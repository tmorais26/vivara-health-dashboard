// Whoop guardada na conta do utente (só servidor).
// - Chaves de acesso cifradas (AES-256-GCM). A chave de cifra deriva da chave de
//   serviço do Supabase (HKDF), que já só existe no servidor: não há segredo novo
//   a gerir. Se essa chave mudar, as ligações deixam de abrir e o utente volta a
//   ligar a Whoop (os dados guardados mantêm-se).
// - Sincronização: primeiro os últimos 30 dias; depois, a cada abertura, mais um
//   bloco para trás até ao início da conta Whoop. Guarda-se só o formato compacto (whoop.dados).
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { compactar, inicioDe, type TipoWhoop, type WhoopDados } from "./whoop.dados";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabaseAdmin as unknown as SupabaseClient<any>;

const API_BASE = "https://api.prod.whoop.com/developer/v2";
// Guarda-se todo o histórico que a Whoop tiver (desde que há Whoop), até a
// pessoa desligar a Whoop ou apagar a conta.
const INICIO_WHOOP = Date.parse("2015-01-01T00:00:00Z");
const PRIMEIRA_JANELA_DIAS = 30;
const BLOCO_ATRAS_DIAS = 120;
const SINC_MIN_INTERVALO_MS = 10 * 60_000;
const PAGINAS_MAX = 12; // 25 por página

export interface Tokens { access: string; refresh: string | null; exp: number; scope: string }

function chave(): Buffer {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("sem chave de serviço");
  return Buffer.from(hkdfSync("sha256", base, "vivara", "whoop-tokens-v1", 32));
}

export function cifrar(t: Tokens): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(t), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

export function decifrar(s: string): Tokens | null {
  try {
    const [v, iv, tag, enc] = s.split(".");
    if (v !== "v1") return null;
    const d = createDecipheriv("aes-256-gcm", chave(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    const raw = Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
    const o = JSON.parse(raw) as Tokens;
    return typeof o.access === "string" ? o : null;
  } catch { return null; }
}

export interface Ligacao {
  user_id: string;
  /** Identificador da conta Whoop (vem nos registos); serve para encaminhar os avisos. */
  whoop_user_id?: string | null; tokens_cifrados: string; scopes: string; corpo: Record<string, unknown> | null;
  ligada_em: string; sincronizada_em: string | null; historico_desde: string | null;
}

export async function ligacaoDe(uid: string): Promise<Ligacao | null> {
  const { data, error } = await db.from("app_whoop_ligacoes").select("*").eq("user_id", uid).maybeSingle();
  if (error) throw new Error(`whoop ligação: ${error.message}`);
  return (data as Ligacao | null) ?? null;
}

export async function guardarLigacao(uid: string, t: Tokens): Promise<void> {
  const { error } = await db.from("app_whoop_ligacoes").upsert({
    user_id: uid, tokens_cifrados: cifrar(t), scopes: t.scope, atualizada_em: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) throw new Error(`whoop guardar: ${error.message}`);
}

/** Chave de acesso válida (renova se preciso). null = a ligação já não serve. */
export async function acessoValido(uid: string, l: Ligacao, renovar: (refresh: string) => Promise<Tokens>): Promise<string | null> {
  const t = decifrar(l.tokens_cifrados);
  if (!t) return null;
  if (Date.now() < t.exp) return t.access;
  if (!t.refresh) return null;
  try {
    const n = await renovar(t.refresh);
    await guardarLigacao(uid, { ...n, refresh: n.refresh ?? t.refresh, scope: n.scope || t.scope });
    return n.access;
  } catch (e) {
    console.warn("[whoop] renovar", e instanceof Error ? e.message : e);
    return null;
  }
}

async function apiGet(path: string, token: string): Promise<unknown> {
  const res = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`whoop ${res.status}`), { status: res.status });
  if (!res.ok) throw new Error(`whoop ${res.status} ${path}`);
  return res.json();
}

const CAMINHO: Record<TipoWhoop, string> = { recovery: "/recovery", sleep: "/activity/sleep", cycle: "/cycle", workout: "/activity/workout" };

async function buscar(tipo: TipoWhoop, token: string, desde: Date, ate: Date, ctx?: { whoopUser?: string }): Promise<Array<{ whoop_id: string; inicio: string; dados: unknown }>> {
  const out: Array<{ whoop_id: string; inicio: string; dados: unknown }> = [];
  let next = "";
  for (let p = 0; p < PAGINAS_MAX; p++) {
    const q = new URLSearchParams({ limit: "25", start: desde.toISOString(), end: ate.toISOString() });
    if (next) q.set("nextToken", next);
    const j = (await apiGet(`${CAMINHO[tipo]}?${q}`, token)) as { records?: unknown[]; next_token?: string | null };
    for (const r of j.records ?? []) {
      const u = (r as { user_id?: unknown })?.user_id;
      if (ctx && u != null && !ctx.whoopUser) ctx.whoopUser = String(u);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const c = compactar(tipo as any, r);
      if (c) out.push({ whoop_id: c.id, inicio: inicioDe(tipo, c), dados: c });
    }
    next = j.next_token ?? "";
    if (!next) break;
  }
  return out;
}

async function gravar(uid: string, tipo: TipoWhoop, linhas: Array<{ whoop_id: string; inicio: string; dados: unknown }>) {
  if (!linhas.length) return;
  const agora = new Date().toISOString();
  const { error } = await db.from("app_whoop_registos").upsert(
    linhas.map((l) => ({ user_id: uid, tipo, ...l, atualizado_em: agora })),
    { onConflict: "user_id,tipo,whoop_id" },
  );
  if (error) throw new Error(`whoop gravar ${tipo}: ${error.message}`);
}

/** Traz da Whoop o que for novo (e um bloco do histórico antigo). Não corre mais de uma vez a cada 10 min. */
export async function sincronizar(uid: string, l: Ligacao, token: string, forcar = false): Promise<{ feito: boolean; treinos: boolean }> {
  const agora = new Date();
  const temTreinos = /\bread:workout\b/.test(l.scopes);
  if (!forcar && l.sincronizada_em && agora.getTime() - Date.parse(l.sincronizada_em) < SINC_MIN_INTERVALO_MS) return { feito: false, treinos: temTreinos };
  const limite = new Date(INICIO_WHOOP);
  const ctx: { whoopUser?: string } = {};
  const tipos: TipoWhoop[] = temTreinos ? ["recovery", "sleep", "cycle", "workout"] : ["recovery", "sleep", "cycle"];

  // 1) recente: desde a última sincronização (com 3 dias de folga, a Whoop recalcula) ou 30 dias
  const desde = l.sincronizada_em
    ? new Date(Math.max(Date.parse(l.sincronizada_em) - 3 * 86_400_000, limite.getTime()))
    : new Date(agora.getTime() - PRIMEIRA_JANELA_DIAS * 86_400_000);
  for (const t of tipos) await gravar(uid, t, await buscar(t, token, desde, agora, ctx));

  // 2) histórico para trás, um bloco de cada vez, até ao início da conta Whoop.
  //    Um bloco vazio pode ser só uma pausa: espreita mais um ano antes de dar
  //    o histórico por completo.
  let historico = l.historico_desde ? new Date(l.historico_desde) : desde;
  if (historico > limite) {
    const bloco = async (de: Date, ate: Date) => {
      let n = 0;
      for (const t of tipos) { const r = await buscar(t, token, de, ate, ctx); n += r.length; await gravar(uid, t, r); }
      return n;
    };
    const de = new Date(Math.max(historico.getTime() - BLOCO_ATRAS_DIAS * 86_400_000, limite.getTime()));
    let n = await bloco(de, historico);
    historico = de;
    if (n === 0 && historico > limite) {
      const ano = new Date(Math.max(historico.getTime() - 365 * 86_400_000, limite.getTime()));
      n = await bloco(ano, historico);
      historico = n === 0 ? limite : ano;
    }
  }

  // corpo (altura e peso): pequeno, vem sempre
  let corpo = l.corpo;
  try {
    const b = (await apiGet("/user/measurement/body", token)) as Record<string, unknown>;
    corpo = { height_meter: b.height_meter ?? null, weight_kilogram: b.weight_kilogram ?? null };
  } catch { /* mantém o anterior */ }

  await db.from("app_whoop_ligacoes").update({
    sincronizada_em: agora.toISOString(), historico_desde: historico.toISOString(), corpo,
    ...(ctx.whoopUser && ctx.whoopUser !== l.whoop_user_id ? { whoop_user_id: ctx.whoopUser } : {}),
  }).eq("user_id", uid);
  return { feito: true, treinos: temTreinos };
}

/**
 * Sem conta (demonstração): lê diretamente da Whoop, sem guardar nada.
 * Os treinos só vêm se a autorização os incluir (senão a Whoop responde 401/403).
 */
export async function lerAoVivo(token: string, dias: number): Promise<{ dados: WhoopDados; treinos: boolean }> {
  const ate = new Date();
  const desde = new Date(ate.getTime() - Math.min(Math.max(dias, 1), 90) * 86_400_000);
  const out: WhoopDados = { recovery: [], sleep: [], cycle: [], workout: [] };
  for (const t of ["recovery", "sleep", "cycle"] as TipoWhoop[]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (out[t] as any[]) = (await buscar(t, token, desde, ate)).map((x) => x.dados);
  }
  let treinos = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    out.workout = (await buscar("workout", token, desde, ate)).map((x) => x.dados) as any[];
  } catch (e) {
    const st = (e as { status?: number }).status;
    if (st === 401 || st === 403) treinos = false; else throw e;
  }
  return { dados: out, treinos };
}

/** Histórico guardado dos últimos `dias` dias. */
export async function lerDados(uid: string, dias: number): Promise<WhoopDados> {
  const desde = new Date(Date.now() - Math.min(Math.max(dias, 1), 5000) * 86_400_000).toISOString();
  const out: WhoopDados = { recovery: [], sleep: [], cycle: [], workout: [] };
  for (let off = 0; off < 40_000; off += 1000) {
    const { data, error } = await db.from("app_whoop_registos").select("tipo, dados")
      .eq("user_id", uid).gte("inicio", desde).order("inicio", { ascending: false }).range(off, off + 999);
    if (error) throw new Error(`whoop ler: ${error.message}`);
    for (const r of data ?? []) {
      const tipo = r.tipo as TipoWhoop;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (out[tipo] as any[]).push(r.dados);
    }
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

/** Desligar: revoga o acesso na Whoop e apaga a ligação e o histórico. */
export async function apagarWhoop(uid: string): Promise<void> {
  const l = await ligacaoDe(uid).catch(() => null);
  const t = l ? decifrar(l.tokens_cifrados) : null;
  if (t?.access) {
    try { await fetch(`${API_BASE}/user/access`, { method: "DELETE", headers: { Authorization: `Bearer ${t.access}` } }); }
    catch { /* a Whoop pode já ter revogado */ }
  }
  const r1 = await db.from("app_whoop_registos").delete().eq("user_id", uid);
  if (r1.error) throw new Error(`whoop apagar registos: ${r1.error.message}`);
  const r2 = await db.from("app_whoop_ligacoes").delete().eq("user_id", uid);
  if (r2.error) throw new Error(`whoop apagar ligação: ${r2.error.message}`);
}

// ─── Sem a app aberta: avisos da Whoop e tarefa diária ───────────────────────

const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const SCOPES = "read:recovery read:sleep read:cycles read:workout read:body_measurement offline";

/** Renova a chave de acesso (sem pedido do navegador: avisos e tarefa diária). */
export async function renovarWhoop(refresh: string): Promise<Tokens> {
  const id = process.env.WHOOP_CLIENT_ID?.trim(), segredo = process.env.WHOOP_CLIENT_SECRET?.trim();
  if (!id || !segredo) throw new Error("whoop não configurada");
  const res = await fetch(TOKEN_URL, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: segredo, grant_type: "refresh_token", refresh_token: refresh, scope: SCOPES }),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  const t = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
  return { access: t.access_token, refresh: t.refresh_token ?? null, exp: Date.now() + (t.expires_in - 60) * 1000, scope: t.scope || SCOPES };
}

async function ligacaoPorWhoopUser(whoopUser: string): Promise<Ligacao | null> {
  const { data, error } = await db.from("app_whoop_ligacoes").select("*").eq("whoop_user_id", whoopUser).maybeSingle();
  if (error) throw new Error(`whoop aviso: ${error.message}`);
  return (data as Ligacao | null) ?? null;
}

/**
 * Aviso da Whoop (já verificado): apaga o registo que a Whoop apagou e traz o
 * que for novo. Devolve o que fez (para o registo do servidor).
 */
export async function tratarAviso(a: { userId: string; id: string; tipo: "recovery" | "sleep" | "workout"; apagado: boolean }): Promise<string> {
  const l = await ligacaoPorWhoopUser(a.userId);
  if (!l) return "sem ligação";
  if (a.apagado) {
    const q = db.from("app_whoop_registos").delete().eq("user_id", l.user_id);
    const r = a.tipo === "recovery"
      ? await q.eq("tipo", "recovery").eq("dados->>sid", a.id)
      : await q.eq("tipo", a.tipo).eq("whoop_id", a.id);
    if (r.error) throw new Error(`whoop apagar: ${r.error.message}`);
  }
  const token = await acessoValido(l.user_id, l, renovarWhoop);
  if (!token) return "sem acesso";
  await sincronizar(l.user_id, l, token, true);
  return a.apagado ? "apagado e sincronizado" : "sincronizado";
}

/** Tarefa diária: sincroniza todas as ligações (as mais antigas primeiro), dentro do tempo. */
export async function sincronizarTodas(prazoMs = 50_000): Promise<{ feitas: number; semAcesso: number; erros: number; porFazer: number }> {
  const fim = Date.now() + prazoMs;
  const { data, error } = await db.from("app_whoop_ligacoes").select("*")
    .order("sincronizada_em", { ascending: true, nullsFirst: true }).limit(500);
  if (error) throw new Error(`whoop todas: ${error.message}`);
  const lista = (data ?? []) as Ligacao[];
  let feitas = 0, semAcesso = 0, erros = 0, i = 0;
  for (; i < lista.length && Date.now() < fim; i++) {
    const l = lista[i];
    try {
      const token = await acessoValido(l.user_id, l, renovarWhoop);
      if (!token) { semAcesso++; continue; }
      await sincronizar(l.user_id, l, token, true);
      feitas++;
    } catch (e) {
      erros++;
      console.error("[whoop diária]", e instanceof Error ? e.message : e);
    }
  }
  return { feitas, semAcesso, erros, porFazer: lista.length - i };
}
