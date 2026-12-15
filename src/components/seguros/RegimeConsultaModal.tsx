import { useEffect, useState } from "react";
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
import type { ConsultaDb } from "@/lib/dados";
import { lerNumero } from "@/lib/marcadores";
import { euros } from "@/lib/faturacao";
import { useT } from "@/lib/i18n";
import { useErrosCampo } from "@/lib/validacao";

type Entidade = Tables<"entidades">;

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Regime da consulta: particular, seguro com acordo (copagamento + parte da entidade) ou reembolso.
export function RegimeConsultaModal({
  consulta,
  onClose,
  onGuardado,
}: {
  consulta: ConsultaDb | null;
  onClose: () => void;
  onGuardado: (c: ConsultaDb) => void;
}) {
  const ts = useT().seguros;
  const ec = useErrosCampo();
  const tr = useT().rcm;
  const [daTabela, setDaTabela] = useState(false);
  const [entidades, setEntidades] = useState<Entidade[] | null>(null);
  const [subsistema, setSubsistema] = useState<string | null>(null);
  const [entidadeId, setEntidadeId] = useState("");
  const [valor, setValor] = useState("");
  const [copagamento, setCopagamento] = useState("");
  const [autorizacao, setAutorizacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  useEffect(() => {
    if (!consulta) return;
    setErro(null);
    setValor(consulta.valor !== null ? String(consulta.valor).replace(".", ",") : "");
    setCopagamento(
      consulta.copagamento !== null ? String(consulta.copagamento).replace(".", ",") : "",
    );
    setAutorizacao(consulta.autorizacao ?? "");
    void Promise.all([
      supabase
        .from("entidades")
        .select("*")
        .eq("espaco_id", consulta.espaco_id)
        .eq("ativo", true)
        .order("nome"),
      supabase.from("utentes").select("subsistema").eq("id", consulta.utente_id).maybeSingle(),
    ]).then(([e, u]) => {
      const lista = e.data ?? [];
      const sub = u.data?.subsistema ?? null;
      setEntidades(lista);
      setSubsistema(sub);
      // Sugere a entidade da ficha do utente quando o regime ainda não foi definido.
      if (consulta.entidade_id) setEntidadeId(consulta.entidade_id);
      else if (sub) {
        const s = normalizar(sub);
        const igual = lista.find(
          (x) => s.includes(normalizar(x.nome)) || normalizar(x.nome).includes(s),
        );
        setEntidadeId(igual?.id ?? "");
      } else setEntidadeId("");
    });
  }, [consulta]);

  // Com acordo e serviço definido: pré-preenche com a tabela de preços da entidade.
  const tipoEntidade = entidades?.find((x) => x.id === entidadeId)?.tipo;
  useEffect(() => {
    setDaTabela(false);
    if (!consulta?.servico_id || !entidadeId || tipoEntidade !== "acordo") return;
    // Mantém o que já foi gravado para esta mesma entidade.
    if (consulta.entidade_id === entidadeId && consulta.copagamento !== null) return;
    let ativo = true;
    void supabase
      .from("entidade_precos")
      .select("valor, copagamento")
      .eq("entidade_id", entidadeId)
      .eq("servico_id", consulta.servico_id)
      .maybeSingle()
      .then(({ data }) => {
        if (!ativo || !data) return;
        if (data.valor !== null) setValor(String(data.valor).replace(".", ","));
        setCopagamento(String(data.copagamento).replace(".", ","));
        setDaTabela(true);
      });
    return () => {
      ativo = false;
    };
  }, [consulta, entidadeId, tipoEntidade]);

  if (!consulta) return null;
  const entidade = entidades?.find((x) => x.id === entidadeId) ?? null;
  const acordo = entidade?.tipo === "acordo";
  const vTotal = lerNumero(valor);
  const vCop = lerNumero(copagamento);
  const bloqueada = consulta.estado_entidade === "enviada" || consulta.estado_entidade === "paga";

  async function guardar() {
    if (!consulta) return;
    setErro(null);
    if (
      ec.mostrar({
        copagamento:
          acordo && (vCop === null || vCop < 0 || (vTotal !== null && vCop > vTotal))
            ? ts.erroCopagamento
            : undefined,
      })
    )
      return;
    setAGuardar(true);
    const { error } = await supabase.rpc("definir_regime_consulta", {
      p_consulta: consulta.id,
      p_entidade: entidadeId || null,
      p_valor: vTotal,
      p_copagamento: acordo ? vCop : null,
      p_autorizacao: entidadeId ? autorizacao.trim() || null : null,
    });
    if (error) {
      setAGuardar(false);
      return setErro(/faturada/i.test(error.message) ? ts.jaFaturada : ts.erro);
    }
    const { data } = await supabase.from("consultas").select("*").eq("id", consulta.id).single();
    setAGuardar(false);
    if (data) onGuardado(data);
  }

  return (
    <SimpleModal
      open
      onClose={onClose}
      title={ts.tituloRegime}
      description={ts.subRegime}
      width="sm"
    >
      {bloqueada ? (
        <p className="text-sm text-foreground">{ts.jaFaturada}</p>
      ) : (
        <div className="space-y-3">
          {consulta.estado_entidade === "recusada" && consulta.motivo_recusa && (
            <p className="text-xs text-state-alert">{tr.motivoRecusa(consulta.motivo_recusa)}</p>
          )}
          {subsistema && <p className="text-xs text-muted-foreground">{ts.fichaDiz(subsistema)}</p>}
          <Field label={ts.entidade}>
            <select
              className={inputClass}
              value={entidadeId}
              onChange={(e) => setEntidadeId(e.target.value)}
            >
              <option value="">{ts.particular}</option>
              {(entidades ?? []).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome} · {ts.tipos[x.tipo]}
                </option>
              ))}
            </select>
          </Field>
          {entidades?.length === 0 && (
            <p className="text-[11px] text-muted-foreground">{ts.semEntidades}</p>
          )}
          <Field label={ts.valorTotal}>
            <input
              className={inputClass}
              inputMode="decimal"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
          </Field>
          {acordo && (
            <>
              <Field label={ts.copagamento} {...ec.campo("copagamento")}>
                <input
                  className={inputClass}
                  inputMode="decimal"
                  value={copagamento}
                  onChange={(e) => setCopagamento(e.target.value)}
                />
              </Field>
              {daTabela && <p className="text-[11px] text-muted-foreground">{tr.daTabela}</p>}
              {vTotal !== null && vCop !== null && vCop <= vTotal && (
                <p className="text-xs text-muted-foreground">
                  {ts.parteEntidade(euros(vTotal - vCop))}
                </p>
              )}
            </>
          )}
          {entidade && (
            <Field label={ts.autorizacao}>
              <input
                className={inputClass}
                maxLength={60}
                value={autorizacao}
                onChange={(e) => setAutorizacao(e.target.value)}
              />
            </Field>
          )}
          {erro && <p className="text-sm text-state-alert">{erro}</p>}
        </div>
      )}
      <ModalActions>
        <SecondaryButton onClick={onClose}>{ts.cancelar}</SecondaryButton>
        {!bloqueada && (
          <PrimaryButton disabled={aGuardar} onClick={() => void guardar()}>
            {ts.guardar}
          </PrimaryButton>
        )}
      </ModalActions>
    </SimpleModal>
  );
}
