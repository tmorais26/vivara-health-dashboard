// Funções de servidor da subscrição, chamadas pela app com a sessão do utente.
import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { apagarSubscricao, criarCheckoutSubscricao, easypayConfigurado, easypayEnv, obterSubscricao } from "./easypay.server";
import { db, evento, linhaDe, paraApp, planosAtivos, verificar, type LinhaSub } from "./subscricao.server";
import { acessoDe, inicioCobranca, lerSubscricaoEp, type Acesso, type Plano, type Subscricao } from "./subscricao";

export interface EstadoSubscricao { planos: Plano[]; sub: Subscricao | null; acesso: Acesso; testeUsado: boolean; sandbox: boolean }

const VERIFICAR_CADA_MS = 6 * 3600_000;

async function estadoDe(userId: string, forcar = false): Promise<EstadoSubscricao> {
  const planos = await planosAtivos();
  let l = await linhaDe(userId);
  if (l?.easypay_id && easypayConfigurado()) {
    const velha = !l.verificada_em || Date.now() - new Date(l.verificada_em).getTime() > VERIFICAR_CADA_MS;
    const passouData = !!l.proxima_cobranca && Date.now() > new Date(l.proxima_cobranca).getTime();
    if (forcar || velha || passouData) {
      try { l = await verificar(l); } catch (e) { console.error("[subscricao] verificar", e instanceof Error ? e.message : e); }
    }
  }
  const sub = paraApp(l);
  return { planos, sub, acesso: acessoDe(planos.length, sub, new Date()), testeUsado: !!l?.easypay_id || !!l?.primeiro_pagamento_em, sandbox: easypayEnv() === "test" };
}

export const estadoSubscricao = createServerFn({ method: "GET" })
  .middleware([attachSupabaseAuth, requireSupabaseAuth])
  .handler(async ({ context }) => estadoDe(context.userId));

/** Abre o checkout da Easypay para o plano escolhido. */
export const iniciarSubscricao = createServerFn({ method: "POST" })
  .middleware([attachSupabaseAuth, requireSupabaseAuth])
  .inputValidator((raw: unknown) => {
    const p = (raw as { plano?: unknown })?.plano;
    if (p !== "mensal" && p !== "anual") throw new Error("plano inválido");
    return { plano: p as "mensal" | "anual" };
  })
  .handler(async ({ data, context }) => {
    const uid = context.userId;
    const plano = (await planosAtivos()).find((p) => p.codigo === data.plano);
    if (!plano) return { ok: false as const, erro: "plano_indisponivel" as const };
    const atual = await linhaDe(uid);
    if (atual && (atual.estado === "teste" || atual.estado === "ativa")) return { ok: false as const, erro: "ja_tem" as const };

    const { data: u } = await supabaseAdmin.auth.admin.getUserById(uid);
    const email = u?.user?.email;
    if (!email) return { ok: false as const, erro: "sem_email" as const };
    const { data: prof } = await supabaseAdmin.from("profiles").select("full_name").eq("id", uid).maybeSingle();

    // Teste grátis só uma vez por conta.
    const testeUsado = !!atual?.easypay_id || !!atual?.primeiro_pagamento_em;
    const dias = testeUsado ? 0 : plano.diasTeste;
    const now = new Date();
    const inicio = dias > 0
      ? inicioCobranca(dias, now)
      : inicioCobranca(plano.frequencia === "1Y" ? 365 : 30, now); // cobra já; a seguinte daqui a um período
    const manifesto = await criarCheckoutSubscricao({
      userId: uid, nome: prof?.full_name ?? "", email, valor: plano.valor, frequencia: plano.frequencia,
      inicio, cobrarJa: dias === 0, descricao: plano.frequencia === "1Y" ? "Vivara anual" : "Vivara mensal",
    });
    // Uma subscrição antiga em falta deixa de ser cobrada antes de se abrir a nova.
    if (atual?.easypay_id && atual.estado === "em_falta") await apagarSubscricao(atual.easypay_id).catch(() => {});
    const row = { user_id: uid, plano: plano.codigo, estado: atual?.estado === "cancelada" || atual?.estado === "em_falta" ? atual.estado : "pendente",
      checkout_id: manifesto.id, atualizada_em: now.toISOString() };
    const { error } = await db.from("app_subscricoes").upsert(row, { onConflict: "user_id" });
    if (error) throw new Error(`app_subscricoes: ${error.message}`);
    await evento(uid, null, "checkout_aberto", { plano: plano.codigo, dias_teste: dias });
    return { ok: true as const, manifesto, diasTeste: dias };
  });

/** Depois de o checkout dizer que correu bem: confirma na Easypay e ativa. */
export const confirmarSubscricao = createServerFn({ method: "POST" })
  .middleware([attachSupabaseAuth, requireSupabaseAuth])
  .inputValidator((raw: unknown) => {
    const id = (raw as { id?: unknown })?.id;
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("id inválido");
    return { id };
  })
  .handler(async ({ data, context }): Promise<EstadoSubscricao> => {
    const uid = context.userId;
    const ep = lerSubscricaoEp(await obterSubscricao(data.id));
    // Só aceita uma subscrição criada para esta conta e com o meio de pagamento ativo.
    if (!ep || ep.key !== uid || ep.metodoEstado !== "active") {
      await evento(uid, data.id, "confirmacao_recusada", { estado: ep?.metodoEstado ?? null, conta: ep ? ep.key === uid : null });
      throw new Error("subscrição não confirmada");
    }
    const atual = await linhaDe(uid);
    const now = new Date().toISOString();
    const base: Partial<LinhaSub> & { user_id: string } = {
      user_id: uid, plano: atual?.plano ?? "mensal", estado: "teste", easypay_id: ep.id, metodo: ep.metodo, ultimos4: ep.ultimos4,
      valor: ep.valor, inicio_cobranca: ep.inicio, proxima_cobranca: ep.inicio, em_falta_desde: null, acesso_ate: null, cancelada_em: null,
    };
    const { error } = await db.from("app_subscricoes").upsert({ ...base, atualizada_em: now }, { onConflict: "user_id" });
    if (error) throw new Error(`app_subscricoes: ${error.message}`);
    await evento(uid, ep.id, "subscricao_confirmada", { metodo: ep.metodo });
    return estadoDe(uid, true);
  });

/** Cancelar: deixa de renovar; o acesso fica até ao fim do período pago ou do teste. */
export const cancelarSubscricao = createServerFn({ method: "POST" })
  .middleware([attachSupabaseAuth, requireSupabaseAuth])
  .handler(async ({ context }): Promise<EstadoSubscricao> => {
    const uid = context.userId;
    let l = await linhaDe(uid);
    if (!l?.easypay_id || l.estado === "cancelada") return estadoDe(uid);
    try { l = await verificar(l); } catch { /* cancela na mesma */ }
    await apagarSubscricao(l.easypay_id!);
    const now = new Date();
    const fim = l.estado === "em_falta" ? now.toISOString() : (l.proxima_cobranca ?? l.inicio_cobranca ?? now.toISOString());
    const { error } = await db.from("app_subscricoes").update({ estado: "cancelada", cancelada_em: now.toISOString(), acesso_ate: fim, atualizada_em: now.toISOString() }).eq("user_id", uid);
    if (error) throw new Error(`app_subscricoes: ${error.message}`);
    await evento(uid, l.easypay_id, "cancelada_pelo_utente", { acesso_ate: fim });
    return estadoDe(uid);
  });
