// Chamadas RPC dos pagamentos, com a sessão do utente (sem acesso às tabelas).
// A demonstração tem a mesma forma e não chama o servidor.
import { supabase } from "@/integrations/supabase/client";
import { asDetalhePagamento, asPagamentos, type DetalhePagamento, type PagamentoApp } from "./pagamentos";

export interface PagamentosApi {
  meusPagamentos(): Promise<PagamentoApp[]>;
  detalhe(token: string): Promise<DetalhePagamento | null>;
  /** Só na demonstração: o que acontece ao carregar em «Pagar». */
  demo?: boolean;
}

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase as unknown as { rpc: Rpc }).rpc(fn, args);

export const realPagamentosApi: PagamentosApi = {
  async meusPagamentos() {
    const { data, error } = await rpc("meus_pagamentos_app");
    if (error) throw new Error(error.message);
    return asPagamentos(data);
  },
  async detalhe(token) {
    const { data, error } = await rpc("pedido_pagamento_por_token", { p_token: token });
    if (error) throw new Error(error.message);
    return asDetalhePagamento(data);
  },
};

export function createDemoPagamentosApi(now: () => Date = () => new Date()): PagamentosApi {
  const d = (days: number) => new Date(now().getTime() + days * 86_400_000).toISOString();
  const rows = [
    { espaco_nome: "Clínica Lumiar", descricao: "Consulta de acompanhamento", valor: 60, estado: "pendente", token: "00000000-0000-4000-9000-000000000001", criado_em: d(-1), expira_em: d(6) },
    { espaco_nome: "Clínica Atlântico", descricao: "Primeira consulta de nutrição", valor: 45.5, estado: "pendente", token: "00000000-0000-4000-9000-000000000002", criado_em: d(-2), expira_em: d(2) },
    { espaco_nome: "Clínica Lumiar", descricao: "Revisão trimestral", valor: 80, estado: "pago", token: null, criado_em: d(-38), expira_em: d(-31) },
    { espaco_nome: "Clínica Lumiar", descricao: "Revisão de resultados", valor: 60, estado: "expirado", token: null, criado_em: d(-96), expira_em: d(-89) },
  ];
  const detalhes: Record<string, unknown> = {
    "00000000-0000-4000-9000-000000000001": { espaco: "Clínica Lumiar", valor: 60, descricao: "Consulta de acompanhamento", estado: "pendente", metodo: "multibanco", mb_entidade: "12345", mb_referencia: "123456789", mb_expira: d(6), expira_em: d(6), teste: true },
    "00000000-0000-4000-9000-000000000002": { espaco: "Clínica Atlântico", valor: 45.5, descricao: "Primeira consulta de nutrição", estado: "pendente", metodo: null, mb_entidade: null, mb_referencia: null, mb_expira: null, expira_em: d(2), teste: true },
  };
  const wait = () => new Promise((r) => setTimeout(r, 200));
  return {
    demo: true,
    async meusPagamentos() { await wait(); return asPagamentos(rows); },
    async detalhe(token) { await wait(); return asDetalhePagamento(detalhes[token] ?? null); },
  };
}
