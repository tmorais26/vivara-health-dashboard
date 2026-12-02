import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { inputClass } from "@/components/portal/SimpleModal";
import { lerNumero } from "@/lib/marcadores";
import { useT } from "@/lib/i18n";

type Servico = { id: string; nome: string; preco: number };
type Linha = { valor: string; copagamento: string; guardado: boolean; erro: boolean };

const txt = (n: number | null | undefined) =>
  n === null || n === undefined ? "" : String(n).replace(".", ",");

// Tabela de preços de uma entidade com acordo: valor acordado e copagamento por serviço.
export function PrecosEntidade({ espacoId, entidadeId }: { espacoId: string; entidadeId: string }) {
  const tr = useT().rcm;
  const [servicos, setServicos] = useState<Servico[] | null>(null);
  const [linhas, setLinhas] = useState<Record<string, Linha>>({});

  const carregar = useCallback(async () => {
    const [s, p] = await Promise.all([
      supabase
        .from("servicos")
        .select("id, nome, preco")
        .eq("espaco_id", espacoId)
        .eq("ativo", true)
        .order("nome"),
      supabase.from("entidade_precos").select("*").eq("entidade_id", entidadeId),
    ]);
    const precos = new Map((p.data ?? []).map((x) => [x.servico_id, x]));
    const l: Record<string, Linha> = {};
    for (const sv of s.data ?? []) {
      const pr = precos.get(sv.id);
      l[sv.id] = {
        valor: pr ? txt(pr.valor) : "",
        copagamento: pr ? txt(pr.copagamento) : "",
        guardado: !!pr,
        erro: false,
      };
    }
    setServicos(s.data ?? []);
    setLinhas(l);
  }, [espacoId, entidadeId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const mudar = (id: string, campo: "valor" | "copagamento", v: string) =>
    setLinhas((l) => ({ ...l, [id]: { ...l[id], [campo]: v, guardado: false, erro: false } }));

  async function guardar(id: string, remover = false) {
    const l = linhas[id];
    const valor = remover ? null : lerNumero(l.valor);
    const cop = remover ? null : lerNumero(l.copagamento);
    if (!remover && (cop === null || cop < 0 || (valor !== null && cop > valor)))
      return setLinhas((x) => ({ ...x, [id]: { ...x[id], erro: true } }));
    const { error } = await supabase.rpc("definir_preco_entidade", {
      p_entidade: entidadeId,
      p_servico: id,
      p_valor: valor,
      p_copagamento: cop,
    });
    if (error) return setLinhas((x) => ({ ...x, [id]: { ...x[id], erro: true } }));
    if (remover)
      setLinhas((x) => ({
        ...x,
        [id]: { valor: "", copagamento: "", guardado: false, erro: false },
      }));
    else setLinhas((x) => ({ ...x, [id]: { ...x[id], guardado: true } }));
  }

  if (!servicos) return null;
  return (
    <div className="mt-2 rounded-xl border border-border bg-background/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{tr.precosSub}</p>
      {servicos.length === 0 ? (
        <p className="py-2 text-xs text-muted-foreground">{tr.semServicos}</p>
      ) : (
        <table className="mt-2 w-full text-xs">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground">
              <th className="py-1 font-normal" />
              <th className="w-24 py-1 font-normal">{tr.valorAcordado}</th>
              <th className="w-24 py-1 font-normal">{tr.copagamento}</th>
              <th className="py-1" />
            </tr>
          </thead>
          <tbody>
            {servicos.map((sv) => {
              const l = linhas[sv.id];
              if (!l) return null;
              return (
                <tr key={sv.id}>
                  <td className="py-1 pr-2 text-foreground">{sv.nome}</td>
                  <td className="py-1 pr-2">
                    <input
                      aria-label={`${sv.nome} · ${tr.valorAcordado}`}
                      className={`${inputClass} py-1`}
                      inputMode="decimal"
                      placeholder={txt(sv.preco)}
                      value={l.valor}
                      onChange={(e) => mudar(sv.id, "valor", e.target.value)}
                    />
                  </td>
                  <td className="py-1 pr-2">
                    <input
                      aria-label={`${sv.nome} · ${tr.copagamento}`}
                      className={`${inputClass} py-1`}
                      inputMode="decimal"
                      value={l.copagamento}
                      onChange={(e) => mudar(sv.id, "copagamento", e.target.value)}
                    />
                  </td>
                  <td className="whitespace-nowrap py-1 text-right">
                    {l.erro ? (
                      <span className="mr-2 text-state-alert">{tr.erroPreco}</span>
                    ) : l.guardado ? (
                      <span className="mr-2 text-state-ok">{tr.guardado}</span>
                    ) : null}
                    <button
                      type="button"
                      disabled={!l.copagamento.trim() || l.guardado}
                      onClick={() => void guardar(sv.id)}
                      className="rounded-full border border-border px-2.5 py-1 hover:bg-accent disabled:opacity-40"
                    >
                      {tr.guardar}
                    </button>
                    {l.guardado && (
                      <button
                        type="button"
                        onClick={() => void guardar(sv.id, true)}
                        className="ml-1 rounded-full px-2 py-1 text-muted-foreground hover:bg-accent"
                      >
                        {tr.limpar}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
