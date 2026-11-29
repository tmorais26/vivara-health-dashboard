// A minha clínica, visto pelo utente: consultas, exames pedidos, requisições,
// documentos emitidos e os dados administrativos (NIF, SNS, seguro).
// Os dados vêm das tabelas do portal (só leitura, exceto os dados
// administrativos do próprio). Este ficheiro é puro: tipos, regras e
// validações, testáveis sem rede.

export interface ConsultaView {
  id: string;
  inicio: string;          // ISO
  duracaoMin: number;
  tipo: "presencial" | "video";
  estado: "agendada" | "realizada" | "cancelada" | "falta";
  titulo: string | null;   // nome do serviço, se houver
  profissional: string | null;
  clinica: string | null;
  /** Só nas videoconsultas: se há link para entrar (não o link em si). */
  temVideo: boolean;
}

export interface ExamePedidoView {
  id: string;
  descricao: string;
  pedidoEm: string;        // AAAA-MM-DD
  prazo: string | null;
  estado: "pendente" | "recebido" | "cancelado";
}

export interface RequisicaoView {
  id: string;
  emitidaEm: string;
  exames: string[];
  entidade: string | null;
  urgente: boolean;
  profissional: string | null;
}

export type DocumentoTipo = "presenca" | "acompanhante" | "atestado";
export const DOC_TIPOS_UTENTE: readonly DocumentoTipo[] = ["presenca", "acompanhante", "atestado"];

export interface DocumentoView {
  id: string;
  tipo: DocumentoTipo;
  titulo: string;
  emitidoEm: string;
  profissional: string | null;
}

export interface MeusDados {
  nif: string;
  numeroSns: string;
  seguro: string;
  numeroBeneficiario: string;
}

export interface MinhaClinica {
  ligado: boolean;         // a conta está ligada a uma ficha no portal
  clinicas: string[];
  consultas: ConsultaView[];
  exames: ExamePedidoView[];
  requisicoes: RequisicaoView[];
  documentos: DocumentoView[];
  dados: MeusDados;
}

export const DOC_TIPO_LABEL: Record<DocumentoTipo, { pt: string; en: string }> = {
  presenca:     { pt: "Declaração de presença", en: "Attendance statement" },
  acompanhante: { pt: "Declaração de acompanhante", en: "Companion statement" },
  atestado:     { pt: "Atestado", en: "Medical certificate" },
};

// ─── Videoconsulta ───────────────────────────────────
/** O botão fica ativo 10 minutos antes e até 30 minutos depois do fim previsto. */
export const VIDEO_ABRE_MIN = 10;
export const VIDEO_FECHA_DEPOIS_MIN = 30;

export type VideoState = "cedo" | "aberta" | "terminada";

export function videoState(inicioIso: string, duracaoMin: number, now: Date = new Date()): VideoState {
  const start = new Date(inicioIso).getTime();
  const t = now.getTime();
  if (t < start - VIDEO_ABRE_MIN * 60_000) return "cedo";
  if (t > start + (duracaoMin + VIDEO_FECHA_DEPOIS_MIN) * 60_000) return "terminada";
  return "aberta";
}

/** Quando o botão abre (para mostrar «disponível a partir das 14:20»). */
export function videoOpensAt(inicioIso: string): Date {
  return new Date(new Date(inicioIso).getTime() - VIDEO_ABRE_MIN * 60_000);
}

/** Só aceitamos links https sem espaços (como a restrição do portal). */
export function safeVideoLink(link: string | null | undefined): string | null {
  if (!link) return null;
  const s = link.trim();
  if (!/^https:\/\/\S+$/.test(s) || s.length > 500) return null;
  try { return new URL(s).protocol === "https:" ? s : null; } catch { return null; }
}

/** Próximas (agendadas, ainda não terminadas) por ordem; anteriores da mais recente. */
export function splitConsultas(list: ConsultaView[], now: Date = new Date()) {
  const upcoming = list
    .filter((c) => c.estado === "agendada" && videoState(c.inicio, c.duracaoMin, now) !== "terminada")
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const past = list
    .filter((c) => !upcoming.includes(c) && c.estado !== "cancelada")
    .sort((a, b) => b.inicio.localeCompare(a.inicio));
  return { upcoming, past };
}

// ─── Dados administrativos ───────────────────────────
export const onlyDigits = (s: string) => s.replace(/\D+/g, "");

/** NIF português: 9 dígitos e dígito de controlo (módulo 11). */
export function isValidNif(raw: string): boolean {
  const n = onlyDigits(raw);
  if (!/^[0-9]{9}$/.test(n)) return false;
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += Number(n[i]) * (9 - i);
  const r = sum % 11;
  const check = r < 2 ? 0 : 11 - r;
  return check === Number(n[8]);
}

/** N.º de utente do SNS: 9 dígitos. */
export const isValidSns = (raw: string) => /^[0-9]{9}$/.test(onlyDigits(raw));

export type DadosErro = Partial<Record<keyof MeusDados, "nif" | "sns" | "longo">>;

/** Valida e normaliza. Campos vazios são permitidos (o utente pode não ter). */
export function validateMeusDados(input: unknown): { ok: true; dados: MeusDados } | { ok: false; erros: DadosErro } {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const str = (k: string) => (typeof o[k] === "string" ? (o[k] as string).trim() : "");
  const dados: MeusDados = {
    nif: onlyDigits(str("nif")),
    numeroSns: onlyDigits(str("numeroSns")),
    seguro: str("seguro").replace(/\s+/g, " "),
    numeroBeneficiario: str("numeroBeneficiario").replace(/\s+/g, " "),
  };
  const erros: DadosErro = {};
  if (dados.nif && !isValidNif(dados.nif)) erros.nif = "nif";
  if (dados.numeroSns && !isValidSns(dados.numeroSns)) erros.numeroSns = "sns";
  if (dados.seguro.length > 120) erros.seguro = "longo";
  if (dados.numeroBeneficiario.length > 40) erros.numeroBeneficiario = "longo";
  return Object.keys(erros).length ? { ok: false, erros } : { ok: true, dados };
}

// ─── Demonstração ────────────────────────────────────
/** Dados fictícios. A videoconsulta começa daqui a poucos minutos para se ver o botão ativo. */
export function demoClinica(now: Date = new Date()): MinhaClinica {
  const at = (days: number, h: number, m: number) => {
    const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d.toISOString();
  };
  const soon = new Date(Math.ceil((now.getTime() + 5 * 60_000) / (5 * 60_000)) * 5 * 60_000).toISOString();
  const day = (days: number) => { const d = new Date(now); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
  return {
    ligado: true,
    clinicas: ["Clínica Lumiar"],
    consultas: [
      { id: "demo-v1", inicio: soon, duracaoMin: 30, tipo: "video", estado: "agendada", titulo: "Videoconsulta de acompanhamento", profissional: "Dra. Inês Carvalho", clinica: "Clínica Lumiar", temVideo: true },
      { id: "demo-p1", inicio: at(12, 14, 30), duracaoMin: 45, tipo: "presencial", estado: "agendada", titulo: "Revisão de análises", profissional: "Dra. Inês Carvalho", clinica: "Clínica Lumiar", temVideo: false },
      { id: "demo-r1", inicio: at(-38, 10, 0), duracaoMin: 45, tipo: "presencial", estado: "realizada", titulo: "Revisão trimestral", profissional: "Dra. Inês Carvalho", clinica: "Clínica Lumiar", temVideo: false },
      { id: "demo-r2", inicio: at(-96, 10, 0), duracaoMin: 30, tipo: "video", estado: "realizada", titulo: "Revisão de resultados", profissional: "Dra. Inês Carvalho", clinica: "Clínica Lumiar", temVideo: false },
    ],
    exames: [
      { id: "demo-e1", descricao: "Hemograma com plaquetas", pedidoEm: day(-3), prazo: day(9), estado: "pendente" },
      { id: "demo-e2", descricao: "Ferritina", pedidoEm: day(-3), prazo: day(9), estado: "pendente" },
      { id: "demo-e3", descricao: "Estradiol", pedidoEm: day(-3), prazo: day(9), estado: "pendente" },
      { id: "demo-e4", descricao: "Vitamina D (25-OH)", pedidoEm: day(-40), prazo: null, estado: "recebido" },
    ],
    requisicoes: [
      { id: "demo-q1", emitidaEm: at(-3, 11, 15), exames: ["Hemograma com plaquetas", "Ferritina", "Estradiol"], entidade: "Médis", urgente: false, profissional: "Dra. Inês Carvalho" },
      { id: "demo-q2", emitidaEm: at(-40, 10, 40), exames: ["Vitamina D (25-OH)"], entidade: null, urgente: false, profissional: "Dra. Inês Carvalho" },
    ],
    documentos: [
      { id: "demo-d1", tipo: "presenca", titulo: "Declaração de presença", emitidoEm: at(-38, 10, 50), profissional: "Dra. Inês Carvalho" },
      { id: "demo-d2", tipo: "atestado", titulo: "Atestado médico", emitidoEm: at(-96, 10, 35), profissional: "Dra. Inês Carvalho" },
    ],
    dados: { nif: "", numeroSns: "", seguro: "Médis", numeroBeneficiario: "" },
  };
}

/** Texto fictício dos documentos de demonstração (para o PDF). */
export const DEMO_DOC_BODY: Record<string, string> = {
  "demo-d1": "Declara-se, para os devidos efeitos, que Maria Antunes esteve presente em consulta nesta clínica no dia indicado, entre as 10:00 e as 10:45.",
  "demo-d2": "Atesta-se, para os devidos efeitos, que Maria Antunes foi observada em consulta no dia indicado. (Documento de demonstração, sem valor.)",
};
