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
import { lerNumero } from "@/lib/marcadores";
import { useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";
import { emitirFaturasEmFila } from "@/lib/faturacao-cliente";
import { ReciboVerde, type DadosRecibo } from "@/components/faturacao/ReciboVerde";
import { useErrosCampo } from "@/lib/validacao";

type ConsultaDb = Tables<"consultas">;

// Registar o pagamento de uma consulta (faturação e receção).
export function RegistarPagamento({
  consulta,
  jaPago,
  onClose,
  onGuardado,
}: {
  consulta: ConsultaDb | null;
  jaPago: number;
  onClose: () => void;
  onGuardado: () => void;
}) {
  const t = useT();
  const tf = t.faturacao;
  const ec = useErrosCampo();
  const { atual } = useSessao();
  const individual = atual?.espaco.tipo !== "clinica";
  // Médico individual sem programa ligado: depois de registar, ajuda a passar o recibo verde.
  const [semPrograma, setSemPrograma] = useState(false);
  const [recibo, setRecibo] = useState<DadosRecibo | null>(null);
  const [valor, setValor] = useState("");
  const [metodo, setMetodo] = useState("mbway");
  const [data, setData] = useState("");
  const [fatura, setFatura] = useState("");
  const [nota, setNota] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  useEffect(() => {
    if (!consulta) return;
    const falta = consulta.valor_utente === null ? null : Number(consulta.valor_utente) - jaPago;
    setValor(falta && falta > 0 ? String(falta).replace(".", ",") : "");
    setMetodo("mbway");
    setData(new Date().toISOString().slice(0, 10));
    setFatura("");
    setNota("");
    setErro(null);
    setRecibo(null);
    ec.limpar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consulta, jaPago]);

  useEffect(() => {
    if (!consulta || !individual) return;
    void supabase
      .from("faturacao_config")
      .select("fornecedor")
      .eq("espaco_id", consulta.espaco_id)
      .maybeSingle()
      .then(({ data }) => setSemPrograma(!data || data.fornecedor === "manual"));
  }, [consulta, individual]);

  async function guardar() {
    if (!consulta || !atual) return;
    const v = lerNumero(valor);
    if (
      ec.mostrar({ valor: v === null || v <= 0 ? t.validacao.valorMaiorZero : undefined }) ||
      v === null
    )
      return;
    setAGuardar(true);
    const { data: novo, error } = await supabase
      .from("pagamentos")
      .insert({
        espaco_id: consulta.espaco_id,
        utente_id: consulta.utente_id,
        consulta_id: consulta.id,
        registado_por: atual.id,
        valor: Math.round(v * 100) / 100,
        metodo,
        recebido_em: data,
        fatura_ref: fatura.trim() || null,
        nota: nota.trim() || null,
      })
      .select("id")
      .single();
    setAGuardar(false);
    if (error) return setErro(/caixa/i.test(error.message) ? tf.caixaFechada : tf.erro);
    if (individual && semPrograma && !fatura.trim() && novo) {
      setRecibo({
        pagamentoId: novo.id,
        utenteId: consulta.utente_id,
        valor: Math.round(v * 100) / 100,
        data,
        consultaInicio: consulta.inicio,
        servicoId: consulta.servico_id,
      });
      return;
    }
    onGuardado();
    // Programa de faturação ligado: emite já a fatura-recibo (sem bloquear o ecrã).
    void emitirFaturasEmFila(atual);
  }

  return (
    <SimpleModal
      open={consulta !== null}
      onClose={recibo ? onGuardado : onClose}
      title={recibo ? t.reciboVerde.titulo : tf.pagamentoTitulo}
      width="sm"
    >
      {recibo ? (
        <ReciboVerde dados={recibo} onFeito={onGuardado} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tf.valor} {...ec.campo("valor")}>
              <input
                className={inputClass}
                inputMode="decimal"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                autoFocus
              />
            </Field>
            <Field label={tf.recebidoEm}>
              <input
                className={inputClass}
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
            </Field>
          </div>
          <div className="mt-3">
            <Field label={tf.metodo}>
              <select
                className={inputClass}
                value={metodo}
                onChange={(e) => setMetodo(e.target.value)}
              >
                {Object.entries(tf.metodos).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="mt-3">
            <Field
              label={individual && semPrograma ? tf.faturaRefInd : tf.faturaRef}
              hint={individual && semPrograma ? tf.faturaAjudaInd : tf.faturaAjuda}
            >
              <input
                className={inputClass}
                value={fatura}
                onChange={(e) => setFatura(e.target.value)}
                maxLength={60}
                placeholder="FT 2026/123"
              />
            </Field>
          </div>
          <div className="mt-3">
            <Field label={tf.nota}>
              <input
                className={inputClass}
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                maxLength={500}
              />
            </Field>
          </div>
          {erro && (
            <p role="alert" className="mt-3 text-sm text-state-alert">
              {erro}
            </p>
          )}
          <ModalActions>
            <SecondaryButton onClick={onClose}>{tf.cancelar}</SecondaryButton>
            <PrimaryButton onClick={() => void guardar()}>
              {aGuardar ? "…" : tf.guardar}
            </PrimaryButton>
          </ModalActions>
        </>
      )}
    </SimpleModal>
  );
}
