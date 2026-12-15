import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Lock, LockOpen, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { CAMPO_COM_ERRO, ErroCampo, Field, inputClass } from "@/components/portal/SimpleModal";
import { descarregarCsv, hojeIso } from "@/lib/gestao";
import { lerNumero } from "@/lib/marcadores";
import { euros } from "@/lib/faturacao";
import { useIdioma, useT } from "@/lib/i18n";
import { e_admin, useSessao } from "@/lib/sessao";
import { useErrosCampo } from "@/lib/validacao";

type Caixa = Tables<"caixas">;
type Mov = Tables<"movimentos_caixa">;
type Pag = Pick<
  Tables<"pagamentos">,
  "id" | "valor" | "metodo" | "utente_id" | "fatura_ref" | "criado_em"
>;

const botao =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50";
const principal =
  "inline-flex items-center gap-1.5 rounded-full bg-foreground px-3.5 py-2 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50";

const maisUmDia = (iso: string, n: number) => {
  const [a, m, d] = iso.split("-").map(Number);
  const x = new Date(a, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

// Folha de caixa do dia: fundo, recebimentos por método, entradas/saídas, contagem e fecho.
export function Caixa() {
  const t = useT();
  const tc = t.caixa;
  const ec = useErrosCampo();
  const tf = t.faturacao;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const admin = e_admin(atual);
  const [dia, setDia] = useState(hojeIso());
  const [caixa, setCaixa] = useState<Caixa | null | undefined>(undefined);
  const [pags, setPags] = useState<Pag[]>([]);
  const [movs, setMovs] = useState<Mov[]>([]);
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());
  const [fundo, setFundo] = useState("0");
  const [mov, setMov] = useState({ tipo: "saida", metodo: "numerario", valor: "", descricao: "" });
  const [contado, setContado] = useState("");
  const [notas, setNotas] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const [c, p] = await Promise.all([
      supabase
        .from("caixas")
        .select("*")
        .eq("espaco_id", atual.espaco_id)
        .eq("dia", dia)
        .maybeSingle(),
      supabase
        .from("pagamentos")
        .select("id, valor, metodo, utente_id, fatura_ref, criado_em")
        .eq("espaco_id", atual.espaco_id)
        .eq("recebido_em", dia)
        .eq("estado", "valido")
        .eq("online", false)
        .order("criado_em"),
    ]);
    setCaixa(c.data ?? null);
    setPags(p.data ?? []);
    setContado(
      c.data?.contado_numerario != null ? String(c.data.contado_numerario).replace(".", ",") : "",
    );
    setNotas(c.data?.notas ?? "");
    const { data: ms } = c.data
      ? await supabase
          .from("movimentos_caixa")
          .select("*")
          .eq("caixa_id", c.data.id)
          .order("criado_em")
      : { data: [] };
    setMovs(ms ?? []);
    const ids = [...new Set((p.data ?? []).map((x) => x.utente_id))];
    const { data: us } = ids.length
      ? await supabase.from("utentes").select("id, nome").in("id", ids)
      : { data: [] };
    setNomes(new Map((us ?? []).map((u) => [u.id, u.nome])));
  }, [atual, dia]);

  useEffect(() => {
    setCaixa(undefined);
    void carregar();
  }, [carregar]);

  const resumo = useMemo(() => {
    const porMetodo = new Map<string, { recebido: number; entradas: number; saidas: number }>();
    const get = (m: string) =>
      porMetodo.get(m) ?? porMetodo.set(m, { recebido: 0, entradas: 0, saidas: 0 }).get(m)!;
    for (const p of pags) get(p.metodo).recebido += Number(p.valor);
    for (const m of movs)
      get(m.metodo)[m.tipo === "entrada" ? "entradas" : "saidas"] += Number(m.valor);
    const num = porMetodo.get("numerario") ?? { recebido: 0, entradas: 0, saidas: 0 };
    const esperado = Number(caixa?.fundo_inicial ?? 0) + num.recebido + num.entradas - num.saidas;
    const total = pags.reduce((s, p) => s + Number(p.valor), 0);
    return { porMetodo: [...porMetodo.entries()], esperado, total };
  }, [pags, movs, caixa]);

  const contadoN = lerNumero(contado);
  const diferenca = contadoN === null ? null : Math.round((contadoN - resumo.esperado) * 100) / 100;
  const fechada = !!caixa?.fechada_em;

  async function abrir() {
    if (!atual) return;
    const v = lerNumero(fundo) ?? 0;
    setAGuardar(true);
    const { error } = await supabase
      .from("caixas")
      .insert({ espaco_id: atual.espaco_id, dia, fundo_inicial: v, aberta_por: atual.id });
    setAGuardar(false);
    if (error) return setErro(tc.erro);
    void carregar();
  }

  async function adicionarMov() {
    if (!atual || !caixa) return;
    const v = lerNumero(mov.valor);
    if (
      ec.mostrar({
        movValor: !v || v <= 0 ? t.validacao.valorMaiorZero : undefined,
        movDescricao: mov.descricao.trim() ? undefined : t.validacao.obrigatorio,
      }) ||
      !v
    )
      return;
    const { error } = await supabase.from("movimentos_caixa").insert({
      caixa_id: caixa.id,
      espaco_id: atual.espaco_id,
      tipo: mov.tipo,
      metodo: mov.metodo,
      valor: v,
      descricao: mov.descricao.trim(),
      criado_por: atual.id,
    });
    if (error) return setErro(tc.erro);
    setMov({ ...mov, valor: "", descricao: "" });
    setErro(null);
    void carregar();
  }

  async function fechar() {
    if (!atual || !caixa) return;
    if (contadoN === null) return void ec.mostrar({ contado: tc.contarPrimeiro });
    if (!window.confirm(tc.confirmarFecho)) return;
    setAGuardar(true);
    const { error } = await supabase
      .from("caixas")
      .update({
        contado_numerario: contadoN,
        notas: notas.trim() || null,
        fechada_por: atual.id,
        fechada_em: new Date().toISOString(),
      })
      .eq("id", caixa.id);
    setAGuardar(false);
    if (error) return setErro(tc.erro);
    void carregar();
  }

  async function reabrir() {
    if (!caixa || !window.confirm(tc.confirmarReabrir)) return;
    const { error } = await supabase
      .from("caixas")
      .update({ fechada_em: null, fechada_por: null })
      .eq("id", caixa.id);
    if (error) return setErro(tc.erro);
    void carregar();
  }

  function exportar() {
    const linhas: unknown[][] = [
      ...pags.map((p) => [
        dia,
        tc.recebimento,
        nomes.get(p.utente_id) ?? "",
        tf.metodos[p.metodo] ?? p.metodo,
        Number(p.valor),
        p.fatura_ref ?? "",
      ]),
      ...movs.map((m) => [
        dia,
        m.tipo === "entrada" ? tc.entrada : tc.saida,
        m.descricao,
        tf.metodos[m.metodo] ?? m.metodo,
        m.tipo === "entrada" ? Number(m.valor) : -Number(m.valor),
        "",
      ]),
    ];
    descarregarCsv(
      `vivara-caixa-${dia}.csv`,
      [tc.dia, tc.tipo, tc.descricao, tf.metodo, tf.valor, tf.faturaRef],
      linhas,
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-label={tc.anterior}
          onClick={() => setDia(maisUmDia(dia, -1))}
          className="rounded-full p-1.5 hover:bg-accent"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <input
          type="date"
          value={dia}
          max={hojeIso()}
          onChange={(e) => e.target.value && setDia(e.target.value)}
          className="rounded-full border border-border bg-background px-3 py-1.5 text-xs"
        />
        <button
          type="button"
          aria-label={tc.seguinte}
          disabled={dia >= hojeIso()}
          onClick={() => setDia(maisUmDia(dia, 1))}
          className="rounded-full p-1.5 hover:bg-accent disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        {caixa && (
          <span
            className={`ml-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] ${fechada ? "bg-accent text-foreground" : "bg-state-ok-soft text-state-ok"}`}
          >
            {fechada ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
            {fechada ? tc.fechada : tc.aberta}
          </span>
        )}
        <button
          type="button"
          className={`${botao} ml-auto`}
          onClick={exportar}
          disabled={!pags.length && !movs.length}
        >
          <Download className="h-3.5 w-3.5" />
          {tf.exportarCsv}
        </button>
      </div>

      {caixa === undefined ? (
        <div className="h-32 animate-pulse rounded-2xl border border-border bg-surface-raised" />
      ) : caixa === null ? (
        <section className="rounded-2xl border border-border bg-surface-raised p-5">
          <p className="text-sm text-foreground">{tc.semCaixa}</p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Field label={tc.fundoInicial}>
              <input
                className={`${inputClass} w-32`}
                inputMode="decimal"
                value={fundo}
                onChange={(e) => setFundo(e.target.value)}
              />
            </Field>
            <button
              type="button"
              disabled={aGuardar}
              className={`${principal} mb-0.5`}
              onClick={() => void abrir()}
            >
              {tc.abrir}
            </button>
          </div>
          {pags.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {tc.jaHaRecebimentos(pags.length, euros(resumo.total))}
            </p>
          )}
        </section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <section className="rounded-2xl border border-border bg-surface-raised p-5">
            <h3 className="text-sm font-medium text-foreground">{tc.resumo}</h3>
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-1 font-normal">{tf.metodo}</th>
                  <th className="py-1 text-right font-normal">{tc.recebido}</th>
                  <th className="py-1 text-right font-normal">{tc.entradas}</th>
                  <th className="py-1 text-right font-normal">{tc.saidas}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {resumo.porMetodo.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-2 text-xs text-muted-foreground">
                      {tc.semMovimentos}
                    </td>
                  </tr>
                )}
                {resumo.porMetodo.map(([m, v]) => (
                  <tr key={m}>
                    <td className="py-1.5">{tf.metodos[m] ?? m}</td>
                    <td className="tabular py-1.5 text-right">{euros(v.recebido)}</td>
                    <td className="tabular py-1.5 text-right">
                      {v.entradas ? euros(v.entradas) : "—"}
                    </td>
                    <td className="tabular py-1.5 text-right">
                      {v.saidas ? `−${euros(v.saidas)}` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="mt-4 grid grid-cols-2 gap-y-1 border-t border-border pt-3 text-sm">
              <dt className="text-muted-foreground">{tc.totalRecebido}</dt>
              <dd className="tabular text-right font-medium">{euros(resumo.total)}</dd>
              <dt className="text-muted-foreground">{tc.fundoInicial}</dt>
              <dd className="tabular text-right">{euros(Number(caixa.fundo_inicial))}</dd>
              <dt className="text-muted-foreground">{tc.numerarioEsperado}</dt>
              <dd className="tabular text-right font-medium">{euros(resumo.esperado)}</dd>
            </dl>

            <div className="mt-4 border-t border-border pt-4">
              <div className="flex flex-wrap items-end gap-2">
                <Field label={tc.numerarioContado} {...ec.campo("contado")}>
                  <input
                    className={`${inputClass} w-32`}
                    inputMode="decimal"
                    disabled={fechada}
                    value={contado}
                    onChange={(e) => setContado(e.target.value)}
                  />
                </Field>
                {diferenca !== null && (
                  <span
                    className={`mb-2 rounded-full px-2.5 py-1 text-xs ${diferenca === 0 ? "bg-state-ok-soft text-state-ok" : "bg-state-alert-soft text-state-alert"}`}
                  >
                    {diferenca === 0 ? tc.certo : tc.diferenca(euros(diferenca))}
                  </span>
                )}
              </div>
              <div className="mt-2">
                <Field label={tc.notas}>
                  <input
                    className={inputClass}
                    disabled={fechada}
                    maxLength={500}
                    value={notas}
                    onChange={(e) => setNotas(e.target.value)}
                    placeholder={tc.notasExemplo}
                  />
                </Field>
              </div>
              <div className="mt-3 flex gap-2">
                {!fechada ? (
                  <button
                    type="button"
                    disabled={aGuardar}
                    className={principal}
                    onClick={() => void fechar()}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    {tc.fechar}
                  </button>
                ) : (
                  admin && (
                    <button type="button" className={botao} onClick={() => void reabrir()}>
                      <LockOpen className="h-3.5 w-3.5" />
                      {tc.reabrir}
                    </button>
                  )
                )}
              </div>
              {fechada && caixa.fechada_em && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {tc.fechadaEm(
                    new Date(caixa.fechada_em).toLocaleString(idioma === "pt" ? "pt-PT" : "en-GB"),
                  )}
                </p>
              )}
            </div>
          </section>

          <section className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface-raised p-5">
              <h3 className="text-sm font-medium text-foreground">
                {tc.recebimentos(pags.length)}
              </h3>
              <ul className="mt-2 max-h-64 divide-y divide-border overflow-y-auto text-sm">
                {pags.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="truncate">
                      {nomes.get(p.utente_id) ?? "—"}
                      <span className="ml-1.5 text-[11px] text-muted-foreground">
                        {tf.metodos[p.metodo] ?? p.metodo}
                      </span>
                    </span>
                    <span className="tabular">{euros(Number(p.valor))}</span>
                  </li>
                ))}
                {pags.length === 0 && (
                  <li className="py-1.5 text-xs text-muted-foreground">{tc.semRecebimentos}</li>
                )}
              </ul>
            </div>
            <div className="rounded-2xl border border-border bg-surface-raised p-5">
              <h3 className="text-sm font-medium text-foreground">{tc.movimentos}</h3>
              <ul className="mt-2 divide-y divide-border text-sm">
                {movs.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="truncate">
                      {m.descricao}
                      <span className="ml-1.5 text-[11px] text-muted-foreground">
                        {tf.metodos[m.metodo] ?? m.metodo}
                      </span>
                    </span>
                    <span className={`tabular ${m.tipo === "saida" ? "text-state-alert" : ""}`}>
                      {m.tipo === "saida" ? "−" : "+"}
                      {euros(Number(m.valor))}
                    </span>
                  </li>
                ))}
                {movs.length === 0 && (
                  <li className="py-1.5 text-xs text-muted-foreground">{tc.semMovimentos}</li>
                )}
              </ul>
              {!fechada && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <select
                    className={inputClass}
                    value={mov.tipo}
                    onChange={(e) => setMov({ ...mov, tipo: e.target.value })}
                    aria-label={tc.tipo}
                  >
                    <option value="saida">{tc.saida}</option>
                    <option value="entrada">{tc.entrada}</option>
                  </select>
                  <select
                    className={inputClass}
                    value={mov.metodo}
                    onChange={(e) => setMov({ ...mov, metodo: e.target.value })}
                    aria-label={tf.metodo}
                  >
                    {["numerario", "multibanco", "mbway", "cartao", "transferencia", "outro"].map(
                      (m) => (
                        <option key={m} value={m}>
                          {tf.metodos[m] ?? m}
                        </option>
                      ),
                    )}
                  </select>
                  <div
                    data-erro-campo={ec.erros.movValor ? "true" : undefined}
                    className={ec.erros.movValor ? CAMPO_COM_ERRO : ""}
                  >
                    <input
                      className={inputClass}
                      inputMode="decimal"
                      placeholder={tf.valor}
                      aria-label={tf.valor}
                      aria-invalid={!!ec.erros.movValor}
                      value={mov.valor}
                      onChange={(e) => {
                        ec.limpar("movValor");
                        setMov({ ...mov, valor: e.target.value });
                      }}
                    />
                    <ErroCampo texto={ec.erros.movValor} />
                  </div>
                  <div
                    data-erro-campo={ec.erros.movDescricao ? "true" : undefined}
                    className={ec.erros.movDescricao ? CAMPO_COM_ERRO : ""}
                  >
                    <input
                      className={inputClass}
                      maxLength={200}
                      placeholder={tc.descricaoExemplo}
                      aria-label={tc.descricaoExemplo}
                      aria-invalid={!!ec.erros.movDescricao}
                      value={mov.descricao}
                      onChange={(e) => {
                        ec.limpar("movDescricao");
                        setMov({ ...mov, descricao: e.target.value });
                      }}
                    />
                    <ErroCampo texto={ec.erros.movDescricao} />
                  </div>
                  <button
                    type="button"
                    className={`${botao} col-span-2 justify-center`}
                    onClick={() => void adicionarMov()}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {tc.adicionarMov}
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
      {erro && (
        <p role="alert" className="text-xs text-state-alert">
          {erro}
        </p>
      )}
    </div>
  );
}
