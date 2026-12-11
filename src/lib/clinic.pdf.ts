// PDF das requisições e dos documentos emitidos pelo profissional.
// Funciona no servidor e no browser (pdf-lib não depende de Node).
// Usa as fontes base do PDF (WinAnsi), que cobrem o português; caracteres
// fora disso são trocados por equivalentes simples para não falhar.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export interface PdfCabecalho {
  nome?: string; funcao?: string; cedula?: string; espaco?: string; local?: string;
}

export interface RequisicaoPdf {
  kind: "requisicao";
  cabecalho: PdfCabecalho;
  utente: { nome: string; numeroSns?: string | null; nif?: string | null };
  entidade: string | null;            // "Médis", "ADSE", "Particular"…
  numeroBeneficiario: string | null;
  exames: string[];
  informacaoClinica: string | null;
  urgente: boolean;
  emitidaEm: string;
  demo?: boolean;
}

export interface DocumentoPdf {
  kind: "documento";
  cabecalho: PdfCabecalho;
  titulo: string;
  corpo: string;
  emitidoEm: string;
  demo?: boolean;
}

export type PdfInput = RequisicaoPdf | DocumentoPdf;

const A4 = { w: 595.28, h: 841.89 };
const M = 56;

/** Troca o que a codificação WinAnsi não tem (aspas tipográficas já tem; emojis, setas, etc. não). */
export function winAnsiSafe(s: string): string {
  return s
    .replace(/[‐-―]/g, "-")
    .replace(/[←-⇿]/g, "->")
    .replace(/ /g, " ")
    .replace(/[\t]/g, "  ")
    // Mantém Latin-1 e os poucos extra do WinAnsi (€ ‚ „ … † ‡ ‰ ‘ ’ “ ” • – —).
    .replace(/[^\n\x20-\x7E -ÿ€‚„…†‡‰‘’“”•–—]/g, "?");
}

export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of winAnsiSafe(text).split("\n")) {
    if (!para.trim()) { out.push(""); continue; }
    let line = "";
    for (const word of para.split(/\s+/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(tryLine, size) <= width) { line = tryLine; continue; }
      if (line) out.push(line);
      // Palavra maior do que a linha: parte-se.
      let w = word;
      while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
        let i = w.length - 1;
        while (i > 1 && font.widthOfTextAtSize(w.slice(0, i), size) > width) i--;
        out.push(w.slice(0, i)); w = w.slice(i);
      }
      line = w;
    }
    out.push(line);
  }
  return out;
}

const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "long", year: "numeric" }).format(new Date(iso));

export async function buildClinicPdf(input: PdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.12, 0.14);
  const muted = rgb(0.42, 0.45, 0.48);
  const width = A4.w - 2 * M;

  let page: PDFPage = doc.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const newPageIfNeeded = (need: number) => {
    if (y - need < M + 40) { page = doc.addPage([A4.w, A4.h]); y = A4.h - M; }
  };
  const lines = (text: string, opts: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number } = {}) => {
    const size = opts.size ?? 11; const font = opts.font ?? regular;
    for (const l of wrap(text, font, size, width)) {
      newPageIfNeeded(size + 4);
      page.drawText(l, { x: M, y: y - size, size, font, color: opts.color ?? ink });
      y -= size + (opts.gap ?? 5);
    }
  };
  const space = (h: number) => { y -= h; };
  const rule = () => {
    newPageIfNeeded(10);
    page.drawLine({ start: { x: M, y }, end: { x: A4.w - M, y }, thickness: 0.6, color: rgb(0.82, 0.84, 0.86) });
    y -= 12;
  };

  // Cabeçalho do profissional (o mesmo que o portal guardou ao emitir).
  const c = input.cabecalho ?? {};
  if (c.espaco) lines(c.espaco, { size: 13, font: bold, gap: 4 });
  const who = [c.nome, c.funcao].filter(Boolean).join(" · ");
  if (who) lines(who, { size: 10, color: muted, gap: 3 });
  const extra = [c.cedula ? `Cédula profissional ${c.cedula}` : "", c.local].filter(Boolean).join(" · ");
  if (extra) lines(extra, { size: 10, color: muted, gap: 3 });
  space(8); rule();

  if (input.kind === "requisicao") {
    lines(input.urgente ? "Requisição de exames · URGENTE" : "Requisição de exames", { size: 16, font: bold, gap: 8 });
    space(4);
    lines(`Utente: ${input.utente.nome}`, { font: bold });
    const ids = [
      input.utente.numeroSns ? `N.º SNS ${input.utente.numeroSns}` : "",
      input.utente.nif ? `NIF ${input.utente.nif}` : "",
    ].filter(Boolean).join(" · ");
    if (ids) lines(ids, { size: 10, color: muted });
    const ent = [input.entidade ? `Entidade: ${input.entidade}` : "", input.numeroBeneficiario ? `N.º beneficiário ${input.numeroBeneficiario}` : ""].filter(Boolean).join(" · ");
    if (ent) lines(ent, { size: 10, color: muted });
    space(10);
    lines("Exames", { size: 12, font: bold, gap: 6 });
    for (const e of input.exames) lines(`•  ${e}`);
    if (input.informacaoClinica?.trim()) {
      space(10);
      lines("Informação clínica", { size: 12, font: bold, gap: 6 });
      lines(input.informacaoClinica);
    }
    space(18);
    lines(`Emitida em ${fmtDate(input.emitidaEm)}.`, { size: 10, color: muted });
  } else {
    lines(input.titulo, { size: 16, font: bold, gap: 10 });
    space(4);
    lines(input.corpo, { gap: 6 });
    space(18);
    lines(`Emitido em ${fmtDate(input.emitidoEm)}.`, { size: 10, color: muted });
  }
  if (c.nome) {
    space(26);
    lines(c.nome, { font: bold, gap: 3 });
    if (c.funcao || c.cedula) lines([c.funcao, c.cedula ? `Cédula ${c.cedula}` : ""].filter(Boolean).join(" · "), { size: 10, color: muted });
  }

  // Rodapé em todas as páginas.
  const foot = input.demo
    ? "Documento de demonstração, sem validade. Gerado pela app Vivara."
    : "Documento emitido pelo profissional no portal Vivara e descarregado pelo utente na app.";
  for (const p of doc.getPages()) {
    p.drawText(winAnsiSafe(foot), { x: M, y: M - 20, size: 8, font: regular, color: muted });
  }
  doc.setTitle(winAnsiSafe(input.kind === "requisicao" ? "Requisição de exames" : input.titulo));
  doc.setProducer("Vivara");
  doc.setCreator("Vivara");
  return doc.save();
}
