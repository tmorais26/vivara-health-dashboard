// Altura e peso: o que a pessoa introduziu na app tem prioridade; sem isso,
// vale o da Whoop. Cada valor diz de onde veio. O IMC calcula-se dos dois.

export type OrigemMedida = "utente" | "whoop" | "demo";
export interface Medida { v: number; origem: OrigemMedida; em?: string | null }
export interface MedidasUtente { altura_cm: number | null; peso_kg: number | null; atualizada_em: string | null }

export const LIMITES = { altura: [50, 250] as const, peso: [20, 400] as const };

/** Texto escrito pela pessoa → número (aceita vírgula). null = vazio; "erro" = fora do possível. */
export function lerMedida(txt: string, tipo: "altura" | "peso"): number | null | "erro" {
  const t = txt.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  const [min, max] = LIMITES[tipo];
  if (!Number.isFinite(n) || n < min || n > max) return "erro";
  return Math.round(n * 10) / 10;
}

export function escolherMedidas(
  utente: MedidasUtente | null,
  whoop: { heightCm: number | null; weightKg: number | null } | null,
  demo?: { heightCm: number; weightKg: number },
): { altura: Medida | null; peso: Medida | null; imc: number | null } {
  const pick = (u: number | null | undefined, w: number | null | undefined, d: number | undefined): Medida | null =>
    u != null ? { v: u, origem: "utente", em: utente?.atualizada_em ?? null }
      : w != null ? { v: w, origem: "whoop" }
      : d != null ? { v: d, origem: "demo" } : null;
  const altura = pick(utente?.altura_cm, whoop?.heightCm, demo?.heightCm);
  const peso = pick(utente?.peso_kg, whoop?.weightKg, demo?.weightKg);
  const imc = altura && peso ? Math.round((peso.v / ((altura.v / 100) ** 2)) * 10) / 10 : null;
  return { altura, peso, imc };
}
