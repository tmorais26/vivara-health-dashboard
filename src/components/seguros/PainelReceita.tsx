import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { euros } from "@/lib/faturacao";
import { useT } from "@/lib/i18n";

type Linha = {
  entidade_id: string;
  nome: string;
  por_faturar: number;
  faturado: number;
  recebido: number;
  pendente: number;
  n_faturadas: number;
  n_recusadas: number;
  pct_recusas: number | null;
  prazo_medio_dias: number | null;
  n_divergencias: number;
  aging: { a0_30: number; a31_60: number; a61_90: number; a90: number };
};

// Ciclo de receita por entidade: faturado, recebido, pendente, recusas, prazo e aging.
export function PainelReceita({
  espacoId,
  de,
  ate,
  versao,
}: {
  espacoId: string;
  de: string;
  ate: string;
  versao: number;
}) {
  const tr = useT().rcm;
  const [linhas, setLinhas] = useState<Linha[] | null>(null);

  useEffect(() => {
    let ativo = true;
    void supabase
      .rpc("painel_receita", { p_espaco: espacoId, p_de: de, p_ate: ate })
      .then(({ data }) => {
        if (ativo) setLinhas((data as unknown as Linha[]) ?? []);
      });
    return () => {
      ativo = false;
    };
  }, [espacoId, de, ate, versao]);

  if (!linhas)
    return (
      <div className="h-20 animate-pulse rounded-2xl border border-border bg-surface-raised" />
    );

  return (
    <section className="overflow-x-auto rounded-2xl border border-border bg-surface-raised">
      <header className="border-b border-border px-5 py-3">
        <h3 className="text-sm font-medium text-foreground">{tr.painel}</h3>
        <p className="text-[11px] text-muted-foreground">{tr.painelSub}</p>
      </header>
      {linhas.length === 0 ? (
        <p className="px-5 py-4 text-xs text-muted-foreground">{tr.semPainel}</p>
      ) : (
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <th className="px-5 py-2 font-normal">{tr.entidade}</th>
              <th className="px-2 py-2 text-right font-normal">{tr.porFaturar}</th>
              <th className="px-2 py-2 text-right font-normal">{tr.faturado}</th>
              <th className="px-2 py-2 text-right font-normal">{tr.recebido}</th>
              <th className="px-2 py-2 text-right font-normal">{tr.pendente}</th>
              <th className="px-2 py-2 text-right font-normal">{tr.recusas}</th>
              <th className="px-2 py-2 text-right font-normal">{tr.prazo}</th>
              <th className="px-2 py-2 text-right font-normal">{tr.divergencias}</th>
              <th className="px-5 py-2 font-normal">
                {tr.aging}
                <span className="block normal-case tracking-normal">
                  0–30 · 31–60 · 61–90 · &gt;90
                </span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {linhas.map((l) => (
              <tr key={l.entidade_id}>
                <td className="px-5 py-2 text-foreground">{l.nome}</td>
                <td className="tabular px-2 py-2 text-right">{euros(l.por_faturar)}</td>
                <td className="tabular px-2 py-2 text-right">{euros(l.faturado)}</td>
                <td className="tabular px-2 py-2 text-right">{euros(l.recebido)}</td>
                <td className="tabular px-2 py-2 text-right">{euros(l.pendente)}</td>
                <td
                  className={`tabular px-2 py-2 text-right ${l.n_recusadas ? "text-state-alert" : ""}`}
                >
                  {l.n_recusadas}
                  {l.pct_recusas !== null ? ` (${String(l.pct_recusas).replace(".", ",")}%)` : ""}
                </td>
                <td className="tabular px-2 py-2 text-right">
                  {l.prazo_medio_dias !== null ? tr.dias(l.prazo_medio_dias) : "—"}
                </td>
                <td
                  className={`tabular px-2 py-2 text-right ${l.n_divergencias ? "text-state-alert" : ""}`}
                >
                  {l.n_divergencias}
                </td>
                <td className="tabular whitespace-nowrap px-5 py-2 text-xs">
                  {euros(l.aging.a0_30)} · {euros(l.aging.a31_60)} ·{" "}
                  <span className={l.aging.a61_90 > 0 ? "text-state-alert" : ""}>
                    {euros(l.aging.a61_90)}
                  </span>{" "}
                  ·{" "}
                  <span className={l.aging.a90 > 0 ? "text-state-alert" : ""}>
                    {euros(l.aging.a90)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
