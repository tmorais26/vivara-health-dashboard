// Consultas do utente, marcação e alteração.
//
// Tudo vem das funções RPC do portal, chamadas com a sessão da pessoa (não há
// acesso direto às tabelas). Este ficheiro é puro: tipos, leitura defensiva das
// respostas, datas no fuso Europe/Lisbon e tradução dos erros. Testável sem rede.

export const LISBON = "Europe/Lisbon";

// ─── Tipos ───────────────────────────────────────────
export type Confirmacao = "pendente" | "confirmada" | "desmarcada";

export interface ConsultaApp {
  /** Só para chaves de lista; nunca se mostra. */
  id: string;
  clinica: string;
  /** Preenchido só se a clínica permite marcação online. */
  clinicaSlug: string | null;
  profissional: string;
  inicio: string;
  duracaoMin: number;
  tipo: "presencial" | "video";
  estado: string;
  confirmacao: Confirmacao;
  videoLink: string | null;
  token: string;
  podeAlterar: boolean;
  podeCancelar: boolean;
  /** Quando o consultório a cancelou (null se foi o utente a desmarcar). */
  canceladaPelaClinicaEm: string | null;
  /** O utente pode escolher nova hora (até 30 dias depois do cancelamento). */
  podeRemarcar: boolean;
}

/** Cancelada pelo consultório nos últimos 30 dias (para o aviso e o botão «Escolher nova hora»). */
export function canceladaPelaClinica(c: ConsultaApp, now: Date = new Date()): boolean {
  if (c.estado !== "cancelada" || !c.canceladaPelaClinicaEm) return false;
  const t = Date.parse(c.canceladaPelaClinicaEm);
  return Number.isFinite(t) && now.getTime() - t <= 30 * 86_400_000 && t <= now.getTime() + 60_000;
}

export interface PedidoApp {
  id: string;
  clinica: string;
  profissional: string;
  servico: string;
  inicio: string;
  estado: "pendente" | "recusada";
}

export interface ClinicaApp {
  id: string;
  nome: string;
  slug: string;
  marcacaoOnline: boolean;
  marcacaoAuto: boolean;
}

export interface ServicoMarcacao { id: string; nome: string; duracao: number; preco: number | null }
export interface ProfissionalMarcacao { id: string; nome: string; profissao: string | null }
export interface PaginaMarcacao {
  espaco: string;
  mensagem: string | null;
  auto: boolean;
  /** Até quantos dias à frente se pode marcar. */
  dias: number;
  servicos: ServicoMarcacao[];
  profissionais: ProfissionalMarcacao[];
  /** Regra da clínica para quem marca pela app (definida no portal). */
  regra: "qualquer" | "meu_medico" | "primeira_livre";
  /** Preenchido pelo portal quando esta pessoa não pode marcar já (ainda sem médico que a siga). */
  bloqueio: "sem_medico" | null;
}

export interface MarcarResultado { estado: "marcada" | "pendente"; token: string | null }

// ─── Leitura defensiva das respostas ─────────────────
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
const validIso = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(new Date(v).getTime());

export function asConfirmacao(v: unknown): Confirmacao {
  // A base de dados guarda «nao_vem» quando o utente desmarca.
  if (v === "confirmada") return "confirmada";
  if (v === "desmarcada" || v === "nao_vem") return "desmarcada";
  return "pendente";
}

export function asConsultas(rows: unknown): ConsultaApp[] {
  if (!Array.isArray(rows)) return [];
  const out: ConsultaApp[] = [];
  for (const r of rows) {
    if (!isObj(r) || !validIso(r.inicio) || typeof r.token !== "string" || typeof r.consulta_id !== "string") continue;
    out.push({
      id: r.consulta_id,
      clinica: str(r.espaco_nome),
      clinicaSlug: typeof r.espaco_slug === "string" && r.espaco_slug ? r.espaco_slug : null,
      profissional: str(r.profissional),
      inicio: r.inicio,
      duracaoMin: num(r.duracao_min, 30),
      tipo: r.tipo === "video" ? "video" : "presencial",
      estado: str(r.estado),
      confirmacao: asConfirmacao(r.confirmacao),
      videoLink: safeVideoLink(typeof r.video_link === "string" ? r.video_link : null),
      token: r.token,
      podeAlterar: r.pode_alterar === true,
      podeCancelar: r.pode_cancelar === true,
      canceladaPelaClinicaEm: validIso(r.cancelada_pela_clinica_em) ? r.cancelada_pela_clinica_em : null,
      podeRemarcar: r.pode_remarcar === true,
    });
  }
  return out;
}

export function asPedidos(rows: unknown): PedidoApp[] {
  if (!Array.isArray(rows)) return [];
  const out: PedidoApp[] = [];
  for (const r of rows) {
    if (!isObj(r) || !validIso(r.inicio) || typeof r.pedido_id !== "string") continue;
    if (r.estado !== "pendente" && r.estado !== "recusada") continue;
    out.push({ id: r.pedido_id, clinica: str(r.espaco_nome), profissional: str(r.profissional), servico: str(r.servico), inicio: r.inicio, estado: r.estado });
  }
  return out.sort((a, b) => a.inicio.localeCompare(b.inicio));
}

export function asClinicas(rows: unknown): ClinicaApp[] {
  if (!Array.isArray(rows)) return [];
  const out: ClinicaApp[] = [];
  for (const r of rows) {
    if (!isObj(r) || typeof r.espaco_id !== "string" || typeof r.slug !== "string") continue;
    out.push({ id: r.espaco_id, nome: str(r.nome), slug: r.slug, marcacaoOnline: r.marcacao_online === true, marcacaoAuto: r.marcacao_auto === true });
  }
  return out;
}

export function asPaginaMarcacao(v: unknown): PaginaMarcacao | null {
  if (!isObj(v)) return null;
  const servicos: ServicoMarcacao[] = [];
  if (Array.isArray(v.servicos)) for (const s of v.servicos) {
    if (!isObj(s) || typeof s.id !== "string" || !str(s.nome)) continue;
    servicos.push({ id: s.id, nome: str(s.nome), duracao: num(s.duracao, 30), preco: s.preco == null ? null : num(s.preco, NaN) });
  }
  const profissionais: ProfissionalMarcacao[] = [];
  if (Array.isArray(v.profissionais)) for (const p of v.profissionais) {
    if (!isObj(p) || typeof p.id !== "string" || !str(p.nome)) continue;
    profissionais.push({ id: p.id, nome: str(p.nome), profissao: str(p.profissao) || null });
  }
  return {
    espaco: str(v.espaco), mensagem: str(v.mensagem).trim() || null, auto: v.auto === true,
    dias: Math.max(1, Math.min(365, Math.round(num(v.dias, 60)))),
    servicos: servicos.map((s) => ({ ...s, preco: s.preco !== null && Number.isNaN(s.preco) ? null : s.preco })),
    profissionais,
    regra: v.regra === "meu_medico" || v.regra === "primeira_livre" ? v.regra : "qualquer",
    bloqueio: v.bloqueio === "sem_medico" ? "sem_medico" : null,
  };
}

export function asSlots(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter(validIso))].sort();
}

export function asMarcar(v: unknown): MarcarResultado | null {
  if (!isObj(v) || (v.estado !== "marcada" && v.estado !== "pendente")) return null;
  return { estado: v.estado, token: typeof v.token === "string" ? v.token : null };
}

/** Só aceitamos links https sem espaços (como a restrição do portal). */
export function safeVideoLink(link: string | null | undefined): string | null {
  if (!link) return null;
  const s = link.trim();
  if (!/^https:\/\/\S+$/.test(s) || s.length > 500) return null;
  try { return new URL(s).protocol === "https:" ? s : null; } catch { return null; }
}

// ─── Próximas e anteriores ───────────────────────────
const endOf = (c: ConsultaApp) => new Date(c.inicio).getTime() + c.duracaoMin * 60_000;

/** «Próximas»: agendadas que ainda não terminaram (a que está a decorrer conta, para se poder entrar na videochamada). */
export function splitConsultasApp(list: ConsultaApp[], now: Date = new Date()) {
  const upcoming = list.filter((c) => c.estado === "agendada" && endOf(c) > now.getTime())
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const past = list.filter((c) => !upcoming.includes(c)).sort((a, b) => b.inicio.localeCompare(a.inicio));
  return { upcoming, past };
}

// ─── Datas no fuso de Lisboa ─────────────────────────
const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: LISBON, year: "numeric", month: "2-digit", day: "2-digit" });
/** AAAA-MM-DD do dia em Lisboa. */
export const lisbonDayKey = (d: string | Date) => keyFmt.format(typeof d === "string" ? new Date(d) : d);

/** Soma dias a uma data AAAA-MM-DD (sem depender do fuso do dispositivo). */
export function addDaysKey(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n, 12));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}
export const diffDaysKey = (a: string, b: string) => {
  const t = (k: string) => { const [y, m, d] = k.split("-").map(Number); return Date.UTC(y, m - 1, d, 12); };
  return Math.round((t(b) - t(a)) / 86_400_000);
};

/** Dia da semana (0 = domingo) de uma data AAAA-MM-DD. */
export const weekdayOfKey = (key: string) => { const [y, m, d] = key.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); };

/** Intervalo [de, ate] de uma janela de `size` dias a partir de `startKey`, sem passar de `maxKey`. */
export function windowRange(startKey: string, size: number, maxKey?: string) {
  const n = Math.min(Math.max(1, Math.floor(size)), 31); // a função aceita até 31 dias por pedido
  let ate = addDaysKey(startKey, n - 1);
  if (maxKey && ate > maxKey) ate = maxKey;
  return { de: startKey, ate };
}

/** Converte data AAAA-MM-DD + hora HH:mm de Lisboa para um instante (ISO, UTC). */
export function lisbonToIso(dayKey: string, hhmm: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: LISBON, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  return new Date(guess - (asUtc - guess)).toISOString();
}

/** Agrupa horas por dia (em Lisboa), por ordem. */
export function groupSlotsByDay(slots: string[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const s of [...slots].sort()) {
    const k = lisbonDayKey(s);
    const arr = m.get(k);
    if (arr) arr.push(s); else m.set(k, [s]);
  }
  return m;
}

/** Os dias da janela, cada um com as suas horas (vazio = sem vagas, fica desativado). */
export function dayStrip(startKey: string, endKey: string, slots: string[]) {
  const by = groupSlotsByDay(slots);
  const out: { key: string; slots: string[] }[] = [];
  for (let k = startKey; k <= endKey && out.length < 31; k = addDaysKey(k, 1)) out.push({ key: k, slots: by.get(k) ?? [] });
  return out;
}

// ─── Erros do servidor → texto para a pessoa ─────────
export type ConsultaErro = "so_medico" | "sem_medico" | "vaga" | "demasiados" | "sem_ligacao" | "indisponivel" | "passou" | "ligacao" | "nao_alteravel" | "outro";

export function classifyError(message: string | null | undefined): ConsultaErro {
  const m = (message ?? "").toLowerCase();
  if (m.includes("só pode marcar com o seu médico") || m.includes("so pode marcar com o seu medico")) return "so_medico";
  if (m.includes("primeira consulta") && m.includes("clínica")) return "sem_medico";
  if (m.includes("vaga já não está disponível") || m.includes("vaga ja nao esta disponivel")) return "vaga";
  if (m.includes("demasiados pedidos")) return "demasiados";
  if (m.includes("não está ligada a esta clínica") || m.includes("nao esta ligada a esta clinica")) return "sem_ligacao";
  if (m.includes("indisponível") || m.includes("indisponivel")) return "indisponivel";
  if (m.includes("já passou") || m.includes("ja passou")) return "passou";
  if (m.includes("ligação inválida") || m.includes("ligacao invalida")) return "ligacao";
  if (m.includes("já não pode ser alterada") || m.includes("ja nao pode ser alterada")) return "nao_alteravel";
  return "outro";
}

export const ERRO_TEXT: Record<ConsultaErro, { pt: string; en: string }> = {
  so_medico: { pt: "Nesta clínica só pode marcar com o seu médico. Volte atrás e escolha-o.", en: "At this clinic you can only book with your own doctor. Go back and choose them." },
  sem_medico: { pt: "Para a primeira consulta, contacte a clínica.", en: "For your first appointment, please contact the clinic." },
  vaga: { pt: "Esta vaga já não está disponível. Escolha outra.", en: "This slot is no longer available. Please choose another." },
  demasiados: { pt: "Demasiados pedidos. Contacte diretamente a clínica.", en: "Too many requests. Please contact the clinic directly." },
  sem_ligacao: { pt: "A sua conta não está ligada a esta clínica.", en: "Your account isn't linked to this clinic." },
  indisponivel: { pt: "Esta opção já não está disponível. Volte atrás e escolha de novo.", en: "This option is no longer available. Go back and choose again." },
  passou: { pt: "Esta consulta já passou.", en: "This appointment has already passed." },
  ligacao: { pt: "Não encontrámos esta consulta. Atualize a lista.", en: "We couldn't find this appointment. Refresh the list." },
  nao_alteravel: { pt: "Esta consulta já não pode ser alterada por aqui. Contacte a clínica.", en: "This appointment can no longer be changed here. Please contact the clinic." },
  outro: { pt: "Não foi possível concluir. Tente de novo.", en: "Couldn't complete this. Please try again." },
};
