import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ModalActions, SecondaryButton, SimpleModal } from "@/components/portal/SimpleModal";
import { dataHora } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";

type Acesso = { quando: string; acao: string; pessoa: string; funcao: string | null };

// Regista a abertura da ficha (uma vez a cada 30 min por pessoa; feito na base de dados).
export function useRegistarAcessoFicha(utenteId: string | undefined) {
  useEffect(() => {
    if (!utenteId) return;
    // (as chamadas do Supabase só são enviadas quando se lê o resultado)
    void supabase.rpc("registar_acesso_ficha", { p_utente: utenteId }).then(() => undefined);
  }, [utenteId]);
}

// Administração: quem abriu ou alterou a ficha, e quando.
export function RegistoAcessos({ utenteId }: { utenteId: string }) {
  const t = useT();
  const ta = t.acessos;
  const idioma = useIdioma();
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<Acesso[] | null>(null);

  useEffect(() => {
    if (!aberto) return;
    setLista(null);
    void supabase
      .rpc("acessos_ficha", { p_utente: utenteId })
      .then(({ data }) => setLista((data as Acesso[] | null) ?? []));
  }, [aberto, utenteId]);

  const funcao = (f: string | null) =>
    f === "medico" ? t.ficha.medico : f === "administrativo" ? t.ficha.administrativo : (f ?? "");

  const rotuloAcao = (acao: string) => {
    if (ta.acoes[acao]) return ta.acoes[acao];
    const m = /^(.+)_(insert|update|delete)$/.exec(acao);
    if (m && ta.tabelas[m[1]]) return `${ta.operacoes[m[2]]} ${ta.tabelas[m[1]]}`;
    return acao.replace(/_/g, " ");
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent"
      >
        <History className="h-3.5 w-3.5" />
        {ta.botao}
      </button>
      <SimpleModal
        open={aberto}
        onClose={() => setAberto(false)}
        title={ta.titulo}
        description={ta.sub}
      >
        {lista === null ? (
          <div className="h-20 animate-pulse rounded-xl bg-accent" />
        ) : lista.length === 0 ? (
          <p className="text-sm text-muted-foreground">{ta.vazio}</p>
        ) : (
          <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto text-sm">
            {lista.map((a, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span className="text-foreground">
                  {a.pessoa}
                  {a.funcao ? (
                    <span className="text-[11px] text-muted-foreground"> · {funcao(a.funcao)}</span>
                  ) : null}
                  <span className="block text-[11px] text-muted-foreground">
                    {rotuloAcao(a.acao)}
                  </span>
                </span>
                <span className="tabular text-[11px] text-muted-foreground">
                  {dataHora(a.quando, idioma)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <ModalActions>
          <SecondaryButton onClick={() => setAberto(false)}>{ta.fechar}</SecondaryButton>
        </ModalActions>
      </SimpleModal>
    </>
  );
}
