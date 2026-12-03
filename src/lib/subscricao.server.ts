// Subscrição: a parte do servidor que fala com a base de dados e com a Easypay.
// A Easypay é a fonte de verdade; aqui guarda-se um resumo para a app decidir
// o acesso sem esperar pela Easypay em cada abertura.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { apagarSubscricao, obterCiclos, obterSubscricao } from "./easypay.server";
import { onFirstSuccessfulPayment } from "./billing.server";
import { lerCiclos, lerSubscricaoEp, type EstadoSub, type Plano, type PlanoCodigo, type Subscricao } from "./subscricao";

// As tabelas novas ainda não estão nos tipos gerados.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db = supabaseAdmin as unknown as SupabaseClient<any>;

export interface LinhaSub {
  user_id: string; plano: PlanoCodigo; estado: EstadoSub; easypay_id: string | null; checkout_id: string | null;
  metodo: string | null; ultimos4: string | null; valor: number | null; inicio_cobranca: string | null; proxima_cobranca: string | null;
  em_falta_desde: string | null; acesso_ate: string | null; cancelada_em: string | null; primeiro_pagamento_em: string | null; verificada_em: string | null;
}

export async function evento(userId: string | null, easypayId: string | null, tipo: string, detalhe: Record<string, unknown> = {}) {
  await db.from("app_subscricoes_eventos").insert({ user_id: userId, easypay_id: easypayId, tipo, detalhe });
}

export async function planosAtivos(): Promise<Plano[]> {
  const { data, error } = await db.from("app_planos").select("codigo, frequencia, valor, dias_teste").eq("ativo", true).order("ordem");
  if (error) throw new Error(`app_planos: ${error.message}`);
  return (data ?? []).map((p) => ({ codigo: p.codigo, frequencia: p.frequencia, valor: Number(p.valor), diasTeste: p.dias_teste }));
}

export async function linhaDe(userId: string): Promise<LinhaSub | null> {
  const { data, error } = await db.from("app_subscricoes").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`app_subscricoes: ${error.message}`);
  return (data as LinhaSub | null) ?? null;
}

export const paraApp = (l: LinhaSub | null): Subscricao | null => l && ({
  plano: l.plano, estado: l.estado, metodo: l.metodo === "cc" || l.metodo === "dd" ? l.metodo : null, ultimos4: l.ultimos4,
  valor: l.valor != null ? Number(l.valor) : null, inicioCobranca: l.inicio_cobranca, proximaCobranca: l.proxima_cobranca,
  emFaltaDesde: l.em_falta_desde, acessoAte: l.acesso_ate, canceladaEm: l.cancelada_em,
});

/** Atualiza o resumo a partir da Easypay. Devolve a linha atualizada. */
export async function verificar(l: LinhaSub): Promise<LinhaSub> {
  if (!l.easypay_id) return l;
  const now = new Date();
  const ep = lerSubscricaoEp(await obterSubscricao(l.easypay_id));
  if (!ep || ep.key !== l.user_id) {
    await evento(l.user_id, l.easypay_id, "verificacao_invalida", { motivo: ep ? "key" : "resposta" });
    return l;
  }
  const ciclos = lerCiclos(await obterCiclos(l.easypay_id), now);
  if (ciclos.desconhecidos.length) await evento(l.user_id, l.easypay_id, "ciclo_estado_desconhecido", { estados: ciclos.desconhecidos });

  const upd: Partial<LinhaSub> & { atualizada_em: string; verificada_em: string } = {
    verificada_em: now.toISOString(), atualizada_em: now.toISOString(),
    metodo: ep.metodo, ultimos4: ep.ultimos4, valor: ep.valor, inicio_cobranca: ep.inicio,
    proxima_cobranca: ciclos.proxima ?? l.proxima_cobranca,
  };
  if (ep.metodoEstado === "deleted" || l.estado === "cancelada") {
    upd.estado = "cancelada";
    upd.acesso_ate = l.acesso_ate ?? ciclos.proxima ?? ep.inicio ?? now.toISOString();
  } else if (ciclos.ultimoFalhou) {
    upd.estado = "em_falta";
    upd.em_falta_desde = l.em_falta_desde ?? now.toISOString();
  } else {
    upd.estado = ciclos.pagos > 0 ? "ativa" : "teste";
    upd.em_falta_desde = null;
  }
  if (ciclos.pagos > 0 && !l.primeiro_pagamento_em) {
    upd.primeiro_pagamento_em = now.toISOString();
    // Programa de recomendação: o mês grátis só nasce com o primeiro pagamento.
    await onFirstSuccessfulPayment(l.user_id).catch((e) => evento(l.user_id, l.easypay_id, "erro_primeiro_pagamento", { erro: String(e?.message ?? e) }));
  }
  const { data, error } = await db.from("app_subscricoes").update(upd).eq("user_id", l.user_id).select("*").single();
  if (error) throw new Error(`app_subscricoes: ${error.message}`);
  if (upd.estado !== l.estado) await evento(l.user_id, l.easypay_id, `estado_${upd.estado}`, { antes: l.estado });
  return data as LinhaSub;
}

/** Quando a conta é encerrada ou apagada: deixa de cobrar. */
export async function pararCobranca(userId: string, motivo: string): Promise<void> {
  const l = await linhaDe(userId);
  if (!l?.easypay_id || l.estado === "cancelada") return;
  await apagarSubscricao(l.easypay_id);
  const now = new Date().toISOString();
  await db.from("app_subscricoes").update({ estado: "cancelada", cancelada_em: now, acesso_ate: now, atualizada_em: now }).eq("user_id", userId);
  await evento(userId, l.easypay_id, "cobranca_parada", { motivo });
}
