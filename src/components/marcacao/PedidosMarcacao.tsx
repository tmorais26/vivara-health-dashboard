import { useCallback, useEffect, useState } from "react";
import { Globe } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useIdioma, useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";

type Pedido = Tables<"marcacoes_online">;

// Pedidos de marcação online por decidir (receção vê todos; o profissional vê os seus).
export function PedidosMarcacao({
  nomeDe,
  onMudou,
}: {
  nomeDe: (id: string) => string;
  onMudou?: () => void;
}) {
  const tp = useT().pedidosMarcacao;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [lista, setLista] = useState<Pedido[]>([]);
  const [servicos, setServicos] = useState<Map<string, string>>(new Map());
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const { data } = await supabase
      .from("marcacoes_online")
      .select("*")
      .eq("espaco_id", atual.espaco_id)
      .eq("estado", "pendente")
      .order("inicio");
    setLista(data ?? []);
    const ids = [...new Set((data ?? []).map((p) => p.servico_id))];
    if (ids.length) {
      const { data: s } = await supabase.from("servicos").select("id, nome").in("id", ids);
      setServicos(new Map((s ?? []).map((x) => [x.id, x.nome])));
    }
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function decidir(p: Pedido, aceitar: boolean) {
    setErro(null);
    if (!aceitar && !window.confirm(tp.confirmarRecusar)) return;
    const { error } = await supabase.rpc("decidir_marcacao", {
      p_pedido: p.id,
      p_aceitar: aceitar,
    });
    if (error) setErro(/sobreposi/i.test(error.message) ? tp.erroSobreposicao : tp.erro);
    await carregar();
    onMudou?.();
  }

  if (lista.length === 0) return null;
  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  return (
    <section className="rounded-2xl border border-state-warn bg-state-warn-soft/40 p-5">
      <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Globe className="h-4 w-4 text-muted-foreground" />
        {tp.titulo(lista.length)}
      </h2>
      <ul className="mt-3 divide-y divide-border">
        {lista.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <div className="min-w-0 text-sm">
              <div className="text-foreground">
                {p.nome}
                {p.telefone ? (
                  <>
                    {" "}
                    · <span className="tabular">{p.telefone}</span>
                  </>
                ) : null}
                {p.email ? <span className="text-muted-foreground"> · {p.email}</span> : null}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {new Date(p.inicio).toLocaleString(local, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                · {servicos.get(p.servico_id) ?? ""} · {nomeDe(p.profissional_id)}
                {p.nota ? ` · «${p.nota}»` : ""}
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => void decidir(p, true)}
                className="rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90"
              >
                {tp.aceitar}
              </button>
              <button
                type="button"
                onClick={() => void decidir(p, false)}
                className="rounded-full border border-border bg-background px-3 py-1.5 text-xs hover:bg-accent"
              >
                {tp.recusar}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-muted-foreground">{tp.ajuda}</p>
      {erro && (
        <p role="alert" className="mt-2 text-xs text-state-alert">
          {erro}
        </p>
      )}
    </section>
  );
}
