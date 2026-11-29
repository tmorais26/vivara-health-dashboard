import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Field,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
  inputClass,
} from "@/components/portal/SimpleModal";
import type { UtenteDb } from "@/lib/dados";
import { useT } from "@/lib/i18n";

type Campos = {
  nome: string;
  data_nascimento: string;
  sexo: string;
  telefone: string;
  email: string;
  cidade: string;
  nif: string;
  numero_sns: string;
  subsistema: string;
  numero_beneficiario: string;
};

const deUtente = (u: UtenteDb): Campos => ({
  nome: u.nome,
  data_nascimento: u.data_nascimento ?? "",
  sexo: u.sexo ?? "",
  telefone: u.telefone ?? "",
  email: u.email ?? "",
  cidade: u.cidade ?? "",
  nif: u.nif ?? "",
  numero_sns: u.numero_sns ?? "",
  subsistema: u.subsistema ?? "",
  numero_beneficiario: u.numero_beneficiario ?? "",
});

// NIF português: 9 dígitos com dígito de controlo (módulo 11).
export function nifValido(nif: string) {
  if (!/^[0-9]{9}$/.test(nif)) return false;
  const soma = [...nif.slice(0, 8)].reduce((s, d, i) => s + Number(d) * (9 - i), 0);
  const resto = soma % 11;
  const controlo = resto < 2 ? 0 : 11 - resto;
  return controlo === Number(nif[8]);
}

export function EditarUtenteModal({
  open,
  onClose,
  utente,
  onGuardado,
}: {
  open: boolean;
  onClose: () => void;
  utente: UtenteDb;
  onGuardado: (u: UtenteDb) => void;
}) {
  const t = useT();
  const tu = t.utentes;
  const te = t.editarUtente;
  const [f, setF] = useState<Campos>(() => deUtente(utente));
  const [erros, setErros] = useState<Partial<Record<keyof Campos, string>>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  useEffect(() => {
    if (open) {
      setF(deUtente(utente));
      setErros({});
      setErro(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (k: keyof Campos) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((v) => ({ ...v, [k]: e.target.value }));

  async function guardar() {
    const e: typeof erros = {};
    const nif = f.nif.replace(/\s/g, "");
    const sns = f.numero_sns.replace(/\s/g, "");
    if (!f.nome.trim()) e.nome = t.conta.erroObrigatorio;
    if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = t.conta.erroEmail;
    if (f.data_nascimento && new Date(f.data_nascimento) > new Date())
      e.data_nascimento = t.conta.erroGenerico;
    if (nif && !nifValido(nif)) e.nif = te.nifInvalido;
    if (sns && !/^[0-9]{9}$/.test(sns)) e.numero_sns = te.snsInvalido;
    setErros(e);
    if (Object.keys(e).length) return;
    setAGuardar(true);
    const { data, error } = await supabase
      .from("utentes")
      .update({
        nome: f.nome.trim(),
        data_nascimento: f.data_nascimento || null,
        sexo: f.sexo || null,
        telefone: f.telefone.trim() || null,
        email: f.email.trim() || null,
        cidade: f.cidade.trim() || null,
        nif: nif || null,
        numero_sns: sns || null,
        subsistema: f.subsistema.trim() || null,
        numero_beneficiario: f.numero_beneficiario.trim() || null,
      })
      .eq("id", utente.id)
      .select("*")
      .single();
    setAGuardar(false);
    if (error || !data) return setErro(t.conta.erroGenerico);
    onGuardado(data);
    onClose();
  }

  const msg = (k: keyof Campos) =>
    erros[k] ? (
      <span role="alert" className="mt-1 block text-xs text-state-alert">
        {erros[k]}
      </span>
    ) : null;

  return (
    <SimpleModal open={open} onClose={onClose} title={te.titulo} width="md">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
        className="space-y-4"
      >
        <Field label={`${tu.nomeCompleto} *`}>
          <input
            className={inputClass}
            value={f.nome}
            onChange={set("nome")}
            aria-invalid={!!erros.nome}
          />
          {msg("nome")}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tu.dataNascimento}>
            <input
              type="date"
              className={inputClass}
              value={f.data_nascimento}
              onChange={set("data_nascimento")}
              max={new Date().toISOString().slice(0, 10)}
            />
            {msg("data_nascimento")}
          </Field>
          <Field label={tu.sexo}>
            <select
              className={inputClass}
              value={f.sexo}
              onChange={(e) => setF((v) => ({ ...v, sexo: e.target.value }))}
            >
              <option value="">—</option>
              <option value="F">{tu.sexoF}</option>
              <option value="M">{tu.sexoM}</option>
            </select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tu.telefone}>
            <input
              type="tel"
              className={inputClass}
              value={f.telefone}
              onChange={set("telefone")}
            />
          </Field>
          <Field label={tu.email}>
            <input
              type="email"
              className={inputClass}
              value={f.email}
              onChange={set("email")}
              aria-invalid={!!erros.email}
            />
            {msg("email")}
          </Field>
        </div>
        <Field label={tu.cidade}>
          <input className={inputClass} value={f.cidade} onChange={set("cidade")} />
        </Field>

        <div className="border-t border-border pt-4">
          <h4 className="text-[11px] uppercase tracking-wider text-muted-foreground">
            {te.administrativos}
          </h4>
          <p className="mt-1 text-[11px] text-muted-foreground">{te.administrativosAjuda}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={te.nif}>
            <input
              inputMode="numeric"
              maxLength={11}
              className={inputClass}
              value={f.nif}
              onChange={set("nif")}
              aria-invalid={!!erros.nif}
            />
            {msg("nif")}
          </Field>
          <Field label={te.sns}>
            <input
              inputMode="numeric"
              maxLength={11}
              className={inputClass}
              value={f.numero_sns}
              onChange={set("numero_sns")}
              aria-invalid={!!erros.numero_sns}
            />
            {msg("numero_sns")}
          </Field>
          <Field label={te.subsistema}>
            <input
              className={inputClass}
              maxLength={120}
              value={f.subsistema}
              onChange={set("subsistema")}
              placeholder={te.subsistemaExemplo}
            />
          </Field>
          <Field label={te.beneficiario}>
            <input
              className={inputClass}
              maxLength={40}
              value={f.numero_beneficiario}
              onChange={set("numero_beneficiario")}
            />
          </Field>
        </div>
        {erro && (
          <p role="alert" className="text-xs text-state-alert">
            {erro}
          </p>
        )}
        <ModalActions>
          <SecondaryButton onClick={onClose}>{tu.cancelar}</SecondaryButton>
          <PrimaryButton type="submit" disabled={aGuardar}>
            {te.guardar}
          </PrimaryButton>
        </ModalActions>
      </form>
    </SimpleModal>
  );
}
