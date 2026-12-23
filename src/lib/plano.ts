// Plano do médico: os passos que o médico combinou na consulta e aprovou no
// portal (meu_plano_app). A app só mostra e deixa marcar «feito hoje»; não
// cria, não edita e não interpreta passos.

export type TipoPasso = "medicacao" | "habito" | "analise" | "consulta" | "outro";

export interface PassoPlano {
  id: string;
  espacoId: string;
  espacoNome: string;
  profissional: string;
  tipo: TipoPasso;
  texto: string;
  frequencia: string | null;
  /** Hábitos e medicação: até quando. Análise e consulta: quando fazer. AAAA-MM-DD. */
  dataAlvo: string | null;
  estado: "ativo" | "concluido";
  criadoEm: string;
  feitoHoje: boolean;
  diasFeitos7: number;
}

const TIPOS: TipoPasso[] = ["medicacao", "habito", "analise", "consulta", "outro"];
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** Linhas de meu_plano_app → passos. Ignora linhas sem id ou sem texto. */
export function asPassos(raw: unknown): PassoPlano[] {
  if (!Array.isArray(raw)) return [];
  const out: PassoPlano[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const id = str(r?.id), texto = str(r?.texto).trim();
    if (!id || !texto) continue;
    const tipo = TIPOS.includes(r.tipo as TipoPasso) ? (r.tipo as TipoPasso) : "outro";
    const data = str(r.data_alvo).slice(0, 10);
    out.push({
      id, texto, tipo,
      espacoId: str(r.espaco_id), espacoNome: str(r.espaco_nome).trim(),
      profissional: str(r.profissional).trim(),
      frequencia: str(r.frequencia).trim() || null,
      dataAlvo: /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : null,
      estado: r.estado === "concluido" ? "concluido" : "ativo",
      criadoEm: str(r.criado_em),
      feitoHoje: r.feito_hoje === true,
      diasFeitos7: Math.max(0, Math.min(7, Number(r.dias_feitos_7) || 0)),
    });
  }
  return out;
}

export interface PassoAFazer extends PassoPlano { atrasado: boolean }

export interface PlanoOrganizado {
  /** Medicação e hábitos em vigor, com «feito hoje». */
  hoje: PassoPlano[];
  /** Análises e consultas (e outros) em vigor, por data; sem data no fim. */
  aFazer: PassoAFazer[];
  concluidos: PassoPlano[];
}

/** `hoje` é o dia de Lisboa (AAAA-MM-DD). */
export function organizarPlano(passos: PassoPlano[], hoje: string): PlanoOrganizado {
  const ativos = passos.filter((p) => p.estado === "ativo");
  const porCriacao = (a: PassoPlano, b: PassoPlano) => a.criadoEm.localeCompare(b.criadoEm);
  const hojeL = ativos.filter((p) => p.tipo === "medicacao" || p.tipo === "habito")
    .sort((a, b) => (a.tipo === b.tipo ? porCriacao(a, b) : a.tipo === "medicacao" ? -1 : 1));
  const aFazer = ativos.filter((p) => p.tipo !== "medicacao" && p.tipo !== "habito")
    .map((p) => ({ ...p, atrasado: !!p.dataAlvo && p.dataAlvo < hoje }))
    .sort((a, b) => (a.dataAlvo && b.dataAlvo ? a.dataAlvo.localeCompare(b.dataAlvo) : a.dataAlvo ? -1 : b.dataAlvo ? 1 : porCriacao(a, b)));
  const concluidos = passos.filter((p) => p.estado === "concluido").sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  return { hoje: hojeL, aFazer, concluidos };
}

/** Marcar/desmarcar hoje e acertar a contagem dos últimos 7 dias. */
export function comFeito(p: PassoPlano, feito: boolean): PassoPlano {
  if (p.feitoHoje === feito) return p;
  return { ...p, feitoHoje: feito, diasFeitos7: Math.max(0, Math.min(7, p.diasFeitos7 + (feito ? 1 : -1))) };
}
