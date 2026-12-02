import type { Tables } from "@/integrations/supabase/types";

export const euros = (v: number | null | undefined) =>
  (v ?? 0).toLocaleString("pt-PT", { style: "currency", currency: "EUR" });

// A faturação é da administração (dona/manager) e dos administrativos.
export const podeFaturar = (m: Tables<"membros"> | null | undefined) =>
  !!m && m.estado === "ativo" && (!!m.papel_admin || m.funcao === "administrativo");

// Gestão administrativa e financeira completa (cobranças, caixa, despesas, comissões, pagamentos
// online): só nas clínicas. O médico individual tem apenas os insights financeiros.
export const gestaoCompleta = (
  m: (Tables<"membros"> & { espaco: { tipo: string } }) | null | undefined,
) => podeFaturar(m) && m?.espaco.tipo === "clinica";

// Receção: quem gere a agenda de todos (administração e administrativos).
export const e_rececao = podeFaturar;

// Código AT do motivo de isenção de IVA: o indicado no serviço (M07, M10…) ou, por omissão,
// o do art. 9.º do CIVA (atos médicos).
export const codigoIsencaoCliente = (texto: string | null | undefined) =>
  (texto ?? "").match(/\bM\d{2}\b/)?.[0] ?? "M07";
