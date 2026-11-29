import { useEffect, useState } from "react";
import { Download, Info } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { descarregarCsv, intervaloGestao, type PeriodoGestao } from "@/lib/gestao";
import { euros } from "@/lib/faturacao";
import { useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";

type Relatorio = {
  recebido: number;
  iva_liquidado: number;
  recebido_isento: number;
  por_taxa: Record<string, number>;
  despesas: number;
  despesas_pagas: number;
  despesas_por_pagar: number;
  iva_dedutivel: number;
  despesas_por_categoria: Record<string, number>;
  prestadores_bruto: number;
  retencoes: number;
  resultado_caixa: number;
};

const botao =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50";

// Relatório financeiro do período (administração): receitas, IVA, despesas, retenções e resultado.
export function Relatorios({ periodo }: { periodo: PeriodoGestao }) {
  const t = useT();
  const tr = t.relatorios;
  const td = t.despesas;
  const { atual } = useSessao();
  const { de, ate } = intervaloGestao(periodo);
  const [r, setR] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    if (!atual) return;
    setR(null);
    void supabase
      .rpc("relatorio_financeiro", { p_espaco: atual.espaco_id, p_de: de, p_ate: ate })
      .then(({ data, error }) => {
        setErro(!!error);
        setR((data as unknown as Relatorio) ?? null);
      });
  }, [atual, de, ate]);

  if (erro) return <p className="text-sm text-muted-foreground">{tr.semAcesso}</p>;
  if (!r)
    return (
      <div className="h-40 animate-pulse rounded-2xl border border-border bg-surface-raised" />
    );

  const linhas: [string, number][] = [
    [tr.recebido, r.recebido],
    [tr.recebidoIsento, r.recebido_isento],
    [tr.ivaLiquidado, r.iva_liquidado],
    [tr.despesas, r.despesas],
    [tr.despesasPagas, r.despesas_pagas],
    [tr.despesasPorPagar, r.despesas_por_pagar],
    [tr.ivaDedutivel, r.iva_dedutivel],
    [tr.prestadores, r.prestadores_bruto],
    [tr.retencoes, r.retencoes],
    [tr.resultado, r.resultado_caixa],
  ];

  function exportar() {
    descarregarCsv(
      `vivara-relatorio-${de}-${ate}.csv`,
      [tr.indicador, tr.valor],
      [
        [tr.periodoDe(de, ate), ""],
        ...linhas.map(([k, v]) => [k, v]),
        ...Object.entries(r!.despesas_por_categoria).map(([k, v]) => [
          `${tr.despesas} · ${td.categorias[k] ?? k}`,
          v,
        ]),
      ],
    );
  }

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-xl border border-border bg-surface-raised px-4 py-3 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {tr.aviso}
      </p>
      <div className="flex justify-end">
        <button type="button" className={botao} onClick={exportar}>
          <Download className="h-3.5 w-3.5" />
          {tr.exportar}
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Cartao titulo={tr.recebido} valor={euros(r.recebido)} />
        <Cartao titulo={tr.despesasPagas} valor={euros(r.despesas_pagas)} />
        <Cartao titulo={tr.prestadoresLiquido} valor={euros(r.prestadores_bruto - r.retencoes)} />
        <Cartao
          titulo={tr.resultado}
          valor={euros(r.resultado_caixa)}
          destaque={r.resultado_caixa < 0 ? "alerta" : "ok"}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface-raised p-5">
          <h3 className="text-sm font-medium text-foreground">{tr.impostos}</h3>
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">{tr.ivaLiquidado}</dt>
            <dd className="tabular text-right">{euros(r.iva_liquidado)}</dd>
            <dt className="text-muted-foreground">{tr.ivaDedutivel}</dt>
            <dd className="tabular text-right">{euros(r.iva_dedutivel)}</dd>
            <dt className="text-muted-foreground">{tr.recebidoIsento}</dt>
            <dd className="tabular text-right">{euros(r.recebido_isento)}</dd>
            <dt className="text-muted-foreground">{tr.retencoes}</dt>
            <dd className="tabular text-right">{euros(r.retencoes)}</dd>
          </dl>
          {Object.keys(r.por_taxa).length > 0 && (
            <p className="mt-3 text-[11px] text-muted-foreground">
              {tr.porTaxa}:{" "}
              {Object.entries(r.por_taxa)
                .map(([k, v]) => `${k}% → ${euros(v)}`)
                .join(" · ")}
            </p>
          )}
        </section>
        <section className="rounded-2xl border border-border bg-surface-raised p-5">
          <h3 className="text-sm font-medium text-foreground">{tr.despesasCategoria}</h3>
          {Object.keys(r.despesas_por_categoria).length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">{tr.semDespesas}</p>
          ) : (
            <ul className="mt-3 space-y-1.5 text-sm">
              {Object.entries(r.despesas_por_categoria)
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => (
                  <li key={k} className="flex items-center gap-2">
                    <span className="w-36 truncate text-muted-foreground">
                      {td.categorias[k] ?? k}
                    </span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-accent">
                      <span
                        className="block h-full rounded-full bg-foreground/70"
                        style={{ width: `${Math.min(100, (v / Math.max(r.despesas, 1)) * 100)}%` }}
                      />
                    </span>
                    <span className="tabular w-24 text-right">{euros(v)}</span>
                  </li>
                ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Cartao({
  titulo,
  valor,
  destaque,
}: {
  titulo: string;
  valor: string;
  destaque?: "ok" | "alerta";
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface-raised px-4 py-3">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{titulo}</div>
      <div
        className={`tabular mt-1 text-xl ${destaque === "alerta" ? "text-state-alert" : destaque === "ok" ? "text-state-ok" : "text-foreground"}`}
      >
        {valor}
      </div>
    </div>
  );
}
