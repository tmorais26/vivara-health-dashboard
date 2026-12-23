// Painel ao lado do diário da consulta: o que o médico precisa de ter à vista sem sair
// da consulta. Última nota, valores fora da referência na última análise e consultas
// anteriores. Só para quem segue o utente (as regras da base já filtram o resto).
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { soData } from "@/lib/dados";
import {
  foraDoAlvo,
  formatarIntervalo,
  formatarNumero,
  normalizarMarcador,
} from "@/lib/marcadores";
import { useIdioma, useT } from "@/lib/i18n";

type Nota = { id: string; texto: string; criado_em: string };
type Fora = {
  id: string;
  marcador: string;
  valor: number | null;
  unidade: string | null;
  ref_min: number | null;
  ref_max: number | null;
  /** Alvo definido pelo médico e o valor está dentro dele: mostra-se, mas sem alarme. */
  noAlvo?: string;
};
type Anterior = { id: string; inicio: string; motivo: string | null; estado: string };

export function ContextoConsulta({
  utenteId,
  consultaId,
  inicio,
}: {
  utenteId: string;
  consultaId: string;
  inicio: string;
}) {
  const t = useT();
  const tx = t.contextoConsulta;
  const idioma = useIdioma();
  const [nota, setNota] = useState<Nota | null | undefined>(undefined);
  const [fora, setFora] = useState<{ data: string; itens: Fora[] } | null | undefined>(undefined);
  const [anteriores, setAnteriores] = useState<Anterior[]>([]);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const [n, a, c] = await Promise.all([
        supabase
          .from("diarios")
          .select("id, texto, criado_em, consulta_id")
          .eq("utente_id", utenteId)
          .order("criado_em", { ascending: false })
          .limit(5),
        supabase
          .from("analises")
          .select("id, data_colheita")
          .eq("utente_id", utenteId)
          .neq("estado", "erro")
          .order("data_colheita", { ascending: false })
          .limit(1),
        supabase
          .from("consultas")
          .select("id, inicio, motivo, estado")
          .eq("utente_id", utenteId)
          .lt("inicio", inicio)
          .neq("id", consultaId)
          .in("estado", ["realizada", "falta"])
          .order("inicio", { ascending: false })
          .limit(3),
      ]);
      if (!vivo) return;
      const outras = ((n.data ?? []) as (Nota & { consulta_id: string | null })[]).filter(
        (x) => x.consulta_id !== consultaId,
      );
      setNota(outras[0] ?? null);
      setAnteriores((c.data as Anterior[] | null) ?? []);
      const ult = (a.data ?? [])[0] as { id: string; data_colheita: string } | undefined;
      if (!ult) return setFora(null);
      const [{ data: rs }, { data: alvos }] = await Promise.all([
        supabase
          .from("resultados")
          .select("id, marcador, valor, unidade, ref_min, ref_max")
          .eq("analise_id", ult.id),
        supabase
          .from("alvos_marcador")
          .select("marcador, alvo_min, alvo_max")
          .eq("utente_id", utenteId),
      ]);
      if (!vivo) return;
      const alvoDe = new Map(
        (alvos ?? [])
          .filter((x) => x.alvo_min !== null || x.alvo_max !== null)
          .map((x) => [normalizarMarcador(x.marcador), x]),
      );
      const itens = ((rs ?? []) as Fora[])
        .filter(
          (r) =>
            r.valor !== null &&
            ((r.ref_min !== null && r.valor < r.ref_min) ||
              (r.ref_max !== null && r.valor > r.ref_max)),
        )
        .map((r) => {
          const alvo = alvoDe.get(normalizarMarcador(r.marcador));
          return alvo && !foraDoAlvo(r.valor, alvo.alvo_min, alvo.alvo_max)
            ? { ...r, noAlvo: formatarIntervalo(alvo.alvo_min, alvo.alvo_max) }
            : r;
        });
      setFora({ data: ult.data_colheita, itens });
    })();
    return () => {
      vivo = false;
    };
  }, [utenteId, consultaId, inicio]);

  const caixa = "rounded-2xl border border-border bg-surface-raised px-4 py-3.5";
  const titulo = "text-xs font-medium text-muted-foreground";

  return (
    <aside className="space-y-3" aria-label={tx.titulo}>
      <section className={caixa}>
        <h2 className={titulo}>{tx.ultimaNota}</h2>
        {nota === undefined ? null : nota === null ? (
          <p className="mt-1.5 text-sm text-muted-foreground">{tx.semNota}</p>
        ) : (
          <>
            <p className="mt-0.5 text-xs text-muted-foreground">{soData(nota.criado_em, idioma)}</p>
            <p className="mt-1.5 line-clamp-[10] whitespace-pre-line text-sm text-foreground">
              {nota.texto}
            </p>
          </>
        )}
      </section>

      <section className={caixa}>
        <h2 className={titulo}>{fora ? tx.foraRef(soData(fora.data, idioma)) : tx.foraRefSem}</h2>
        {fora === undefined ? null : fora === null ? (
          <p className="mt-1.5 text-sm text-muted-foreground">{tx.semAnalises}</p>
        ) : fora.itens.length === 0 ? (
          <p className="mt-1.5 text-sm text-muted-foreground">{tx.tudoDentro}</p>
        ) : (
          <ul className="mt-1.5 space-y-1 text-sm">
            {fora.itens.map((r) => {
              const baixo = r.ref_min !== null && (r.valor as number) < r.ref_min;
              return (
                <li key={r.id} className="flex items-baseline justify-between gap-2">
                  <span className="text-foreground">
                    {r.marcador}
                    {r.noAlvo && (
                      <span className="ml-1.5 text-[11px] text-muted-foreground">
                        {tx.noAlvo(r.noAlvo)}
                      </span>
                    )}
                  </span>
                  <span
                    className={`whitespace-nowrap font-medium tabular-nums ${r.noAlvo ? "text-muted-foreground" : "text-state-alert"}`}
                  >
                    {baixo ? "↓" : "↑"} {formatarNumero(r.valor as number)}
                    {r.unidade ? ` ${r.unidade}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={caixa}>
        <h2 className={titulo}>{tx.anteriores}</h2>
        {anteriores.length === 0 ? (
          <p className="mt-1.5 text-sm text-muted-foreground">{tx.primeira}</p>
        ) : (
          <ul className="mt-1.5 space-y-1.5 text-sm">
            {anteriores.map((c) => (
              <li key={c.id}>
                <Link
                  to="/consulta/$eventoId"
                  params={{ eventoId: c.id }}
                  className="text-foreground hover:underline"
                >
                  {soData(c.inicio, idioma)}
                </Link>
                <span className="text-muted-foreground">
                  {c.estado === "falta" ? ` · ${tx.faltou}` : c.motivo ? ` · ${c.motivo}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
