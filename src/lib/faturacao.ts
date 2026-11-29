import type { Tables } from "@/integrations/supabase/types";

export const euros = (v: number | null | undefined) =>
  (v ?? 0).toLocaleString("pt-PT", { style: "currency", currency: "EUR" });

// A faturação é da administração (dona/manager) e dos administrativos.
export const podeFaturar = (m: Tables<"membros"> | null | undefined) =>
  !!m && m.estado === "ativo" && (!!m.papel_admin || m.funcao === "administrativo");

// Receção: quem gere a agenda de todos (administração e administrativos).
export const e_rececao = podeFaturar;
