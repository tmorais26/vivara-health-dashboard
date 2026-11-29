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

const escapar = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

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
      .select("token, valor, estado, expira_em, utentes(nome, email), espacos(nome)")
      .eq("id", data.pedidoId)
      .maybeSingle();
    if (!p || p.estado !== "pendente") return { estado: "erro" };
    const utente = p.utentes as unknown as { nome: string; email: string | null } | null;
    const espaco = (p.espacos as unknown as { nome: string } | null)?.nome ?? "";
    if (!utente?.email) return { estado: "sem_email" };
    const chave = process.env.RESEND_API_KEY;
    const remetente = process.env.EMAIL_REMETENTE;
    if (!chave || !remetente) return { estado: "nao_configurado" };

    const req = getRequest();
    const base = (process.env.APP_URL || (req ? new URL(req.url).origin : "")).replace(/\/$/, "");
    const ligacao = `${base}/pagar/${p.token}`;
    const valor = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(
      Number(p.valor),
    );
    const ate = new Date(p.expira_em).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" });
    const nome = utente.nome.trim().split(/\s+/)[0];
    const assunto = `Pagamento — ${espaco}`;
    const texto = [
      `Olá ${nome},`,
      "",
      `Tem um pagamento de ${valor} para ${espaco}.`,
      `Pode pagar por MB WAY, referência Multibanco ou cartão até ${ate}:`,
      ligacao,
      "",
      "Se já pagou, ignore este email.",
    ].join("\n");
    const html = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111;max-width:520px">
<p>Olá ${escapar(nome)},</p>
<p>Tem um pagamento de <strong>${escapar(valor)}</strong> para ${escapar(espaco)}.</p>
<p>Pode pagar por MB WAY, referência Multibanco ou cartão até ${escapar(ate)}.</p>
<p><a href="${escapar(ligacao)}" style="display:inline-block;background:#111;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none">Pagar</a></p>
<p style="font-size:13px;color:#555">Se já pagou, ignore este email.</p>
<p style="font-size:12px;color:#666">Este é um email automático; não responda a esta mensagem.</p>
</div>`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: remetente,
        to: [utente.email],
        subject: assunto,
        text: texto,
        html,
      }),
    }).catch(() => null);
    return { estado: r?.ok ? "ok" : "erro" };
  });
