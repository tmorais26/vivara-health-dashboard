import type { Tables } from "@/integrations/supabase/types";
import type { Cabecalho } from "@/lib/documentos";

export type RequisicaoDb = Tables<"requisicoes">;
export type EntidadeRequisicao = "particular" | "adse" | "seguro" | "outro";
export type ExameRequisitado = { nome: string };

export const ENTIDADES: EntidadeRequisicao[] = ["particular", "adse", "seguro", "outro"];

const NOME_ENTIDADE: Record<EntidadeRequisicao, string> = {
  particular: "Particular",
  adse: "ADSE",
  seguro: "Seguro de saúde",
  outro: "Outro subsistema",
};

// Requisição em PDF (sempre em português: uso em Portugal). Não serve para comparticipação do SNS.
export async function descarregarRequisicaoPdf(r: {
  id: string;
  emitida_em: string;
  entidade: string;
  entidade_nome: string | null;
  numero_beneficiario: string | null;
  exames: ExameRequisitado[];
  informacao_clinica: string | null;
  urgente: boolean;
  cabecalho: Cabecalho;
  utente: {
    nome: string;
    data_nascimento: string | null;
    nif: string | null;
    numero_sns: string | null;
  };
}) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const m = 20;
  const largura = 210 - m * 2;
  const c = r.cabecalho;
  let y = 22;

  const novaPagina = (precisa: number) => {
    if (y + precisa > 265) {
      pdf.addPage();
      y = 22;
    }
  };

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(12);
  pdf.text(c.nome, m, y);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9.5);
  pdf.setTextColor(70);
  for (const l of [c.funcao, c.cedula ? `Cédula profissional n.º ${c.cedula}` : "", c.local].filter(
    Boolean,
  )) {
    y += 5;
    pdf.text(l, m, y);
  }
  pdf.setTextColor(0);
  y += 6;
  pdf.setDrawColor(200);
  pdf.line(m, y, 210 - m, y);

  y += 13;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(14);
  pdf.text("Requisição de exames complementares", 105, y, { align: "center" });
  if (r.urgente) {
    y += 7;
    pdf.setFontSize(10);
    pdf.setTextColor(180, 30, 30);
    pdf.text("URGENTE", 105, y, { align: "center" });
    pdf.setTextColor(0);
  }

  // Utente e entidade
  y += 12;
  pdf.setFontSize(10);
  const dataNasc = r.utente.data_nascimento
    ? new Date(r.utente.data_nascimento).toLocaleDateString("pt-PT")
    : null;
  const entidade = NOME_ENTIDADE[r.entidade as EntidadeRequisicao] ?? r.entidade;
  const linhas: [string, string | null][] = [
    ["Utente", r.utente.nome],
    ["Data de nascimento", dataNasc],
    ["NIF", r.utente.nif],
    ["N.º de utente (SNS)", r.utente.numero_sns],
    ["Entidade responsável", r.entidade_nome ? `${entidade} — ${r.entidade_nome}` : entidade],
    ["N.º de beneficiário / apólice", r.numero_beneficiario],
  ];
  for (const [k, v] of linhas) {
    if (!v) continue;
    pdf.setFont("helvetica", "bold");
    pdf.text(`${k}:`, m, y);
    pdf.setFont("helvetica", "normal");
    pdf.text(pdf.splitTextToSize(v, largura - 55) as string[], m + 55, y);
    y += 6;
  }

  // Exames
  y += 6;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.text("Exames requisitados", m, y);
  y += 2;
  pdf.line(m, y, 210 - m, y);
  y += 6;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10.5);
  r.exames.forEach((e, i) => {
    const partes = pdf.splitTextToSize(`${i + 1}. ${e.nome}`, largura - 4) as string[];
    novaPagina(partes.length * 5.5);
    pdf.text(partes, m + 2, y);
    y += partes.length * 5.5 + 0.5;
  });

  if (r.informacao_clinica?.trim()) {
    y += 6;
    novaPagina(20);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.text("Informação clínica", m, y);
    y += 2;
    pdf.line(m, y, 210 - m, y);
    y += 6;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10.5);
    for (const l of pdf.splitTextToSize(r.informacao_clinica.trim(), largura) as string[]) {
      novaPagina(6);
      pdf.text(l, m, y);
      y += 5.5;
    }
  }

  novaPagina(45);
  y += 14;
  const data = new Date(r.emitida_em).toLocaleDateString("pt-PT", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  pdf.setFontSize(10.5);
  pdf.text(`${c.local ? `${c.local}, ` : ""}${data}`, m, y);
  y += 22;
  pdf.line(210 - m - 70, y, 210 - m, y);
  y += 5;
  pdf.setFontSize(9.5);
  pdf.text(c.nome, 210 - m - 35, y, { align: "center" });
  if (c.cedula) {
    y += 4.5;
    pdf.text(`Cédula n.º ${c.cedula}`, 210 - m - 35, y, { align: "center" });
  }

  pdf.setFontSize(7.5);
  pdf.setTextColor(130);
  pdf.text(
    "Requisição para realização em regime particular, ADSE, seguro ou outro subsistema. Não é válida para comparticipação pelo SNS.",
    105,
    282,
    { align: "center", maxWidth: 170 },
  );
  pdf.text(`Emitida na Vivara · ref. ${r.id.slice(0, 8).toUpperCase()}`, 105, 289, {
    align: "center",
  });
  pdf.save(`requisicao-exames-${r.id.slice(0, 8)}.pdf`);
}
