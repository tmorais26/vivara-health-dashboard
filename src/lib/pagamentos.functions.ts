import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MetodoOnline } from "@/lib/easypay.server";

const UUID = /^[0-9a-f-]{36}$/i;
const METODOS: MetodoOnline[] = ["mbw", "mb", "cc"];

// Página pública: o utente escolhe MB WAY, Multibanco ou cartão.
export const iniciarPagamentoOnline = createServerFn({ method: "POST" })
  .inputValidator((d: { token: string; metodo: MetodoOnline; telefone?: string | null }) => {
    if (typeof d?.token !== "string" || !UUID.test(d.token) || !METODOS.includes(d.metodo))
      throw new Error("Dados inválidos");
    const tel =
      typeof d.telefone === "string" ? d.telefone.replace(/\D/g, "").replace(/^351/, "") : null;
    return { token: d.token, metodo: d.metodo, telefone: tel };
  })
  .handler(async ({ data }) => {
    const { iniciarPagamento } = await import("@/lib/pagamentos.server");
    return iniciarPagamento(data.token, data.metodo, data.telefone);
  });

// Página pública: confirma junto da Easypay e devolve o estado atual.
export const verificarPagamentoOnline = createServerFn({ method: "POST" })
  .inputValidator((d: { token: string }) => {
    if (typeof d?.token !== "string" || !UUID.test(d.token)) throw new Error("Dados inválidos");
    return { token: d.token };
  })
  .handler(async ({ data }) => {
    const { verificarPedido } = await import("@/lib/pagamentos.server");
    await verificarPedido(data.token).catch(() => undefined);
    return { ok: true };
  });

export type EstadoEnvio = "ok" | "sem_email" | "nao_configurado" | "erro";

// Envia ao utente a ligação de pagamento (sem dados de saúde no email).
export const enviarPedidoPagamento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { pedidoId: string }) => {
    if (typeof d?.pedidoId !== "string" || !UUID.test(d.pedidoId))
      throw new Error("Dados inválidos");
    return { pedidoId: d.pedidoId };
  })
  .handler(async ({ data, context }): Promise<{ estado: EstadoEnvio }> => {
    // Lido com a sessão de quem pede: só a faturação desse espaço vê o pedido.
    const { data: p } = await context.supabase
      .from("pedidos_pagamento")
      .select("id, token, valor, descricao, estado, expira_em, utentes(nome, email), espacos(nome)")
      .eq("id", data.pedidoId)
      .maybeSingle();
    if (!p || p.estado !== "pendente") return { estado: "erro" };
    const utente = p.utentes as unknown as { nome: string; email: string | null } | null;
    const espaco = (p.espacos as unknown as { nome: string } | null)?.nome ?? "";
    if (!utente?.email) return { estado: "sem_email" };
    const { emailConfigurado, enviarEmail, emailPagamento, garantirReferencia } =
      await import("@/lib/cobrancas.server");
    if (!emailConfigurado()) return { estado: "nao_configurado" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const req = getRequest();
    const base = (process.env.APP_URL || (req ? new URL(req.url).origin : "")).replace(/\/$/, "");
    const ref = await garantirReferencia(p.token).catch(() => null);
    const ok = await enviarEmail(
      utente.email,
      emailPagamento({
        tipo: "inicial",
        nome: utente.nome,
        espaco,
        valor: Number(p.valor),
        descricao: p.descricao,
        entidade: ref?.entidade ?? null,
        referencia: ref?.referencia ?? null,
        ate: p.expira_em,
        ligacao: `${base}/pagar/${p.token}`,
      }),
    );
    // Conta como enviado: os lembretes automáticos seguem a partir daqui.
    if (ok) await supabaseAdmin.rpc("marcar_envio_cobranca", { p_pedido: p.id, p_tipo: "inicial" });
    return { estado: ok ? "ok" : "erro" };
  });
