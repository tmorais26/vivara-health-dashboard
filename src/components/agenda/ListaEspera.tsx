import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, Hourglass, Plus, X } from "lucide-react";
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
import { MarcarConsultaModal } from "@/components/portal/MarcarConsultaModal";
import { soData, type MembroDb, type UtenteDb } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";
import { useErrosCampo } from "@/lib/validacao";

export type EsperaDb = Tables<"lista_espera">;
type Item = EsperaDb & { utenteNome: string };

export function useListaEspera() {
  const { atual } = useSessao();
  const [lista, setLista] = useState<Item[] | null>(null);
  const carregar = useCallback(async () => {
    if (!atual) return;
    const { data } = await supabase
      .from("lista_espera")
      .select("*")
      .eq("espaco_id", atual.espaco_id)
      .eq("estado", "ativo")
      .order("criado_em");
    const ids = [...new Set((data ?? []).map((x) => x.utente_id))];
    const { data: us } = ids.length
      ? await supabase.from("utentes").select("id, nome").in("id", ids)
      : { data: [] };
    const nomes = new Map((us ?? []).map((u) => [u.id, u.nome]));
    setLista((data ?? []).map((x) => ({ ...x, utenteNome: nomes.get(x.utente_id) ?? "—" })));
  }, [atual]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  return { lista, carregar };
}

export function ListaEspera({
  lista,
  carregar,
  membros,
  nomeDe,
  onMarcada,
}: {
  lista: Item[] | null;
  carregar: () => Promise<void>;
  membros: MembroDb[];
  nomeDe: (id: string) => string;
  onMarcada: () => void;
}) {
  const te = useT().listaEspera;
  const idioma = useIdioma();
  const [adicionar, setAdicionar] = useState(false);
  const [marcar, setMarcar] = useState<Item | null>(null);

  async function retirar(id: string) {
    if (!window.confirm(te.confirmarRetirar)) return;
    await supabase
      .from("lista_espera")
      .update({ estado: "removido", atualizado_em: new Date().toISOString() })
      .eq("id", id);
    void carregar();
  }

  return (
    <section id="lista-espera" className="rounded-2xl border border-border bg-surface-raised p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Hourglass className="h-4 w-4 text-muted-foreground" />
          {te.titulo}
          {lista && lista.length > 0 && (
            <span className="tabular rounded-full bg-accent px-2 py-0.5 text-[11px]">
              {lista.length}
            </span>
          )}
        </h2>
        <button
          type="button"
          onClick={() => setAdicionar(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
        >
          <Plus className="h-3.5 w-3.5" />
          {te.adicionar}
        </button>
      </div>
      {lista && lista.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">{te.vazia}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {(lista ?? []).map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <div className="text-sm text-foreground">{x.utenteNome}</div>
                <div className="text-[11px] text-muted-foreground">
                  {x.profissional_id ? nomeDe(x.profissional_id) : te.qualquer} ·{" "}
                  {te.desde(soData(x.criado_em, idioma))}
                  {x.nota ? ` · ${x.nota}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMarcar(x)}
                  className="inline-flex items-center gap-1 rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90"
                >
                  <CalendarPlus className="h-3 w-3" />
                  {te.marcar}
                </button>
                <button
                  type="button"
                  aria-label={te.retirar}
                  title={te.retirar}
                  onClick={() => void retirar(x.id)}
                  className="rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <AdicionarEspera
        open={adicionar}
        onClose={() => setAdicionar(false)}
        membros={membros}
        nomeDe={nomeDe}
        onAdicionado={() => {
          setAdicionar(false);
          void carregar();
        }}
      />
      {marcar && (
        <MarcarConsultaModal
          open
          utenteFixo={{ id: marcar.utente_id, nome: marcar.utenteNome }}
          onClose={() => setMarcar(null)}
          onMarcada={() => {
            setMarcar(null);
            void carregar();
            onMarcada();
          }}
        />
      )}
    </section>
  );
}

function AdicionarEspera({
  open,
  onClose,
  membros,
  nomeDe,
  onAdicionado,
}: {
  open: boolean;
  onClose: () => void;
  membros: MembroDb[];
  nomeDe: (id: string) => string;
  onAdicionado: () => void;
}) {
  const ec = useErrosCampo();
  const te = useT().listaEspera;
  const { atual } = useSessao();
  const [utentes, setUtentes] = useState<Pick<UtenteDb, "id" | "nome">[]>([]);
  const [utenteId, setUtenteId] = useState("");
  const [profissionalId, setProfissionalId] = useState("");
  const [nota, setNota] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const clinica = atual?.espaco.tipo === "clinica";
  const profissionais = membros.filter(
    (m) => m.estado === "ativo" && (m.funcao === "medico" || m.funcao === "profissional"),
  );

  useEffect(() => {
    if (!open || !atual) return;
    setUtenteId("");
    setProfissionalId("");
    setNota("");
    setErro(null);
    ec.limpar();
    void supabase
      .from("utentes")
      .select("id, nome")
      .eq("espaco_id", atual.espaco_id)
      .order("nome")
      .then(({ data }) => setUtentes(data ?? []));
  }, [open, atual]);

  async function guardar() {
    if (!atual) return;
    if (ec.mostrar({ utente: utenteId ? undefined : te.escolherUtente })) return;
    const { error } = await supabase.from("lista_espera").insert({
      espaco_id: atual.espaco_id,
      utente_id: utenteId,
      profissional_id: clinica ? profissionalId || null : atual.id,
      nota: nota.trim() || null,
      criado_por: atual.id,
    });
    if (error) return setErro(te.erro);
    onAdicionado();
  }

  return (
    <SimpleModal
      open={open}
      onClose={onClose}
      title={te.adicionarTitulo}
      description={te.adicionarAjuda}
      width="sm"
    >
      <div className="space-y-4">
        <Field label={`${te.utente} *`} {...ec.campo("utente")}>
          <select
            className={inputClass}
            value={utenteId}
            onChange={(e) => setUtenteId(e.target.value)}
          >
            <option value="">—</option>
            {utentes.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </select>
        </Field>
        {clinica && (
          <Field label={te.profissional}>
            <select
              className={inputClass}
              value={profissionalId}
              onChange={(e) => setProfissionalId(e.target.value)}
            >
              <option value="">{te.qualquer}</option>
              {profissionais.map((m) => (
                <option key={m.id} value={m.id}>
                  {nomeDe(m.id)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={te.nota}>
          <input
            className={inputClass}
            value={nota}
            maxLength={300}
            onChange={(e) => setNota(e.target.value)}
            placeholder={te.notaExemplo}
          />
        </Field>
        {erro && (
          <p role="alert" className="text-xs text-state-alert">
            {erro}
          </p>
        )}
      </div>
      <ModalActions>
        <SecondaryButton onClick={onClose}>{te.cancelar}</SecondaryButton>
        <PrimaryButton onClick={() => void guardar()}>{te.guardar}</PrimaryButton>
      </ModalActions>
    </SimpleModal>
  );
}
