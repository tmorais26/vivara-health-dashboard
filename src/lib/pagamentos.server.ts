import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  criarSingle,
  obterSingle,
  type CredEasypay,
  type MetodoOnline,
} from "@/lib/easypay.server";

async function credenciais(espacoId: string): Promise<CredEasypay | null> {
  const { data } = await supabaseAdmin.rpc("easypay_credenciais", { p_espaco: espacoId });
  const c = data?.[0];
  return c?.account_id && c.api_key ? c : null;
}

export type ResultadoInicio =
  | {
      estado: "ok";
      metodo: MetodoOnline;
      entidade: string | null;
      referencia: string | null;
      url: string | null;
    }
  | { estado: "indisponivel" | "metodo" | "telefone" | "limite" | "erro" };

const MAX_TENTATIVAS = 10;

// O utente escolhe como pagar: cria o pagamento na Easypay e regista a tentativa.
export async function iniciarPagamento(
  token: string,
  metodo: MetodoOnline,
  telefone: string | null,
): Promise<ResultadoInicio> {
  const { data: p } = await supabaseAdmin
    .from("pedidos_pagamento")
    .select(
      "id, espaco_id, valor, descricao, estado, expira_em, metodo, mb_entidade, mb_referencia, mb_expira, utentes(nome, email), espacos(nome)",
    )
    .eq("token", token)
    .maybeSingle();
  if (!p || p.estado !== "pendente" || new Date(p.expira_em) < new Date())
    return { estado: "indisponivel" };
  const { data: cfg } = await supabaseAdmin
    .from("pagamentos_config")
    .select("metodos, ativo")
    .eq("espaco_id", p.espaco_id)
    .maybeSingle();
  if (!cfg?.ativo) return { estado: "indisponivel" };
  if (!cfg.metodos.includes(metodo)) return { estado: "metodo" };
  if (metodo === "mbw" && !(telefone && /^9\d{8}$/.test(telefone))) return { estado: "telefone" };

  // Referência Multibanco já gerada e válida: mostra a mesma.
  if (metodo === "mb" && p.mb_referencia && p.mb_expira && new Date(p.mb_expira) > new Date())
    return {
      estado: "ok",
      metodo,
      entidade: p.mb_entidade,
      referencia: p.mb_referencia,
      url: null,
    };

  const { count } = await supabaseAdmin
    .from("pagamentos_tentativas")
    .select("easypay_id", { count: "exact", head: true })
    .eq("pedido_id", p.id);
  if ((count ?? 0) >= MAX_TENTATIVAS) return { estado: "limite" };

  const cred = await credenciais(p.espaco_id);
  if (!cred) return { estado: "indisponivel" };
  const utente = p.utentes as unknown as { nome: string; email: string | null } | null;
  const espaco = p.espacos as unknown as { nome: string } | null;
  try {
    const s = await criarSingle(cred, {
      metodo,
      valor: Number(p.valor),
      chave: p.id,
      descricao: `${espaco?.nome ?? "Consulta"} · ${p.descricao}`,
      nome: utente?.nome ?? "Utente",
      email: utente?.email ?? null,
      telefone: metodo === "mbw" ? telefone : null,
      expira: new Date(p.expira_em),
    });
    const { error } = await supabaseAdmin.rpc("registar_tentativa_pagamento", {
      p_token: token,
      p_easypay_id: s.id,
      p_metodo: metodo,
      p_entidade: s.entidade,
      p_referencia: s.referencia,
      p_mb_expira: metodo === "mb" ? p.expira_em : null,
    });
    if (error) return { estado: "erro" };
    return { estado: "ok", metodo, entidade: s.entidade, referencia: s.referencia, url: s.url };
  } catch {
    return { estado: "erro" };
  }
}

// Confirma junto da Easypay o estado de uma tentativa e regista o pagamento se estiver pago.
export async function verificarTentativa(easypayId: string) {
  const { data: t } = await supabaseAdmin
    .from("pagamentos_tentativas")
    .select("easypay_id, estado, pedidos_pagamento(espaco_id)")
    .eq("easypay_id", easypayId)
    .maybeSingle();
  if (!t || t.estado !== "pendente") return t?.estado ?? "desconhecido";
  const espaco = (t.pedidos_pagamento as unknown as { espaco_id: string } | null)?.espaco_id;
  if (!espaco) return "desconhecido";
  const cred = await credenciais(espaco);
  if (!cred) return "sem_credenciais";
  const s = await obterSingle(cred, easypayId);
  if (!s) return "erro";
  if (s.pago) {
    const { data } = await supabaseAdmin.rpc("confirmar_pagamento_online", {
      p_easypay_id: easypayId,
      p_valor: s.valor,
    });
    return data ?? "erro";
  }
  if (s.falhado) {
    await supabaseAdmin.rpc("falhar_tentativa_pagamento", { p_easypay_id: easypayId });
    return "falhado";
  }
  return "pendente";
}

// Verifica as tentativas em aberto de um pedido (quando o utente está na página à espera).
export async function verificarPedido(token: string, porId = false) {
  const { data: p } = await supabaseAdmin
    .from("pedidos_pagamento")
    .select("id, estado")
    .eq(porId ? "id" : "token", token)
    .maybeSingle();
  if (!p) return;
  if (p.estado !== "pendente") return;
  const { data: ts } = await supabaseAdmin
    .from("pagamentos_tentativas")
    .select("easypay_id")
    .eq("pedido_id", p.id)
    .eq("estado", "pendente")
    .order("criado_em", { ascending: false })
    .limit(5);
  for (const t of ts ?? []) await verificarTentativa(t.easypay_id);
}
