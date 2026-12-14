import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const UUID = /^[0-9a-f-]{36}$/i;

export type ResultadoLigacao =
  | { estado: "ok"; n: number }
  | { estado: "endereco" | "acesso" | "formato" | "rede" | "duplicado" | "erro" };

// Liga um calendário externo (endereço secreto iCal) e lê-o logo.
export const ligarCalendarioExterno = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { espacoId: string; url: string }) => {
    if (typeof d?.espacoId !== "string" || !UUID.test(d.espacoId) || typeof d.url !== "string")
      throw new Error("Dados inválidos");
    return { espacoId: d.espacoId, url: d.url.slice(0, 2000) };
  })
  .handler(async ({ data, context }): Promise<ResultadoLigacao> => {
    const { normalizarUrl, fornecedorDe, sincronizarCalendario } =
      await import("@/lib/calendario-externo.server");
    const url = normalizarUrl(data.url);
    if (!url) return { estado: "endereco" };
    const { data: membro } = await context.supabase
      .from("membros")
      .select("id")
      .eq("espaco_id", data.espacoId)
      .eq("user_id", context.userId)
      .eq("estado", "ativo")
      .maybeSingle();
    if (!membro) return { estado: "erro" };
    // Inserido com a sessão de quem liga: as regras da base de dados garantem que é o próprio.
    const { data: cal, error } = await context.supabase
      .from("calendarios_externos")
      .insert({ espaco_id: data.espacoId, membro_id: membro.id, url, nome: fornecedorDe(url) })
      .select("id")
      .single();
    if (error) return { estado: error.code === "23505" ? "duplicado" : "erro" };
    const r = await sincronizarCalendario(cal.id);
    if (r.erro) {
      // Endereço que não funciona: não fica guardado.
      await context.supabase.from("calendarios_externos").delete().eq("id", cal.id);
      return { estado: r.erro };
    }
    return { estado: "ok", n: r.n };
  });

// Atualiza os calendários do próprio (no máximo de 10 em 10 minutos, salvo se pedir).
export const sincronizarMeusCalendarios = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { espacoId: string; forcar?: boolean }) => {
    if (typeof d?.espacoId !== "string" || !UUID.test(d.espacoId))
      throw new Error("Dados inválidos");
    return { espacoId: d.espacoId, forcar: d.forcar === true };
  })
  .handler(async ({ data, context }) => {
    const { sincronizarCalendario, precisaDeSincronizar } =
      await import("@/lib/calendario-externo.server");
    // Só os calendários que a sessão consegue ler, ou seja, os do próprio.
    const { data: cals } = await context.supabase
      .from("calendarios_externos")
      .select("id, ultima_sincronizacao")
      .eq("espaco_id", data.espacoId);
    const lista = (cals ?? []).filter(
      (c) => data.forcar || precisaDeSincronizar(c.ultima_sincronizacao),
    );
    await Promise.all(lista.slice(0, 5).map((c) => sincronizarCalendario(c.id)));
    return { atualizados: lista.length };
  });

// Página pública de marcação: atualiza os calendários do espaço antes de mostrar as vagas.
export const atualizarCalendariosPublicos = createServerFn({ method: "POST" })
  .inputValidator((d: { slug: string }) => {
    if (typeof d?.slug !== "string" || !/^[a-z0-9-]{1,80}$/i.test(d.slug))
      throw new Error("Dados inválidos");
    return { slug: d.slug };
  })
  .handler(async ({ data }) => {
    const { sincronizarDoEspacoPublico } = await import("@/lib/calendario-externo.server");
    await sincronizarDoEspacoPublico(data.slug).catch(() => undefined);
    return { ok: true };
  });
