// Mensagens entre o utente e a clínica (parte pura: tipos, leitura das
// respostas, validação de anexos). As mensagens vivem no portal
// (chat_mensagens); a clínica decide se a conversa está ativa.

export type EstadoConversa = "ativo" | "bloqueado";

export interface Conversa {
  /** Id da ficha do utente nessa clínica (identifica a conversa; nunca se mostra). */
  utenteId: string;
  espacoId: string;
  clinica: string;
  profissionais: string | null;
  estado: EstadoConversa;
  ultimaEm: string | null;
  ultima: string | null;
  ultimaDoUtente: boolean | null;
}

export interface Anexo { path: string; nome: string; tipo: string; tamanho: number }

export interface Mensagem {
  id: string;
  doUtente: boolean;
  texto: string;
  anexos: Anexo[];
  criadaEm: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const validIso = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(new Date(v).getTime());
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function asConversas(rows: unknown): Conversa[] {
  if (!Array.isArray(rows)) return [];
  const out: Conversa[] = [];
  for (const r of rows) {
    if (!isObj(r) || typeof r.utente_id !== "string" || !UUID.test(r.utente_id) || typeof r.espaco_id !== "string") continue;
    if (r.estado !== "ativo" && r.estado !== "bloqueado") continue;
    out.push({
      utenteId: r.utente_id, espacoId: r.espaco_id, clinica: str(r.espaco_nome),
      profissionais: str(r.profissionais) || null, estado: r.estado,
      ultimaEm: validIso(r.ultima_mensagem_em) ? r.ultima_mensagem_em : null,
      ultima: typeof r.ultima_mensagem === "string" ? r.ultima_mensagem : null,
      ultimaDoUtente: typeof r.ultima_do_utente === "boolean" ? r.ultima_do_utente : null,
    });
  }
  return out;
}

export function asAnexos(v: unknown): Anexo[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isObj).filter((a) => typeof a.path === "string" && a.path).map((a) => ({
    path: a.path as string,
    nome: str(a.nome) || str(a.name) || (a.path as string).split("/").pop() || "anexo",
    tipo: str(a.tipo) || str(a.type),
    tamanho: typeof a.tamanho === "number" ? a.tamanho : typeof a.size === "number" ? a.size : 0,
  }));
}

export function asMensagem(r: unknown): Mensagem | null {
  if (!isObj(r) || typeof r.id !== "string" || !validIso(r.criada_em)) return null;
  return { id: r.id, doUtente: r.do_utente === true, texto: str(r.texto), anexos: asAnexos(r.anexos), criadaEm: r.criada_em };
}

export function asMensagens(rows: unknown): Mensagem[] {
  if (!Array.isArray(rows)) return [];
  return rows.map(asMensagem).filter((m): m is Mensagem => !!m).sort((a, b) => a.criadaEm.localeCompare(b.criadaEm));
}

/** Junta uma mensagem nova (chegada em tempo real ou enviada) sem duplicar. */
export function mergeMensagem(list: Mensagem[], m: Mensagem): Mensagem[] {
  if (list.some((x) => x.id === m.id)) return list;
  return [...list, m].sort((a, b) => a.criadaEm.localeCompare(b.criadaEm));
}

// ─── Anexos ──────────────────────────────────────────
/** Iguais aos limites do armazenamento «chat-anexos» do portal. */
export const ANEXO_MAX_BYTES = 10 * 1024 * 1024;
export const ANEXO_TIPOS = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"] as const;
export const ANEXOS_MAX = 5;
export const TEXTO_MAX = 4000;

export type AnexoErro = "tipo" | "tamanho" | "demasiados";

export function validarAnexo(file: { type: string; size: number }, jaTem: number): AnexoErro | null {
  if (jaTem >= ANEXOS_MAX) return "demasiados";
  if (!(ANEXO_TIPOS as readonly string[]).includes(file.type)) return "tipo";
  if (file.size > ANEXO_MAX_BYTES) return "tamanho";
  return null;
}

/** Nome seguro para o caminho no armazenamento (sem acentos, espaços nem barras). */
export function nomeSeguro(nome: string): string {
  const base = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return (base || "anexo").slice(-80);
}

/** Caminho que as regras do portal aceitam: <clínica>/<ficha do utente>/<único>-<nome>. */
export function caminhoAnexo(espacoId: string, utenteId: string, nome: string, unico: string): string {
  return `${espacoId}/${utenteId}/${unico}-${nomeSeguro(nome)}`;
}

/** Há mensagens da clínica que a pessoa ainda não viu? */
export function temNovas(c: Conversa, vistoEm: string | null): boolean {
  return c.ultimaDoUtente === false && !!c.ultimaEm && (!vistoEm || c.ultimaEm > vistoEm);
}

export const fmtTamanho = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
