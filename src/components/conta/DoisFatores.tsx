import { useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { inputClass } from "@/components/portal/SimpleModal";
import { useT } from "@/lib/i18n";

// Precisa a sessão atual de validar o segundo fator? (conta com 2FA, sessão ainda "aal1")
export async function precisaSegundoFator() {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return !!data && data.nextLevel === "aal2" && data.currentLevel !== "aal2";
}

const soDigitos = (v: string) => v.replace(/\D/g, "").slice(0, 6);

// Pede o desafio e valida o código. Se a rede mudar de IP entre os dois pedidos (dados móveis,
// VPN, proxies), o Supabase recusa com "mfa_ip_address_mismatch": tenta de novo, até 5 vezes.
async function validarCodigo(factorId: string, code: string) {
  let erro: { code?: string } | null = null;
  for (let i = 0; i < 5; i++) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    if (!error) return null;
    erro = error as { code?: string };
    if (erro.code !== "mfa_ip_address_mismatch") break;
  }
  return erro;
}

// Ecrã pedido depois de entrar com palavra-passe, quando a conta tem 2FA.
export function VerificarSegundoFator({ onOk }: { onOk: () => void }) {
  const t = useT().doisFatores;
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, setAEnviar] = useState(false);

  async function verificar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setAEnviar(true);
    const { data } = await supabase.auth.mfa.listFactors();
    const fatores = (data?.totp ?? []).filter((f) => f.status === "verified");
    if (!fatores.length) {
      setAEnviar(false);
      return setErro(t.erro);
    }
    // Normalmente há um só; se houver vários (vários telemóveis), aceita o código de qualquer um.
    let ok = false;
    let rede = false;
    for (const f of fatores) {
      const error = await validarCodigo(f.id, codigo);
      if (!error) {
        ok = true;
        break;
      }
      if (error.code === "mfa_ip_address_mismatch") rede = true;
    }
    setAEnviar(false);
    if (!ok) {
      setCodigo("");
      return setErro(rede ? t.erroRede : t.codigoErrado);
    }
    onOk();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <form
        onSubmit={(e) => void verificar(e)}
        className="w-full max-w-sm rounded-2xl border border-border bg-surface-raised p-6 shadow-sm"
      >
        <ShieldCheck className="h-6 w-6 text-foreground" />
        <h1 className="font-serif mt-3 text-2xl text-foreground">{t.verificarTitulo}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.verificarSub}</p>
        <input
          className={`${inputClass} tabular mt-4 text-center text-2xl tracking-[0.4em]`}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          aria-label={t.codigo}
          aria-invalid={!!erro}
          value={codigo}
          onChange={(e) => {
            setCodigo(soDigitos(e.target.value));
            setErro(null);
          }}
          style={erro ? { borderColor: "var(--state-alert)" } : undefined}
        />
        {erro && (
          <p role="alert" className="mt-2 text-sm text-state-alert">
            {erro}
          </p>
        )}
        <button
          type="submit"
          disabled={codigo.length !== 6 || aEnviar}
          className="mt-4 w-full rounded-full bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-40"
        >
          {t.confirmar}
        </button>
        <button
          type="button"
          onClick={() => void supabase.auth.signOut()}
          className="mt-2 w-full rounded-full px-4 py-2 text-xs text-muted-foreground hover:bg-accent"
        >
          {t.sair}
        </button>
      </form>
    </main>
  );
}

// Definições: ativar / desativar a 2FA.
export function DoisFatoresCard() {
  const t = useT().doisFatores;
  const [ativo, setAtivo] = useState<boolean | null>(null);
  const [inscricao, setInscricao] = useState<{ id: string; qr: string; chave: string } | null>(
    null,
  );
  const [codigo, setCodigo] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setAtivo(!!data?.totp.some((f) => f.status === "verified"));
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function comecar() {
    setMsg(null);
    // Inscrições antigas por concluir atrapalham uma nova.
    const { data: fs } = await supabase.auth.mfa.listFactors();
    for (const f of fs?.all ?? [])
      if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `Vivara ${new Date().toISOString().slice(0, 10)}`,
    });
    if (error || !data) return setMsg({ ok: false, texto: t.erro });
    setInscricao({ id: data.id, qr: data.totp.qr_code, chave: data.totp.secret });
    setCodigo("");
  }

  async function confirmar() {
    if (!inscricao) return;
    const error = await validarCodigo(inscricao.id, codigo);
    if (error) {
      setCodigo("");
      return setMsg({
        ok: false,
        texto: error.code === "mfa_ip_address_mismatch" ? t.erroRede : t.codigoErrado,
      });
    }
    setInscricao(null);
    setMsg({ ok: true, texto: t.ativada });
    void carregar();
  }

  async function cancelar() {
    if (inscricao) await supabase.auth.mfa.unenroll({ factorId: inscricao.id });
    setInscricao(null);
  }

  async function desativar() {
    if (!window.confirm(t.confirmarDesativar)) return;
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.totp ?? []) {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id });
      if (error) return setMsg({ ok: false, texto: t.erro });
    }
    await supabase.auth.refreshSession();
    setMsg({ ok: true, texto: t.desativada });
    void carregar();
  }

  return (
    <section className="rounded-2xl border border-border bg-surface-raised px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-4 w-4 text-muted-foreground" />
          <div>
            <h2 className="text-sm font-medium text-foreground">
              {t.titulo}{" "}
              {ativo !== null && (
                <span
                  className={`ml-1 rounded-full px-2 py-0.5 text-[11px] ${ativo ? "bg-state-ok/10 text-state-ok" : "bg-accent text-muted-foreground"}`}
                >
                  {ativo ? t.ativa : t.inativa}
                </span>
              )}
            </h2>
            <p className="mt-0.5 max-w-xl text-[11px] text-muted-foreground">
              {t.sub} {!ativo && t.recomendado}
            </p>
          </div>
        </div>
        {ativo === false && !inscricao && (
          <button
            type="button"
            onClick={() => void comecar()}
            className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
          >
            {t.ativar}
          </button>
        )}
        {ativo && (
          <button
            type="button"
            onClick={() => void desativar()}
            className="rounded-full border border-border px-3 py-2 text-xs hover:bg-accent"
          >
            {t.desativar}
          </button>
        )}
      </div>

      {inscricao && (
        <div className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-[auto_1fr]">
          <div>
            <p className="mb-2 text-xs text-muted-foreground">{t.passo1}</p>
            <img
              src={inscricao.qr}
              alt="QR"
              width={168}
              height={168}
              className="rounded-lg bg-white p-2"
            />
            <p className="mt-2 max-w-[13rem] break-all text-[11px] text-muted-foreground">
              {t.chave}: <span className="tabular text-foreground">{inscricao.chave}</span>
            </p>
          </div>
          <div>
            <p className="mb-2 text-xs text-muted-foreground">{t.passo2}</p>
            <input
              className={`${inputClass} tabular max-w-[12rem] text-center text-lg tracking-[0.3em]`}
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label={t.codigo}
              value={codigo}
              onChange={(e) => setCodigo(soDigitos(e.target.value))}
            />
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={codigo.length !== 6}
                onClick={() => void confirmar()}
                className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground disabled:opacity-40"
              >
                {t.confirmar}
              </button>
              <button
                type="button"
                onClick={() => void cancelar()}
                className="rounded-full border border-border px-3 py-2 text-xs hover:bg-accent"
              >
                {t.cancelar}
              </button>
            </div>
          </div>
        </div>
      )}
      {msg && (
        <p className={`mt-3 text-xs ${msg.ok ? "text-state-ok" : "text-state-alert"}`}>
          {msg.texto}
        </p>
      )}
    </section>
  );
}
