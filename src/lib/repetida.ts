// Análise repetida: a mesma colheita (mesmo dia e mesmo laboratório) já está
// guardada. Serve para avisar antes de guardar outra vez.
export interface UploadResumo { id: string; lab: string | null; collectedISO: string; uploadedISO: string; values: Array<{ marker: string | null; value: string }> }

export function analiseRepetida<T extends UploadResumo>(
  existentes: T[], nova: { lab: string | null; collectedISO: string | null; values: Array<{ marker: string | null; value: string }> },
): { anterior: T; iguais: number; total: number } | null {
  if (!nova.collectedISO) return null;
  const dia = nova.collectedISO.slice(0, 10);
  const mesmoLab = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  const cands = existentes.filter((u) => u.collectedISO.slice(0, 10) === dia && mesmoLab(u.lab, nova.lab));
  if (!cands.length) return null;
  // A mais parecida (mais valores iguais).
  const chave = (v: { marker: string | null; value: string }) => `${v.marker}=${Number(String(v.value).replace(",", "."))}`;
  const novos = new Set(nova.values.filter((v) => v.marker).map(chave));
  let melhor: { anterior: T; iguais: number; total: number } | null = null;
  for (const u of cands) {
    const iguais = u.values.filter((v) => v.marker && novos.has(chave(v))).length;
    if (!melhor || iguais > melhor.iguais) melhor = { anterior: u, iguais, total: novos.size };
  }
  return melhor;
}
