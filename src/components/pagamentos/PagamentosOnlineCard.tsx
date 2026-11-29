import { useEffect, useState } from "react";
import { Check, Copy, Euro } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { inputClass } from "@/components/portal/SimpleModal";
import { useT } from "@/lib/i18n";
import { e_admin, useSessao } from "@/lib/sessao";

const METODOS = ["mbw", "mb", "cc"] as const;

// Configuração dos pagamentos online (Easypay). Só a administração. A API Key nunca volta ao ecrã:
// é guardada cifrada e só o servidor a lê.
export function PagamentosOnlineCard() {
  const tp = useT().pagOnline;
  const { atual } = useSessao();
  const espacoId = atual?.espaco_id;
  const [f, setF] = useState({
    ativo: false,
    ambiente: "teste",
    accountId: "",
    apiKey: "",
    metodos: ["mbw", "mb", "cc"] as string[],
    validade: "30",
    auto: true,
    espera: "2",
    l1: "7",
    l2: "15",
  });
  const [temChave, setTemChave] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!espacoId) return;
    void supabase
      .from("pagamentos_config")
      .select("*")
      .eq("espaco_id", espacoId)
      .maybeSingle()
      .then(({ data }) => {
        setTemChave(!!data?.api_key_id);
        setF({
          ativo: data?.ativo ?? false,
          ambiente: data?.ambiente ?? "teste",
          accountId: data?.account_id ?? "",
          apiKey: "",
          metodos: data?.metodos ?? ["mbw", "mb", "cc"],
          validade: String(data?.validade_dias ?? 30),
          auto: data?.cobranca_auto ?? true,
          espera: String(data?.espera_horas ?? 2),
          l1: String(data?.lembrete1_dias ?? 7),
          l2: String(data?.lembrete2_dias ?? 15),
        });
      });
  }, [espacoId]);

  if (!atual || !e_admin(atual) || atual.espaco.tipo !== "clinica") return null;
  const notificacao = `${typeof window !== "undefined" ? window.location.origin : ""}/api/easypay`;

  async function guardar() {
    if (!espacoId) return;
    setMsg(null);
    const validade = Number(f.validade);
    if (!(validade >= 1 && validade <= 60) || f.metodos.length === 0)
      return setMsg({ ok: false, texto: tp.erro });
    if (f.ativo && (!f.accountId.trim() || (!temChave && !f.apiKey.trim())))
      return setMsg({ ok: false, texto: tp.faltaChave });
    const { error } = await supabase.rpc("definir_pagamentos_online", {
      p_espaco: espacoId,
      p_ativo: f.ativo,
      p_ambiente: f.ambiente,
      p_account_id: f.accountId.trim() || null,
      p_api_key: f.apiKey.trim() || null,
      p_metodos: f.metodos,
      p_validade_dias: validade,
    });
    if (error) return setMsg({ ok: false, texto: tp.erro });
    const espera = Number(f.espera);
    const l1 = Number(f.l1);
    const l2 = Number(f.l2);
    if (!(espera >= 0 && espera <= 72) || !(l1 >= 1 && l1 <= 60) || !(l2 > l1 && l2 <= 90))
      return setMsg({ ok: false, texto: tp.erroLembretes });
    const { error: e2 } = await supabase.rpc("definir_cobranca_auto", {
      p_espaco: espacoId,
      p_ligar: f.auto,
      p_espera_horas: espera,
      p_lembrete1: l1,
      p_lembrete2: l2,
    });
    if (e2) return setMsg({ ok: false, texto: tp.erro });
    if (f.apiKey.trim()) setTemChave(true);
    setF((x) => ({ ...x, apiKey: "" }));
    setMsg({ ok: true, texto: tp.guardado });
  }

  const rotulo = "block text-[11px] uppercase tracking-wider text-muted-foreground";
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface-raised">
      <header className="flex items-start gap-3 border-b border-border px-5 py-4">
        <Euro className="mt-0.5 h-4 w-4 text-muted-foreground" />
        <div>
          <h2 className="text-sm font-medium text-foreground">{tp.titulo}</h2>
          <p className="text-[11px] text-muted-foreground">{tp.sub}</p>
        </div>
      </header>
      <div className="space-y-4 px-5 py-4">
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            className="h-4 w-4 accent-foreground"
            checked={f.ativo}
            onChange={(e) => setF({ ...f, ativo: e.target.checked })}
          />
          {tp.ligar}
        </label>
        <p className="text-[11px] text-muted-foreground">{tp.ajudaConta}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={rotulo}>
            {tp.ambiente}
            <select
              className={`${inputClass} mt-1 normal-case tracking-normal`}
              value={f.ambiente}
              onChange={(e) => setF({ ...f, ambiente: e.target.value })}
            >
              <option value="teste">{tp.teste}</option>
              <option value="producao">{tp.producao}</option>
            </select>
          </label>
          <label className={`${rotulo} sm:col-span-2`}>
            {tp.accountId}
            <input
              className={`${inputClass} mt-1 normal-case tracking-normal`}
              value={f.accountId}
              autoComplete="off"
              onChange={(e) => setF({ ...f, accountId: e.target.value })}
            />
          </label>
        </div>
        <label className={rotulo}>
          {tp.apiKey}
          <input
            type="password"
            autoComplete="new-password"
            className={`${inputClass} mt-1 normal-case tracking-normal`}
            placeholder={temChave ? tp.apiKeyGuardada : ""}
            value={f.apiKey}
            onChange={(e) => setF({ ...f, apiKey: e.target.value })}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <fieldset className="sm:col-span-2">
            <legend className={rotulo}>{tp.metodos}</legend>
            <div className="mt-1 flex flex-wrap gap-3">
              {METODOS.map((m) => (
                <label key={m} className="flex items-center gap-1.5 text-sm text-foreground">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-foreground"
                    checked={f.metodos.includes(m)}
                    onChange={(e) =>
                      setF({
                        ...f,
                        metodos: e.target.checked
                          ? [...f.metodos, m]
                          : f.metodos.filter((x) => x !== m),
                      })
                    }
                  />
                  {tp[m]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className={rotulo}>
            {tp.validade}
            <input
              className={`${inputClass} mt-1`}
              inputMode="numeric"
              value={f.validade}
              onChange={(e) => setF({ ...f, validade: e.target.value })}
            />
          </label>
        </div>
        <fieldset className="rounded-xl border border-border px-4 py-3">
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 accent-foreground"
              checked={f.auto}
              onChange={(e) => setF({ ...f, auto: e.target.checked })}
            />
            {tp.auto}
          </label>
          <p className="mt-1 text-[11px] text-muted-foreground">{tp.autoAjuda}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {(
              [
                ["espera", tp.espera],
                ["l1", tp.lembrete1],
                ["l2", tp.lembrete2],
              ] as const
            ).map(([k, rot]) => (
              <label key={k} className={rotulo}>
                {rot}
                <input
                  className={`${inputClass} mt-1`}
                  inputMode="numeric"
                  disabled={!f.auto}
                  value={f[k]}
                  onChange={(e) => setF({ ...f, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">{tp.precisaEmail}</p>
        </fieldset>
        <div>
          <span className={rotulo}>{tp.notificacao}</span>
          <div className="mt-1 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-accent px-3 py-2 text-xs">
              {notificacao}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(notificacao).catch(() => undefined);
                setCopiado(true);
                setTimeout(() => setCopiado(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-xs hover:bg-accent"
            >
              {copiado ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiado ? tp.copiado : tp.copiar}
            </button>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void guardar()}
            className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
          >
            {tp.guardar}
          </button>
          {msg && (
            <span className={`text-xs ${msg.ok ? "text-state-ok" : "text-state-alert"}`}>
              {msg.texto}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
