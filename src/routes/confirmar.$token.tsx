import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { SeletorVagas } from "@/components/marcacao/SeletorVagas";
import { CalendarCheck, CalendarX2, Video } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useIdioma, useT } from "@/lib/i18n";

// Página pública aberta a partir do lembrete por email. Não precisa de sessão:
// a ligação pessoal é a autorização, e só mostra dados não clínicos.
export const Route = createFileRoute("/confirmar/$token")({
  head: () => ({
    meta: [
      { title: "Confirmar consulta — Vivara Health" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>) => ({
    r:
      s.r === "nao"
        ? ("nao" as const)
        : s.r === "sim"
          ? ("sim" as const)
          : s.r === "remarcar"
            ? ("remarcar" as const)
            : undefined,
  }),
  component: ConfirmarPage,
});

type Info = {
  inicio: string;
  duracao_min: number;
  tipo: string;
  estado: string;
  confirmacao: string;
  passou: boolean;
  utente: string;
  espaco: string;
  profissional: string;
  pode_alterar?: boolean;
  alterar_ate_h?: number;
  /** Cancelada pelo consultório: o utente pode escolher nova hora (durante 30 dias). */
  pode_remarcar?: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ConfirmarPage() {
  const { token } = Route.useParams();
  const { r } = Route.useSearch();
  const tc = useT().confirmar;
  const idioma = useIdioma();
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [aDesmarcar, setADesmarcar] = useState(r === "nao");
  const [aEnviar, setAEnviar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aAlterar, setAAlterar] = useState(false);
  // Vindo do email de cancelamento («Escolher nova hora»): abre logo as vagas.
  useEffect(() => {
    if (r === "remarcar" && info?.pode_remarcar) setAAlterar(true);
  }, [r, info?.pode_remarcar]);
  const [nova, setNova] = useState("");
  const [alterada, setAlterada] = useState(false);
  const carregarVagas = useCallback(
    async (de: string, ate: string) => {
      const { data } = await supabase.rpc("vagas_por_token", {
        p_token: token,
        p_de: de,
        p_ate: ate,
      });
      return ((data as unknown as string[]) ?? []).map(String);
    },
    [token],
  );

  async function alterar() {
    if (!nova) return;
    setAEnviar(true);
    setErro(null);
    const { data, error } = await supabase.rpc("reagendar_por_token", {
      p_token: token,
      p_inicio: nova,
    });
    setAEnviar(false);
    if (error || !data) {
      setNova("");
      return setErro(/vaga/i.test(error?.message ?? "") ? tc.vagaOcupada : tc.erro);
    }
    setInfo(data as unknown as Info);
    setAAlterar(false);
    setAlterada(true);
    setNova("");
  }

  useEffect(() => {
    if (!UUID.test(token)) return setInfo(null);
    void supabase
      .rpc("consulta_por_token", { p_token: token })
      .then(({ data, error }) => setInfo(error || !data ? null : (data as unknown as Info)));
  }, [token]);

  async function responder(vem: boolean) {
    setAEnviar(true);
    setErro(null);
    const { data, error } = await supabase.rpc("responder_confirmacao", {
      p_token: token,
      p_vem: vem,
    });
    setAEnviar(false);
    if (error || !data) return setErro(tc.erro);
    setInfo(data as unknown as Info);
    setADesmarcar(false);
  }

  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const quando = info
    ? new Date(info.inicio).toLocaleString(local, {
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Lisbon",
      })
    : "";

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface-raised p-6 shadow-sm">
        <div className="flex items-center gap-2 text-sm text-foreground">
          <span className="inline-block h-2 w-2 rounded-full bg-state-ok" />
          <span className="font-serif">Vivara Health</span>
        </div>

        {info === undefined ? (
          <div className="mt-6 h-24 animate-pulse rounded-xl bg-accent" />
        ) : info === null ? (
          <p className="mt-6 text-sm text-foreground">{tc.invalida}</p>
        ) : (
          <>
            <h1 className="font-serif mt-5 text-2xl text-foreground">{tc.ola(info.utente)}</h1>
            <div className="mt-4 rounded-xl border border-border bg-background px-4 py-3 text-sm">
              <div className="font-medium text-foreground">
                {quando.charAt(0).toUpperCase() + quando.slice(1)}
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-muted-foreground">
                {info.tipo === "video" && <Video className="h-3.5 w-3.5" />}
                {[info.tipo === "video" ? tc.video : info.espaco, info.profissional]
                  .filter((x, i, a) => a.indexOf(x) === i)
                  .join(" · ")}
              </div>
            </div>

            {alterada && <Estado icone="ok" texto={tc.alterada} />}
            {aAlterar ? (
              <div className="mt-5">
                <p className="text-sm font-medium text-foreground">{tc.escolherNova}</p>
                <div className="mt-2">
                  <SeletorVagas carregar={carregarVagas} escolhida={nova} onEscolher={setNova} />
                </div>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={!nova || aEnviar}
                    onClick={() => void alterar()}
                    className="flex-1 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    {nova
                      ? tc.mudarPara(
                          new Date(nova).toLocaleString(local, {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          }),
                        )
                      : tc.escolhaHora}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAAlterar(false)}
                    className="flex-1 rounded-full border border-border px-4 py-2.5 text-sm text-foreground hover:bg-accent"
                  >
                    {tc.voltar}
                  </button>
                </div>
              </div>
            ) : info.estado === "cancelada" ? (
              <>
                <Estado
                  icone="x"
                  texto={info.confirmacao === "nao_vem" ? tc.desmarcada : tc.cancelada}
                />
                {info.pode_remarcar && (
                  <button
                    type="button"
                    onClick={() => {
                      setErro(null);
                      setAAlterar(true);
                    }}
                    className="mt-4 w-full rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
                  >
                    {tc.escolherNovaHora}
                  </button>
                )}
              </>
            ) : info.passou || info.estado !== "agendada" ? (
              <Estado icone="x" texto={tc.passou} />
            ) : info.confirmacao === "confirmada" && !aDesmarcar ? (
              <>
                <Estado icone="ok" texto={tc.confirmada} />
                <button
                  type="button"
                  onClick={() => setADesmarcar(true)}
                  className="mt-3 text-xs text-muted-foreground underline hover:text-foreground"
                >
                  {tc.afinalNao}
                </button>
              </>
            ) : aDesmarcar ? (
              <div className="mt-5">
                <p className="text-sm text-foreground">{tc.temCerteza}</p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={aEnviar}
                    onClick={() => void responder(false)}
                    className="flex-1 rounded-full bg-state-alert px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {tc.simDesmarcar}
                  </button>
                  <button
                    type="button"
                    onClick={() => setADesmarcar(false)}
                    className="flex-1 rounded-full border border-border px-4 py-2.5 text-sm text-foreground hover:bg-accent"
                  >
                    {tc.voltar}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={aEnviar}
                  onClick={() => void responder(true)}
                  className="flex-1 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {tc.confirmo}
                </button>
                <button
                  type="button"
                  onClick={() => setADesmarcar(true)}
                  className="flex-1 rounded-full border border-border px-4 py-2.5 text-sm text-foreground hover:bg-accent"
                >
                  {tc.naoPosso}
                </button>
              </div>
            )}
            {!aAlterar && !aDesmarcar && info.estado === "agendada" && !info.passou && (
              <p className="mt-4 text-xs text-muted-foreground">
                {info.pode_alterar ? (
                  <button
                    type="button"
                    onClick={() => {
                      setErro(null);
                      setAAlterar(true);
                    }}
                    className="underline hover:text-foreground"
                  >
                    {tc.alterar}
                  </button>
                ) : (
                  tc.naoAltera(info.alterar_ate_h ?? 24)
                )}
              </p>
            )}
            {erro && (
              <p role="alert" className="mt-3 text-xs text-state-alert">
                {erro}
              </p>
            )}
            <p className="mt-6 text-[11px] text-muted-foreground">{tc.nota(info.espaco)}</p>
          </>
        )}
      </div>
    </main>
  );
}

function Estado({ icone, texto }: { icone: "ok" | "x"; texto: string }) {
  const Icone = icone === "ok" ? CalendarCheck : CalendarX2;
  return (
    <p
      className={`mt-5 flex items-start gap-2 rounded-xl px-4 py-3 text-sm ${icone === "ok" ? "bg-state-ok-soft text-state-ok" : "bg-accent text-foreground"}`}
    >
      <Icone className="mt-0.5 h-4 w-4 shrink-0" />
      {texto}
    </p>
  );
}
