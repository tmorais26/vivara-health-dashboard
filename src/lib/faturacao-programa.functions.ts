import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { supabaseAdmin } from "@/integrations/supabase/client.server";

const uuid = (s: unknown) => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

type Ctx = { supabase: typeof supabaseAdmin; userId: string };

// Faturação de uma clínica: administração ou administrativos ativos.
async function papel(context: Ctx, espacoId: string): Promise<"admin" | "faturacao" | null> {
  const { data } = await context.supabase
    .from("membros")
    .select("estado, papel_admin, funcao, espacos(tipo)")
    .eq("espaco_id", espacoId)
    .eq("user_id", context.userId)
    .maybeSingle();
  const m = data as {
    estado: string;
    papel_admin: string | null;
    funcao: string | null;
    espacos: { tipo: string } | null;
  } | null;
  if (!m || m.estado !== "ativo" || m.espacos?.tipo !== "clinica") return null;
  if (m.papel_admin) return "admin";
  return m.funcao === "administrativo" ? "faturacao" : null;
}

// Emite já o que estiver em fila neste espaço (chamado depois de registar ou anular um pagamento).
export const processarFaturacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: { espacoId: string }) => {
    if (!uuid(x?.espacoId)) throw new Error("Dados inválidos");
    return { espacoId: x.espacoId };
  })
  .handler(async ({ data, context }) => {
    if (!(await papel(context, data.espacoId))) return { estado: "sem_acesso" as const };
    const { processarDocumentosFaturacao } = await import("@/lib/faturacao-programa.server");
    const r = await processarDocumentosFaturacao(data.espacoId);
    return { estado: "ok" as const, ...r };
  });

// Testar a ligação ao programa de faturação da clínica (administração).
export const testarLigacaoFaturacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: { espacoId: string }) => {
    if (!uuid(x?.espacoId)) throw new Error("Dados inválidos");
    return { espacoId: x.espacoId };
  })
  .handler(async ({ data, context }) => {
    if ((await papel(context, data.espacoId)) !== "admin") return { estado: "sem_acesso" as const };
    const { credenciaisFaturacao } = await import("@/lib/faturacao-programa.server");
    const { ErroPrograma, programaFaturacao } = await import("@/lib/faturacao-programas.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cred = await credenciaisFaturacao(data.espacoId);
    if (!cred) return { estado: "sem_config" as const };
    let ok = false;
    try {
      ok = await programaFaturacao(cred).testar();
    } catch (e) {
      ok = false;
      if (!(e instanceof ErroPrograma)) console.error("[faturacao] teste falhou");
    }
    await supabaseAdmin.rpc("registar_teste_faturacao", { p_espaco: data.espacoId, p_ok: ok });
    return { estado: ok ? ("ok" as const) : ("falhou" as const) };
  });

// PDF de um documento emitido, pedido ao programa no momento (as ligações expiram).
export const abrirDocumentoFaturacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: { documentoId: string }) => {
    if (!uuid(x?.documentoId)) throw new Error("Dados inválidos");
    return { documentoId: x.documentoId };
  })
  .handler(async ({ data, context }) => {
    // Lido com a sessão do utilizador: as regras de acesso decidem se o pode ver.
    const sb = context.supabase;
    const { data: d } = await sb
      .from("documentos_faturacao")
      .select("espaco_id, estado, externo_id")
      .eq("id", data.documentoId)
      .maybeSingle();
    if (!d || d.estado !== "emitido" || !d.externo_id) return { estado: "indisponivel" as const };
    const { credenciaisFaturacao } = await import("@/lib/faturacao-programa.server");
    const { programaFaturacao } = await import("@/lib/faturacao-programas.server");
    const cred = await credenciaisFaturacao(d.espaco_id);
    if (!cred) return { estado: "indisponivel" as const };
    try {
      const pdf = await programaFaturacao(cred).pdf(d.externo_id);
      return pdf ? { estado: "ok" as const, ...pdf } : { estado: "indisponivel" as const };
    } catch {
      return { estado: "indisponivel" as const };
    }
  });
