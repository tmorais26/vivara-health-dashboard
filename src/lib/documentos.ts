import type { Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { urlVerificacao, type ImagemPdf } from "@/lib/identidade-profissional";

export type TipoDocumento = "presenca" | "acompanhante" | "atestado" | "relatorio" | "outro";
export type DocumentoEmitido = Tables<"documentos_emitidos">;
export type ModeloDocumento = Tables<"modelos_documento">;

// Tipos sem dados de saúde: a administrativa também os pode emitir.
export const TIPOS_ADMINISTRATIVOS: TipoDocumento[] = ["presenca", "acompanhante"];

export type Cabecalho = {
  nome: string;
  funcao: string;
  cedula: string | null;
  local: string;
  espaco: string;
};

// Modelos base. Os documentos são emitidos em português (uso em Portugal).
// Os campos entre {{ }} são preenchidos automaticamente; o que fica entre [ ] tem de ser escrito pelo profissional.
export const MODELOS_BASE: { id: string; tipo: TipoDocumento; titulo: string; corpo: string }[] = [
  {
    id: "base-presenca",
    tipo: "presenca",
    titulo: "Declaração de presença",
    corpo:
      "Declara-se, para os devidos efeitos, que {{utente.nome}}, nascido(a) em {{utente.data_nascimento}}, esteve presente em consulta de {{profissional.area}} no dia {{consulta.data}}, entre as {{consulta.hora_inicio}} e as {{consulta.hora_fim}}.",
  },
  {
    id: "base-acompanhante",
    tipo: "acompanhante",
    titulo: "Declaração de acompanhante",
    corpo:
      "Declara-se, para os devidos efeitos, que [nome do acompanhante] acompanhou {{utente.nome}} à consulta de {{profissional.area}} no dia {{consulta.data}}, entre as {{consulta.hora_inicio}} e as {{consulta.hora_fim}}.",
  },
  {
    id: "base-atestado",
    tipo: "atestado",
    titulo: "Atestado médico",
    corpo:
      "Atesto, sob compromisso de honra, que {{utente.nome}}, nascido(a) em {{utente.data_nascimento}}, [descrever a situação clínica ou a aptidão].\n\nPor ser verdade e me ter sido pedido, passo o presente atestado, que assino.",
  },
  {
    id: "base-relatorio",
    tipo: "relatorio",
    titulo: "Relatório médico",
    corpo:
      "Utente: {{utente.nome}}\nData de nascimento: {{utente.data_nascimento}}\n\nMotivo do relatório:\n[...]\n\nHistória clínica:\n[...]\n\nExame objetivo:\n[...]\n\nConclusão:\n[...]",
  },
  {
    id: "base-outro",
    tipo: "outro",
    titulo: "Declaração",
    corpo:
      "Declara-se, para os devidos efeitos, que {{utente.nome}}, nascido(a) em {{utente.data_nascimento}}, [...].",
  },
];

const dataPt = (d: Date) =>
  d.toLocaleDateString("pt-PT", { day: "2-digit", month: "2-digit", year: "numeric" });
const horaPt = (d: Date) => d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });

export function valoresCampos(opts: {
  utente: { nome: string; data_nascimento: string | null };
  consulta: { inicio: string; fim: string } | null;
  cabecalho: Cabecalho;
}): Record<string, string> {
  const { utente, consulta, cabecalho } = opts;
  return {
    "utente.nome": utente.nome,
    "utente.data_nascimento": utente.data_nascimento
      ? dataPt(new Date(utente.data_nascimento))
      : "[data de nascimento]",
    "consulta.data": consulta ? dataPt(new Date(consulta.inicio)) : "[data]",
    "consulta.hora_inicio": consulta ? horaPt(new Date(consulta.inicio)) : "[hora]",
    "consulta.hora_fim": consulta ? horaPt(new Date(consulta.fim)) : "[hora]",
    "profissional.nome": cabecalho.nome,
    "profissional.area": cabecalho.funcao || "[especialidade]",
    "profissional.cedula": cabecalho.cedula || "[cédula]",
    local: cabecalho.local || "[local]",
    data: dataPt(new Date()),
  };
}

export function preencher(corpo: string, valores: Record<string, string>) {
  return corpo.replace(/\{\{\s*([a-z_.]+)\s*\}\}/g, (m, k: string) => valores[k] ?? m);
}

// Ao guardar um texto já preenchido como modelo, volta a pôr os campos no lugar dos valores deste utente.
export function reverter(texto: string, valores: Record<string, string>) {
  const pares = Object.entries(valores)
    .filter(([, v]) => v.length >= 3 && !v.startsWith("["))
    .sort((a, b) => b[1].length - a[1].length);
  let r = texto;
  for (const [k, v] of pares) r = r.split(v).join(`{{${k}}}`);
  return r;
}

export const temPorPreencher = (texto: string) => /\[[^\]\n]{0,80}\]/.test(texto);

export type ExtrasPdf = {
  assinatura?: ImagemPdf | null;
  vinheta?: ImagemPdf | null;
  // Código de verificação (QR e endereço no rodapé).
  verificacao?: string | null;
  // Carimbo gerado com nome, função e cédula quando não há imagem da vinheta.
  carimbo?: boolean;
};

const nomeFicheiroDe = (titulo: string, id: string) =>
  `${titulo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .toLowerCase()}-${id.slice(0, 8)}.pdf`;

// Encaixa uma imagem numa caixa (mm), mantendo a proporção.
function encaixar(img: ImagemPdf, maxL: number, maxA: number) {
  const r = Math.min(maxL / img.largura, maxA / img.altura);
  return { l: img.largura * r, a: img.altura * r };
}

export async function gerarDocumentoPdf(
  doc: { id: string; titulo: string; corpo: string; emitido_em: string; cabecalho: Cabecalho },
  extras: ExtrasPdf = {},
): Promise<{ bytes: ArrayBuffer; nome: string }> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  pdf.setProperties({ title: doc.titulo, creator: "Vivara Health" });
  const margem = 22;
  const largura = 210 - margem * 2;
  const c = doc.cabecalho;
  let y = 24;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(12);
  pdf.text(c.nome, margem, y);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9.5);
  pdf.setTextColor(70);
  for (const linha of [
    c.funcao,
    c.cedula ? `Cédula profissional n.º ${c.cedula}` : "",
    c.local,
  ].filter(Boolean)) {
    y += 5;
    pdf.text(linha, margem, y);
  }
  pdf.setTextColor(0);
  y += 6;
  pdf.setDrawColor(200);
  pdf.line(margem, y, 210 - margem, y);

  y += 16;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(14);
  pdf.text(doc.titulo, 105, y, { align: "center" });

  y += 14;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  const limite = 236;
  const linhas: string[] = pdf.splitTextToSize(doc.corpo, largura);
  for (const linha of linhas) {
    if (y > limite) {
      pdf.addPage();
      y = 24;
    }
    pdf.text(linha, margem, y);
    y += 6;
  }

  // Bloco final (data, vinheta e assinatura) tem de caber inteiro antes do rodapé.
  if (y > 196) {
    pdf.addPage();
    y = 24;
  }
  y += 12;
  const data = new Date(doc.emitido_em).toLocaleDateString("pt-PT", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  pdf.text(`${c.local ? `${c.local}, ` : ""}${data}`, margem, y);

  // Assinatura (direita): imagem sobre a linha.
  const xAss = 210 - margem - 70;
  const topoBloco = y + 6;
  const yLinha = topoBloco + 26;
  if (extras.assinatura) {
    const { l, a } = encaixar(extras.assinatura, 62, 24);
    pdf.addImage(
      extras.assinatura.dataUrl,
      extras.assinatura.formato,
      xAss + 35 - l / 2,
      yLinha - a - 1,
      l,
      a,
      undefined,
      "FAST",
    );
  }
  pdf.setDrawColor(120);
  pdf.line(xAss, yLinha, 210 - margem, yLinha);
  pdf.setFontSize(9.5);
  pdf.text(c.nome, xAss + 35, yLinha + 5, { align: "center" });
  if (c.cedula) {
    pdf.setFontSize(8);
    pdf.setTextColor(90);
    pdf.text(`Cédula profissional n.º ${c.cedula}`, xAss + 35, yLinha + 9, { align: "center" });
    pdf.setTextColor(0);
  }

  // Vinheta (esquerda): imagem carregada pelo profissional ou carimbo com os dados profissionais.
  if (extras.vinheta) {
    const { l, a } = encaixar(extras.vinheta, 58, 28);
    pdf.addImage(
      extras.vinheta.dataUrl,
      extras.vinheta.formato,
      margem,
      topoBloco + 2,
      l,
      a,
      undefined,
      "FAST",
    );
  } else if (extras.carimbo && c.cedula) {
    const w = 62;
    const h = 24;
    const x0 = margem;
    const y0 = topoBloco + 3;
    pdf.setDrawColor(40, 60, 110);
    pdf.setLineWidth(0.5);
    pdf.roundedRect(x0, y0, w, h, 2, 2);
    pdf.setLineWidth(0.2);
    pdf.roundedRect(x0 + 1.2, y0 + 1.2, w - 2.4, h - 2.4, 1.5, 1.5);
    pdf.setTextColor(40, 60, 110);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.text(pdf.splitTextToSize(c.nome, w - 8)[0], x0 + w / 2, y0 + 7, { align: "center" });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    if (c.funcao)
      pdf.text(pdf.splitTextToSize(c.funcao, w - 8)[0], x0 + w / 2, y0 + 11.5, { align: "center" });
    pdf.setFontSize(8.5);
    pdf.setFont("helvetica", "bold");
    pdf.text(`Cédula n.º ${c.cedula}`, x0 + w / 2, y0 + 17, { align: "center" });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(6.5);
    pdf.text("Identificação profissional", x0 + w / 2, y0 + 21, { align: "center" });
    pdf.setTextColor(0);
    pdf.setDrawColor(0);
  }

  // Rodapé: QR de verificação na última página.
  pdf.setFontSize(7.5);
  pdf.setTextColor(120);
  if (extras.verificacao) {
    const QR = (await import("qrcode")).default;
    const url = urlVerificacao(extras.verificacao);
    const qr = await QR.toDataURL(url, { margin: 0, width: 240, errorCorrectionLevel: "M" });
    const lado = 18;
    const yQr = 297 - 12 - lado;
    pdf.addImage(qr, "PNG", margem, yQr, lado, lado);
    pdf.setFontSize(8);
    pdf.setTextColor(60);
    pdf.text("Verifique a autenticidade deste documento:", margem + lado + 4, yQr + 5);
    pdf.setTextColor(40, 60, 110);
    pdf.text(url, margem + lado + 4, yQr + 9.5);
    pdf.setTextColor(120);
    pdf.setFontSize(7.5);
    pdf.text(
      `Emitido na Vivara · ref. ${doc.id.slice(0, 8).toUpperCase()} · leia o QR ou abra o endereço`,
      margem + lado + 4,
      yQr + 14,
    );
  } else {
    pdf.text(`Documento emitido na Vivara · ref. ${doc.id.slice(0, 8).toUpperCase()}`, 105, 287, {
      align: "center",
    });
  }
  pdf.setTextColor(0);

  return { bytes: pdf.output("arraybuffer"), nome: nomeFicheiroDe(doc.titulo, doc.id) };
}

export function guardarPdf(bytes: ArrayBuffer | Blob, nome: string) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Documento já emitido: se o PDF foi guardado, descarrega esse ficheiro (é o que foi entregue);
// os documentos anteriores voltam a ser gerados a partir do texto guardado.
export async function descarregarDocumentoPdf(doc: {
  id: string;
  titulo: string;
  corpo: string;
  emitido_em: string;
  cabecalho: Cabecalho;
  pdf_path?: string | null;
  verificacao_token?: string | null;
}) {
  if (doc.pdf_path) {
    const { data } = await supabase.storage.from(BUCKET_DOCUMENTOS).download(doc.pdf_path);
    if (data) return guardarPdf(data, nomeFicheiroDe(doc.titulo, doc.id));
  }
  const { bytes, nome } = await gerarDocumentoPdf(doc, { verificacao: doc.verificacao_token });
  guardarPdf(bytes, nome);
}

export const BUCKET_DOCUMENTOS = "documentos-emitidos";
