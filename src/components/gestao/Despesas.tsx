import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  Field,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
  inputClass,
} from "@/components/portal/SimpleModal";
import {
  CATEGORIAS_DESPESA,
  descarregarCsv,
  hojeIso,
  type PeriodoGestao,
  intervaloGestao,
} from "@/lib/gestao";
import { lerNumero } from "@/lib/marcadores";
import { euros } from "@/lib/faturacao";
import { soData } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";
import { useErrosCampo } from "@/lib/validacao";

type Despesa = Tables<"despesas">;
type Fornecedor = Tables<"fornecedores">;

const botao =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50";
const pequeno =
  "rounded-full border border-border px-2.5 py-1 text-[11px] text-foreground hover:bg-accent";

export function Despesas({ periodo }: { periodo: PeriodoGestao }) {
  const t = useT();
  const td = t.despesas;
  const tf = t.faturacao;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [lista, setLista] = useState<Despesa[] | null>(null);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [filtro, setFiltro] = useState<"todas" | "por_pagar" | "paga">("todas");
  const [nova, setNova] = useState(false);
  const [pagar, setPagar] = useState<Despesa | null>(null);
  const { de, ate } = intervaloGestao(periodo);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const [d, f] = await Promise.all([
      supabase
        .from("despesas")
        .select("*")
        .eq("espaco_id", atual.espaco_id)
        .neq("estado", "anulada")
        .or(`and(data.gte.${de},data.lte.${ate}),estado.eq.por_pagar`)
        .order("data", { ascending: false }),
      supabase.from("fornecedores").select("*").eq("espaco_id", atual.espaco_id).order("nome"),
    ]);
    setLista(d.data ?? []);
    setFornecedores(f.data ?? []);
  }, [atual, de, ate]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const nomeF = (id: string | null) => fornecedores.find((f) => f.id === id)?.nome ?? "—";
  const visiveis = (lista ?? []).filter((d) => filtro === "todas" || d.estado === filtro);
  const totais = useMemo(() => {
    const l = lista ?? [];
    const noPeriodo = l.filter((d) => d.data >= de && d.data <= ate);
    return {
      total: noPeriodo.reduce((s, d) => s + Number(d.base) + Number(d.iva), 0),
      iva: noPeriodo.reduce((s, d) => s + Number(d.iva), 0),
      porPagar: l
        .filter((d) => d.estado === "por_pagar")
        .reduce((s, d) => s + Number(d.base) + Number(d.iva), 0),
    };
  }, [lista, de, ate]);

  async function anular(d: Despesa) {
    if (!window.confirm(td.confirmarAnular)) return;
    await supabase.from("despesas").update({ estado: "anulada" }).eq("id", d.id);
    void carregar();
  }

  function exportar() {
    descarregarCsv(
      `vivara-despesas-${de}-${ate}.csv`,
      [
        td.data,
        td.fornecedor,
        td.descricao,
        td.categoria,
        td.base,
        td.ivaTaxa,
        td.iva,
        td.total,
        td.documento,
        td.estado,
        td.pagoEm,
      ],
      visiveis.map((d) => [
        d.data,
        nomeF(d.fornecedor_id),
        d.descricao,
        td.categorias[d.categoria] ?? d.categoria,
        Number(d.base),
        Number(d.iva_taxa),
        Number(d.iva),
        Number(d.base) + Number(d.iva),
        d.documento_ref ?? "",
        td.estados[d.estado] ?? d.estado,
        d.pago_em ?? "",
      ]),
    );
  }

  const hoje = hojeIso();
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Resumo titulo={td.totalPeriodo} valor={euros(totais.total)} />
        <Resumo titulo={td.ivaDedutivel} valor={euros(totais.iva)} />
        <Resumo titulo={td.porPagar} valor={euros(totais.porPagar)} alerta={totais.porPagar > 0} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(["todas", "por_pagar", "paga"] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filtro === f}
            onClick={() => setFiltro(f)}
            className={`rounded-full px-3 py-1 text-xs ${filtro === f ? "bg-foreground text-background" : "border border-border text-foreground hover:bg-accent"}`}
          >
            {td.filtros[f]}
          </button>
        ))}
        <div className="ml-auto flex gap-2">
          <button type="button" className={botao} onClick={exportar} disabled={!visiveis.length}>
            <Download className="h-3.5 w-3.5" />
            {tf.exportarCsv}
          </button>
          <button type="button" className={botao} onClick={() => setNova(true)}>
            <Plus className="h-3.5 w-3.5" />
            {td.nova}
          </button>
        </div>
      </div>

      {lista === null ? (
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
      ) : visiveis.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-10 text-center text-sm text-muted-foreground">
          {td.vazio}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface-raised">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2 font-normal">{td.data}</th>
                <th className="px-4 py-2 font-normal">{td.descricao}</th>
                <th className="px-4 py-2 font-normal">{td.categoria}</th>
                <th className="px-4 py-2 text-right font-normal">{td.total}</th>
                <th className="px-4 py-2 font-normal">{td.estado}</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visiveis.map((d) => (
                <tr key={d.id}>
                  <td className="whitespace-nowrap px-4 py-2">{soData(d.data, idioma)}</td>
                  <td className="px-4 py-2">
                    {d.descricao}
                    <div className="text-[11px] text-muted-foreground">
                      {nomeF(d.fornecedor_id)}
                      {d.documento_ref ? ` · ${d.documento_ref}` : ""}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-xs">{td.categorias[d.categoria] ?? d.categoria}</td>
                  <td className="tabular whitespace-nowrap px-4 py-2 text-right">
                    {euros(Number(d.base) + Number(d.iva))}
                    {Number(d.iva) > 0 && (
                      <div className="text-[11px] text-muted-foreground">
                        {td.ivaDe(euros(Number(d.iva)))}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2 text-xs">
                    <span
                      className={`rounded-full px-2 py-0.5 ${d.estado === "paga" ? "bg-state-ok-soft text-state-ok" : d.vencimento && d.vencimento < hoje ? "bg-state-alert-soft text-state-alert" : "bg-state-warn-soft text-foreground"}`}
                    >
                      {d.estado === "paga"
                        ? td.pagaEm(soData(d.pago_em!, idioma))
                        : d.vencimento
                          ? td.venceEm(soData(d.vencimento, idioma))
                          : td.estados.por_pagar}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-right">
                    {d.estado === "por_pagar" && (
                      <button type="button" className={pequeno} onClick={() => setPagar(d)}>
                        {td.marcarPaga}
                      </button>
                    )}{" "}
                    <button type="button" className={pequeno} onClick={() => void anular(d)}>
                      {td.anular}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <NovaDespesa
        open={nova}
        onClose={() => setNova(false)}
        fornecedores={fornecedores}
        onGuardada={() => {
          setNova(false);
          void carregar();
        }}
      />
      <PagarDespesa
        despesa={pagar}
        onClose={() => setPagar(null)}
        onGuardada={() => {
          setPagar(null);
          void carregar();
        }}
      />
    </div>
  );
}

function Resumo({ titulo, valor, alerta }: { titulo: string; valor: string; alerta?: boolean }) {
  return (
    <div className="rounded-2xl border border-border bg-surface-raised px-4 py-3">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{titulo}</div>
      <div className={`tabular mt-1 text-xl ${alerta ? "text-state-alert" : "text-foreground"}`}>
        {valor}
      </div>
    </div>
  );
}

function NovaDespesa({
  open,
  onClose,
  fornecedores,
  onGuardada,
}: {
  open: boolean;
  onClose: () => void;
  fornecedores: Fornecedor[];
  onGuardada: () => void;
}) {
  const t = useT();
  const ec = useErrosCampo();
  const tv = t.validacao;
  const td = t.despesas;
  const tf = t.faturacao;
  const { atual } = useSessao();
  const vazio = {
    fornecedor: "",
    data: hojeIso(),
    descricao: "",
    categoria: "consumiveis",
    total: "",
    taxa: "23",
    doc: "",
    vencimento: "",
    paga: false,
    metodo: "transferencia",
  };
  const [f, setF] = useState(vazio);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setF(vazio);
      setErro(null);
      ec.limpar();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const total = lerNumero(f.total);
  const taxa = Number(f.taxa);
  const base = total === null ? null : Math.round((total / (1 + taxa / 100)) * 100) / 100;
  const iva = total === null || base === null ? null : Math.round((total - base) * 100) / 100;

  async function guardar() {
    if (!atual) return;
    if (
      ec.mostrar({
        descricao: f.descricao.trim() ? undefined : tv.obrigatorio,
        total: total === null || total <= 0 ? tv.valorMaiorZero : undefined,
      }) ||
      total === null ||
      base === null ||
      iva === null
    )
      return;
    const { error } = await supabase.from("despesas").insert({
      espaco_id: atual.espaco_id,
      fornecedor_id: f.fornecedor || null,
      data: f.data,
      descricao: f.descricao.trim(),
      categoria: f.categoria,
      base,
      iva_taxa: taxa,
      iva,
      documento_ref: f.doc.trim() || null,
      vencimento: f.paga ? null : f.vencimento || null,
      estado: f.paga ? "paga" : "por_pagar",
      pago_em: f.paga ? f.data : null,
      metodo: f.paga ? f.metodo : null,
      criado_por: atual.id,
    });
    if (error) return setErro(td.erro);
    onGuardada();
  }

  return (
    <SimpleModal open={open} onClose={onClose} title={td.nova} width="md">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={td.fornecedor}>
            <select
              className={inputClass}
              value={f.fornecedor}
              onChange={(e) => setF({ ...f, fornecedor: e.target.value })}
            >
              <option value="">{td.semFornecedor}</option>
              {fornecedores
                .filter((x) => x.ativo)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nome}
                  </option>
                ))}
            </select>
          </Field>
          <Field label={td.data}>
            <input
              type="date"
              className={inputClass}
              value={f.data}
              max={hojeIso()}
              onChange={(e) => setF({ ...f, data: e.target.value })}
            />
          </Field>
        </div>
        <Field label={`${td.descricao} *`} {...ec.campo("descricao")}>
          <input
            className={inputClass}
            maxLength={200}
            value={f.descricao}
            onChange={(e) => setF({ ...f, descricao: e.target.value })}
            placeholder={td.descricaoExemplo}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={td.categoria}>
            <select
              className={inputClass}
              value={f.categoria}
              onChange={(e) => setF({ ...f, categoria: e.target.value })}
            >
              {CATEGORIAS_DESPESA.map((c) => (
                <option key={c} value={c}>
                  {td.categorias[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`${td.totalComIva} *`} {...ec.campo("total")}>
            <input
              className={inputClass}
              inputMode="decimal"
              value={f.total}
              onChange={(e) => setF({ ...f, total: e.target.value })}
            />
          </Field>
          <Field label={td.ivaTaxa}>
            <select
              className={inputClass}
              value={f.taxa}
              onChange={(e) => setF({ ...f, taxa: e.target.value })}
            >
              {["23", "13", "6", "0"].map((x) => (
                <option key={x} value={x}>
                  {x}%
                </option>
              ))}
            </select>
          </Field>
        </div>
        {base !== null && iva !== null && (
          <p className="text-xs text-muted-foreground">{td.calculo(euros(base), euros(iva))}</p>
        )}
        <Field label={td.documento}>
          <input
            className={inputClass}
            maxLength={60}
            value={f.doc}
            onChange={(e) => setF({ ...f, doc: e.target.value })}
            placeholder="FT A/123"
          />
        </Field>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            className="h-4 w-4 accent-foreground"
            checked={f.paga}
            onChange={(e) => setF({ ...f, paga: e.target.checked })}
          />
          {td.jaPaga}
        </label>
        {f.paga ? (
          <Field label={tf.metodo}>
            <select
              className={inputClass}
              value={f.metodo}
              onChange={(e) => setF({ ...f, metodo: e.target.value })}
            >
              {[
                "transferencia",
                "debito_direto",
                "multibanco",
                "cartao",
                "mbway",
                "numerario",
                "outro",
              ].map((m) => (
                <option key={m} value={m}>
                  {td.metodos[m] ?? m}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label={td.vencimento}>
            <input
              type="date"
              className={inputClass}
              value={f.vencimento}
              onChange={(e) => setF({ ...f, vencimento: e.target.value })}
            />
          </Field>
        )}
        {erro && (
          <p role="alert" className="text-xs text-state-alert">
            {erro}
          </p>
        )}
      </div>
      <ModalActions>
        <SecondaryButton onClick={onClose}>{td.cancelar}</SecondaryButton>
        <PrimaryButton onClick={() => void guardar()}>{td.guardar}</PrimaryButton>
      </ModalActions>
    </SimpleModal>
  );
}

function PagarDespesa({
  despesa,
  onClose,
  onGuardada,
}: {
  despesa: Despesa | null;
  onClose: () => void;
  onGuardada: () => void;
}) {
  const td = useT().despesas;
  const [data, setData] = useState(hojeIso());
  const [metodo, setMetodo] = useState("transferencia");
  const [erro, setErro] = useState<string | null>(null);
  async function guardar() {
    if (!despesa) return;
    const { error } = await supabase
      .from("despesas")
      .update({ estado: "paga", pago_em: data, metodo })
      .eq("id", despesa.id);
    if (error) return setErro(td.erro);
    onGuardada();
  }
  return (
    <SimpleModal
      open={despesa !== null}
      onClose={onClose}
      title={td.marcarPaga}
      description={despesa?.descricao}
      width="sm"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={td.pagoEm}>
          <input
            type="date"
            className={inputClass}
            value={data}
            max={hojeIso()}
            onChange={(e) => setData(e.target.value)}
          />
        </Field>
        <Field label={td.metodo}>
          <select className={inputClass} value={metodo} onChange={(e) => setMetodo(e.target.value)}>
            {[
              "transferencia",
              "debito_direto",
              "multibanco",
              "cartao",
              "mbway",
              "numerario",
              "outro",
            ].map((m) => (
              <option key={m} value={m}>
                {td.metodos[m] ?? m}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {erro && (
        <p role="alert" className="mt-2 text-xs text-state-alert">
          {erro}
        </p>
      )}
      <ModalActions>
        <SecondaryButton onClick={onClose}>{td.cancelar}</SecondaryButton>
        <PrimaryButton onClick={() => void guardar()}>{td.guardar}</PrimaryButton>
      </ModalActions>
    </SimpleModal>
  );
}

export function Fornecedores() {
  const ec = useErrosCampo();
  const tv = useT().validacao;
  const td = useT().despesas;
  const { atual } = useSessao();
  const [lista, setLista] = useState<Fornecedor[] | null>(null);
  const [editar, setEditar] = useState<Partial<Fornecedor> | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const { data } = await supabase
      .from("fornecedores")
      .select("*")
      .eq("espaco_id", atual.espaco_id)
      .order("nome");
    setLista(data ?? []);
  }, [atual]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function guardar() {
    if (!atual || !editar) return;
    if (ec.mostrar({ nome: editar.nome?.trim() ? undefined : tv.obrigatorio }) || !editar.nome)
      return;
    const campos = {
      nome: editar.nome.trim(),
      nif: editar.nif?.trim() || null,
      email: editar.email?.trim() || null,
      telefone: editar.telefone?.trim() || null,
      categoria: editar.categoria?.trim() || null,
      notas: editar.notas?.trim() || null,
      ativo: editar.ativo ?? true,
    };
    const { error } = editar.id
      ? await supabase.from("fornecedores").update(campos).eq("id", editar.id)
      : await supabase.from("fornecedores").insert({ ...campos, espaco_id: atual.espaco_id });
    if (error) return setErro(td.erro);
    setEditar(null);
    void carregar();
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          className={botao}
          onClick={() => {
            setErro(null);
            setEditar({});
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          {td.novoFornecedor}
        </button>
      </div>
      {lista === null ? (
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
      ) : lista.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-10 text-center text-sm text-muted-foreground">
          {td.semFornecedores}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-surface-raised">
          {lista.map((f) => (
            <li
              key={f.id}
              className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 ${f.ativo ? "" : "opacity-50"}`}
            >
              <div>
                <div className="text-sm text-foreground">{f.nome}</div>
                <div className="text-[11px] text-muted-foreground">
                  {[f.categoria, f.nif ? `NIF ${f.nif}` : null, f.email, f.telefone]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <button
                type="button"
                className={pequeno}
                onClick={() => {
                  setErro(null);
                  setEditar(f);
                }}
              >
                {td.editar}
              </button>
            </li>
          ))}
        </ul>
      )}
      <SimpleModal
        open={editar !== null}
        onClose={() => setEditar(null)}
        title={editar?.id ? td.editarFornecedor : td.novoFornecedor}
        width="sm"
      >
        {editar && (
          <div className="space-y-3">
            <Field label={`${td.nome} *`} {...ec.campo("nome")}>
              <input
                className={inputClass}
                maxLength={120}
                value={editar.nome ?? ""}
                onChange={(e) => setEditar({ ...editar, nome: e.target.value })}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="NIF">
                <input
                  className={inputClass}
                  maxLength={20}
                  value={editar.nif ?? ""}
                  onChange={(e) => setEditar({ ...editar, nif: e.target.value })}
                />
              </Field>
              <Field label={td.categoria}>
                <input
                  className={inputClass}
                  maxLength={60}
                  value={editar.categoria ?? ""}
                  onChange={(e) => setEditar({ ...editar, categoria: e.target.value })}
                  placeholder={td.categoriaFornecedorEx}
                />
              </Field>
              <Field label="Email">
                <input
                  className={inputClass}
                  type="email"
                  value={editar.email ?? ""}
                  onChange={(e) => setEditar({ ...editar, email: e.target.value })}
                />
              </Field>
              <Field label={td.telefone}>
                <input
                  className={inputClass}
                  value={editar.telefone ?? ""}
                  onChange={(e) => setEditar({ ...editar, telefone: e.target.value })}
                />
              </Field>
            </div>
            <Field label={td.notas}>
              <input
                className={inputClass}
                maxLength={500}
                value={editar.notas ?? ""}
                onChange={(e) => setEditar({ ...editar, notas: e.target.value })}
              />
            </Field>
            {editar.id && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-foreground"
                  checked={editar.ativo ?? true}
                  onChange={(e) => setEditar({ ...editar, ativo: e.target.checked })}
                />
                {td.ativo}
              </label>
            )}
            {erro && (
              <p role="alert" className="text-xs text-state-alert">
                {erro}
              </p>
            )}
          </div>
        )}
        <ModalActions>
          <SecondaryButton onClick={() => setEditar(null)}>{td.cancelar}</SecondaryButton>
          <PrimaryButton onClick={() => void guardar()}>{td.guardar}</PrimaryButton>
        </ModalActions>
      </SimpleModal>
    </div>
  );
}
