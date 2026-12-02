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
  const tf = useT().faturacao;
  const { atual } = useSessao();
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
  }, [consulta, jaPago]);

  async function guardar() {
    if (!consulta || !atual) return;
    const v = lerNumero(valor);
    if (v === null || v <= 0) return setErro(tf.valorInvalido);
    setAGuardar(true);
    const { error } = await supabase.from("pagamentos").insert({
      espaco_id: consulta.espaco_id,
      utente_id: consulta.utente_id,
      consulta_id: consulta.id,
      registado_por: atual.id,
      valor: Math.round(v * 100) / 100,
      metodo,
      recebido_em: data,
      fatura_ref: fatura.trim() || null,
      nota: nota.trim() || null,
    });
    setAGuardar(false);
    if (error) return setErro(/caixa/i.test(error.message) ? tf.caixaFechada : tf.erro);
    onGuardado();
    // Programa de faturação ligado: emite já a fatura-recibo (sem bloquear o ecrã).
    void emitirFaturasEmFila(atual);
  }

  return (
    <SimpleModal open={consulta !== null} onClose={onClose} title={tf.pagamentoTitulo} width="sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tf.valor}>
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
          <select className={inputClass} value={metodo} onChange={(e) => setMetodo(e.target.value)}>
            {Object.entries(tf.metodos).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="mt-3">
        <Field label={tf.faturaRef} hint={tf.faturaAjuda}>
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
        <PrimaryButton onClick={() => void guardar()}>{aGuardar ? "…" : tf.guardar}</PrimaryButton>
      </ModalActions>
    </SimpleModal>
  );
}
