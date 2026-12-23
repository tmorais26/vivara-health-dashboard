import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { RefreshCw, Sparkles } from "lucide-react";
import { gerarResumoConsulta, type RespostaResumo } from "@/lib/resumo-ia.functions";
import { useIdioma, useT } from "@/lib/i18n";
import { e_admin, useSessao } from "@/lib/sessao";

const CHAVE_AVISO = "vivara-aviso-ia-dispensado";

// Resumo antes da consulta, gerado por IA quando o profissional pede. Não é guardado.
export function ResumoConsulta({ utenteId }: { utenteId: string }) {
  const tr = useT().resumoIa;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [r, setR] = useState<RespostaResumo | null>(null);
  const [aGerar, setAGerar] = useState(false);
  const [avisoDispensado, setAvisoDispensado] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_AVISO) === "1";
    } catch {
      return false;
    }
  });
  function dispensarAviso() {
    setAvisoDispensado(true);
    try {
      localStorage.setItem(CHAVE_AVISO, "1");
    } catch {
      /* ignora */
    }
  }

  if (!atual) return null;
  if (!atual.espaco.ia_resumo) {
    // Aviso de que a função existe, só para quem a pode ligar e até o dispensar.
    if (!e_admin(atual) || avisoDispensado) return null;
    return (
      <section className="flex flex-col items-start gap-1 rounded-2xl border border-dashed border-border bg-surface-raised px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5">
        <span>
          <Sparkles className="mr-1.5 inline h-3.5 w-3.5" />
          {tr.desligadoAdmin}{" "}
          <Link to="/definicoes" className="underline hover:text-foreground">
            {tr.irDefinicoes}
          </Link>
        </span>
        <button
          type="button"
          onClick={dispensarAviso}
          className="-ml-2 shrink-0 rounded-full px-2 py-1 hover:bg-accent hover:text-foreground sm:ml-0"
        >
          {tr.naoMostrar}
        </button>
      </section>
    );
  }

  async function gerar() {
    setAGerar(true);
    try {
      setR(await gerarResumoConsulta({ data: { utenteId } }));
    } catch {
      setR({ estado: "erro" });
    }
    setAGerar(false);
  }

  const secoes =
    r?.estado === "ok"
      ? ([
          ["desdeUltima", r.resumo.desdeUltima],
          ["atencao", r.resumo.atencao],
          ["pendentes", r.resumo.pendentes],
          ["perguntar", r.resumo.perguntar],
        ] as const)
      : [];

  return (
    <section className="rounded-2xl border border-border bg-surface-raised p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Sparkles className="h-4 w-4 text-muted-foreground" />
          {tr.titulo}
        </h2>
        <button
          type="button"
          disabled={aGerar}
          onClick={() => void gerar()}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50"
        >
          {r?.estado === "ok" ? (
            <RefreshCw className="h-3.5 w-3.5" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {aGerar ? tr.aGerar : r?.estado === "ok" ? tr.atualizar : tr.gerar}
        </button>
      </div>

      {!r && !aGerar && <p className="mt-2 text-xs text-muted-foreground">{tr.ajuda}</p>}
      {aGerar && <div className="mt-3 h-20 animate-pulse rounded-xl bg-accent" />}
      {r && r.estado !== "ok" && !aGerar && (
        <p role="alert" className="mt-3 text-xs text-state-alert">
          {tr.erros[r.estado]}
        </p>
      )}
      {r?.estado === "ok" && !aGerar && (
        <div className="mt-3 space-y-3 text-sm">
          <p className="text-foreground">{r.resumo.essencial}</p>
          {secoes
            .filter(([, itens]) => itens.length > 0)
            .map(([k, itens]) => (
              <div key={k}>
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  {tr.secoes[k]}
                </div>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-foreground">
                  {itens.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </div>
            ))}
          <p className="border-t border-border pt-2 text-[11px] text-muted-foreground">
            {tr.aviso(
              new Date(r.geradoEm).toLocaleTimeString(idioma === "pt" ? "pt-PT" : "en-GB", {
                hour: "2-digit",
                minute: "2-digit",
              }),
            )}
          </p>
        </div>
      )}
    </section>
  );
}
