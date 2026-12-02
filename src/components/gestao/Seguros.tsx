import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Landmark } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { descarregarCsv, intervaloGestao, type PeriodoGestao } from "@/lib/gestao";
import { euros } from "@/lib/faturacao";
import { soData } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";
import type { ConsultaDb } from "@/lib/dados";
import {
  Field,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
  inputClass,
} from "@/components/portal/SimpleModal";
import { PainelReceita } from "@/components/seguros/PainelReceita";
import { ConciliacaoModal } from "@/components/seguros/ConciliacaoModal";
import { RegimeConsultaModal } from "@/components/seguros/RegimeConsultaModal";

type Linha = {
  id: string;
  inicio: string;
  valor: number | null;
  copagamento: number | null;
  autorizacao: string | null;
  estado_entidade: string;
  motivo_recusa: string | null;
  entidade_id: string;
  utentes: { nome: string; numero_beneficiario: string | null } | null;
  servicos: { nome: string } | null;
  entidades: { nome: string } | null;
};

const ESTADOS = ["por_faturar", "enviada", "paga"] as const;
const parteEntidade = (l: Linha) => Math.max(Number(l.valor ?? 0) - Number(l.copagamento ?? 0), 0);

// Gestão (clínica): consultas com acordo por entidade — o que falta faturar e o que já foi pago.
export function Seguros({ periodo }: { periodo: PeriodoGestao }) {
  const ts = useT().seguros;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [filtro, setFiltro] = useState<string>("por_faturar");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const tr = useT().rcm;
  const [recebido, setRecebido] = useState<Map<string, number>>(new Map());
  const [recusa, setRecusa] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [corrigir, setCorrigir] = useState<ConsultaDb | null>(null);
  const [conciliar, setConciliar] = useState<{ id: string; nome: string } | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const { de, ate } = intervaloGestao(periodo);
    const { data } = await supabase
      .from("consultas")
      .select(
        "id, inicio, valor, copagamento, autorizacao, estado_entidade, motivo_recusa, entidade_id, utentes(nome, numero_beneficiario), servicos(nome), entidades(nome)",
      )
      .eq("espaco_id", atual.espaco_id)
      .eq("regime", "acordo")
      .eq("estado", "realizada")
      .gte("inicio", `${de}T00:00:00`)
      .lte("inicio", `${ate}T23:59:59`)
      .order("inicio");
    const ls = (data as unknown as Linha[]) ?? [];
    const enviadas = ls.filter((l) => l.estado_entidade === "enviada").map((l) => l.id);
    const rec = new Map<string, number>();
    if (enviadas.length) {
      const { data: r } = await supabase
        .from("recebimentos_entidade_linhas")
        .select("consulta_id, valor")
        .in("consulta_id", enviadas);
      for (const x of r ?? [])
        rec.set(x.consulta_id, (rec.get(x.consulta_id) ?? 0) + Number(x.valor));
    }
    setRecebido(rec);
    setLinhas(ls);
    setSel(new Set());
    setVersao((v) => v + 1);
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

  async function confirmarRecusa() {
    if (!sel.size || !motivo.trim()) return;
    await supabase.rpc("recusar_faturacao_entidade", {
      p_consultas: [...sel],
      p_motivo: motivo.trim(),
    });
    setRecusa(false);
    setMotivo("");
    void carregar();
  }

  async function abrirCorrecao(id: string) {
    const { data } = await supabase.from("consultas").select("*").eq("id", id).single();
    if (data) setCorrigir(data);
  }

  async function refaturar(id: string) {
    await supabase.rpc("marcar_faturacao_entidade", { p_consultas: [id], p_estado: "por_faturar" });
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
      {atual && (
        <PainelReceita
          espacoId={atual.espaco_id}
          de={intervaloGestao(periodo).de}
          ate={intervaloGestao(periodo).ate}
          versao={versao}
        />
      )}
      <p className="text-xs text-muted-foreground">{ts.gestaoSub}</p>
      {mensagem && (
        <p role="status" className="rounded-xl bg-state-ok/10 px-4 py-2 text-xs text-state-ok">
          {mensagem}
        </p>
      )}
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
            {filtro !== "paga" && filtro !== "recusada" && (
              <button
                type="button"
                onClick={() => setRecusa(true)}
                className="rounded-full border border-border px-2.5 py-1 text-state-alert hover:bg-accent"
              >
                {tr.recusar}
              </button>
            )}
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
                <span className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConciliar({ id, nome: g.nome })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-accent"
                  >
                    <Landmark className="h-3.5 w-3.5" />
                    {tr.registarPagamento}
                  </button>
                  <button
                    type="button"
                    onClick={() => exportar(g.nome, g.linhas)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-accent"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {ts.exportar}
                  </button>
                </span>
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
                        {l.estado_entidade === "enviada" && (recebido.get(l.id) ?? 0) > 0 && (
                          <span className="mt-0.5 block text-[11px] text-state-alert">
                            {tr.recebidoParcial(
                              euros(recebido.get(l.id) ?? 0),
                              euros(parteEntidade(l)),
                            )}
                          </span>
                        )}
                        {l.estado_entidade === "recusada" && (
                          <span className="mt-0.5 block space-y-1 text-[11px]">
                            {l.motivo_recusa && (
                              <span className="block text-muted-foreground">
                                {tr.motivoRecusa(l.motivo_recusa)}
                              </span>
                            )}
                            <span className="flex flex-wrap gap-1">
                              <button
                                type="button"
                                onClick={() => void abrirCorrecao(l.id)}
                                className="rounded-full border border-border px-2 py-0.5 hover:bg-accent"
                              >
                                {tr.corrigir}
                              </button>
                              <button
                                type="button"
                                onClick={() => void refaturar(l.id)}
                                className="rounded-full px-2 py-0.5 text-muted-foreground hover:bg-accent"
                              >
                                {tr.refaturar}
                              </button>
                            </span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })
      )}

      <SimpleModal
        open={recusa}
        onClose={() => setRecusa(false)}
        title={tr.tituloRecusa}
        description={tr.subRecusa(sel.size)}
        width="sm"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {tr.motivos.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMotivo(m)}
                className={`rounded-full px-2.5 py-1 text-[11px] ${motivo === m ? "bg-foreground text-background" : "border border-border hover:bg-accent"}`}
              >
                {m}
              </button>
            ))}
          </div>
          <Field label={tr.motivo}>
            <input
              className={inputClass}
              maxLength={300}
              placeholder={tr.motivoExemplo}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </Field>
        </div>
        <ModalActions>
          <SecondaryButton onClick={() => setRecusa(false)}>{tr.cancelar}</SecondaryButton>
          <PrimaryButton disabled={!motivo.trim()} onClick={() => void confirmarRecusa()}>
            {tr.confirmarRecusa}
          </PrimaryButton>
        </ModalActions>
      </SimpleModal>

      <RegimeConsultaModal
        consulta={corrigir}
        onClose={() => setCorrigir(null)}
        onGuardado={() => {
          setCorrigir(null);
          void carregar();
        }}
      />

      {atual && (
        <ConciliacaoModal
          espacoId={atual.espaco_id}
          entidade={conciliar}
          onClose={() => setConciliar(null)}
          onRegistado={(m) => {
            setConciliar(null);
            setMensagem(m);
            void carregar();
          }}
        />
      )}
    </div>
  );
}
