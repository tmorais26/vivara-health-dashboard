// Folha «Para levar à consulta» em PDF (pdf-lib, no telemóvel).
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { wrap } from "./clinic.pdf";
import { fmtVal, type ResumoMarcador } from "./levar-consulta";
import { fmtMin, type Resumo30 } from "./whoop.dados";

export interface LevarPdfItem { resumo: ResumoMarcador; nota: string }

const A4 = { w: 595.28, h: 841.89 };
const M = 56;

const dia = (iso: string, lang: "pt" | "en") =>
  new Intl.DateTimeFormat(lang === "pt" ? "pt-PT" : "en-GB", { timeZone: "Europe/Lisbon", day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

export async function buildLevarPdf(items: LevarPdfItem[], opts: { nome?: string | null; quando: Date; lang: "pt" | "en"; whoop?: Resumo30 | null }): Promise<Uint8Array> {
  const { lang } = opts;
  const T = (pt: string, en: string) => (lang === "pt" ? pt : en);
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.12, 0.14);
  const muted = rgb(0.42, 0.45, 0.48);
  const width = A4.w - 2 * M;

  let page = doc.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const ensure = (need: number) => { if (y - need < M + 30) { page = doc.addPage([A4.w, A4.h]); y = A4.h - M; } };
  const text = (s: string, size: number, font = regular, color = ink, gap = 4) => {
    for (const line of wrap(s, font, size, width)) {
      ensure(size + gap);
      if (line) page.drawText(line, { x: M, y: y - size, size, font, color });
      y -= size + gap;
    }
  };

  text(T("Para levar à consulta", "To bring to my appointment"), 20, bold, ink, 8);
  const quando = new Intl.DateTimeFormat(lang === "pt" ? "pt-PT" : "en-GB", { timeZone: "Europe/Lisbon", day: "2-digit", month: "long", year: "numeric" }).format(opts.quando);
  text([opts.nome, quando].filter(Boolean).join(" · "), 10.5, regular, muted, 14);

  for (const { resumo: r, nota } of items) {
    ensure(70);
    text(r.name, 13, bold, ink, 4);
    text(`${r.seq}  ·  ${r.n} ${r.n === 1 ? T("análise", "result") : T("análises", "results")}  ·  ${dia(r.from, lang)}${r.from !== r.to ? ` - ${dia(r.to, lang)}` : ""}`, 10.5, regular, ink, 5);
    for (const l of r.linhas) {
      text(`${dia(l.iso, lang)}   ${fmtVal(l.value, lang)} ${l.unit}${l.lab ? `   (${l.lab})` : ""}`, 9.5, regular, muted, 2);
    }
    if (r.ref) text(`${T("Referência impressa no laboratório", "Reference printed by the lab")}: ${lang === "pt" ? r.ref.replace(/(\d)\.(\d)/g, "$1,$2") : r.ref}`, 9.5, regular, muted, 2);
    if (nota.trim()) { y -= 2; text(`${T("Nota minha", "My note")}: ${nota.trim()}`, 10, regular, ink, 3); }
    y -= 12;
  }

  const w = opts.whoop;
  if (w) {
    const n = (v: number | null, u: string) => (v == null ? "—" : `${fmtVal(v, lang)} ${u}`.trim());
    ensure(110);
    text(T(`Medido pela Whoop · médias dos últimos ${w.dias} dias`, `Measured by Whoop · ${w.dias}-day averages`), 13, bold, ink, 6);
    const linhas: Array<[string, string]> = [
      [T("Recuperação", "Recovery"), n(w.recovery, "%")],
      ["HRV", n(w.hrv, "ms")],
      [T("FC em repouso", "Resting heart rate"), n(w.rhr, "bpm")],
      ["SpO2", n(w.spo2, "%")],
      [T("Temperatura da pele", "Skin temperature"), n(w.skinTemp, "°C")],
      [T("Sono por noite", "Sleep per night"), w.sonoMin == null ? "—" : fmtMin(w.sonoMin, lang)],
      [T("Frequência respiratória (sono)", "Respiratory rate (sleep)"), n(w.respRate, T("/min", "/min"))],
      [T("Strain por dia", "Strain per day"), n(w.strain, "/ 21")],
      [T("Treinos registados", "Workouts recorded"), String(w.treinos)],
    ];
    for (const [k, v] of linhas) text(`${k}:  ${v}`, 10, regular, ink, 3);
    text(T("Valores do wearable da própria pessoa; não são medições clínicas.", "Values from the person's own wearable; not clinical measurements."), 9, regular, muted, 2);
    y -= 12;
  }

  ensure(60);
  y -= 6;
  text(T("Resumo feito pela própria pessoa, na app Vivara, a partir das análises que carregou. Os valores são os dos documentos, confirmados por ela. Não é um relatório clínico e não contém interpretação.",
         "Summary made by the person themselves in the Vivara app, from the lab results they uploaded. The values are those in the documents, confirmed by them. It is not a clinical report and contains no interpretation."), 8.5, regular, muted, 3);

  return doc.save();
}

export const levarPdfName = (quando: Date) => `Para-levar-a-consulta-${quando.toISOString().slice(0, 10)}.pdf`;
