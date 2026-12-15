import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const UUID = /^[0-9a-f-]{36}$/i;

// Está ligada a criação automática das salas de videoconsulta?
export const estadoVideoAutomatico = createServerFn({ method: "GET" }).handler(async () => {
  const { videoAutomaticoLigado } = await import("@/lib/video.server");
  return { automatico: videoAutomaticoLigado() };
});

// Cria (ou acerta as horas de) a sala de uma videoconsulta que a sessão consegue ver.
export const garantirVideoConsulta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { consultaId: string }) => {
    if (typeof d?.consultaId !== "string" || !UUID.test(d.consultaId))
      throw new Error("Dados inválidos");
    return { consultaId: d.consultaId };
  })
  .handler(async ({ data, context }) => {
    // Lida com a sessão de quem pede: só quem vê a consulta lhe pode criar a sala.
    const { data: c } = await context.supabase
      .from("consultas")
      .select("id")
      .eq("id", data.consultaId)
      .maybeSingle();
    if (!c) return { estado: "erro" as const };
    const { garantirSalaConsulta } = await import("@/lib/video.server");
    return garantirSalaConsulta(c.id);
  });
