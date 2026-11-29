// Pagamentos do utente às clínicas. Vêm das funções RPC do portal
// (meus_pagamentos_app, pedido_pagamento_por_token), com a sessão da pessoa.
// O pagamento em si é feito na página do portal (MB WAY, Multibanco, cartão):
// a app só abre essa página e não guarda dados de pagamento.
import { PORTAL_URL } from "./portal";

export type EstadoPagamento = "pendente" | "pago" | "expirado";

export interface PagamentoApp {
  /** Só para chaves de lista; nunca se mostra. */
  key: string;
  clinica: string;
  descricao: string;
  valor: number;
  estado: EstadoPagamento;
  /** Só nos pendentes. */
  token: string | null;
  criadoEm: string;
  expiraEm: string | null;
}

export interface DetalhePagamento {
  clinica: string;
  valor: number;
  descricao: string;
  estado: string;
  metodo: string | null;
  mbEntidade: string | null;
  mbReferencia: string | null;
  mbExpira: string | null;
  expiraEm: string | null;
  teste: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const validIso = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(new Date(v).getTime());
const toNum = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);

export function asPagamentos(rows: unknown): PagamentoApp[] {
  if (!Array.isArray(rows)) return [];
  const out: PagamentoApp[] = [];
  rows.forEach((r, i) => {
    if (!isObj(r) || !validIso(r.criado_em)) return;
    const valor = toNum(r.valor);
    if (!Number.isFinite(valor)) return;
    const estado: EstadoPagamento = r.estado === "pago" ? "pago" : r.estado === "expirado" ? "expirado" : r.estado === "pendente" ? "pendente" : "expirado";
    if (r.estado !== "pago" && r.estado !== "expirado" && r.estado !== "pendente") return;
    const token = estado === "pendente" && typeof r.token === "string" && UUID.test(r.token) ? r.token : null;
    out.push({
      key: `${i}-${r.criado_em}`, clinica: str(r.espaco_nome), descricao: str(r.descricao), valor, estado, token,
      criadoEm: r.criado_em, expiraEm: validIso(r.expira_em) ? r.expira_em : null,
    });
  });
  return out;
}

/** «Por pagar»: pendentes com token, a expirar primeiro. «Histórico»: o resto, mais recente primeiro. */
export function splitPagamentos(list: PagamentoApp[]) {
  const porPagar = list.filter((p) => p.estado === "pendente" && p.token)
    .sort((a, b) => (a.expiraEm ?? "9").localeCompare(b.expiraEm ?? "9"));
  const historico = list.filter((p) => !porPagar.includes(p)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  return { porPagar, historico };
}

export function asDetalhePagamento(v: unknown): DetalhePagamento | null {
  if (!isObj(v)) return null;
  const valor = toNum(v.valor);
  const ref = str(v.mb_referencia).replace(/\s+/g, "");
  return {
    clinica: str(v.espaco), valor: Number.isFinite(valor) ? valor : 0, descricao: str(v.descricao), estado: str(v.estado),
    metodo: str(v.metodo) || null,
    mbEntidade: str(v.mb_entidade).trim() || null,
    mbReferencia: ref || null,
    mbExpira: validIso(v.mb_expira) ? v.mb_expira : null,
    expiraEm: validIso(v.expira_em) ? v.expira_em : null,
    teste: v.teste === true,
  };
}

/** Página de pagamento do portal. Só com um token com formato válido. */
export function payUrl(token: string, portal: string = PORTAL_URL): string | null {
  if (!UUID.test(token)) return null;
  return new URL(`/pagar/${encodeURIComponent(token)}`, portal).toString();
}

/** Referência Multibanco em grupos de 3 («123 456 789»). */
export const fmtMbRef = (ref: string) => ref.replace(/\D/g, "").replace(/(\d{3})(?=\d)/g, "$1 ").trim();

export const fmtEuro = (v: number, lang: "pt" | "en" = "pt") =>
  new Intl.NumberFormat(lang === "pt" ? "pt-PT" : "en-GB", { style: "currency", currency: "EUR" }).format(v);
