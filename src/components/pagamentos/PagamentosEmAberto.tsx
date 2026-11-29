import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { euros } from "@/lib/faturacao";
import { useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";

type Pedido = Tables<"pedidos_pagamento"> & { utentes: { nome: string } | null };

export const envioRotulo = (
  p: Tables<"pedidos_pagamento">,
  tp: ReturnType<typeof useT>["pagOnline"],
) => {
  const n = (p.lembrete1_em ? 1 : 0) + (p.lembrete2_em ? 1 : 0);
  if (n) return tp.lembretesEnviados(n);
  return p.enviado_em ? tp.emailEnviado : tp.semEnvio;
};

// Gestão (clínica): pagamentos online pedidos e ainda por receber, com há quanto tempo e lembretes.
export function PagamentosEmAberto() {
  const tp = useT().pagOnline;
  const { atual } = useSessao();
  const [lista, setLista] = useState<Pedido[] | null>(null);

  useEffect(() => {
    if (!atual) return;
    void supabase
      .from("pedidos_pagamento")
      .select("*, utentes(nome)")
      .eq("espaco_id", atual.espaco_id)
      .eq("estado", "pendente")
      .gt("expira_em", new Date().toISOString())
      .order("criado_em")
      .limit(200)
      .then(({ data }) => setLista((data as unknown as Pedido[]) ?? []));
  }, [atual]);

  if (!lista || lista.length === 0) return null;
  const total = lista.reduce((s, p) => s + Number(p.valor), 0);
  const dias = (d: string) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);

  return (
    <section className="mb-5 overflow-hidden rounded-2xl border border-border bg-surface-raised">
      <header className="flex items-baseline justify-between gap-3 border-b border-border px-5 py-3">
        <h2 className="text-sm font-medium text-foreground">{tp.emAtraso}</h2>
        <span className="tabular text-sm text-foreground">{euros(total)}</span>
      </header>
      <ul className="divide-y divide-border">
        {lista.map((p) => {
          const n = dias(p.criado_em);
          return (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-sm"
            >
              <div className="min-w-0">
                <Link
                  to="/utentes/$utenteId"
                  params={{ utenteId: p.utente_id }}
                  search={{ separador: "conta" }}
                  className="text-foreground hover:underline"
                >
                  {p.utentes?.nome ?? "—"}
                </Link>
                <div className="text-[11px] text-muted-foreground">
                  {p.descricao}
                  {p.origem === "auto" ? ` · ${tp.automatico}` : ""} · {envioRotulo(p, tp)}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`text-[11px] ${n >= 15 ? "text-state-alert" : "text-muted-foreground"}`}
                >
                  {tp.ha(n)}
                </span>
                <span className="tabular text-foreground">{euros(Number(p.valor))}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
