import { useCallback, useEffect, useState } from "react";
import { ShieldPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { ErroCampo, inputClass } from "@/components/portal/SimpleModal";
import { useT } from "@/lib/i18n";
import { e_admin, useSessao } from "@/lib/sessao";
import { PrecosEntidade } from "@/components/seguros/PrecosEntidade";

type Entidade = Tables<"entidades">;

// Definições (clínicas, administração): seguros e subsistemas com que a clínica trabalha.
export function EntidadesCard() {
  const ts = useT().seguros;
  const tr = useT().rcm;
  const [aberta, setAberta] = useState<string | null>(null);
  const { atual } = useSessao();
  const espacoId = atual?.espaco_id;
  const [lista, setLista] = useState<Entidade[]>([]);
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<"acordo" | "reembolso">("acordo");
  const [erroNome, setErroNome] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!espacoId) return;
    const { data } = await supabase
      .from("entidades")
      .select("*")
      .eq("espaco_id", espacoId)
      .order("nome");
    setLista(data ?? []);
  }, [espacoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (!atual || atual.espaco.tipo !== "clinica" || !e_admin(atual)) return null;

  async function adicionar() {
    if (!espacoId || !nome.trim()) return;
    setErro(null);
    const { error } = await supabase
      .from("entidades")
      .insert({ espaco_id: espacoId, nome: nome.trim(), tipo });
    if (error) {
      if (/duplicate|unique/i.test(error.message)) return setErroNome(ts.duplicada);
      return setErro(ts.erro);
    }
    setErroNome(null);
    setNome("");
    void carregar();
  }

  async function alternar(e: Entidade) {
    await supabase.from("entidades").update({ ativo: !e.ativo }).eq("id", e.id);
    void carregar();
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface-raised">
      <header className="flex items-start gap-3 border-b border-border px-5 py-4">
        <ShieldPlus className="mt-0.5 h-4 w-4 text-muted-foreground" />
        <div>
          <h2 className="text-sm font-medium text-foreground">{ts.titulo}</h2>
          <p className="max-w-2xl text-[11px] text-muted-foreground">{ts.sub}</p>
        </div>
      </header>
      <div className="space-y-3 px-5 py-4">
        {lista.length === 0 ? (
          <p className="text-xs text-muted-foreground">{ts.vazio}</p>
        ) : (
          <ul className="divide-y divide-border">
            {lista.map((e) => (
              <li key={e.id} className="py-2">
                <div
                  className={`flex items-center justify-between gap-3 text-sm ${e.ativo ? "" : "opacity-50"}`}
                >
                  <span className="text-foreground">
                    {e.nome}{" "}
                    <span className="text-[11px] text-muted-foreground">
                      · {ts.tipos[e.tipo]}
                      {e.ativo ? "" : ` · ${ts.inativa}`}
                    </span>
                  </span>
                  <span className="flex gap-1.5">
                    {e.tipo === "acordo" && e.ativo && (
                      <button
                        type="button"
                        aria-expanded={aberta === e.id}
                        onClick={() => setAberta(aberta === e.id ? null : e.id)}
                        className="rounded-full border border-border px-2.5 py-1 text-[11px] hover:bg-accent"
                      >
                        {tr.precos}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void alternar(e)}
                      className="rounded-full border border-border px-2.5 py-1 text-[11px] hover:bg-accent"
                    >
                      {e.ativo ? ts.desativar : ts.ativar}
                    </button>
                  </span>
                </div>
                {aberta === e.id && espacoId && (
                  <PrecosEntidade espacoId={espacoId} entidadeId={e.id} />
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <label className="block flex-1 text-[11px] uppercase tracking-wider text-muted-foreground">
            {ts.nome}
            <input
              className={`${inputClass} mt-1 normal-case tracking-normal ${erroNome ? "border-state-alert" : ""}`}
              maxLength={80}
              placeholder={ts.nomeExemplo}
              value={nome}
              aria-invalid={!!erroNome}
              onChange={(e) => {
                setNome(e.target.value);
                setErroNome(null);
              }}
            />
            <ErroCampo texto={erroNome ?? undefined} />
          </label>
          <label className="block text-[11px] uppercase tracking-wider text-muted-foreground">
            {ts.tipo}
            <select
              className={`${inputClass} mt-1 normal-case tracking-normal`}
              value={tipo}
              onChange={(e) => setTipo(e.target.value as "acordo" | "reembolso")}
            >
              <option value="acordo">{ts.tipos.acordo}</option>
              <option value="reembolso">{ts.tipos.reembolso}</option>
            </select>
          </label>
          <button
            type="button"
            disabled={!nome.trim()}
            onClick={() => void adicionar()}
            className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
          >
            {ts.adicionar}
          </button>
        </div>
        {erro && <p className="text-xs text-state-alert">{erro}</p>}
      </div>
    </section>
  );
}
