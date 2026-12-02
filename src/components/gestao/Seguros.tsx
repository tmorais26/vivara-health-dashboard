import { useCallback, useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { descarregarCsv, intervaloGestao, type PeriodoGestao } from "@/lib/gestao";
import { euros } from "@/lib/faturacao";
import { soData } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";

type Linha = {
  id: string;
  inicio: string;
  valor: number | null;
  copagamento: number | null;
  autorizacao: string | null;
  estado_entidade: string;
  entidade_id: string;
  utentes: { nome: string; numero_beneficiario: string | null } | null;
  servicos: { nome: string } | null;
  entidades: { nome: string } | null;
};

const ESTADOS = ["por_faturar", "enviada", "paga", "recusada"] as const;
const parteEntidade = (l: Linha) => Math.max(Number(l.valor ?? 0) - Number(l.copagamento ?? 0), 0);

// Gestão (clínica): consultas com acordo por entidade — o que falta faturar e o que já foi pago.
export function Seguros({ periodo }: { periodo: PeriodoGestao }) {
  const ts = useT().seguros;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [filtro, setFiltro] = useState<string>("por_faturar");
  const [sel, setSel] = useState<Set<string>>(new Set());

  const carregar = useCallback(async () => {
    if (!atual) return;
    const { de, ate } = intervaloGestao(periodo);
    const { data } = await supabase
      .from("consultas")
      .select(
        "id, inicio, valor, copagamento, autorizacao, estado_entidade, entidade_id, utentes(nome, numero_beneficiario), servicos(nome), entidades(nome)",
      )
      .eq("espaco_id", atual.espaco_id)
      .eq("regime", "acordo")
      .eq("estado", "realizada")
      .gte("inicio", `${de}T00:00:00`)
      .lte("inicio", `${ate}T23:59:59`)
      .order("inicio");
    setLinhas((data as unknown as Linha[]) ?? []);
    setSel(new Set());
  }, [atual, periodo]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const visiveis = useMemo(
    () => (linhas ?? []).filter((l) => filtro === "todos" || l.estado_entidade === filtro),
    [linhas, filtro],
  );
  const porEntidade = useMemo(() => {
    const m = new Map<string, { nome: string; linhas: Linha[] }>();
    for (const l of visiveis) {
      const g = m.get(l.entidade_id) ?? { nome: l.entidades?.nome ?? "—", linhas: [] };
      g.linhas.push(l);
      m.set(l.entidade_id, g);
    }
    return [...m.entries()].sort((a, b) => a[1].nome.localeCompare(b[1].nome));
  }, [visiveis]);

  async function marcar(estado: string) {
    if (!sel.size) return;
    await supabase.rpc("marcar_faturacao_entidade", { p_consultas: [...sel], p_estado: estado });
    void carregar();
  }

  function exportar(nome: string, ls: Linha[]) {
    descarregarCsv(
      `seguro-${nome.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${intervaloGestao(periodo).de.slice(0, 7)}.csv`,
      [
        ts.data,
        ts.utente,
        ts.beneficiario,
        ts.servico,
        ts.autorizacaoCurta,
        ts.valorTotal,
        ts.copagamento,
        ts.valorEntidade,
        ts.estado,
      ],
      ls.map((l) => [
        l.inicio.slice(0, 10),
        l.utentes?.nome ?? "",
        l.utentes?.numero_beneficiario ?? "",
        l.servicos?.nome ?? "",
        l.autorizacao ?? "",
        Number(l.valor ?? 0),
        Number(l.copagamento ?? 0),
        parteEntidade(l),
        ts.estados[l.estado_entidade],
      ]),
    );
  }

  if (!linhas)
    return (
      <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
    );

  const alternar = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">{ts.gestaoSub}</p>
      <div className="flex flex-wrap items-center gap-2">
        {(["por_faturar", "enviada", "paga", "recusada", "todos"] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filtro === f}
            onClick={() => {
              setFiltro(f);
              setSel(new Set());
            }}
            className={`rounded-full px-3 py-1 text-xs ${filtro === f ? "bg-foreground text-background" : "border border-border text-foreground hover:bg-accent"}`}
          >
            {f === "todos" ? ts.todos : ts.estados[f]}
          </button>
        ))}
        {sel.size > 0 && (
          <span className="ml-auto flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">
              {ts.selecionadas(sel.size)} · {ts.marcarComo}
            </span>
            {ESTADOS.filter((e) => e !== filtro).map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => void marcar(e)}
                className="rounded-full border border-border px-2.5 py-1 hover:bg-accent"
              >
                {ts.estados[e]}
              </button>
            ))}
          </span>
        )}
      </div>

      {porEntidade.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-10 text-center text-sm text-muted-foreground">
          {ts.gestaoVazio}
        </p>
      ) : (
        porEntidade.map(([id, g]) => {
          const total = g.linhas.reduce((s, l) => s + parteEntidade(l), 0);
          const todas = g.linhas.every((l) => sel.has(l.id));
          return (
            <section
              key={id}
              className="overflow-x-auto rounded-2xl border border-border bg-surface-raised"
            >
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
                <h3 className="text-sm font-medium text-foreground">
                  {g.nome}{" "}
                  <span className="text-[11px] font-normal text-muted-foreground">
                    · {ts.total} {euros(total)}
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => exportar(g.nome, g.linhas)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-accent"
                >
                  <Download className="h-3.5 w-3.5" />
                  {ts.exportar}
                </button>
              </header>
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="w-8 px-4 py-2">
                      <input
                        type="checkbox"
                        aria-label={ts.todos}
                        className="h-4 w-4 accent-foreground"
                        checked={todas}
                        onChange={() =>
                          setSel((s) => {
                            const n = new Set(s);
                            for (const l of g.linhas) {
                              if (todas) n.delete(l.id);
                              else n.add(l.id);
                            }
                            return n;
                          })
                        }
                      />
                    </th>
                    <th className="px-2 py-2 font-normal">{ts.data}</th>
                    <th className="px-2 py-2 font-normal">{ts.utente}</th>
                    <th className="px-2 py-2 font-normal">{ts.beneficiario}</th>
                    <th className="px-2 py-2 font-normal">{ts.servico}</th>
                    <th className="px-2 py-2 text-right font-normal">{ts.valorEntidade}</th>
                    <th className="px-4 py-2 font-normal">{ts.estado}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {g.linhas.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2">
                        <input
                          type="checkbox"
                          aria-label={l.utentes?.nome ?? l.id}
                          className="h-4 w-4 accent-foreground"
                          checked={sel.has(l.id)}
                          onChange={() => alternar(l.id)}
                        />
                      </td>
                      <td className="whitespace-nowrap px-2 py-2">{soData(l.inicio, idioma)}</td>
                      <td className="px-2 py-2">{l.utentes?.nome ?? "—"}</td>
                      <td className="tabular px-2 py-2">{l.utentes?.numero_beneficiario ?? "—"}</td>
                      <td className="px-2 py-2">
                        {l.servicos?.nome ?? "—"}
                        {l.autorizacao ? (
                          <span className="block text-[11px] text-muted-foreground">
                            {ts.autorizacaoCurta}: {l.autorizacao}
                          </span>
                        ) : null}
                      </td>
                      <td className="tabular px-2 py-2 text-right">{euros(parteEntidade(l))}</td>
                      <td className="px-4 py-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] ${l.estado_entidade === "paga" ? "bg-state-ok/10 text-state-ok" : l.estado_entidade === "recusada" ? "text-state-alert" : "bg-accent text-foreground"}`}
                        >
                          {ts.estados[l.estado_entidade]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })
      )}
    </div>
  );
}
