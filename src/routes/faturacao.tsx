import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Info, Plus } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { PortalShell, MobileNavTabs } from "@/components/portal/PortalShell";
import {
  Field,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
  inputClass,
} from "@/components/portal/SimpleModal";
import { dataHora, membrosDoEspaco, rotuloMembro, soData, type MembroDb } from "@/lib/dados";
import { lerNumero } from "@/lib/marcadores";
import { euros, podeFaturar } from "@/lib/faturacao";
import { EscolherMes, Insights, type PeriodoInsights } from "@/components/gestao/Insights";
import { PagamentosEmAberto } from "@/components/pagamentos/PagamentosEmAberto";
import { Seguros } from "@/components/gestao/Seguros";
import { useIdioma, useT } from "@/lib/i18n";
import { e_admin, useSessao } from "@/lib/sessao";
import { RegistarPagamento } from "@/components/faturacao/RegistarPagamento";
import { EstadoFatura } from "@/components/faturacao/EstadoFatura";
import { emitirFaturasEmFila } from "@/lib/faturacao-cliente";
import { codigoIsencaoCliente } from "@/lib/faturacao";
import { Caixa } from "@/components/gestao/Caixa";
import { Despesas, Fornecedores } from "@/components/gestao/Despesas";
import { Comissoes } from "@/components/gestao/Comissoes";
import { Relatorios } from "@/components/gestao/Relatorios";
import type { PeriodoGestao } from "@/lib/gestao";
import { e_clinico } from "@/lib/sessao";
import { useErrosCampo } from "@/lib/validacao";

export const Route = createFileRoute("/faturacao")({
  head: () => ({ meta: [{ title: "Faturação — Vivara Health" }] }),
  component: FaturacaoPage,
});

type ConsultaDb = Tables<"consultas">;
type PagamentoDb = Tables<"pagamentos">;
type DocFaturacao = Tables<"documentos_faturacao">;
type ServicoDb = Tables<"servicos">;
type Separador =
  | "cobrar"
  | "pagamentos"
  | "caixa"
  | "despesas"
  | "fornecedores"
  | "comissoes"
  | "relatorios"
  | "indicadores"
  | "servicos"
  | "insights"
  | "seguros";
type Periodo = "mes" | "mesPassado" | "ano" | "tudo";

const isoDia = (d: Date) => d.toISOString().slice(0, 10);

function intervalo(p: Periodo): { de: string; ate: string } {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth();
  if (p === "mes")
    return {
      de: isoDia(new Date(Date.UTC(ano, mes, 1))),
      ate: isoDia(new Date(Date.UTC(ano, mes + 1, 0))),
    };
  if (p === "mesPassado")
    return {
      de: isoDia(new Date(Date.UTC(ano, mes - 1, 1))),
      ate: isoDia(new Date(Date.UTC(ano, mes, 0))),
    };
  if (p === "ano") return { de: `${ano}-01-01`, ate: `${ano}-12-31` };
  return { de: "2000-01-01", ate: "2100-12-31" };
}

const botao =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent";
const botaoPequeno =
  "rounded-full border border-border px-2.5 py-1 text-[11px] text-foreground hover:bg-accent";

function FaturacaoPage() {
  const t = useT();
  const tf = t.faturacao;
  const tg = t.gestao;
  const { atual } = useSessao();
  const faturacao = podeFaturar(atual);
  const admin = e_admin(atual);
  const individual = atual?.espaco.tipo !== "clinica";
  // Médico individual: só insights financeiros (e os preços que os alimentam).
  // Clínica — três vistas: administração (tudo), receção (dia a dia) e profissional (os seus honorários).
  const separadores: Separador[] = individual
    ? ["insights", "servicos"]
    : faturacao
      ? [
          "cobrar",
          "pagamentos",
          "seguros",
          "caixa",
          "despesas",
          "fornecedores",
          ...(admin ? (["comissoes", "relatorios", "indicadores"] as Separador[]) : []),
          "servicos",
        ]
      : ["comissoes"];
  const [separador, setSeparador] = useState<Separador>(
    individual ? "insights" : faturacao ? "cobrar" : "comissoes",
  );
  const [periodoI, setPeriodoI] = useState<PeriodoInsights>("mes");
  const [periodo, setPeriodo] = useState<Periodo>("mes");
  const [periodoG, setPeriodoG] = useState<PeriodoGestao>("mes");

  if (!atual || (!faturacao && !(e_clinico(atual) && atual.espaco.tipo === "clinica"))) {
    return (
      <PortalShell>
        <main className="px-6 py-16 text-center text-sm text-muted-foreground">{tf.semAcesso}</main>
        <MobileNavTabs />
      </PortalShell>
    );
  }

  return (
    <PortalShell>
      <main className="mx-auto max-w-[1100px] px-4 py-6 pb-24 sm:px-6 sm:py-10 lg:pb-10">
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {atual.espaco.nome}
        </div>
        <h1 className="font-serif mt-2 text-3xl text-foreground sm:text-4xl">
          {individual ? tg.tituloInsights : faturacao ? tg.titulo : tg.tituloProfissional}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {individual ? tg.subInsights : faturacao ? tg.sub : tg.subProfissional}
        </p>

        {faturacao && !individual && (
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-border bg-surface-raised px-4 py-3 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {tf.avisoAT}
          </p>
        )}

        <nav
          role="tablist"
          className="sem-barra -mx-4 mt-6 flex gap-1 overflow-x-auto border-b border-border px-4 sm:mx-0 sm:px-0"
        >
          {separadores.map((s) => (
            <button
              key={s}
              role="tab"
              type="button"
              aria-selected={separador === s}
              onClick={(e) => {
                setSeparador(s);
                e.currentTarget.scrollIntoView({
                  block: "nearest",
                  inline: "nearest",
                  behavior: "smooth",
                });
              }}
              className={`relative shrink-0 whitespace-nowrap px-3 py-3 text-sm sm:px-4 ${separador === s ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {s === "comissoes" && !faturacao ? tg.tabs.honorarios : tg.tabs[s]}
              {separador === s && (
                <span className="absolute inset-x-3 -bottom-px h-px bg-foreground" />
              )}
            </button>
          ))}
        </nav>

        {(separador === "pagamentos" || separador === "indicadores") && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {tf.periodo}
            </span>
            {(["mes", "mesPassado", "ano", "tudo"] as Periodo[]).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={periodo === p}
                onClick={() => setPeriodo(p)}
                className={`rounded-full px-3 py-1 text-xs ${periodo === p ? "border border-foreground bg-foreground text-background" : "border border-border text-foreground hover:bg-accent"}`}
              >
                {tf.periodos[p]}
              </button>
            ))}
          </div>
        )}

        {separador === "insights" && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {tf.periodo}
            </span>
            {(["mes", "mesPassado", "trimestre", "ano"] as PeriodoInsights[]).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={periodoI === p}
                onClick={() => setPeriodoI(p)}
                className={`rounded-full px-3 py-1 text-xs ${periodoI === p ? "border border-foreground bg-foreground text-background" : "border border-border text-foreground hover:bg-accent"}`}
              >
                {t.insights.periodos[p]}
              </button>
            ))}
            <EscolherMes valor={periodoI} onEscolher={setPeriodoI} />
          </div>
        )}

        {(separador === "despesas" ||
          separador === "comissoes" ||
          separador === "relatorios" ||
          separador === "seguros") && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {tf.periodo}
            </span>
            {(["mes", "mesPassado", "trimestre", "ano"] as PeriodoGestao[]).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={periodoG === p}
                onClick={() => setPeriodoG(p)}
                className={`rounded-full px-3 py-1 text-xs ${periodoG === p ? "border border-foreground bg-foreground text-background" : "border border-border text-foreground hover:bg-accent"}`}
              >
                {tg.periodos[p]}
              </button>
            ))}
          </div>
        )}

        <section className="mt-4">
          {separador === "caixa" && <Caixa />}
          {separador === "despesas" && <Despesas periodo={periodoG} />}
          {separador === "fornecedores" && <Fornecedores />}
          {separador === "comissoes" && <Comissoes periodo={periodoG} />}
          {separador === "relatorios" && <Relatorios periodo={periodoG} />}
          {separador === "cobrar" && <PorCobrar />}
          {separador === "pagamentos" && <Pagamentos periodo={periodo} />}
          {separador === "servicos" && <Servicos />}
          {separador === "indicadores" && <Indicadores periodo={periodo} />}
          {separador === "insights" && (
            <Insights periodo={periodoI} onIrServicos={() => setSeparador("servicos")} />
          )}
          {separador === "seguros" && <Seguros periodo={periodoG} />}
        </section>
      </main>
      <MobileNavTabs />
    </PortalShell>
  );
}

// Consultas realizadas com valor em falta.
function PorCobrar() {
  const t = useT();
  const tf = t.faturacao;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [consultas, setConsultas] = useState<ConsultaDb[] | null>(null);
  const [pagas, setPagas] = useState<Map<string, number>>(new Map());
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());
  const [membros, setMembros] = useState<MembroDb[]>([]);
  const [registar, setRegistar] = useState<ConsultaDb | null>(null);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const [c, p, u, ms] = await Promise.all([
      supabase
        .from("consultas")
        .select("*")
        .eq("espaco_id", atual.espaco_id)
        .eq("estado", "realizada")
        .order("inicio", { ascending: false })
        .limit(500),
      supabase
        .from("pagamentos")
        .select("consulta_id, valor")
        .eq("espaco_id", atual.espaco_id)
        .eq("estado", "valido"),
      supabase.from("utentes").select("id, nome").eq("espaco_id", atual.espaco_id),
      membrosDoEspaco(atual.espaco_id),
    ]);
    const mapa = new Map<string, number>();
    for (const x of p.data ?? [])
      if (x.consulta_id) mapa.set(x.consulta_id, (mapa.get(x.consulta_id) ?? 0) + Number(x.valor));
    setPagas(mapa);
    setConsultas(c.data ?? []);
    setNomes(new Map((u.data ?? []).map((x) => [x.id, x.nome])));
    setMembros(ms);
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const porCobrar = (consultas ?? []).filter(
    (c) => c.valor_utente === null || (pagas.get(c.id) ?? 0) < Number(c.valor_utente),
  );
  const rot = { medico: t.ficha.medico, administrativo: t.ficha.administrativo };
  const nomeProf = (id: string) => {
    const m = membros.find((x) => x.id === id);
    return m ? rotuloMembro(m, rot) : "—";
  };

  if (consultas === null)
    return (
      <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
    );
  return (
    <>
      <PagamentosEmAberto />
      <p className="mb-3 text-xs text-muted-foreground">{tf.cobrarAjuda}</p>
      {porCobrar.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-10 text-center text-sm text-muted-foreground">
          {tf.cobrarVazio}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-raised">
          {porCobrar.map((c) => {
            const pago = pagas.get(c.id) ?? 0;
            return (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              >
                <div className="min-w-0">
                  <Link
                    to="/utentes/$utenteId"
                    params={{ utenteId: c.utente_id }}
                    className="text-sm font-medium text-foreground hover:underline"
                  >
                    {nomes.get(c.utente_id) ?? "—"}
                  </Link>
                  <div className="text-[11px] text-muted-foreground">
                    {dataHora(c.inicio, idioma)} · {nomeProf(c.profissional_id)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm tabular-nums text-foreground">
                    {c.valor_utente === null ? (
                      <span className="text-muted-foreground">{tf.semValor}</span>
                    ) : pago > 0 ? (
                      tf.emFalta(euros(Number(c.valor_utente) - pago))
                    ) : (
                      euros(Number(c.valor_utente))
                    )}
                  </span>
                  <button type="button" className={botaoPequeno} onClick={() => setRegistar(c)}>
                    {tf.registarPagamento}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <RegistarPagamento
        consulta={registar}
        jaPago={registar ? (pagas.get(registar.id) ?? 0) : 0}
        onClose={() => setRegistar(null)}
        onGuardado={() => {
          setRegistar(null);
          void carregar();
        }}
      />
    </>
  );
}

function Pagamentos({ periodo }: { periodo: Periodo }) {
  const tf = useT().faturacao;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [lista, setLista] = useState<PagamentoDb[] | null>(null);
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());
  const [anular, setAnular] = useState<PagamentoDb | null>(null);
  const [motivo, setMotivo] = useState("");
  const tpf = useT().progFat;
  const [docs, setDocs] = useState<Map<string, { FR?: DocFaturacao; NC?: DocFaturacao }>>(
    new Map(),
  );
  const [programa, setPrograma] = useState("manual");

  const carregar = useCallback(async () => {
    if (!atual) return;
    const { de, ate } = intervalo(periodo);
    const [p, u] = await Promise.all([
      supabase
        .from("pagamentos")
        .select("*")
        .eq("espaco_id", atual.espaco_id)
        .gte("recebido_em", de)
        .lte("recebido_em", ate)
        .order("recebido_em", { ascending: false })
        .order("criado_em", { ascending: false }),
      supabase.from("utentes").select("id, nome").eq("espaco_id", atual.espaco_id),
    ]);
    const ids = (p.data ?? []).map((x) => x.id);
    const [d, cfg] = await Promise.all([
      ids.length && atual.espaco.tipo === "clinica"
        ? supabase.from("documentos_faturacao").select("*").in("pagamento_id", ids)
        : Promise.resolve({ data: [] as DocFaturacao[] }),
      supabase
        .from("faturacao_config")
        .select("fornecedor")
        .eq("espaco_id", atual.espaco_id)
        .maybeSingle(),
    ]);
    const mapa = new Map<string, { FR?: DocFaturacao; NC?: DocFaturacao }>();
    for (const x of d.data ?? []) {
      const m = mapa.get(x.pagamento_id) ?? {};
      m[x.tipo as "FR" | "NC"] = x;
      mapa.set(x.pagamento_id, m);
    }
    setDocs(mapa);
    setPrograma(atual.espaco.tipo === "clinica" ? (cfg.data?.fornecedor ?? "manual") : "manual");
    setLista(p.data ?? []);
    setNomes(new Map((u.data ?? []).map((x) => [x.id, x.nome])));
  }, [atual, periodo]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const total = (lista ?? [])
    .filter((p) => p.estado === "valido")
    .reduce((s, p) => s + Number(p.valor), 0);

  function exportar() {
    const campo = (v: unknown) => {
      const s = String(v ?? "");
      return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const linhas = [
      ["Data", "Utente", "Valor", "Método", "Fatura", "Estado", "Nota"].join(";"),
      ...(lista ?? []).map((p) =>
        [
          p.recebido_em,
          nomes.get(p.utente_id) ?? "",
          String(p.valor).replace(".", ","),
          tf.metodos[p.metodo],
          p.fatura_ref,
          p.estado,
          p.nota,
        ]
          .map(campo)
          .join(";"),
      ),
    ];
    const blob = new Blob(["﻿" + linhas.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const { de, ate } = intervalo(periodo);
    a.download = `vivara-pagamentos-${de}-${ate}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Ficheiro para importar no programa de faturação da clínica (um pagamento por linha).
  async function exportarImportacao() {
    if (!atual) return;
    const { de, ate } = intervalo(periodo);
    const { data } = await supabase
      .from("pagamentos")
      .select(
        "id, recebido_em, valor, metodo, fatura_ref, utentes(nome, nif, email), consultas(servicos(nome, iva_taxa, iva_isencao)), itens_cobranca(descricao, servicos(nome, iva_taxa, iva_isencao))",
      )
      .eq("espaco_id", atual.espaco_id)
      .eq("estado", "valido")
      .gte("recebido_em", de)
      .lte("recebido_em", ate)
      .order("recebido_em");
    type Sv = { nome: string; iva_taxa: number; iva_isencao: string | null } | null;
    const linhas = (data ?? []) as unknown as {
      id: string;
      recebido_em: string;
      valor: number;
      metodo: string;
      fatura_ref: string | null;
      utentes: { nome: string; nif: string | null; email: string | null } | null;
      consultas: { servicos: Sv } | null;
      itens_cobranca: { descricao: string; servicos: Sv } | null;
    }[];
    const campo = (v: unknown) => {
      const t = String(v ?? "");
      return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const csv = [
      [
        "Data",
        "Cliente",
        "NIF",
        "Email",
        "Descrição",
        "Quantidade",
        "Preço unitário (IVA incluído)",
        "Taxa IVA (%)",
        "Motivo de isenção",
        "Método de pagamento",
        "Fatura já emitida",
        "Referência Vivara",
      ].join(";"),
      ...linhas.map((p) => {
        const sv = p.itens_cobranca?.servicos ?? p.consultas?.servicos ?? null;
        const taxa = Number(sv?.iva_taxa ?? 0);
        return [
          p.recebido_em,
          p.utentes?.nome ?? "",
          p.utentes?.nif ?? "",
          p.utentes?.email ?? "",
          p.itens_cobranca?.descricao ??
            sv?.nome ??
            (p.consultas ? "Consulta" : "Serviços de saúde"),
          1,
          String(p.valor).replace(".", ","),
          taxa,
          taxa === 0 ? codigoIsencaoCliente(sv?.iva_isencao) : "",
          tf.metodos[p.metodo],
          p.fatura_ref ?? "",
          p.id.slice(0, 8),
        ]
          .map(campo)
          .join(";");
      }),
    ];
    const blob = new Blob(["\ufeff" + csv.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `vivara-faturacao-${de}-${ate}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function confirmarAnular() {
    if (!anular || !motivo.trim()) return;
    await supabase
      .from("pagamentos")
      .update({ estado: "anulado", anulado_motivo: motivo.trim() })
      .eq("id", anular.id);
    setAnular(null);
    setMotivo("");
    void carregar();
    // Fatura já emitida: o programa da clínica emite a nota de crédito.
    await emitirFaturasEmFila(atual);
    void carregar();
  }

  if (lista === null)
    return (
      <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
    );
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-foreground">
          {tf.total}: <strong className="tabular-nums">{euros(total)}</strong>
        </span>
        <span className="flex flex-wrap gap-2">
          <button type="button" className={botao} onClick={exportar} disabled={lista.length === 0}>
            <Download className="h-3.5 w-3.5" />
            {tf.exportarCsv}
          </button>
          {atual?.espaco.tipo === "clinica" && (
            <button
              type="button"
              className={botao}
              onClick={() => void exportarImportacao()}
              disabled={lista.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              {tpf.exportarImportacao}
            </button>
          )}
        </span>
      </div>
      {lista.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-10 text-center text-sm text-muted-foreground">
          {tf.pagamentosVazio}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-raised">
          {lista.map((p) => (
            <li
              key={p.id}
              className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3 ${p.estado === "anulado" ? "opacity-50" : ""}`}
            >
              <div className="min-w-0">
                <div className="text-sm text-foreground">
                  {nomes.get(p.utente_id) ?? "—"}
                  {p.estado === "anulado" && (
                    <span className="ml-2 text-[11px] text-state-alert">({tf.anuladoBadge})</span>
                  )}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {[
                    soData(p.recebido_em, idioma),
                    tf.metodos[p.metodo],
                    p.fatura_ref,
                    p.anulado_motivo ?? p.nota,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                {atual && (
                  <EstadoFatura
                    espacoId={atual.espaco_id}
                    pagamentoId={p.id}
                    fr={docs.get(p.id)?.FR}
                    nc={docs.get(p.id)?.NC}
                    podeEmitir={programa !== "manual" && p.estado === "valido" && !p.fatura_ref}
                    onAlterado={() => void carregar()}
                  />
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm tabular-nums text-foreground">
                  {euros(Number(p.valor))}
                </span>
                {p.estado === "valido" && (
                  <button type="button" className={botaoPequeno} onClick={() => setAnular(p)}>
                    {tf.anular}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <SimpleModal
        open={anular !== null}
        onClose={() => setAnular(null)}
        title={tf.confirmarAnular}
        width="sm"
      >
        <Field label={tf.motivoAnular}>
          <input
            className={inputClass}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={500}
            autoFocus
          />
        </Field>
        <ModalActions>
          <SecondaryButton onClick={() => setAnular(null)}>{tf.cancelar}</SecondaryButton>
          <PrimaryButton onClick={() => void confirmarAnular()}>{tf.anular}</PrimaryButton>
        </ModalActions>
      </SimpleModal>
    </>
  );
}

function Servicos() {
  const tf = useT().faturacao;
  const { atual } = useSessao();
  const admin = e_admin(atual);
  const [lista, setLista] = useState<ServicoDb[] | null>(null);
  const [aCriar, setACriar] = useState(false);
  const [nome, setNome] = useState("");
  const [preco, setPreco] = useState("");
  const [duracao, setDuracao] = useState(30);
  const [iva, setIva] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const ec = useErrosCampo();
  const tv = useT().validacao;
  // Serviço a editar (null = criar um novo).
  const [editarId, setEditarId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const { data } = await supabase
      .from("servicos")
      .select("*")
      .eq("espaco_id", atual.espaco_id)
      .order("nome");
    setLista(data ?? []);
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function fechar() {
    setNome("");
    setPreco("");
    setDuracao(30);
    setIva(0);
    setErro(null);
    ec.limpar();
    setEditarId(null);
    setACriar(false);
  }

  function editar(s: ServicoDb) {
    setNome(s.nome);
    setPreco(String(Number(s.preco)).replace(".", ","));
    setDuracao(s.duracao_min);
    setIva(Number(s.iva_taxa));
    setErro(null);
    setEditarId(s.id);
    setACriar(true);
  }

  async function guardar() {
    if (!atual) return;
    const p = lerNumero(preco);
    if (
      ec.mostrar({
        nome: nome.trim() ? undefined : tv.obrigatorio,
        preco: p === null || p < 0 ? tv.valorInvalido : undefined,
      }) ||
      p === null
    )
      return;
    const dados = {
      nome: nome.trim(),
      preco: Math.round(p * 100) / 100,
      duracao_min: duracao,
      iva_taxa: iva,
      iva_isencao: iva === 0 ? "M07 - Isento artigo 9.º do CIVA" : null,
    };
    const { error } = editarId
      ? await supabase.from("servicos").update(dados).eq("id", editarId)
      : await supabase.from("servicos").insert({ ...dados, espaco_id: atual.espaco_id });
    if (error) return setErro(tf.erro);
    fechar();
    void carregar();
  }

  async function alternar(s: ServicoDb) {
    await supabase.from("servicos").update({ ativo: !s.ativo }).eq("id", s.id);
    void carregar();
  }

  if (lista === null)
    return (
      <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
    );
  return (
    <>
      <p className="mb-3 max-w-2xl text-xs text-muted-foreground">{tf.servicosAjuda}</p>
      {!admin && <p className="mb-3 text-xs text-muted-foreground">{tf.soAdminServicos}</p>}
      {admin && !aCriar && (
        <button type="button" className={`${botao} mb-3`} onClick={() => setACriar(true)}>
          <Plus className="h-3.5 w-3.5" />
          {tf.novoServico}
        </button>
      )}
      {aCriar && (
        <div className="mb-4 rounded-2xl border border-border bg-surface-raised p-4">
          <div className="grid gap-3 sm:grid-cols-[1.6fr_0.7fr_0.7fr_1fr]">
            <Field label={tf.nome} {...ec.campo("nome")}>
              <input
                className={inputClass}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder={tf.nomePlaceholder}
                maxLength={120}
                autoFocus
              />
            </Field>
            <Field label={tf.preco} {...ec.campo("preco")}>
              <input
                className={inputClass}
                inputMode="decimal"
                value={preco}
                onChange={(e) => setPreco(e.target.value)}
              />
            </Field>
            <Field label={tf.duracao}>
              <select
                className={inputClass}
                value={duracao}
                onChange={(e) => setDuracao(Number(e.target.value))}
              >
                {[15, 20, 30, 45, 60, 90, 120].map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tf.iva}>
              <select
                className={inputClass}
                value={iva}
                onChange={(e) => setIva(Number(e.target.value))}
              >
                <option value={0}>{tf.ivaIsento}</option>
                <option value={6}>6%</option>
                <option value={13}>13%</option>
                <option value={23}>23%</option>
              </select>
            </Field>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">{tf.ivaAjuda}</p>
          {editarId && <p className="mt-1 text-[11px] text-muted-foreground">{tf.precoFuturo}</p>}
          {erro && (
            <p role="alert" className="mt-2 text-xs text-state-alert">
              {erro}
            </p>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <SecondaryButton onClick={fechar}>{tf.cancelar}</SecondaryButton>
            <PrimaryButton onClick={() => void guardar()}>{tf.guardar}</PrimaryButton>
          </div>
        </div>
      )}
      {lista.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-10 text-center text-sm text-muted-foreground">
          {tf.servicosVazio}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-raised">
          {lista.map((s) => (
            <li
              key={s.id}
              className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3 ${s.ativo ? "" : "opacity-50"}`}
            >
              <div>
                <div className="text-sm text-foreground">{s.nome}</div>
                <div className="text-[11px] text-muted-foreground">
                  {s.duracao_min} min ·{" "}
                  {Number(s.iva_taxa) === 0 ? tf.ivaIsento : `IVA ${Number(s.iva_taxa)}%`} ·{" "}
                  {s.ativo ? tf.ativo : tf.inativo}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm tabular-nums text-foreground">
                  {euros(Number(s.preco))}
                </span>
                {admin && (
                  <>
                    <button type="button" className={botaoPequeno} onClick={() => editar(s)}>
                      {tf.editarServico}
                    </button>
                    <button type="button" className={botaoPequeno} onClick={() => void alternar(s)}>
                      {s.ativo ? tf.desativar : tf.ativar}
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type Resumo = {
  recebido: number;
  pagamentos: number;
  realizadas: number;
  faltas: number;
  canceladas: number;
  por_receber: number;
  a_faturar_entidades?: number;
  por_metodo: Record<string, number>;
  por_profissional: { nome: string; consultas: number; valor: number | null }[];
  por_servico: { nome: string; consultas: number; valor: number | null }[];
  por_mes: { mes: string; valor: number }[];
};

function Indicadores({ periodo }: { periodo: Periodo }) {
  const tf = useT().faturacao;
  const tsg = useT().seguros;
  const { atual } = useSessao();
  const [r, setR] = useState<Resumo | null>(null);

  useEffect(() => {
    if (!atual) return;
    const { de, ate } = intervalo(periodo);
    setR(null);
    void supabase
      .rpc("resumo_faturacao", { p_espaco: atual.espaco_id, p_de: de, p_ate: ate })
      .then(({ data }) => setR((data as Resumo | null) ?? null));
  }, [atual, periodo]);

  const taxaFaltas = useMemo(() => {
    if (!r) return null;
    const total = r.realizadas + r.faltas;
    return total ? Math.round((r.faltas / total) * 100) : 0;
  }, [r]);

  if (!r)
    return (
      <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
    );
  const somaRealizadas = r.por_profissional.reduce((s, x) => s + Number(x.valor ?? 0), 0);
  const ticket = r.realizadas ? somaRealizadas / r.realizadas : 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Cartao rotulo={tf.recebido} valor={euros(r.recebido)} />
        <Cartao rotulo={tf.porReceber} valor={euros(r.por_receber)} destaque={r.por_receber > 0} />
        <Cartao
          rotulo={tf.realizadas}
          valor={String(r.realizadas)}
          sub={`${tf.ticket}: ${euros(ticket)}`}
        />
        <Cartao rotulo={tf.taxaFaltas} valor={`${taxaFaltas}%`} sub={tf.consultas(r.faltas)} />
        {Number(r.a_faturar_entidades ?? 0) > 0 && (
          <Cartao rotulo={tsg.aFaturarEntidades} valor={euros(Number(r.a_faturar_entidades))} />
        )}
      </div>

      {r.por_mes.length > 1 && (
        <section className="rounded-2xl border border-border bg-surface-raised p-5">
          <h2 className="mb-3 text-[11px] uppercase tracking-wider text-muted-foreground">
            {tf.porMes}
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={r.por_mes} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" vertical={false} />
                <XAxis
                  dataKey="mes"
                  stroke="var(--muted-foreground)"
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border)" }}
                />
                <YAxis
                  stroke="var(--muted-foreground)"
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={56}
                  tickFormatter={(v: number) => euros(v)}
                />
                <Tooltip formatter={(v: number) => euros(v)} cursor={{ fill: "var(--accent)" }} />
                <Bar
                  dataKey="valor"
                  fill="var(--foreground)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Tabela
          titulo={tf.porProfissional}
          linhas={r.por_profissional.map((x) => [
            x.nome,
            tf.consultas(x.consultas),
            euros(Number(x.valor ?? 0)),
          ])}
          vazio={tf.semDados}
        />
        <Tabela
          titulo={tf.porServico}
          linhas={r.por_servico.map((x) => [
            x.nome,
            tf.consultas(x.consultas),
            euros(Number(x.valor ?? 0)),
          ])}
          vazio={tf.semDados}
        />
        <Tabela
          titulo={tf.porMetodo}
          linhas={Object.entries(r.por_metodo).map(([k, v]) => [
            tf.metodos[k] ?? k,
            "",
            euros(Number(v)),
          ])}
          vazio={tf.semDados}
        />
      </div>
    </div>
  );
}

function Cartao({
  rotulo,
  valor,
  sub,
  destaque,
}: {
  rotulo: string;
  valor: string;
  sub?: string;
  destaque?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface-raised p-4">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{rotulo}</div>
      <div
        className={`font-serif mt-1 text-2xl tabular-nums ${destaque ? "text-state-warn" : "text-foreground"}`}
      >
        {valor}
      </div>
      {sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function Tabela({ titulo, linhas, vazio }: { titulo: string; linhas: string[][]; vazio: string }) {
  return (
    <section className="rounded-2xl border border-border bg-surface-raised p-5">
      <h2 className="mb-3 text-[11px] uppercase tracking-wider text-muted-foreground">{titulo}</h2>
      {linhas.length === 0 ? (
        <p className="text-sm text-muted-foreground">{vazio}</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {linhas.map((l, i) => (
            <li key={i} className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-foreground">{l[0]}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground">{l[1]}</span>
              <span className="shrink-0 tabular-nums text-foreground">{l[2]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
