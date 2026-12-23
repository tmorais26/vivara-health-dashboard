import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ListChecks, Plus, Smartphone, Sparkles, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Field, inputClass } from "@/components/portal/SimpleModal";
import { soData, type UtenteDb } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { e_clinico, useSessao } from "@/lib/sessao";
import { useErrosCampo } from "@/lib/validacao";
import {
  TIPOS_PASSO,
  estadoPlanoIa,
  limparPassos,
  sugerirPlano,
  type PassoProposto,
  type TipoPasso,
} from "@/lib/plano-ia.functions";

type Passo = Tables<"planos_passos">;
const DIA = 86400000;
const hojeIso = () => new Date().toISOString().slice(0, 10);
const botao =
  "inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs text-foreground hover:bg-accent disabled:opacity-50";
const botaoPrimario =
  "inline-flex items-center gap-1.5 rounded-full bg-foreground px-3.5 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50";

/**
 * Plano do utente: passos combinados na consulta, que o utente vê na app.
 * Na página da consulta (`consultaId`), pode também propor passos com IA a partir das notas.
 */
export function PlanoUtente({
  utente,
  consultaId,
  rascunhoInicial,
}: {
  utente: UtenteDb;
  consultaId?: string;
  rascunhoInicial?: { id: string; passos: PassoProposto[] } | null;
}) {
  const t = useT().plano;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [passos, setPassos] = useState<Passo[]>([]);
  const [feitos, setFeitos] = useState<Record<string, number>>({});
  const [naApp, setNaApp] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<{ id: string; passos: PassoProposto[] } | null>(null);

  useEffect(() => {
    if (rascunhoInicial) setRascunho(rascunhoInicial);
  }, [rascunhoInicial]);

  const carregar = useCallback(async () => {
    const [p, c] = await Promise.all([
      supabase
        .from("planos_passos")
        .select("*")
        .eq("utente_id", utente.id)
        .neq("estado", "cancelado")
        .order("criado_em"),
      supabase.from("utente_contas").select("utente_id").eq("utente_id", utente.id).maybeSingle(),
    ]);
    const lista = p.data ?? [];
    setPassos(lista);
    setNaApp(!!c.data);
    const ids = lista.filter((x) => x.estado === "ativo").map((x) => x.id);
    if (ids.length) {
      const desde = new Date(Date.now() - 7 * DIA).toISOString().slice(0, 10);
      const { data: r } = await supabase
        .from("planos_registos")
        .select("passo_id, feito, dia")
        .in("passo_id", ids)
        .gt("dia", desde);
      const n: Record<string, number> = {};
      for (const x of r ?? []) if (x.feito) n[x.passo_id] = (n[x.passo_id] ?? 0) + 1;
      setFeitos(n);
    } else setFeitos({});
  }, [utente.id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function mudarEstado(p: Passo, estado: "concluido" | "cancelado") {
    if (estado === "cancelado" && !window.confirm(t.confirmarRetirar)) return;
    const { error } = await supabase.from("planos_passos").update({ estado }).eq("id", p.id);
    if (error) return setErro(t.erro);
    void carregar();
  }

  const ativos = passos.filter((p) => p.estado === "ativo");
  const concluidos = passos
    .filter((p) => p.estado === "concluido" && p.estado_em)
    .filter((p) => Date.now() - new Date(p.estado_em!).getTime() < 30 * DIA);
  const podeEditar = e_clinico(atual);

  return (
    <section className="rounded-2xl border border-border bg-surface-raised p-5">
      <div className="mb-1 flex items-center gap-2">
        <ListChecks className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-medium text-foreground">{t.titulo}</h2>
      </div>
      <p className="mb-3 text-[11px] text-muted-foreground">{t.sub}</p>
      <p className="mb-4 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Smartphone className="h-3.5 w-3.5" />
        {naApp ? t.comApp : t.semApp}
      </p>

      {rascunho && (
        <RevisaoRascunho
          rascunho={rascunho}
          onTratado={() => {
            setRascunho(null);
            void carregar();
          }}
        />
      )}

      {ativos.length === 0 && !rascunho ? (
        <p className="text-sm text-muted-foreground">{t.vazio}</p>
      ) : (
        <ul className="divide-y divide-border">
          {ativos.map((p) => (
            <LinhaPasso
              key={p.id}
              passo={p}
              feitos={feitos[p.id] ?? 0}
              naApp={naApp}
              idioma={idioma}
              podeEditar={podeEditar}
              onConcluir={() => void mudarEstado(p, "concluido")}
              onRetirar={() => void mudarEstado(p, "cancelado")}
            />
          ))}
        </ul>
      )}

      {concluidos.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[11px] uppercase tracking-wider text-muted-foreground">
            {t.concluidos} ({concluidos.length})
          </summary>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
            {concluidos.map((p) => (
              <li key={p.id} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-state-ok" />
                <span className="line-through">{p.texto}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {erro && (
        <p role="alert" className="mt-2 text-xs text-state-alert">
          {erro}
        </p>
      )}

      {podeEditar && atual && (
        <>
          {consultaId && !rascunho && atual.espaco.ia_plano && (
            <SugerirIa consultaId={consultaId} onRascunho={setRascunho} />
          )}
          <NovoPasso
            onGuardar={async (p) => {
              const { error } = await supabase.from("planos_passos").insert({
                espaco_id: atual.espaco_id,
                utente_id: utente.id,
                consulta_id: consultaId ?? null,
                autor_id: atual.id,
                tipo: p.tipo,
                texto: p.texto,
                frequencia: p.frequencia || null,
                data_alvo: p.data_alvo || null,
              });
              if (error) {
                setErro(t.erro);
                return false;
              }
              setErro(null);
              void carregar();
              return true;
            }}
          />
        </>
      )}
    </section>
  );
}

function LinhaPasso({
  passo: p,
  feitos,
  naApp,
  idioma,
  podeEditar,
  onConcluir,
  onRetirar,
}: {
  passo: Passo;
  feitos: number;
  naApp: boolean;
  idioma: "pt" | "en";
  podeEditar: boolean;
  onConcluir: () => void;
  onRetirar: () => void;
}) {
  const t = useT().plano;
  const continuo = p.tipo === "medicacao" || p.tipo === "habito";
  const atrasado = !continuo && p.data_alvo && p.data_alvo < hojeIso();
  const detalhe = [
    t.tipos[p.tipo as TipoPasso] ?? p.tipo,
    p.frequencia,
    p.data_alvo &&
      (atrasado
        ? t.atrasado(soData(p.data_alvo, idioma))
        : continuo
          ? t.ate(soData(p.data_alvo, idioma))
          : t.quando(soData(p.data_alvo, idioma))),
  ].filter(Boolean);
  return (
    <li className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm text-foreground">{p.texto}</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {detalhe.map((d, i) => (
            <span key={i} className={i === 2 && atrasado ? "text-state-warn" : undefined}>
              {i > 0 && " · "}
              {d}
            </span>
          ))}
          {naApp && continuo && ` · ${feitos > 0 ? t.feitos(feitos) : t.nuncaMarcado}`}
          {p.gerado_por_ia && ` · ${t.feitoIa}`}
        </p>
      </div>
      {podeEditar && (
        <div className="flex shrink-0 gap-1.5">
          <button
            type="button"
            className={botao}
            onClick={onConcluir}
            aria-label={t.concluir}
            title={t.concluir}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.concluir}</span>
          </button>
          <button
            type="button"
            className={botao}
            onClick={onRetirar}
            aria-label={t.retirar}
            title={t.retirar}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </li>
  );
}

function CamposPasso({
  valor,
  onChange,
  erroTexto,
  onEditarTexto,
  ajuda = true,
}: {
  ajuda?: boolean;
  valor: PassoProposto;
  onChange: (p: PassoProposto) => void;
  erroTexto?: string;
  onEditarTexto?: () => void;
}) {
  const t = useT().plano;
  return (
    <div className="grid gap-2 sm:grid-cols-[14rem_minmax(0,1fr)]">
      <Field label={t.tipo}>
        <select
          className={inputClass}
          value={valor.tipo}
          onChange={(e) => onChange({ ...valor, tipo: e.target.value as TipoPasso })}
        >
          {TIPOS_PASSO.map((x) => (
            <option key={x} value={x}>
              {t.tipos[x]}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label={t.texto}
        hint={ajuda ? t.textoAjuda : undefined}
        error={erroTexto}
        onEditar={onEditarTexto}
      >
        <input
          className={inputClass}
          value={valor.texto}
          maxLength={300}
          onChange={(e) => onChange({ ...valor, texto: e.target.value })}
        />
      </Field>
      <Field label={t.frequencia}>
        <input
          className={inputClass}
          value={valor.frequencia}
          maxLength={80}
          placeholder={t.frequenciaEx}
          onChange={(e) => onChange({ ...valor, frequencia: e.target.value })}
        />
      </Field>
      <Field label={t.data} hint={ajuda ? t.dataAjuda : undefined}>
        <input
          type="date"
          className={inputClass}
          value={valor.data_alvo}
          onChange={(e) => onChange({ ...valor, data_alvo: e.target.value })}
        />
      </Field>
    </div>
  );
}

const VAZIO: PassoProposto = { tipo: "habito", texto: "", frequencia: "", data_alvo: "" };

function NovoPasso({ onGuardar }: { onGuardar: (p: PassoProposto) => Promise<boolean> }) {
  const tudo = useT();
  const t = tudo.plano;
  const [aberto, setAberto] = useState(false);
  const [valor, setValor] = useState<PassoProposto>(VAZIO);
  const [aGuardar, setAGuardar] = useState(false);
  const ec = useErrosCampo();

  if (!aberto)
    return (
      <button type="button" className={`${botao} mt-4`} onClick={() => setAberto(true)}>
        <Plus className="h-3.5 w-3.5" />
        {t.adicionar}
      </button>
    );

  return (
    <div className="mt-4 rounded-xl border border-border bg-background p-4">
      <CamposPasso
        valor={valor}
        onChange={setValor}
        erroTexto={ec.campo("texto").error}
        onEditarTexto={ec.campo("texto").onEditar}
      />
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          className={botao}
          onClick={() => {
            setAberto(false);
            setValor(VAZIO);
            ec.limpar();
          }}
        >
          {tudo.validacoes.descartar}
        </button>
        <button
          type="button"
          className={botaoPrimario}
          disabled={aGuardar}
          onClick={async () => {
            if (ec.mostrar({ texto: valor.texto.trim() ? undefined : t.erroTexto })) return;
            setAGuardar(true);
            const ok = await onGuardar({ ...valor, texto: valor.texto.trim() });
            setAGuardar(false);
            if (ok) {
              setValor(VAZIO);
              setAberto(false);
            }
          }}
        >
          {aGuardar ? t.aGuardar : t.adicionar}
        </button>
      </div>
    </div>
  );
}

function SugerirIa({
  consultaId,
  onRascunho,
}: {
  consultaId: string;
  onRascunho: (r: { id: string; passos: PassoProposto[] }) => void;
}) {
  const t = useT().plano;
  const [configurada, setConfigurada] = useState<boolean | null>(null);
  const [aPreparar, setAPreparar] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    void estadoPlanoIa()
      .then((r) => setConfigurada(r.configurada))
      .catch(() => setConfigurada(false));
  }, []);

  if (configurada === null) return null;

  return (
    <div className="mt-4 rounded-xl border border-dashed border-border px-4 py-3">
      <button
        type="button"
        className={botao}
        disabled={!configurada || aPreparar}
        onClick={async () => {
          setAPreparar(true);
          setAviso(null);
          try {
            const r = await sugerirPlano({ data: { consultaId } });
            if (r.estado === "pendente") onRascunho({ id: r.rascunhoId, passos: r.passos });
            else
              setAviso(
                r.estado === "sem_notas"
                  ? t.semNotas
                  : r.estado === "vazio"
                    ? t.vazioIa
                    : r.estado === "nao_configurado"
                      ? t.naoConfigurado
                      : t.erroIa,
              );
          } catch {
            setAviso(t.erroIa);
          } finally {
            setAPreparar(false);
          }
        }}
      >
        <Sparkles className="h-3.5 w-3.5" />
        {aPreparar ? t.aSugerir : t.sugerir}
      </button>
      <p className="mt-1.5 text-[11px] text-muted-foreground">
        {configurada ? t.sugerirAjuda : t.naoConfigurado}
      </p>
      {aviso && (
        <p role="status" className="mt-1.5 text-xs text-foreground">
          {aviso}
        </p>
      )}
    </div>
  );
}

function RevisaoRascunho({
  rascunho,
  onTratado,
}: {
  rascunho: { id: string; passos: PassoProposto[] };
  onTratado: () => void;
}) {
  const t = useT().plano;
  const [lista, setLista] = useState<PassoProposto[]>(rascunho.passos);
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [errosTexto, setErrosTexto] = useState<Record<number, boolean>>({});

  async function aprovar() {
    const vazios = Object.fromEntries(
      lista.map((p, i) => [i, !p.texto.trim()] as const).filter(([, v]) => v),
    );
    if (Object.keys(vazios).length) return setErrosTexto(vazios);
    setAGuardar(true);
    const { error } = await supabase.rpc("aprovar_rascunho_plano", {
      p_rascunho: rascunho.id,
      p_passos: limparPassos(lista),
    });
    setAGuardar(false);
    if (error) return setErro(t.erro);
    onTratado();
  }

  async function rejeitar() {
    if (!window.confirm(t.confirmarRejeitar)) return;
    const { error } = await supabase.rpc("rejeitar_rascunho_ia", { p_rascunho: rascunho.id });
    if (error) return setErro(t.erro);
    onTratado();
  }

  return (
    <div className="mb-4 rounded-xl border border-state-warn/40 bg-state-warn-soft/40 p-4">
      <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        <Sparkles className="h-4 w-4" />
        {t.rascunhoTitulo}
      </p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{t.rascunhoAjuda}</p>
      <ol className="mt-3 space-y-3">
        {lista.map((p, i) => (
          <li key={i} className="rounded-lg border border-border bg-background p-3">
            <CamposPasso
              ajuda={false}
              valor={p}
              onChange={(n) => setLista((l) => l.map((x, j) => (j === i ? n : x)))}
              erroTexto={errosTexto[i] ? t.erroTexto : undefined}
              onEditarTexto={() => setErrosTexto((e) => ({ ...e, [i]: false }))}
            />
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                className="text-[11px] text-muted-foreground underline hover:text-foreground"
                onClick={() => setLista((l) => l.filter((_, j) => j !== i))}
              >
                {t.retirarDoRascunho}
              </button>
            </div>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className={`${botao} mt-3`}
        onClick={() => setLista((l) => [...l, { ...VAZIO }])}
      >
        <Plus className="h-3.5 w-3.5" />
        {t.adicionar}
      </button>
      {erro && (
        <p role="alert" className="mt-2 text-xs text-state-alert">
          {erro}
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={botao} onClick={() => void rejeitar()}>
          {t.rejeitar}
        </button>
        <button
          type="button"
          className={botaoPrimario}
          disabled={aGuardar || lista.length === 0}
          onClick={() => void aprovar()}
        >
          {aGuardar ? t.aGuardar : t.aprovar(lista.length)}
        </button>
      </div>
    </div>
  );
}
