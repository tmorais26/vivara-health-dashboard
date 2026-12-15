import { useCallback, useEffect, useState } from "react";
import { Plus, Receipt } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { emitirFaturasEmFila } from "@/lib/faturacao-cliente";
import type { Tables } from "@/integrations/supabase/types";
import {
  Field,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
  inputClass,
} from "@/components/portal/SimpleModal";
import { hojeIso, METODOS } from "@/lib/gestao";
import { lerNumero } from "@/lib/marcadores";
import { euros } from "@/lib/faturacao";
import { soData, type UtenteDb } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";
import { PedidosPagamento } from "@/components/pagamentos/PedidosPagamento";
import { useErrosCampo } from "@/lib/validacao";

type Mov = {
  data: string;
  tipo: "consulta" | "item" | "pagamento";
  ref: string;
  descricao: string;
  debito: number | null;
  credito: number | null;
};
type Conta = { movimentos: Mov[]; debito: number; credito: number };

const botao =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent";

// Conta corrente do utente (faturação): débitos (consultas realizadas e outros) e pagamentos.
export function ContaCorrente({ utente }: { utente: UtenteDb }) {
  const t = useT();
  const tc = t.contaCorrente;
  const tf = t.faturacao;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [conta, setConta] = useState<Conta | null>(null);
  const [debito, setDebito] = useState(false);
  const [pagar, setPagar] = useState(false);
  const [servicos, setServicos] = useState<Tables<"servicos">[]>([]);

  const carregar = useCallback(async () => {
    const { data } = await supabase.rpc("conta_corrente", { p_utente: utente.id });
    setConta((data as unknown as Conta) ?? { movimentos: [], debito: 0, credito: 0 });
  }, [utente.id]);

  useEffect(() => {
    void carregar();
    if (atual)
      void supabase
        .from("servicos")
        .select("*")
        .eq("espaco_id", atual.espaco_id)
        .eq("ativo", true)
        .order("nome")
        .then(({ data }) => setServicos(data ?? []));
  }, [carregar, atual]);

  if (!conta)
    return (
      <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
    );
  const saldo = Math.round((conta.debito - conta.credito) * 100) / 100;
  let acumulado = 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-raised px-5 py-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
            {tc.saldo}
          </div>
          <div
            className={`tabular mt-1 text-2xl ${saldo > 0 ? "text-state-alert" : "text-foreground"}`}
          >
            {saldo > 0
              ? tc.emDivida(euros(saldo))
              : saldo < 0
                ? tc.aFavor(euros(-saldo))
                : tc.semDivida}
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" className={botao} onClick={() => setDebito(true)}>
            <Plus className="h-3.5 w-3.5" />
            {tc.novoDebito}
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3.5 py-2 text-xs font-medium text-background hover:opacity-90"
            onClick={() => setPagar(true)}
          >
            <Receipt className="h-3.5 w-3.5" />
            {tc.registarPagamento}
          </button>
        </div>
      </div>

      <PedidosPagamento utente={utente} sugerido={saldo > 0 ? saldo : null} onPago={carregar} />

      {conta.movimentos.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-10 text-center text-sm text-muted-foreground">
          {tc.vazio}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface-raised">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2 font-normal">{tc.data}</th>
                <th className="px-4 py-2 font-normal">{tc.descricao}</th>
                <th className="px-4 py-2 text-right font-normal">{tc.debito}</th>
                <th className="px-4 py-2 text-right font-normal">{tc.credito}</th>
                <th className="px-4 py-2 text-right font-normal">{tc.saldo}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {conta.movimentos.map((m) => {
                acumulado += (m.debito ?? 0) - (m.credito ?? 0);
                const [metodo, ...resto] =
                  m.tipo === "pagamento" ? m.descricao.split(" · ") : [m.descricao];
                return (
                  <tr key={`${m.tipo}-${m.ref}`}>
                    <td className="whitespace-nowrap px-4 py-2">{soData(m.data, idioma)}</td>
                    <td className="px-4 py-2">
                      {m.tipo === "pagamento"
                        ? `${tc.pagamento} · ${tf.metodos[metodo] ?? metodo}${resto.length ? ` · ${resto.join(" · ")}` : ""}`
                        : m.descricao}
                    </td>
                    <td className="tabular px-4 py-2 text-right">
                      {m.debito ? euros(m.debito) : ""}
                    </td>
                    <td className="tabular px-4 py-2 text-right text-state-ok">
                      {m.credito ? euros(m.credito) : ""}
                    </td>
                    <td className="tabular px-4 py-2 text-right">{euros(acumulado)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <NovoDebito
        open={debito}
        utente={utente}
        servicos={servicos}
        onClose={() => setDebito(false)}
        onGuardado={() => {
          setDebito(false);
          void carregar();
        }}
      />
      <PagamentoLivre
        open={pagar}
        utente={utente}
        sugerido={saldo > 0 ? saldo : null}
        onClose={() => setPagar(false)}
        onGuardado={() => {
          setPagar(false);
          void carregar();
        }}
      />
    </div>
  );
}

function NovoDebito({
  open,
  utente,
  servicos,
  onClose,
  onGuardado,
}: {
  open: boolean;
  utente: UtenteDb;
  servicos: Tables<"servicos">[];
  onClose: () => void;
  onGuardado: () => void;
}) {
  const tc = useT().contaCorrente;
  const tv = useT().validacao;
  const ec = useErrosCampo();
  const { atual } = useSessao();
  const [servico, setServico] = useState("");
  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState("");
  const [data, setData] = useState(hojeIso());
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setServico("");
    setDescricao("");
    setValor("");
    setData(hojeIso());
    setErro(null);
    ec.limpar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function guardar() {
    if (!atual) return;
    const v = lerNumero(valor);
    if (
      ec.mostrar({
        descricao: descricao.trim() ? undefined : tv.obrigatorio,
        valor: v === null || v <= 0 ? tv.valorMaiorZero : undefined,
      }) ||
      v === null
    )
      return;
    const { error } = await supabase.from("itens_cobranca").insert({
      espaco_id: utente.espaco_id,
      utente_id: utente.id,
      servico_id: servico || null,
      descricao: descricao.trim(),
      valor: v,
      data,
      criado_por: atual.id,
    });
    if (error) return setErro(tc.erro);
    onGuardado();
  }

  return (
    <SimpleModal
      open={open}
      onClose={onClose}
      title={tc.novoDebito}
      description={tc.novoDebitoAjuda}
      width="sm"
    >
      <div className="space-y-3">
        {servicos.length > 0 && (
          <Field label={tc.servico}>
            <select
              className={inputClass}
              value={servico}
              onChange={(e) => {
                setServico(e.target.value);
                const s = servicos.find((x) => x.id === e.target.value);
                if (s) {
                  setDescricao(s.nome);
                  setValor(String(s.preco).replace(".", ","));
                }
              }}
            >
              <option value="">—</option>
              {servicos.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome} · {euros(Number(s.preco))}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={`${tc.descricao} *`} {...ec.campo("descricao")}>
          <input
            className={inputClass}
            maxLength={200}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder={tc.descricaoExemplo}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`${tc.valor} *`} {...ec.campo("valor")}>
            <input
              className={inputClass}
              inputMode="decimal"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
          </Field>
          <Field label={tc.data}>
            <input
              type="date"
              className={inputClass}
              value={data}
              onChange={(e) => setData(e.target.value)}
            />
          </Field>
        </div>
        {erro && (
          <p role="alert" className="text-xs text-state-alert">
            {erro}
          </p>
        )}
      </div>
      <ModalActions>
        <SecondaryButton onClick={onClose}>{tc.cancelar}</SecondaryButton>
        <PrimaryButton onClick={() => void guardar()}>{tc.guardar}</PrimaryButton>
      </ModalActions>
    </SimpleModal>
  );
}

function PagamentoLivre({
  open,
  utente,
  sugerido,
  onClose,
  onGuardado,
}: {
  open: boolean;
  utente: UtenteDb;
  sugerido: number | null;
  onClose: () => void;
  onGuardado: () => void;
}) {
  const t = useT();
  const tc = t.contaCorrente;
  const tf = t.faturacao;
  const ec = useErrosCampo();
  const { atual } = useSessao();
  const [valor, setValor] = useState("");
  const [metodo, setMetodo] = useState("mbway");
  const [data, setData] = useState(hojeIso());
  const [fatura, setFatura] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setValor(sugerido ? sugerido.toFixed(2).replace(".", ",") : "");
    setMetodo("mbway");
    setData(hojeIso());
    setFatura("");
    setErro(null);
    ec.limpar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sugerido]);

  async function guardar() {
    if (!atual) return;
    const v = lerNumero(valor);
    if (
      ec.mostrar({ valor: v === null || v <= 0 ? t.validacao.valorMaiorZero : undefined }) ||
      v === null
    )
      return;
    const { error } = await supabase.from("pagamentos").insert({
      espaco_id: utente.espaco_id,
      utente_id: utente.id,
      registado_por: atual.id,
      valor: Math.round(v * 100) / 100,
      metodo,
      recebido_em: data,
      fatura_ref: fatura.trim() || null,
    });
    if (error) return setErro(/caixa/i.test(error.message) ? tc.caixaFechada : tf.erro);
    onGuardado();
    void emitirFaturasEmFila(atual);
  }

  return (
    <SimpleModal open={open} onClose={onClose} title={tc.registarPagamento} width="sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tf.valor} {...ec.campo("valor")}>
          <input
            className={inputClass}
            inputMode="decimal"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
        </Field>
        <Field label={tf.recebidoEm}>
          <input
            type="date"
            className={inputClass}
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
        </Field>
        <Field label={tf.metodo}>
          <select className={inputClass} value={metodo} onChange={(e) => setMetodo(e.target.value)}>
            {METODOS.map((m) => (
              <option key={m} value={m}>
                {tf.metodos[m] ?? m}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tf.faturaRef}>
          <input
            className={inputClass}
            maxLength={60}
            value={fatura}
            onChange={(e) => setFatura(e.target.value)}
            placeholder="FT 2026/123"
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
