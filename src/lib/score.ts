// Score de longevidade: um indicador de acompanhamento pessoal, feito só com o
// que a app sabe (análises carregadas, altura e peso, Whoop). Não é diagnóstico.
// Cada pilar vai de 0 a 100 e diz de onde vem; o total é a média dos pilares
// que existem (pelo menos dois).

export type PilarId = "cardio" | "composicao" | "recuperacao";
export interface Pilar { id: PilarId; valor: number | null; falta?: string }
export interface Score { total: number | null; pilares: Pilar[] }

export const IMC_IDEAL: [number, number] = [18.5, 24.9];
export const MIN_MARCADORES_CARDIO = 3;

/** IMC → 0–100: 100 dentro do intervalo; menos 10 pontos por cada ponto fora. */
export function pontosImc(imc: number): number {
  const [a, b] = IMC_IDEAL;
  const fora = imc < a ? a - imc : imc > b ? imc - b : 0;
  return Math.max(0, Math.round(100 - fora * 10));
}

export function calcularScore(e: {
  cardio: { dentro: number; total: number } | null;
  imc: number | null;
  recuperacao30: number | null;
}): Score {
  const pilares: Pilar[] = [
    e.cardio && e.cardio.total >= MIN_MARCADORES_CARDIO
      ? { id: "cardio", valor: Math.round((e.cardio.dentro / e.cardio.total) * 100) }
      : { id: "cardio", valor: null, falta: "analises" },
    e.imc != null ? { id: "composicao", valor: pontosImc(e.imc) } : { id: "composicao", valor: null, falta: "medidas" },
    e.recuperacao30 != null ? { id: "recuperacao", valor: Math.round(e.recuperacao30) } : { id: "recuperacao", valor: null, falta: "whoop" },
  ];
  const vals = pilares.map((p) => p.valor).filter((v): v is number => v != null);
  return { total: vals.length >= 2 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null, pilares };
}
