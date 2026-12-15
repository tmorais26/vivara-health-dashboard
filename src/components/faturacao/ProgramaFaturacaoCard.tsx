import { useEffect, useState } from "react";
import { Receipt } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { inputClass } from "@/components/portal/SimpleModal";
import { testarLigacaoFaturacao } from "@/lib/faturacao-programa.functions";
import { useT } from "@/lib/i18n";
import { e_admin, useSessao } from "@/lib/sessao";

// Ligação ao programa de faturação certificado da própria clínica. Só a administração.
// A chave da API nunca volta ao ecrã: fica cifrada e só o servidor a lê.
export function ProgramaFaturacaoCard() {
  const tf = useT().progFat;
  const { atual } = useSessao();
  const espacoId = atual?.espaco_id;
  const [f, setF] = useState({
    fornecedor: "manual",
    conta: "",
    apiKey: "",
    modo: "producao",
    auto: true,
  });
  const [temChave, setTemChave] = useState(false);
  const [teste, setTeste] = useState<{ ok: boolean; em: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [aTestar, setATestar] = useState(false);

  useEffect(() => {
    if (!espacoId) return;
    void supabase
      .from("faturacao_config")
      .select("*")
      .eq("espaco_id", espacoId)
      .maybeSingle()
      .then(({ data }) => {
        setTemChave(!!data?.api_key_id);
        setTeste(
          data?.ultimo_teste_em ? { ok: !!data.ultimo_teste_ok, em: data.ultimo_teste_em } : null,
        );
        setF({
          fornecedor: data?.fornecedor ?? "manual",
          conta: data?.conta ?? "",
          apiKey: "",
          modo: data?.modo ?? "producao",
          auto: data?.emitir_auto ?? true,
        });
      });
  }, [espacoId]);

  if (!atual || !e_admin(atual)) return null;
  // Médico individual: recibos verdes no Portal das Finanças (por omissão) ou o seu programa.
  const individual = atual.espaco.tipo !== "clinica";

  async function guardar() {
    if (!espacoId) return false;
    setMsg(null);
    const { error } = await supabase.rpc("definir_faturacao_programa", {
      p_espaco: espacoId,
      p_fornecedor: f.fornecedor,
      p_conta: f.fornecedor === "invoicexpress" ? f.conta.trim() || null : null,
      p_api_key: f.apiKey.trim() || null,
      p_modo: f.modo,
      p_auto: f.auto,
    });
    if (error) {
      setMsg({ ok: false, texto: tf.erro });
      return false;
    }
    if (f.apiKey.trim()) {
      setTemChave(true);
      setTeste(null);
    }
    setF((x) => ({ ...x, apiKey: "" }));
    setMsg({ ok: true, texto: tf.guardado });
    return true;
  }

  async function testar() {
    if (!espacoId) return;
    setATestar(true);
    if (f.apiKey.trim() && !(await guardar())) return setATestar(false);
    const r = await testarLigacaoFaturacao({ data: { espacoId } }).catch(() => null);
    setATestar(false);
    const ok = r?.estado === "ok";
    setTeste({ ok, em: new Date().toISOString() });
    setMsg({ ok, texto: ok ? tf.testeOk : tf.testeFalhou });
  }

  const rotulo = "block text-[11px] uppercase tracking-wider text-muted-foreground";
  const ligado = f.fornecedor !== "manual";
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface-raised">
      <header className="flex items-start gap-3 border-b border-border px-5 py-4">
        <Receipt className="mt-0.5 h-4 w-4 text-muted-foreground" />
        <div>
          <h2 className="text-sm font-medium text-foreground">
            {individual ? tf.tituloInd : tf.titulo}
          </h2>
          <p className="max-w-2xl text-[11px] text-muted-foreground">
            {individual ? tf.subInd : tf.sub}
          </p>
        </div>
      </header>
      <div className="space-y-4 px-5 py-4">
        <label className={rotulo}>
          {tf.programa}
          <select
            className={`${inputClass} mt-1 normal-case tracking-normal`}
            value={f.fornecedor}
            onChange={(e) => setF({ ...f, fornecedor: e.target.value })}
          >
            {(["invoicexpress", "vendus", "manual"] as const).map((p) => (
              <option key={p} value={p}>
                {individual && p === "manual" ? tf.manualInd : tf.programas[p]}
              </option>
            ))}
          </select>
        </label>
        {!ligado ? (
          <p className="text-[11px] text-muted-foreground">
            {individual ? tf.manualAjudaInd : tf.manualAjuda}
          </p>
        ) : (
          <>
            <p className="text-[11px] text-muted-foreground">
              {f.fornecedor === "invoicexpress" ? tf.ajudaIx : tf.ajudaVendus}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {f.fornecedor === "invoicexpress" && (
                <label className={rotulo}>
                  {tf.conta}
                  <input
                    className={`${inputClass} mt-1 normal-case tracking-normal`}
                    value={f.conta}
                    autoComplete="off"
                    placeholder="minha-clinica"
                    onChange={(e) => setF({ ...f, conta: e.target.value })}
                  />
                  <span className="mt-1 block normal-case tracking-normal">{tf.contaAjuda}</span>
                </label>
              )}
              <label className={rotulo}>
                {tf.apiKey}
                <input
                  type="password"
                  autoComplete="new-password"
                  className={`${inputClass} mt-1 normal-case tracking-normal`}
                  placeholder={temChave ? tf.apiKeyGuardada : ""}
                  value={f.apiKey}
                  onChange={(e) => setF({ ...f, apiKey: e.target.value })}
                />
              </label>
              {f.fornecedor === "vendus" && (
                <label className={rotulo}>
                  {tf.modo}
                  <select
                    className={`${inputClass} mt-1 normal-case tracking-normal`}
                    value={f.modo}
                    onChange={(e) => setF({ ...f, modo: e.target.value })}
                  >
                    <option value="teste">{tf.modos.teste}</option>
                    <option value="producao">{tf.modos.producao}</option>
                  </select>
                </label>
              )}
            </div>
            <div>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-foreground"
                  checked={f.auto}
                  onChange={(e) => setF({ ...f, auto: e.target.checked })}
                />
                {tf.auto}
              </label>
              <p className="mt-1 text-[11px] text-muted-foreground">{tf.autoAjuda}</p>
            </div>
          </>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void guardar()}
            className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
          >
            {tf.guardar}
          </button>
          {ligado && (temChave || f.apiKey.trim()) && (
            <button
              type="button"
              disabled={aTestar}
              onClick={() => void testar()}
              className="rounded-full border border-border px-4 py-2 text-xs hover:bg-accent disabled:opacity-50"
            >
              {aTestar ? tf.aTestar : tf.testar}
            </button>
          )}
          {msg && (
            <span
              role="status"
              className={`text-xs ${msg.ok ? "text-state-ok" : "text-state-alert"}`}
            >
              {msg.texto}
            </span>
          )}
          {!msg && ligado && teste && (
            <span className="text-[11px] text-muted-foreground">
              {tf.ultimoTeste(teste.ok, new Date(teste.em).toLocaleString("pt-PT"))}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
