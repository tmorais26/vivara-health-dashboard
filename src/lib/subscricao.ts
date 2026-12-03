// Subscrição da Vivara (parte pura: tipos, regras de acesso, leitura das
// respostas da Easypay). Sem rede, para se poder testar.

export type PlanoCodigo = "mensal" | "anual";
export type EstadoSub = "pendente" | "teste" | "ativa" | "em_falta" | "cancelada";

export interface Plano { codigo: PlanoCodigo; frequencia: "1M" | "1Y"; valor: number; diasTeste: number }

export interface Subscricao {
  plano: PlanoCodigo;
  estado: EstadoSub;
  metodo: "cc" | "dd" | null;
  ultimos4: string | null;
  valor: number | null;
  inicioCobranca: string | null;
  proximaCobranca: string | null;
  emFaltaDesde: string | null;
  acessoAte: string | null;
  canceladaEm: string | null;
}

/** Dias que a app continua aberta depois de uma cobrança falhar. */
export const DIAS_TOLERANCIA = 7;

/**
 * O que a app faz com esta conta:
 * - livre: a Vivara ainda não ligou a cobrança (nenhum plano ativo);
 * - pedir: tem de escolher um plano (nunca subscreveu, ou acabou o acesso);
 * - ok: pode usar;
 * - aviso: pode usar, mas a última cobrança falhou (dentro da tolerância);
 * - bloqueado: a cobrança falhou há mais de DIAS_TOLERANCIA dias.
 */
export type Acesso = "livre" | "pedir" | "ok" | "aviso" | "bloqueado";

export function acessoDe(planosAtivos: number, sub: Subscricao | null, now: Date): Acesso {
  if (planosAtivos === 0 && (!sub || sub.estado === "pendente")) return "livre";
  if (!sub || sub.estado === "pendente") return "pedir";
  if (sub.estado === "teste" || sub.estado === "ativa") return "ok";
  if (sub.estado === "em_falta") {
    const desde = sub.emFaltaDesde ? new Date(sub.emFaltaDesde).getTime() : now.getTime();
    return now.getTime() - desde <= DIAS_TOLERANCIA * 864e5 ? "aviso" : "bloqueado";
  }
  // cancelada: mantém o que já pagou (ou o teste) até ao fim do período.
  return sub.acessoAte && new Date(sub.acessoAte).getTime() > now.getTime() ? "ok" : "pedir";
}

/** Data de início das cobranças, no formato que a Easypay aceita (UTC, "AAAA-MM-DD HH:MM"). */
export function inicioCobranca(diasTeste: number, now: Date): string {
  const d = new Date(now.getTime() + Math.max(0, diasTeste) * 864e5);
  return d.toISOString().slice(0, 16).replace("T", " ");
}

/** Converte a data da Easypay ("2026-12-17T15:20:00Z" ou "2026-12-17 15:20") para ISO. */
export function epData(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  const s = /Z$|[+-]\d\d:?\d\d$/.test(v) ? v : `${v.replace(" ", "T")}Z`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// Estados de um ciclo de cobrança da Easypay. Vistos no sandbox: pending, deleted.
// Os restantes são os nomes prováveis; um estado desconhecido não muda nada.
const PAGO = new Set(["paid", "success", "captured", "completed", "processed"]);
const FALHOU = new Set(["failed", "declined", "error", "refused", "rejected"]);

export interface Ciclos { pagos: number; ultimoFalhou: boolean; proxima: string | null; desconhecidos: string[] }

export function lerCiclos(raw: unknown, now: Date): Ciclos {
  const list = (raw && typeof raw === "object" && Array.isArray((raw as { data?: unknown }).data) ? (raw as { data: unknown[] }).data : [])
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
    .map((c) => ({ status: String(c.status ?? "").toLowerCase(), at: epData(c.capture_at) }))
    .filter((c) => c.at)
    .sort((a, b) => a.at!.localeCompare(b.at!));
  const pagos = list.filter((c) => PAGO.has(c.status)).length;
  const resolvidos = list.filter((c) => PAGO.has(c.status) || FALHOU.has(c.status));
  const ultimo = resolvidos[resolvidos.length - 1];
  const proxima = list.find((c) => c.status === "pending" && new Date(c.at!).getTime() >= now.getTime() - 864e5)?.at ?? null;
  const conhecidos = new Set([...PAGO, ...FALHOU, "pending", "deleted"]);
  return { pagos, ultimoFalhou: !!ultimo && FALHOU.has(ultimo.status), proxima, desconhecidos: [...new Set(list.map((c) => c.status).filter((s) => !conhecidos.has(s)))] };
}

export interface EpSubscricao { id: string; key: string; metodoEstado: string; metodo: "cc" | "dd" | null; ultimos4: string | null; valor: number | null; inicio: string | null }

export function lerSubscricaoEp(raw: unknown): EpSubscricao | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string") return null;
  const m = (r.method && typeof r.method === "object" ? r.method : {}) as Record<string, unknown>;
  const tipo = String(m.type ?? "").toLowerCase();
  return {
    id: r.id,
    key: typeof r.key === "string" ? r.key : "",
    metodoEstado: String(m.status ?? "").toLowerCase(),
    metodo: tipo === "cc" ? "cc" : tipo === "dd" ? "dd" : null,
    ultimos4: typeof m.last_four === "string" ? m.last_four.slice(-4) : null,
    valor: typeof r.value === "number" ? r.value : null,
    inicio: epData(r.start_time),
  };
}

export const fmtPreco = (v: number, lang: "pt" | "en") =>
  new Intl.NumberFormat(lang === "en" ? "en-IE" : "pt-PT", { style: "currency", currency: "EUR" }).format(v);
