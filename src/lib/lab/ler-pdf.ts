// Lê os valores de um relatório de análises em PDF, no browser (pdf.js), e transforma-os em
// linhas para o formulário «Registar análises». Nada sai do browser: não há pedidos de rede.
// Só funciona em PDF com texto (os que os laboratórios enviam por email). PDF digitalizados
// (fotografias) não têm texto: aí o médico escreve os valores à mão, como antes.
// O médico revê sempre os valores e as referências antes de guardar (e pode editá-los depois).
import { normalizarMarcador } from "@/lib/marcadores";
import { extractFromPdf, linhaDeDatas, parseLine, parseValues } from "./lab-parse";

/** Uma referência encontrada no relatório (por exemplo «Valor ideal: > 350»). */
export type OpcaoRef = {
  rotulo: string;
  min: string;
  max: string;
  /** Como vem no relatório. */ texto: string;
};

export type LinhaLida = {
  marcador: string;
  valor: string;
  unidade: string;
  refMin: string;
  refMax: string;
  /** Valor fora do fisicamente plausível (provável erro de leitura): confirmar. */
  suspeito: boolean;
  /** De onde veio a referência preenchida: da linha do valor, de uma linha seguinte, ou nenhuma. */
  origemRef: "linha" | "relatorio" | null;
  /** Referências encontradas nas linhas seguintes, para o médico escolher. */
  opcoesRef: OpcaoRef[];
};

export type LeituraPdf = {
  linhas: LinhaLida[];
  laboratorio: string | null;
  dataColheita: string | null;
  /** Linhas com valor que não foram reconhecidas como marcador. */
  naoReconhecidas: number;
};

// Nome da app → nome do catálogo do portal.
const PARA_CATALOGO: Record<string, string> = {
  "LDL-C": "Colesterol LDL",
  "HDL-C": "Colesterol HDL",
  Glicose: "Glicose em jejum",
  Triglicéridos: "Triglicerídeos",
  Insulina: "Insulina em jejum",
  ApoB: "Apolipoproteína B",
  "Lp(a)": "Lipoproteína(a)",
  "Vitamina D": "Vitamina D (25-OH)",
  "PCR-us": "PCR ultrassensível",
  Folato: "Ácido fólico",
  ALT: "ALT (TGP)",
  AST: "AST (TGO)",
  "Cortisol matinal": "Cortisol",
};

const NUM = String.raw`\d+(?:[.,]\d+)?`;
const txt = (n: string | undefined) => (n ?? "").replace(".", ",");

/** Intervalo de referência ("70 - 100", "< 130", "Até 1,30", "> 40") → mínimo e máximo. */
export function lerReferencia(ref: string): { min: string; max: string } {
  const t = ref.trim();
  const intervalo = new RegExp(`(${NUM})\\s*(?:-|–|—|a)\\s*(${NUM})`, "i").exec(t);
  if (intervalo) return { min: txt(intervalo[1]), max: txt(intervalo[2]) };
  const ate = new RegExp(
    `(?:<=?|≤|at[ée]|inferior\\s+a|menor\\s+(?:que|de))\\s*(${NUM})`,
    "i",
  ).exec(t);
  if (ate) return { min: "", max: txt(ate[1]) };
  const desde = new RegExp(`(?:>=?|≥|superior\\s+a|maior\\s+(?:que|de))\\s*(${NUM})`, "i").exec(t);
  if (desde) return { min: txt(desde[1]), max: "" };
  return { min: "", max: "" };
}

// Referência na própria linha do valor, depois da unidade: «… 1,15 mg/dL Até 1,30 1,12 1,37».
// Os números soltos que vêm a seguir são resultados anteriores e não contam.
function refNaLinha(raw: string, valor: string, unidade: string): { min: string; max: string } {
  const linha = raw.split("⏎").pop() ?? raw;
  const u = unidade ? linha.indexOf(unidade) : -1;
  const iv = linha.indexOf(valor.replace(".", ","));
  const depois =
    u >= 0 ? linha.slice(u + unidade.length) : iv >= 0 ? linha.slice(iv + valor.length) : "";
  const m = new RegExp(
    `^\\s*((?:<=?|≤|>=?|≥|at[ée]|inferior\\s+a|superior\\s+a)\\s*${NUM}|${NUM}\\s*(?:-|–|—)\\s*${NUM})`,
    "i",
  ).exec(depois);
  return m ? lerReferencia(m[1]) : { min: "", max: "" };
}

// Referências nas linhas a seguir ao valor, até ao próximo marcador: «Valor de referência: > 200»,
// «Desejável: < 100», «Aceitável: 100-120», ou só «3,10 - 4,90».
function refsSeguintes(lines: string[], inicio: number): OpcaoRef[] {
  const out: OpcaoRef[] = [];
  for (let j = inicio + 1; j < Math.min(lines.length, inicio + 10); j++) {
    const l = lines[j].trim();
    if (!l) continue;
    if (linhaDeDatas(l) || parseLine(l)) break; // começou outro bloco
    const rot = /^([^:\d<>≤≥]{2,60}):\s*(.+)$/.exec(l);
    const corpo = rot ? rot[2] : l;
    const r = lerReferencia(corpo);
    if (!r.min && !r.max) continue;
    // Só aceita linhas que são mesmo uma referência (o corpo é quase só o intervalo).
    if (corpo.replace(/[\d.,\s<>≤≥=–—-]|at[ée]|a\b/gi, "").length > 12) continue;
    out.push({ rotulo: rot ? rot[1].trim() : "", min: r.min, max: r.max, texto: corpo.trim() });
  }
  return out;
}

/**
 * Lê o PDF. `nomesExistentes` são os marcadores já registados neste utente: quando um deles
 * corresponde ao lido, usa-se esse nome, para os valores continuarem na mesma série.
 */
export async function lerPdfAnalises(file: File, nomesExistentes: string[]): Promise<LeituraPdf> {
  const doc = await extractFromPdf(file);
  const valores = parseValues(doc.lines);
  const existentes = new Map(nomesExistentes.map((n) => [normalizarMarcador(n), n]));
  const nome = (canon: string) => {
    const cat = PARA_CATALOGO[canon];
    return (
      existentes.get(normalizarMarcador(canon)) ??
      (cat ? existentes.get(normalizarMarcador(cat)) : undefined) ??
      cat ??
      canon
    );
  };
  const vistos = new Set<string>();
  const linhas: LinhaLida[] = [];
  let naoReconhecidas = 0;
  for (const v of valores) {
    if (!v.keep) continue;
    if (!v.marker) {
      naoReconhecidas++;
      continue;
    }
    const n = nome(v.marker);
    const chave = normalizarMarcador(n);
    if (vistos.has(chave)) continue; // o mesmo marcador duas vezes no relatório: fica o primeiro
    vistos.add(chave);

    // 1) a referência que a leitura já trouxe; 2) a da própria linha; 3) as das linhas seguintes.
    // Se a unidade foi convertida, as referências do relatório (noutra unidade) não se usam.
    const convertida = !!v.origUnit && v.origUnit !== v.unit;
    let ref = lerReferencia(v.ref);
    let origemRef: LinhaLida["origemRef"] = ref.min || ref.max ? "linha" : null;
    let opcoesRef: OpcaoRef[] = [];
    if (!origemRef && !convertida) {
      ref = refNaLinha(v.raw, v.origValue ?? v.value, v.origUnit ?? v.unit);
      if (ref.min || ref.max) origemRef = "linha";
    }
    if (!origemRef && !convertida) {
      const primeira = (v.raw.split("⏎").pop() ?? v.raw).trim();
      const i = doc.lines.findIndex((l) => l.trim() === primeira);
      opcoesRef = i >= 0 ? refsSeguintes(doc.lines, i) : [];
      // Uma só, ou uma chamada «Valor de referência»: fica preenchida (e o médico confirma).
      const escolhida =
        opcoesRef.length === 1
          ? opcoesRef[0]
          : opcoesRef.find((o) => /refer[êe]ncia|normal/i.test(o.rotulo));
      if (escolhida) {
        ref = { min: escolhida.min, max: escolhida.max };
        origemRef = "relatorio";
      }
    }

    linhas.push({
      marcador: n,
      valor: v.value.replace(".", ","),
      unidade: v.unit,
      refMin: ref.min,
      refMax: ref.max,
      suspeito: v.suspect,
      origemRef,
      opcoesRef: opcoesRef.length > 1 || origemRef === "relatorio" ? opcoesRef : [],
    });
  }
  return { linhas, laboratorio: doc.lab, dataColheita: doc.collectedISO, naoReconhecidas };
}
