// Chamadas às funções RPC do portal para as consultas do utente. Vão do
// telemóvel direto ao Supabase, com a sessão da pessoa: não há acesso às
// tabelas e a chave de serviço não é usada.
//
// A versão de demonstração (conta fictícia) tem a mesma forma, mas vive em
// memória e nunca chama o servidor.
import { supabase } from "@/integrations/supabase/client";
import {
  asClinicas, asConsultas, asMarcar, asPaginaMarcacao, asPedidos, asSlots, addDaysKey, lisbonDayKey, lisbonToIso, weekdayOfKey,
  type ClinicaApp, type ConsultaApp, type MarcarResultado, type PaginaMarcacao, type PedidoApp,
} from "./consultas";

export interface ConsultasApi {
  minhasConsultas(): Promise<ConsultaApp[]>;
  responder(token: string, vem: boolean): Promise<void>;
  vagasPorToken(token: string, de: string, ate: string): Promise<string[]>;
  reagendar(token: string, inicio: string): Promise<void>;
  meusPedidos(): Promise<PedidoApp[]>;
  minhasClinicas(): Promise<ClinicaApp[]>;
  paginaMarcacao(slug: string): Promise<PaginaMarcacao | null>;
  vagasOnline(slug: string, servico: string, profissional: string, de: string, ate: string): Promise<string[]>;
  marcar(slug: string, servico: string, profissional: string, inicio: string, nota: string): Promise<MarcarResultado>;
}

// O cliente gerado não conhece estas funções; chamamo-las pelo nome.
type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase as unknown as { rpc: Rpc }).rpc(fn, args);

async function call(fn: string, args?: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

export const realApi: ConsultasApi = {
  async minhasConsultas() { return asConsultas(await call("minhas_consultas_app")); },
  async responder(token, vem) { await call("responder_confirmacao", { p_token: token, p_vem: vem }); },
  async vagasPorToken(token, de, ate) { return asSlots(await call("vagas_por_token", { p_token: token, p_de: de, p_ate: ate })); },
  async reagendar(token, inicio) { await call("reagendar_por_token", { p_token: token, p_inicio: inicio }); },
  async meusPedidos() { return asPedidos(await call("meus_pedidos_app")); },
  async minhasClinicas() { return asClinicas(await call("minhas_clinicas_app")); },
  async paginaMarcacao(slug) { return asPaginaMarcacao(await call("pagina_marcacao", { p_slug: slug })); },
  async vagasOnline(slug, servico, profissional, de, ate) {
    return asSlots(await call("vagas_online", { p_slug: slug, p_servico: servico, p_profissional: profissional, p_de: de, p_ate: ate }));
  },
  async marcar(slug, servico, profissional, inicio, nota) {
    const r = asMarcar(await call("marcar_app", { p_slug: slug, p_servico: servico, p_profissional: profissional, p_inicio: inicio, p_nota: nota }));
    if (!r) throw new Error("resposta inesperada");
    return r;
  },
};

// ─── Demonstração ────────────────────────────────────
const sleep = (ms = 220) => new Promise((r) => setTimeout(r, ms));

/** Conta fictícia: duas clínicas com marcação online (uma automática, outra com confirmação) e um consultório sem. */
export function createDemoApi(now: () => Date = () => new Date()): ConsultasApi {
  const todayKey = () => lisbonDayKey(now());
  const at = (days: number, hhmm: string) => lisbonToIso(addDaysKey(todayKey(), days), hhmm);
  let seq = 0;
  const tok = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;

  const CLINICAS: ClinicaApp[] = [
    { id: "d-c1", nome: "Clínica Lumiar", slug: "clinica-lumiar", marcacaoOnline: true, marcacaoAuto: true },
    { id: "d-c2", nome: "Clínica Atlântico", slug: "clinica-atlantico", marcacaoOnline: true, marcacaoAuto: false },
    { id: "d-c3", nome: "Consultório Dr. Silva", slug: "consultorio-silva", marcacaoOnline: false, marcacaoAuto: false },
  ];
  const PAGINAS: Record<string, PaginaMarcacao> = {
    "clinica-lumiar": {
      espaco: "Clínica Lumiar", mensagem: "Marcações com pelo menos 24 horas de antecedência.", auto: true, dias: 60,
      servicos: [{ id: "s1", nome: "Consulta de acompanhamento", duracao: 30, preco: 60 }, { id: "s2", nome: "Revisão de análises", duracao: 45, preco: 80 }],
      profissionais: [{ id: "p1", nome: "Dra. Inês Carvalho", profissao: "Médica" }, { id: "p2", nome: "Dr. Rui Matos", profissao: "Médico" }], regra: "qualquer", bloqueio: null,
    },
    "clinica-atlantico": {
      espaco: "Clínica Atlântico", mensagem: null, auto: false, dias: 45,
      servicos: [{ id: "s3", nome: "Primeira consulta", duracao: 60, preco: null }],
      profissionais: [{ id: "p3", nome: "Dra. Sofia Lopes", profissao: "Nutricionista" }], regra: "qualquer", bloqueio: null,
    },
  };

  const consultas: ConsultaApp[] = [
    { id: "d1", clinica: "Clínica Lumiar", clinicaSlug: "clinica-lumiar", profissional: "Dra. Inês Carvalho", inicio: new Date(now().getTime() + 5 * 60_000).toISOString(), duracaoMin: 30, tipo: "video", estado: "agendada", confirmacao: "confirmada", videoLink: "https://meet.example.com/vivara-demo", token: tok(), podeAlterar: false, podeCancelar: true, canceladaPelaClinicaEm: null, podeRemarcar: false },
    { id: "d2", clinica: "Clínica Lumiar", clinicaSlug: "clinica-lumiar", profissional: "Dra. Inês Carvalho", inicio: at(12, "14:30"), duracaoMin: 45, tipo: "presencial", estado: "agendada", confirmacao: "pendente", videoLink: null, token: tok(), podeAlterar: true, podeCancelar: true, canceladaPelaClinicaEm: null, podeRemarcar: false },
    { id: "d3", clinica: "Consultório Dr. Silva", clinicaSlug: null, profissional: "Dr. Silva", inicio: at(20, "10:00"), duracaoMin: 30, tipo: "presencial", estado: "agendada", confirmacao: "pendente", videoLink: null, token: tok(), podeAlterar: false, podeCancelar: true, canceladaPelaClinicaEm: null, podeRemarcar: false },
    { id: "d4", clinica: "Clínica Lumiar", clinicaSlug: "clinica-lumiar", profissional: "Dra. Inês Carvalho", inicio: at(-38, "10:00"), duracaoMin: 45, tipo: "presencial", estado: "realizada", confirmacao: "confirmada", videoLink: null, token: tok(), podeAlterar: false, podeCancelar: false, canceladaPelaClinicaEm: null, podeRemarcar: false },
    { id: "d6", clinica: "Clínica Lumiar", clinicaSlug: "clinica-lumiar", profissional: "Dr. Rui Matos", inicio: at(3, "09:30"), duracaoMin: 30, tipo: "presencial", estado: "cancelada", confirmacao: "pendente", videoLink: null, token: tok(), podeAlterar: false, podeCancelar: false, canceladaPelaClinicaEm: new Date(now().getTime() - 26 * 3600_000).toISOString(), podeRemarcar: true },
    { id: "d5", clinica: "Clínica Lumiar", clinicaSlug: "clinica-lumiar", profissional: "Dr. Rui Matos", inicio: at(-96, "11:00"), duracaoMin: 30, tipo: "presencial", estado: "cancelada", confirmacao: "desmarcada", videoLink: null, token: tok(), podeAlterar: false, podeCancelar: false, canceladaPelaClinicaEm: null, podeRemarcar: false },
  ];
  const pedidos: PedidoApp[] = [
    { id: "dp1", clinica: "Clínica Atlântico", profissional: "Dra. Sofia Lopes", servico: "Primeira consulta", inicio: at(9, "10:00"), estado: "pendente" },
    { id: "dp2", clinica: "Clínica Atlântico", profissional: "Dra. Sofia Lopes", servico: "Primeira consulta", inicio: at(6, "15:00"), estado: "recusada" },
  ];
  const taken = new Set<string>();

  /** Vagas fictícias: dias úteis, 09:00–12:30 e 14:00–17:30, com algumas horas ocupadas e uns dias cheios. */
  const slotsBetween = (de: string, ate: string, step: number, from: string): string[] => {
    const out: string[] = [];
    for (let k = de; k <= ate; k = addDaysKey(k, 1)) {
      const wd = weekdayOfKey(k);
      if (wd === 0 || wd === 6) continue;
      const n = Number(k.slice(-2)) + Number(k.slice(5, 7));
      if (n % 5 === 0) continue; // dia cheio
      for (const [h0, h1] of [[9, 12.5], [14, 17.5]]) {
        for (let t = h0 * 60; t <= h1 * 60; t += step) {
          const hhmm = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
          if ((t / 30 + n) % 3 === 0) continue; // ocupada
          const iso = lisbonToIso(k, hhmm);
          if (iso > from && !taken.has(iso)) out.push(iso);
        }
      }
    }
    return out;
  };
  const minFrom = () => new Date(now().getTime() + 24 * 3600_000).toISOString();

  return {
    async minhasConsultas() { await sleep(); return consultas.map((c) => ({ ...c })); },
    async responder(token, vem) {
      await sleep();
      const c = consultas.find((x) => x.token === token);
      if (!c) throw new Error("Ligação inválida");
      c.confirmacao = vem ? "confirmada" : "desmarcada";
      if (!vem) { c.estado = "cancelada"; c.podeAlterar = false; c.podeCancelar = false; c.videoLink = null; }
    },
    async vagasPorToken(token, de, ate) {
      await sleep();
      if (!consultas.some((x) => x.token === token)) throw new Error("Ligação inválida");
      return slotsBetween(de, ate, 30, minFrom());
    },
    async reagendar(token, inicio) {
      await sleep();
      const c = consultas.find((x) => x.token === token);
      if (!c) throw new Error("Ligação inválida");
      if (!slotsBetween(lisbonDayKey(inicio), lisbonDayKey(inicio), 30, minFrom()).includes(inicio)) throw new Error("Esta vaga já não está disponível. Escolha outra.");
      c.inicio = inicio;
      // Remarcada depois de cancelada pelo consultório: volta a agendada.
      if (c.estado === "cancelada") { c.estado = "agendada"; c.confirmacao = "pendente"; c.canceladaPelaClinicaEm = null; c.podeRemarcar = false; c.podeAlterar = true; c.podeCancelar = true; }
    },
    async meusPedidos() { await sleep(); return pedidos.map((p) => ({ ...p })); },
    async minhasClinicas() { await sleep(); return CLINICAS.map((c) => ({ ...c })); },
    async paginaMarcacao(slug) { await sleep(); return PAGINAS[slug] ? structuredClone(PAGINAS[slug]) : null; },
    async vagasOnline(slug, servico, _prof, de, ate) {
      await sleep();
      const p = PAGINAS[slug];
      const s = p?.servicos.find((x) => x.id === servico);
      if (!p || !s) return [];
      return slotsBetween(de, ate, s.duracao >= 60 ? 60 : 30, minFrom());
    },
    async marcar(slug, servico, prof, inicio, _nota) {
      await sleep(350);
      const p = PAGINAS[slug];
      const s = p?.servicos.find((x) => x.id === servico);
      const pr = p?.profissionais.find((x) => x.id === prof);
      if (!p || !s || !pr) throw new Error("Serviço indisponível");
      if (pedidos.filter((x) => x.estado === "pendente").length >= 3) throw new Error("Demasiados pedidos. Contacte diretamente a clínica.");
      if (taken.has(inicio) || !slotsBetween(lisbonDayKey(inicio), lisbonDayKey(inicio), s.duracao >= 60 ? 60 : 30, minFrom()).includes(inicio)) {
        throw new Error("Esta vaga já não está disponível. Escolha outra.");
      }
      taken.add(inicio);
      if (p.auto) {
        const token = tok();
        consultas.push({ id: `dn${seq}`, clinica: p.espaco, clinicaSlug: slug, profissional: pr.nome, inicio, duracaoMin: s.duracao, tipo: "presencial", estado: "agendada", confirmacao: "pendente", videoLink: null, token, podeAlterar: true, podeCancelar: true, canceladaPelaClinicaEm: null, podeRemarcar: false });
        return { estado: "marcada", token };
      }
      pedidos.push({ id: `dp${++seq}`, clinica: p.espaco, profissional: pr.nome, servico: s.nome, inicio, estado: "pendente" });
      return { estado: "pendente", token: null };
    },
  };
}
