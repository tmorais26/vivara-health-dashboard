// Plano do médico: chamadas às funções do portal, com a sessão da pessoa.
// A demonstração tem a mesma forma e vive em memória.
import { supabase } from "@/integrations/supabase/client";
import { addDaysKey, lisbonDayKey } from "./consultas";
import { asPassos, comFeito, type PassoPlano } from "./plano";

export interface PlanoApi {
  meuPlano(): Promise<PassoPlano[]>;
  marcar(id: string, dia: string, feito: boolean): Promise<void>;
}

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase as unknown as { rpc: Rpc }).rpc(fn, args);

export const realPlanoApi: PlanoApi = {
  async meuPlano() {
    const { data, error } = await rpc("meu_plano_app");
    if (error) throw new Error(error.message);
    return asPassos(data);
  },
  async marcar(id, dia, feito) {
    const { error } = await rpc("marcar_passo_plano", { p_passo: id, p_dia: dia, p_feito: feito });
    if (error) throw new Error(error.message);
  },
};

/** Demonstração: plano fictício da Dra. Inês Carvalho (Clínica Lumiar). */
export function createDemoPlanoApi(agora = new Date()): PlanoApi {
  const hoje = lisbonDayKey(agora);
  const base = { espacoId: "demo-lumiar", espacoNome: "Clínica Lumiar", profissional: "Dra. Inês Carvalho", estado: "ativo" as const };
  let passos: PassoPlano[] = [
    { ...base, id: "p1", tipo: "medicacao", texto: "Metformina 500 mg ao pequeno-almoço", frequencia: "1 vez por dia", dataAlvo: null, criadoEm: "2026-04-22T10:00:00Z", feitoHoje: true, diasFeitos7: 6 },
    { ...base, id: "p2", tipo: "medicacao", texto: "Vitamina D 2000 UI ao pequeno-almoço", frequencia: "1 vez por dia", dataAlvo: addDaysKey(hoje, 60), criadoEm: "2026-04-22T10:01:00Z", feitoHoje: false, diasFeitos7: 5 },
    { ...base, id: "p3", tipo: "habito", texto: "Caminhar 30 minutos", frequencia: "5 dias por semana", dataAlvo: null, criadoEm: "2026-04-22T10:02:00Z", feitoHoje: false, diasFeitos7: 3 },
    { ...base, id: "p4", tipo: "analise", texto: "Repetir ferritina e estradiol", frequencia: null, dataAlvo: addDaysKey(hoje, -3), criadoEm: "2026-04-22T10:03:00Z", feitoHoje: false, diasFeitos7: 0 },
    { ...base, id: "p5", tipo: "consulta", texto: "Consulta de revisão das análises", frequencia: null, dataAlvo: addDaysKey(hoje, 14), criadoEm: "2026-04-22T10:04:00Z", feitoHoje: false, diasFeitos7: 0 },
    { ...base, id: "p6", tipo: "analise", texto: "Hemograma de controlo", frequencia: null, dataAlvo: addDaysKey(hoje, -20), estado: "concluido", criadoEm: "2026-03-10T10:00:00Z", feitoHoje: false, diasFeitos7: 0 },
  ];
  return {
    async meuPlano() { return passos.map((p) => ({ ...p })); },
    async marcar(id, dia, feito) {
      if (dia !== hoje) return;
      passos = passos.map((p) => (p.id === id ? comFeito(p, feito) : p));
    },
  };
}
