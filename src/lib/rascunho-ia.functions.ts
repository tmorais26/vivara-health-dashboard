import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const UUID = /^[0-9a-f-]{36}$/i;
const entrada = (d: { rascunhoId: string }) => {
  if (typeof d?.rascunhoId !== "string" || !UUID.test(d.rascunhoId))
    throw new Error("Dados inválidos");
  return { rascunhoId: d.rascunhoId };
};

export type EstadoRascunho =
  | { estado: "a_processar" }
  | { estado: "pendente"; conteudo: { s: string; o: string; a: string; p: string } }
  | { estado: "erro" | "nao_configurado" | "sem_acesso" };

// Está configurado o rascunho por IA (chaves no servidor)?
export const estadoTranscricao = createServerFn({ method: "GET" }).handler(async () => {
  const { transcricaoConfigurada } = await import("@/lib/rascunho-ia.server");
  return { configurada: transcricaoConfigurada() };
});

// Depois de enviar a gravação: começa a transcrição. Só o autor do rascunho.
export const iniciarRascunhoIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(entrada)
  .handler(async ({ data, context }): Promise<EstadoRascunho> => {
    const { transcricaoConfigurada, iniciarTranscricao } = await import("@/lib/rascunho-ia.server");
    // Lido com a sessão de quem pede: as regras da base só deixam o autor ver o rascunho.
    const { data: r } = await context.supabase
      .from("rascunhos_ia")
      .select("id, estado, audio_path, transcricao_ref")
      .eq("id", data.rascunhoId)
      .maybeSingle();
    if (!r) return { estado: "sem_acesso" };
    if (!transcricaoConfigurada()) {
      // Não fica nenhuma gravação guardada.
      const { descartar } = await import("@/lib/rascunho-ia.server");
      await descartar(r.id, r.audio_path, "nao_configurado");
      return { estado: "nao_configurado" };
    }
    if (r.estado !== "a_processar" || !r.audio_path) return { estado: "erro" };
    return iniciarTranscricao(r.id, r.audio_path);
  });

// Ponto de situação (a página pergunta de poucos em poucos segundos).
export const verificarRascunhoIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(entrada)
  .handler(async ({ data, context }): Promise<EstadoRascunho> => {
    const { data: r } = await context.supabase
      .from("rascunhos_ia")
      .select("id, estado, conteudo, transcricao_ref")
      .eq("id", data.rascunhoId)
      .maybeSingle();
    if (!r) return { estado: "sem_acesso" };
    if (r.estado === "pendente")
      return {
        estado: "pendente",
        conteudo: r.conteudo as { s: string; o: string; a: string; p: string },
      };
    if (r.estado !== "a_processar" || !r.transcricao_ref) return { estado: "erro" };
    const { verificarTranscricao } = await import("@/lib/rascunho-ia.server");
    return verificarTranscricao(r.id, r.transcricao_ref);
  });

// Ao abrir «Validações»: limpa as gravações do próprio que ficaram para trás.
export const limparRascunhosIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { membroId: string }) => {
    if (typeof d?.membroId !== "string" || !UUID.test(d.membroId))
      throw new Error("Dados inválidos");
    return { membroId: d.membroId };
  })
  .handler(async ({ data, context }) => {
    // Só o próprio membro (confirmado com a sessão de quem pede).
    const { data: m } = await context.supabase
      .from("membros")
      .select("id")
      .eq("id", data.membroId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!m) return { limpos: 0 };
    const { limparPendurados } = await import("@/lib/rascunho-ia.server");
    return { limpos: await limparPendurados(m.id) };
  });
