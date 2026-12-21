import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const UUID = /^[0-9a-f-]{36}$/i;

// Avisa o utente por email de que o consultório cancelou a consulta (com ligação para
// escolher nova hora). Só para quem vê a consulta e só se ela estiver mesmo cancelada.
export const avisarCancelamento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { consultaId: string }) => {
    if (typeof d?.consultaId !== "string" || !UUID.test(d.consultaId))
      throw new Error("Dados inválidos");
    return { consultaId: d.consultaId };
  })
  .handler(async ({ data, context }) => {
    const { data: c } = await context.supabase
      .from("consultas")
      .select("id, estado")
      .eq("id", data.consultaId)
      .maybeSingle();
    if (!c || c.estado !== "cancelada") return { estado: "erro" as const };
    const { enviarEmailCancelamento } = await import("@/lib/lembretes.server");
    let origem: string | undefined;
    try {
      origem = new URL(getRequest().url).origin;
    } catch {
      origem = undefined;
    }
    return enviarEmailCancelamento(c.id, origem);
  });
