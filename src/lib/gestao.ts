// Utilitários da gestão: períodos e exportação para Excel (CSV com ; e BOM, como o Excel em PT espera).
export type PeriodoGestao = "mes" | "mesPassado" | "trimestre" | "ano";

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function intervaloGestao(p: PeriodoGestao, hoje = new Date()) {
  const a = hoje.getFullYear();
  const m = hoje.getMonth();
  if (p === "mes") return { de: iso(new Date(a, m, 1)), ate: iso(new Date(a, m + 1, 0)) };
  if (p === "mesPassado") return { de: iso(new Date(a, m - 1, 1)), ate: iso(new Date(a, m, 0)) };
  if (p === "trimestre") {
    const t = Math.floor(m / 3) * 3;
    return { de: iso(new Date(a, t, 1)), ate: iso(new Date(a, t + 3, 0)) };
  }
  return { de: `${a}-01-01`, ate: `${a}-12-31` };
}

export const hojeIso = () => iso(new Date());

const celula = (v: unknown) => {
  const s =
    v === null || v === undefined
      ? ""
      : typeof v === "number"
        ? String(v).replace(".", ",")
        : String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function descarregarCsv(nome: string, cabecalho: string[], linhas: unknown[][]) {
  const texto = [cabecalho, ...linhas].map((l) => l.map(celula).join(";")).join("\n");
  const blob = new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const METODOS = [
  "numerario",
  "multibanco",
  "mbway",
  "cartao",
  "transferencia",
  "seguro",
  "outro",
] as const;
export const CATEGORIAS_DESPESA = [
  "renda",
  "material_clinico",
  "consumiveis",
  "equipamento",
  "servicos",
  "pessoal",
  "software",
  "marketing",
  "impostos",
  "outros",
] as const;
