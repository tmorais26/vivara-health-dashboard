import { useCallback, useEffect, useState } from "react";
import { Download, Settings2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  CAMPO_COM_ERRO,
  ErroCampo,
  Field,
  inputClass,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
} from "@/components/portal/SimpleModal";
import { descarregarCsv, hojeIso, intervaloGestao, type PeriodoGestao } from "@/lib/gestao";
import { lerNumero } from "@/lib/marcadores";
import { euros } from "@/lib/faturacao";
import { membrosDoEspaco, soData, type MembroDb } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { e_admin, useSessao } from "@/lib/sessao";
import { useErrosCampo } from "@/lib/validacao";

type Linha = {
  membro_id: string;
  nome: string;
  consultas: number;
  faturado: number;
  recebido: number;
  comissao: number;
  sem_regra: boolean;
  retencao_pct: number;
  retencao: number;
  pago: number;
};
type Regra = Tables<"comissoes_regras">;
type PagPrest = Tables<"pagamentos_prestadores">;

const botao =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50";
const pequeno =
  "rounded-full border border-border px-2.5 py-1 text-[11px] text-foreground hover:bg-accent";

// Comissões/honorários dos prestadores. A administração vê todos e paga; cada profissional vê o seu.
export function Comissoes({ periodo }: { periodo: PeriodoGestao }) {
  const t = useT();
  const tc = t.comissoes;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const admin = e_admin(atual);
  const { de, ate } = intervaloGestao(periodo);
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [pagos, setPagos] = useState<PagPrest[]>([]);
  const [membros, setMembros] = useState<MembroDb[]>([]);
  const [regras, setRegras] = useState<MembroDb | null>(null);
  const [pagar, setPagar] = useState<Linha | null>(null);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const [m, p] = await Promise.all([
      supabase.rpc("mapa_comissoes", { p_espaco: atual.espaco_id, p_de: de, p_ate: ate }),
      supabase
        .from("pagamentos_prestadores")
        .select("*")
        .eq("espaco_id", atual.espaco_id)
        .eq("estado", "valido")
        .order("pago_em", { ascending: false })
        .limit(50),
    ]);
    setLinhas((m.data as unknown as Linha[]) ?? []);
    setPagos(p.data ?? []);
  }, [atual, de, ate]);

  useEffect(() => {
    void carregar();
    if (atual) void membrosDoEspaco(atual.espaco_id).then(setMembros);
  }, [carregar, atual]);

  const profissionais = membros.filter(
    (m) => m.estado === "ativo" && (m.funcao === "medico" || m.funcao === "profissional"),
  );
  const nome = (id: string) => membros.find((m) => m.id === id)?.nome_exibicao ?? "—";

  function exportar() {
    descarregarCsv(
      `vivara-comissoes-${de}-${ate}.csv`,
      [
        tc.profissional,
        tc.consultas,
        tc.faturado,
        tc.recebido,
        tc.comissao,
        tc.retencaoPct,
        tc.retencao,
        tc.liquido,
        tc.pago,
      ],
      (linhas ?? []).map((l) => [
        l.nome,
        l.consultas,
        l.faturado,
        l.recebido,
        l.comissao,
        l.retencao_pct,
        l.retencao,
        l.comissao - l.retencao,
        l.pago,
      ]),
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        {admin ? tc.ajudaAdmin : tc.ajudaProfissional}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={botao} onClick={exportar} disabled={!linhas?.length}>
          <Download className="h-3.5 w-3.5" />
          {t.faturacao.exportarCsv}
        </button>
      </div>
      {linhas === null ? (
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
      ) : linhas.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-10 text-center text-sm text-muted-foreground">
          {tc.vazio}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface-raised">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2 font-normal">{tc.profissional}</th>
                <th className="px-4 py-2 text-right font-normal">{tc.consultas}</th>
                <th className="px-4 py-2 text-right font-normal">{tc.faturado}</th>
                <th className="px-4 py-2 text-right font-normal">{tc.comissao}</th>
                <th className="px-4 py-2 text-right font-normal">{tc.retencao}</th>
                <th className="px-4 py-2 text-right font-normal">{tc.liquido}</th>
                <th className="px-4 py-2 text-right font-normal">{tc.pago}</th>
                {admin && <th className="px-4 py-2" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {linhas.map((l) => {
                const liquido = l.comissao - l.retencao;
                const falta = l.comissao - l.pago;
                return (
                  <tr key={l.membro_id}>
                    <td className="px-4 py-2">
                      {l.nome}
                      {l.sem_regra && (
                        <div className="text-[11px] text-state-alert">{tc.semRegra}</div>
                      )}
                    </td>
                    <td className="tabular px-4 py-2 text-right">{l.consultas}</td>
                    <td className="tabular px-4 py-2 text-right">{euros(l.faturado)}</td>
                    <td className="tabular px-4 py-2 text-right font-medium">
                      {euros(l.comissao)}
                    </td>
                    <td className="tabular px-4 py-2 text-right">
                      {euros(l.retencao)}
                      <div className="text-[10.5px] text-muted-foreground">{l.retencao_pct}%</div>
                    </td>
                    <td className="tabular px-4 py-2 text-right">{euros(liquido)}</td>
                    <td className="tabular px-4 py-2 text-right">{euros(l.pago)}</td>
                    {admin && (
                      <td className="whitespace-nowrap px-4 py-2 text-right">
                        <button
                          type="button"
                          className={pequeno}
                          onClick={() =>
                            setRegras(membros.find((m) => m.id === l.membro_id) ?? null)
                          }
                        >
                          {tc.regras}
                        </button>{" "}
                        {falta > 0.005 && (
                          <button type="button" className={pequeno} onClick={() => setPagar(l)}>
                            {tc.pagar}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {admin && (
        <section className="rounded-2xl border border-border bg-surface-raised p-5">
          <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Settings2 className="h-4 w-4 text-muted-foreground" />
            {tc.configurar}
          </h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {profissionais.map((p) => (
              <li key={p.id}>
                <button type="button" className={pequeno} onClick={() => setRegras(p)}>
                  {p.nome_exibicao}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-border bg-surface-raised p-5">
        <h3 className="text-sm font-medium text-foreground">{tc.pagamentosFeitos}</h3>
        {pagos.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">{tc.semPagamentos}</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm">
            {pagos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span>
                  {nome(p.membro_id)}
                  <span className="ml-2 text-[11px] text-muted-foreground">
                    {soData(p.periodo_de, idioma)}–{soData(p.periodo_ate, idioma)} ·{" "}
                    {tc.pagoEm(soData(p.pago_em, idioma))}
                    {p.referencia ? ` · ${p.referencia}` : ""}
                  </span>
                </span>
                <span className="tabular text-xs">
                  {euros(Number(p.bruto))} − {euros(Number(p.retencao))} ={" "}
                  <strong>{euros(Number(p.liquido))}</strong>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {admin && (
        <RegrasModal
          membro={regras}
          onClose={() => setRegras(null)}
          onGuardado={() => void carregar()}
        />
      )}
      {admin && (
        <PagarPrestador
          linha={pagar}
          de={de}
          ate={ate}
          onClose={() => setPagar(null)}
          onGuardado={() => {
            setPagar(null);
            void carregar();
          }}
        />
      )}
    </div>
  );
}

function RegrasModal({
  membro,
  onClose,
  onGuardado,
}: {
  membro: MembroDb | null;
  onClose: () => void;
  onGuardado: () => void;
}) {
  const ec = useErrosCampo();
  const tc = useT().comissoes;
  const { atual } = useSessao();
  const [servicos, setServicos] = useState<Tables<"servicos">[]>([]);
  const [linhas, setLinhas] = useState<Record<string, { tipo: string; valor: string }>>({});
  const [retencao, setRetencao] = useState("0");
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!membro || !atual) return;
    setErro(null);
    void Promise.all([
      supabase
        .from("servicos")
        .select("*")
        .eq("espaco_id", atual.espaco_id)
        .eq("ativo", true)
        .order("nome"),
      supabase.from("comissoes_regras").select("*").eq("membro_id", membro.id),
      supabase.from("prestadores").select("*").eq("membro_id", membro.id).maybeSingle(),
    ]).then(([s, r, p]) => {
      setServicos(s.data ?? []);
      const l: Record<string, { tipo: string; valor: string }> = {};
      for (const x of (r.data ?? []) as Regra[])
        l[x.servico_id ?? "geral"] = { tipo: x.tipo, valor: String(x.valor).replace(".", ",") };
      setLinhas(l);
      setRetencao(String(p.data?.retencao_pct ?? 0).replace(".", ","));
    });
  }, [membro, atual]);

  async function guardar() {
    if (!membro || !atual) return;
    const ret = lerNumero(retencao) ?? 0;
    const novas = Object.entries(linhas)
      .filter(([, v]) => v.valor.trim() !== "")
      .map(([k, v]) => ({
        servico_id: k === "geral" ? null : k,
        tipo: v.tipo,
        valor: lerNumero(v.valor),
      }));
    const invalida = (n: { valor: number | null; tipo: string }) =>
      n.valor === null || n.valor < 0 || (n.tipo === "percentagem" && n.valor > 100);
    const errosRegra: Record<string, string | undefined> = Object.fromEntries(
      Object.entries(linhas)
        .filter(([, v]) => v.valor.trim() !== "")
        .filter(([, v]) => invalida({ valor: lerNumero(v.valor), tipo: v.tipo }))
        .map(([k]) => [k, tc.erroRegra]),
    );
    if (ret < 0 || ret > 50) errosRegra.retencao = tc.erroRegra;
    if (ec.mostrar(errosRegra)) return;
    const { error: e1 } = await supabase
      .from("comissoes_regras")
      .delete()
      .eq("membro_id", membro.id);
    const { error: e2 } = novas.length
      ? await supabase.from("comissoes_regras").insert(
          novas.map((n) => ({
            ...n,
            valor: n.valor!,
            espaco_id: atual.espaco_id,
            membro_id: membro.id,
          })),
        )
      : { error: null };
    const { error: e3 } = await supabase
      .from("prestadores")
      .upsert({ membro_id: membro.id, espaco_id: atual.espaco_id, retencao_pct: ret });
    if (e1 || e2 || e3) return setErro(tc.erro);
    onGuardado();
    onClose();
  }

  const linha = (chave: string, rotulo: string) => {
    const v = linhas[chave] ?? { tipo: "percentagem", valor: "" };
    return (
      <li
        key={chave}
        data-erro-campo={ec.erros[chave] ? "true" : undefined}
        className={`flex flex-wrap items-center gap-2 py-2 ${ec.erros[chave] ? CAMPO_COM_ERRO : ""}`}
      >
        <span className="min-w-[10rem] flex-1 text-sm">{rotulo}</span>
        <select
          className={`${inputClass} w-36 py-1`}
          value={v.tipo}
          onChange={(e) => setLinhas({ ...linhas, [chave]: { ...v, tipo: e.target.value } })}
        >
          <option value="percentagem">{tc.percentagem}</option>
          <option value="fixo">{tc.fixo}</option>
        </select>
        <input
          className={`${inputClass} w-24 py-1`}
          inputMode="decimal"
          placeholder={chave === "geral" ? "40" : "—"}
          value={v.valor}
          onChange={(e) => {
            ec.limpar(chave);
            setLinhas({ ...linhas, [chave]: { ...v, valor: e.target.value } });
          }}
        />
        <span className="w-4 text-xs text-muted-foreground">
          {v.tipo === "percentagem" ? "%" : "€"}
        </span>
        {ec.erros[chave] && (
          <span className="basis-full">
            <ErroCampo texto={ec.erros[chave]} />
          </span>
        )}
      </li>
    );
  };

  return (
    <SimpleModal
      open={membro !== null}
      onClose={onClose}
      title={tc.regrasDe(membro?.nome_exibicao ?? "")}
      description={tc.regrasAjuda}
      width="md"
    >
      <ul className="divide-y divide-border">
        {linha("geral", tc.todosServicos)}
        {servicos.map((s) => linha(s.id, s.nome))}
      </ul>
      <div className="mt-4 border-t border-border pt-4">
        <Field label={tc.retencaoPct} hint={tc.retencaoAjuda} {...ec.campo("retencao")}>
          <input
            className={`${inputClass} w-24`}
            inputMode="decimal"
            value={retencao}
            onChange={(e) => setRetencao(e.target.value)}
          />
        </Field>
      </div>
      {erro && (
        <p role="alert" className="mt-2 text-xs text-state-alert">
          {erro}
        </p>
      )}
      <ModalActions>
        <SecondaryButton onClick={onClose}>{tc.cancelar}</SecondaryButton>
        <PrimaryButton onClick={() => void guardar()}>{tc.guardar}</PrimaryButton>
      </ModalActions>
    </SimpleModal>
  );
}

function PagarPrestador({
  linha,
  de,
  ate,
  onClose,
  onGuardado,
}: {
  linha: Linha | null;
  de: string;
  ate: string;
  onClose: () => void;
  onGuardado: () => void;
}) {
  const tvp = useT().validacao;
  const ec2 = useErrosCampo();
  const tc = useT().comissoes;
  const { atual } = useSessao();
  const [bruto, setBruto] = useState("");
  const [retencao, setRetencao] = useState("");
  const [data, setData] = useState(hojeIso());
  const [ref, setRef] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!linha) return;
    const b = Math.max(0, linha.comissao - linha.pago);
    setBruto(b.toFixed(2).replace(".", ","));
    setRetencao(((b * linha.retencao_pct) / 100).toFixed(2).replace(".", ","));
    setData(hojeIso());
    setRef("");
    setErro(null);
  }, [linha]);

  const b = lerNumero(bruto);
  const r = lerNumero(retencao) ?? 0;
  const l = b === null ? null : Math.round((b - r) * 100) / 100;

  async function guardar() {
    if (!linha || !atual) return;
    if (
      ec2.mostrar({
        bruto: b === null || b <= 0 ? tvp.valorMaiorZero : undefined,
        retencao: l !== null && l < 0 ? tc.erroValores : undefined,
      }) ||
      b === null ||
      l === null
    )
      return;
    const { error } = await supabase.from("pagamentos_prestadores").insert({
      espaco_id: atual.espaco_id,
      membro_id: linha.membro_id,
      periodo_de: de,
      periodo_ate: ate,
      bruto: b,
      retencao: r,
      liquido: l,
      pago_em: data,
      referencia: ref.trim() || null,
      registado_por: atual.id,
    });
    if (error) return setErro(tc.erro);
    onGuardado();
  }

  return (
    <SimpleModal
      open={linha !== null}
      onClose={onClose}
      title={tc.pagarA(linha?.nome ?? "")}
      width="sm"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tc.bruto} {...ec2.campo("bruto")}>
          <input
            className={inputClass}
            inputMode="decimal"
            value={bruto}
            onChange={(e) => setBruto(e.target.value)}
          />
        </Field>
        <Field label={tc.retencao} {...ec2.campo("retencao")}>
          <input
            className={inputClass}
            inputMode="decimal"
            value={retencao}
            onChange={(e) => setRetencao(e.target.value)}
          />
        </Field>
        <Field label={tc.pagoEmLabel}>
          <input
            type="date"
            className={inputClass}
            value={data}
            max={hojeIso()}
            onChange={(e) => setData(e.target.value)}
          />
        </Field>
        <Field label={tc.referencia}>
          <input
            className={inputClass}
            maxLength={60}
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            placeholder={tc.referenciaEx}
          />
        </Field>
      </div>
      {l !== null && <p className="mt-3 text-sm text-foreground">{tc.liquidoA(euros(l))}</p>}
      {erro && (
        <p role="alert" className="mt-2 text-xs text-state-alert">
          {erro}
        </p>
      )}
      <ModalActions>
        <SecondaryButton onClick={onClose}>{tc.cancelar}</SecondaryButton>
        <PrimaryButton onClick={() => void guardar()}>{tc.registarPagamento}</PrimaryButton>
      </ModalActions>
    </SimpleModal>
  );
}
