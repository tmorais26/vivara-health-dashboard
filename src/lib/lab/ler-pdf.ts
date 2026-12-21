// Lê os valores de um relatório de análises em PDF, no browser (pdf.js), e transforma-os em
// linhas para o formulário «Registar análises». Nada sai do browser: não há pedidos de rede.
// Só funciona em PDF com texto (os que os laboratórios enviam por email). PDF digitalizados
// (fotografias) não têm texto: aí o médico escreve os valores à mão, como antes.
// O médico revê sempre os valores antes de guardar.
import { normalizarMarcador } from "@/lib/marcadores";
import { extractFromPdf, parseValues } from "./lab-parse";

export type LinhaLida = {
  marcador: string;
  valor: string;
  unidade: string;
  refMin: string;
  refMax: string;
  /** Valor fora do fisicamente plausível (provável erro de leitura): confirmar. */
  suspeito: boolean;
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

/** Intervalo de referência como vem no relatório ("70 - 100", "< 130", "> 40") → mínimo e máximo. */
export function lerReferencia(ref: string): { min: string; max: string } {
  const t = ref.replace(/,/g, ".").trim();
  const nums = t.match(/\d+(?:\.\d+)?/g) ?? [];
  const txt = (n: string | undefined) => (n ?? "").replace(".", ",");
  if (nums.length >= 2 && /[-–a]/.test(t)) return { min: txt(nums[0]), max: txt(nums[1]) };
  if (nums.length >= 1 && /^(<|≤|=<|inferior|até|ate|menor)/i.test(t))
    return { min: "", max: txt(nums[0]) };
  if (nums.length >= 1 && /^(>|≥|=>|superior|maior)/i.test(t))
    return { min: txt(nums[0]), max: "" };
  return { min: "", max: "" };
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
    const r = lerReferencia(v.ref);
    linhas.push({
      marcador: n,
      valor: v.value.replace(".", ","),
      unidade: v.unit,
      refMin: r.min,
      refMax: r.max,
      suspeito: v.suspect,
    });
  }
  return { linhas, laboratorio: doc.lab, dataColheita: doc.collectedISO, naoReconhecidas };
}
