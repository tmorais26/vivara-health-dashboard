import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PortalShell, MobileNavTabs } from "@/components/portal/PortalShell";
import { CabecalhoPagina } from "@/components/portal/CabecalhoPagina";
import { dataHora, soData } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { limparRascunhosIa } from "@/lib/rascunho-ia.functions";
import { useSessao } from "@/lib/sessao";

// Fila do que a IA preparou e espera a decisão do profissional. Cada um só vê os seus.
export const Route = createFileRoute("/validacoes")({
  head: () => ({ meta: [{ title: "Validações — Vivara Health" }] }),
  component: ValidacoesPage,
});

type Item = {
  id: string;
  estado: string;
  criado_em: string;
  consulta_id: string | null;
  tipo: string;
  conteudo: { s?: string; a?: string; passos?: { texto: string }[] } | null;
  utentes: { nome: string } | null;
  consultas: { inicio: string } | null;
};

function ValidacoesPage() {
  const t = useT();
  const tv = t.validacoes;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [itens, setItens] = useState<Item[] | null>(null);

  const carregar = useCallback(async () => {
    if (!atual) return;
    await limparRascunhosIa({ data: { membroId: atual.id } }).catch(() => null);
    const { data } = await supabase
      .from("rascunhos_ia")
      .select(
        "id, tipo, estado, criado_em, consulta_id, conteudo, utentes(nome), consultas(inicio)",
      )
      .eq("espaco_id", atual.espaco_id)
      .in("estado", ["pendente", "a_processar", "erro"])
      .order("criado_em", { ascending: false })
      .limit(100);
    setItens((data as unknown as Item[] | null) ?? []);
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function rejeitar(id: string, falhou: boolean) {
    // Um rascunho que falhou não tem texto a perder: descarta-se sem perguntar.
    if (!falhou && !window.confirm(tv.confirmarRejeitar)) return;
    await supabase.rpc("rejeitar_rascunho_ia", { p_rascunho: id });
    void carregar();
  }

  return (
    <PortalShell>
      <main className="mx-auto max-w-[860px] px-4 py-6 pb-24 sm:px-6 sm:py-10 lg:pb-10">
        <CabecalhoPagina
          contexto={atual?.espaco.nome}
          titulo={tv.titulo}
          sub={tv.sub}
          className=""
        />

        {itens === null ? (
          <div className="mt-6 h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
        ) : itens.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-12 text-center text-sm text-muted-foreground">
            {tv.vazio}
          </p>
        ) : (
          <ul className="mt-6 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-raised">
            {itens.map((r) => (
              <li
                key={r.id}
                className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Sparkles className="h-4 w-4 text-muted-foreground" />
                    {r.utentes?.nome ?? "—"}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {r.tipo === "plano" ? tv.plano : tv.diarioConsulta}
                    {r.consultas ? ` · ${tv.consulta(soData(r.consultas.inicio, idioma))}` : ""}
                    {` · ${dataHora(r.criado_em, idioma)}`}
                  </div>
                  {r.estado === "pendente" && r.conteudo && (
                    <p className="mt-1.5 line-clamp-2 text-sm text-foreground/80">
                      {r.tipo === "plano"
                        ? (r.conteudo.passos ?? []).map((p) => p.texto).join(" · ")
                        : r.conteudo.s || r.conteudo.a}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {r.estado === "a_processar" ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {tv.aProcessar}
                    </span>
                  ) : r.estado === "erro" ? (
                    <span className="text-xs text-state-alert">{tv.erro}</span>
                  ) : (
                    r.consulta_id && (
                      <Link
                        to="/consulta/$eventoId"
                        params={{ eventoId: r.consulta_id }}
                        search={{ rascunho: r.id }}
                        className="rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90"
                      >
                        {tv.rever}
                      </Link>
                    )
                  )}
                  {r.estado !== "a_processar" && (
                    <button
                      type="button"
                      onClick={() => void rejeitar(r.id, r.estado === "erro")}
                      className="rounded-full border border-border px-3 py-1.5 text-xs text-foreground hover:bg-accent"
                    >
                      {r.estado === "erro" ? tv.descartar : tv.rejeitar}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
      <MobileNavTabs />
    </PortalShell>
  );
}
