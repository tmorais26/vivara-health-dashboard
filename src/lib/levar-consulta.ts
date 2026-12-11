// «Para levar à consulta»: a pessoa marca marcadores das suas análises e leva
// à consulta uma folha com a série de valores, tal como estão nos documentos.
// Só descreve (valor, data, laboratório); nunca interpreta nem sugere nada.
// Parte pura, sem rede nem browser, para se poder testar.

export const NOTA_MAX = 300;
export const MAX_ITEMS = 30;

export interface LevarItem { marker: string; nota: string; addedISO: string }
export interface PointLike { iso: string; value: number; unit: string; lab: string | null }

export interface ResumoMarcador {
  name: string;
  unit: string;
  n: number;
  /** AAAA-MM-DD da primeira e da última colheita. */
  from: string;
  to: string;
  /** «62 → 41 → 23 ng/mL» (valores por ordem de data). */
  seq: string;
  linhas: { iso: string; value: number; unit: string; lab: string | null }[];
  /** Referência impressa no laboratório, se existir. */
  ref: string | null;
}

export const fmtVal = (v: number, lang: "pt" | "en") => {
  const s = String(Math.round(v * 1000) / 1000);
  return lang === "pt" ? s.replace(".", ",") : s;
};

export function resumir(name: string, points: PointLike[], ref: string | null, lang: "pt" | "en"): ResumoMarcador | null {
  const linhas = points
    .filter((p) => Number.isFinite(p.value) && /^\d{4}-\d{2}-\d{2}/.test(p.iso))
    .map((p) => ({ iso: p.iso, value: p.value, unit: p.unit, lab: p.lab }))
    .sort((a, b) => a.iso.localeCompare(b.iso));
  if (linhas.length === 0) return null;
  const unit = linhas[linhas.length - 1].unit;
  const cleanRef = ref && ref.trim() && ref.trim() !== "—" ? ref.trim() : null;
  return {
    name, unit, n: linhas.length,
    from: linhas[0].iso.slice(0, 10), to: linhas[linhas.length - 1].iso.slice(0, 10),
    seq: `${linhas.map((l) => fmtVal(l.value, lang)).join(" → ")}${unit ? ` ${unit}` : ""}`,
    linhas, ref: cleanRef,
  };
}

// ─── Lista guardada (lida e escrita de forma defensiva) ───
export function parseItems(raw: string | null): LevarItem[] {
  if (!raw) return [];
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: LevarItem[] = [];
  for (const r of v) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (typeof o.marker !== "string" || !o.marker || seen.has(o.marker)) continue;
    seen.add(o.marker);
    out.push({
      marker: o.marker,
      nota: typeof o.nota === "string" ? o.nota.slice(0, NOTA_MAX) : "",
      addedISO: typeof o.addedISO === "string" ? o.addedISO : "",
    });
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

export const hasItem = (list: LevarItem[], marker: string) => list.some((i) => i.marker === marker);

export function addItem(list: LevarItem[], marker: string, now: Date): LevarItem[] {
  if (hasItem(list, marker) || list.length >= MAX_ITEMS) return list;
  return [...list, { marker, nota: "", addedISO: now.toISOString() }];
}
export const removeItem = (list: LevarItem[], marker: string) => list.filter((i) => i.marker !== marker);
export const setNota = (list: LevarItem[], marker: string, nota: string) =>
  list.map((i) => (i.marker === marker ? { ...i, nota: nota.slice(0, NOTA_MAX) } : i));
