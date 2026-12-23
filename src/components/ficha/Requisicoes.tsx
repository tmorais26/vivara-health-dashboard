import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileText, Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import {
  CAMPO_COM_ERRO,
  ErroCampo,
  Field,
  inputClass,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
  textareaClass,
} from "@/components/portal/SimpleModal";
import type { Cabecalho } from "@/lib/documentos";
import { CATALOGO_EXAMES } from "@/lib/exames";
import {
  ENTIDADES,
  descarregarRequisicaoPdf,
  type EntidadeRequisicao,
  type ExameRequisitado,
  type RequisicaoDb,
} from "@/lib/requisicoes";
import { dataHora, type UtenteDb } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { e_clinico, useSessao } from "@/lib/sessao";
import { useErrosCampo } from "@/lib/validacao";

const botao =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent";

function pdfDe(r: RequisicaoDb, utente: UtenteDb) {
  return descarregarRequisicaoPdf({
    ...r,
    exames: (r.exames as unknown as ExameRequisitado[]) ?? [],
    cabecalho: r.cabecalho as unknown as Cabecalho,
    utente,
  });
}

// Lista das requisições do utente (reimprimir) e botão para emitir uma nova.
export function Requisicoes({
  utente,
  nomeDe,
  aberto,
  setAberto,
  onEmitida,
}: {
  utente: UtenteDb;
  nomeDe: (id: string | null) => string;
  aberto: boolean;
  setAberto: (v: boolean) => void;
  onEmitida: () => void;
}) {
  const tr = useT().requisicoes;
  const idioma = useIdioma();
  const [lista, setLista] = useState<RequisicaoDb[]>([]);

  const carregar = useCallback(async () => {
    const { data } = await supabase
      .from("requisicoes")
      .select("*")
      .eq("utente_id", utente.id)
      .order("emitida_em", { ascending: false });
    setLista(data ?? []);
  }, [utente.id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    <section className="rounded-2xl border border-border bg-surface-raised p-5">
      <h2 className="text-[11px] uppercase tracking-wider text-muted-foreground">{tr.titulo}</h2>
      {lista.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{tr.vazio}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {lista.map((r) => {
            const exames = (r.exames as unknown as ExameRequisitado[]) ?? [];
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="flex min-w-0 items-start gap-2">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <div className="truncate text-sm text-foreground">
                      {exames.map((e) => e.nome).join(", ")}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {tr.entidades[r.entidade as EntidadeRequisicao]}
                      {r.entidade_nome ? ` (${r.entidade_nome})` : ""} ·{" "}
                      {dataHora(r.emitida_em, idioma)} · {tr.por(nomeDe(r.autor_id))}
                      {r.urgente ? ` · ${tr.urgente}` : ""}
                    </div>
                  </div>
                </div>
                <button type="button" className={botao} onClick={() => void pdfDe(r, utente)}>
                  <Download className="h-3.5 w-3.5" />
                  {tr.descarregar}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <EmitirRequisicao
        open={aberto}
        onClose={() => setAberto(false)}
        utente={utente}
        onEmitida={() => {
          setAberto(false);
          void carregar();
          onEmitida();
        }}
      />
    </section>
  );
}

function EmitirRequisicao({
  open,
  onClose,
  utente,
  onEmitida,
}: {
  open: boolean;
  onClose: () => void;
  utente: UtenteDb;
  onEmitida: () => void;
}) {
  const tr = useT().requisicoes;
  const ec = useErrosCampo();
  const { atual, perfil } = useSessao();
  const [entidade, setEntidade] = useState<EntidadeRequisicao>("particular");
  const [entidadeNome, setEntidadeNome] = useState("");
  const [beneficiario, setBeneficiario] = useState("");
  const [exames, setExames] = useState<string[]>([]);
  const [novo, setNovo] = useState("");
  const [info, setInfo] = useState("");
  const [urgente, setUrgente] = useState(false);
  const [local, setLocal] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aEmitir, setAEmitir] = useState(false);
  // Requisição já gravada cujo PDF falhou: o botão passa a só descarregar (sem gravar outra).
  const [guardada, setGuardada] = useState<RequisicaoDb | null>(null);
  const [paineis, setPaineis] = useState<Tables<"paineis_exames">[]>([]);
  const [nomePainel, setNomePainel] = useState<string | null>(null);
  const [juntarPlano, setJuntarPlano] = useState(false);
  const [dataPlano, setDataPlano] = useState("");
  const clinico = e_clinico(atual);

  const carregarPaineis = useCallback(async () => {
    if (!atual) return;
    const { data } = await supabase
      .from("paineis_exames")
      .select("*")
      .eq("membro_id", atual.id)
      .order("nome");
    setPaineis(data ?? []);
  }, [atual]);

  async function guardarPainel() {
    if (!atual || nomePainel === null) return;
    if (ec.mostrar({ nomePainel: nomePainel.trim() ? undefined : tr.semNomePainel })) return;
    const { error } = await supabase
      .from("paineis_exames")
      .insert({ membro_id: atual.id, nome: nomePainel.trim().slice(0, 60), exames });
    if (error) return setErro(tr.erro);
    setNomePainel(null);
    void carregarPaineis();
  }

  async function apagarPainel(p: Tables<"paineis_exames">) {
    if (!window.confirm(tr.apagarPainel(p.nome))) return;
    await supabase.from("paineis_exames").delete().eq("id", p.id);
    void carregarPaineis();
  }

  function aplicarPainel(p: Tables<"paineis_exames">) {
    ec.limpar("exames");
    setExames((xs) => {
      const n = [...xs];
      for (const e of p.exames)
        if (!n.some((x) => x.toLowerCase() === e.toLowerCase()) && n.length < 40) n.push(e);
      return n;
    });
  }

  useEffect(() => {
    if (!open) return;
    const sub = (utente.subsistema ?? "").toLowerCase();
    setEntidade(sub.includes("adse") ? "adse" : utente.subsistema ? "seguro" : "particular");
    setEntidadeNome(sub.includes("adse") ? "" : (utente.subsistema ?? ""));
    setBeneficiario(utente.numero_beneficiario ?? "");
    setExames([]);
    setNovo("");
    setInfo("");
    setUrgente(false);
    setGuardada(null);
    setNomePainel(null);
    setJuntarPlano(false);
    setDataPlano("");
    void carregarPaineis();
    setLocal(atual?.espaco.tipo === "clinica" ? (atual.espaco.nome ?? "") : perfil?.clinica || "");
    setErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const cabecalho: Cabecalho = useMemo(
    () => ({
      nome: perfil?.nome || atual?.nome_exibicao || "",
      funcao: perfil?.especialidade || atual?.profissao || "",
      cedula: perfil?.cedula_profissional || null,
      local,
      espaco: atual?.espaco.nome ?? "",
    }),
    [perfil, atual, local],
  );

  const grupos = useMemo(() => {
    const g = new Map<string, string[]>();
    for (const e of CATALOGO_EXAMES)
      (g.get(e.grupo) ?? g.set(e.grupo, []).get(e.grupo)!).push(e.nome);
    return [...g.entries()];
  }, []);

  function adicionar(nome: string) {
    ec.limpar("exames");
    const n = nome.trim().slice(0, 300);
    if (!n) return;
    setExames((xs) =>
      xs.some((x) => x.toLowerCase() === n.toLowerCase()) || xs.length >= 40 ? xs : [...xs, n],
    );
    setNovo("");
  }

  async function descarregar(r: RequisicaoDb) {
    setAEmitir(true);
    try {
      await pdfDe(r, utente);
    } catch {
      setAEmitir(false);
      setGuardada(r);
      setErro(tr.erroPdf);
      return;
    }
    setAEmitir(false);
    onEmitida();
  }

  async function emitir() {
    if (!atual) return;
    setErro(null);
    if (guardada) return void descarregar(guardada);
    if (
      ec.mostrar({
        exames: exames.length === 0 ? tr.semExames : undefined,
        entidadeNome:
          (entidade === "seguro" || entidade === "outro") && !entidadeNome.trim()
            ? tr.semEntidade
            : undefined,
        dataPlano: juntarPlano && !dataPlano ? tr.semDataPlano : undefined,
      })
    )
      return;
    setAEmitir(true);
    const { data, error } = await supabase
      .from("requisicoes")
      .insert({
        espaco_id: atual.espaco_id,
        utente_id: utente.id,
        autor_id: atual.id,
        entidade,
        entidade_nome: entidade === "particular" ? null : entidadeNome.trim() || null,
        numero_beneficiario: entidade === "particular" ? null : beneficiario.trim() || null,
        exames: exames.map((nome) => ({ nome })) as unknown as Json,
        informacao_clinica: info.trim() || null,
        urgente,
        cabecalho: cabecalho as unknown as Json,
      })
      .select("*")
      .single();
    setAEmitir(false);
    if (error || !data) return setErro(tr.erro);
    if (juntarPlano && dataPlano)
      // Não impede a requisição: se falhar, o médico pode juntar o passo no separador Plano.
      await supabase.from("planos_passos").insert({
        espaco_id: atual.espaco_id,
        utente_id: utente.id,
        autor_id: atual.id,
        tipo: "analise",
        texto: tr.passoPlano(exames.join(", ")).slice(0, 300),
        data_alvo: dataPlano,
      });
    await descarregar(data);
  }

  return (
    <SimpleModal
      open={open}
      onClose={onClose}
      title={tr.novaTitulo}
      description={tr.novaDescricao}
      width="lg"
    >
      <div className="space-y-4">
        <fieldset>
          <legend className="text-[11px] uppercase tracking-wider text-muted-foreground">
            {tr.entidade}
          </legend>
          <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ENTIDADES.map((e) => (
              <label
                key={e}
                className={`flex cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-xs font-medium ${
                  entidade === e
                    ? "border-foreground/40 bg-accent text-foreground"
                    : "border-border bg-background text-muted-foreground"
                }`}
              >
                <input
                  type="radio"
                  name="entidade"
                  className="sr-only"
                  checked={entidade === e}
                  onChange={() => setEntidade(e)}
                />
                {tr.entidades[e]}
              </label>
            ))}
          </div>
        </fieldset>
        {entidade !== "particular" && (
          <div className="grid gap-3 sm:grid-cols-2">
            {entidade !== "adse" && (
              <Field label={`${tr.entidadeNome} *`} {...ec.campo("entidadeNome")}>
                <input
                  className={inputClass}
                  value={entidadeNome}
                  maxLength={120}
                  onChange={(e) => setEntidadeNome(e.target.value)}
                  placeholder={tr.entidadeNomeExemplo}
                />
              </Field>
            )}
            <Field label={tr.beneficiario}>
              <input
                className={inputClass}
                value={beneficiario}
                maxLength={40}
                onChange={(e) => setBeneficiario(e.target.value)}
              />
            </Field>
          </div>
        )}

        <div
          data-erro-campo={ec.erros.exames ? "true" : undefined}
          className={ec.erros.exames ? CAMPO_COM_ERRO : ""}
        >
          <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
            {tr.exames} ({exames.length})
          </span>
          {exames.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {exames.map((e) => (
                <li
                  key={e}
                  className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs text-foreground"
                >
                  {e}
                  <button
                    type="button"
                    aria-label={tr.remover}
                    onClick={() => setExames((xs) => xs.filter((x) => x !== e))}
                    className="rounded-full p-0.5 hover:bg-background"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {paineis.length > 0 && (
            <div className="mt-2">
              <div className="text-[11px] text-muted-foreground">
                {tr.paineis} · {tr.paineisAjuda}
              </div>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {paineis.map((p) => (
                  <li
                    key={p.id}
                    className="inline-flex items-center rounded-full border border-border text-[11px] text-foreground"
                  >
                    <button
                      type="button"
                      onClick={() => aplicarPainel(p)}
                      title={p.exames.join(", ")}
                      className="rounded-l-full py-1 pl-2.5 pr-1.5 hover:bg-accent"
                    >
                      {p.nome} ({p.exames.length})
                    </button>
                    <button
                      type="button"
                      aria-label={tr.apagarPainelRotulo(p.nome)}
                      onClick={() => void apagarPainel(p)}
                      className="rounded-r-full py-1 pl-1 pr-2 text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-2 flex gap-2">
            <input
              className={inputClass}
              list="catalogo-exames"
              value={novo}
              placeholder={tr.escreverExame}
              onChange={(e) => setNovo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  adicionar(novo);
                }
              }}
            />
            <button
              type="button"
              className={botao}
              onClick={() => adicionar(novo)}
              disabled={!novo.trim()}
            >
              <Plus className="h-3.5 w-3.5" />
              {tr.adicionar}
            </button>
          </div>
          <ErroCampo texto={ec.erros.exames} />
          {exames.length > 0 &&
            (nomePainel === null ? (
              <button
                type="button"
                onClick={() => setNomePainel("")}
                className="mt-2 text-[11px] text-muted-foreground underline hover:text-foreground"
              >
                {tr.guardarPainel}
              </button>
            ) : (
              <div className="mt-2 flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Field label={tr.nomePainel} {...ec.campo("nomePainel")}>
                    <input
                      className={inputClass}
                      value={nomePainel}
                      maxLength={60}
                      placeholder={tr.nomePainelEx}
                      onChange={(e) => setNomePainel(e.target.value)}
                    />
                  </Field>
                </div>
                <button
                  type="button"
                  className={`${botao} mb-1`}
                  onClick={() => void guardarPainel()}
                >
                  {tr.guardar}
                </button>
              </div>
            ))}
          <datalist id="catalogo-exames">
            {CATALOGO_EXAMES.map((e) => (
              <option key={e.nome} value={e.nome} />
            ))}
          </datalist>
          <details className="mt-2 rounded-xl border border-border bg-background px-3 py-2">
            <summary className="cursor-pointer text-xs text-muted-foreground">{tr.comuns}</summary>
            <div className="mt-2 space-y-2">
              {grupos.map(([g, nomes]) => (
                <div key={g}>
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {g}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {nomes.map((n) => {
                      const ja = exames.includes(n);
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            ja ? setExames((xs) => xs.filter((x) => x !== n)) : adicionar(n)
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] ${
                            ja
                              ? "border-foreground/40 bg-accent text-foreground"
                              : "border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </details>
        </div>

        <Field label={tr.informacao}>
          <textarea
            className={textareaClass}
            value={info}
            maxLength={2000}
            onChange={(e) => setInfo(e.target.value)}
            placeholder={tr.informacaoExemplo}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tr.local}>
            <input
              className={inputClass}
              value={local}
              onChange={(e) => setLocal(e.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={urgente}
              onChange={(e) => setUrgente(e.target.checked)}
              className="h-4 w-4 accent-foreground"
            />
            {tr.marcarUrgente}
          </label>
        </div>
        {clinico && (
          <div className="rounded-xl border border-border bg-background px-3 py-3">
            <label className="flex items-start gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={juntarPlano}
                onChange={(e) => {
                  setJuntarPlano(e.target.checked);
                  if (!e.target.checked) ec.limpar("dataPlano");
                }}
                className="mt-0.5 h-4 w-4 accent-foreground"
              />
              <span>
                {tr.juntarPlano}
                <span className="block text-[11px] text-muted-foreground">
                  {tr.juntarPlanoAjuda}
                </span>
              </span>
            </label>
            {juntarPlano && (
              <div className="mt-2 max-w-[14rem] pl-6">
                <Field label={tr.planoData} {...ec.campo("dataPlano")}>
                  <input
                    type="date"
                    className={inputClass}
                    value={dataPlano}
                    min={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setDataPlano(e.target.value)}
                  />
                </Field>
              </div>
            )}
          </div>
        )}
        <p className="rounded-xl bg-accent/60 px-3 py-2 text-[11px] text-muted-foreground">
          {tr.nota}
        </p>
        {erro && (
          <p role="alert" className="text-xs text-state-alert">
            {erro}
          </p>
        )}
      </div>
      <ModalActions>
        <SecondaryButton onClick={onClose}>{tr.cancelar}</SecondaryButton>
        <PrimaryButton onClick={() => void emitir()} disabled={aEmitir}>
          {guardada ? tr.descarregarPdf : tr.emitir}
        </PrimaryButton>
      </ModalActions>
    </SimpleModal>
  );
}
