import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Landmark, Smartphone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { iniciarPagamentoOnline, verificarPagamentoOnline } from "@/lib/pagamentos.functions";
import { euros } from "@/lib/faturacao";
import { useIdioma, useT } from "@/lib/i18n";

// Página pública de pagamento (ligação enviada ao utente). A ligação é a autorização; só mostra
// o valor, a descrição e o nome do consultório.
export const Route = createFileRoute("/pagar/$token")({
  head: () => ({
    meta: [
      { title: "Pagamento — Vivara Health" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: PagarPage,
});

type Info = {
  espaco: string;
  utente: string;
  valor: number;
  descricao: string;
  estado: "pendente" | "pago" | "cancelado" | "expirado";
  metodo: "mbw" | "mb" | "cc" | null;
  mb_entidade: string | null;
  mb_referencia: string | null;
  mb_expira: string | null;
  metodos: ("mbw" | "mb" | "cc")[];
  expira_em: string;
  teste: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function PagarPage() {
  const { token } = Route.useParams();
  const tp = useT().pagOnline;
  const idioma = useIdioma();
  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [escolha, setEscolha] = useState<"mbw" | "mb" | null>(null);
  const [telefone, setTelefone] = useState("");
  const [aEnviar, setAEnviar] = useState(false);
  const [mbwEnviado, setMbwEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const ler = useCallback(async () => {
    const { data, error } = await supabase.rpc("pedido_pagamento_por_token", { p_token: token });
    setInfo(error || !data ? null : (data as unknown as Info));
  }, [token]);

  useEffect(() => {
    if (!UUID.test(token)) return setInfo(null);
    void ler();
  }, [token, ler]);

  const verificar = useCallback(async () => {
    await verificarPagamentoOnline({ data: { token } }).catch(() => undefined);
    await ler();
  }, [token, ler]);

  // À espera de MB WAY (ou de regressar do cartão): verifica de 5 em 5 segundos durante 5 minutos.
  const aEsperar = info?.estado === "pendente" && (mbwEnviado || info.metodo === "cc");
  useEffect(() => {
    if (!aEsperar) return;
    let n = 0;
    const id = setInterval(() => {
      if (++n > 60) return clearInterval(id);
      void verificar();
    }, 5000);
    return () => clearInterval(id);
  }, [aEsperar, verificar]);

  async function iniciar(metodo: "mbw" | "mb" | "cc") {
    setErro(null);
    setAEnviar(true);
    const r = await iniciarPagamentoOnline({
      data: { token, metodo, telefone: metodo === "mbw" ? telefone : null },
    }).catch(() => ({ estado: "erro" as const }));
    setAEnviar(false);
    if (r.estado !== "ok") return setErro(tp.erroInicio[r.estado] ?? tp.erroInicio.erro);
    if (metodo === "cc" && r.url) {
      window.location.href = r.url;
      return;
    }
    if (metodo === "mbw") setMbwEnviado(true);
    await ler();
  }

  const data = (d: string) =>
    new Date(d).toLocaleDateString(local, {
      day: "numeric",
      month: "long",
      timeZone: "Europe/Lisbon",
    });
  const opcao =
    "flex w-full items-center gap-3 rounded-xl border border-border bg-background px-4 py-3 text-left text-sm hover:bg-accent disabled:opacity-50";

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
          <p className="mt-6 text-sm text-foreground">{tp.invalida}</p>
        ) : (
          <>
            <h1 className="font-serif mt-5 text-2xl text-foreground">{tp.ola(info.utente)}</h1>
            <div className="mt-4 rounded-xl border border-border bg-background px-4 py-3">
              <div className="text-sm text-muted-foreground">{info.espaco}</div>
              <div className="mt-1 flex items-baseline justify-between gap-3">
                <span className="text-sm text-foreground">{info.descricao}</span>
                <span className="tabular text-2xl text-foreground">
                  {euros(Number(info.valor))}
                </span>
              </div>
            </div>
            {info.teste && (
              <p className="mt-3 rounded-lg bg-accent px-3 py-2 text-xs text-muted-foreground">
                {tp.modoTeste}
              </p>
            )}

            {info.estado === "pago" ? (
              <p className="mt-5 flex items-center gap-2 text-sm text-state-ok">
                <CheckCircle2 className="h-5 w-5" />
                {tp.pago}
              </p>
            ) : info.estado !== "pendente" ? (
              <p className="mt-5 text-sm text-foreground">{tp.expirada}</p>
            ) : (
              <div className="mt-5 space-y-2">
                <p className="text-sm font-medium text-foreground">{tp.escolha}</p>
                {info.metodos.includes("mbw") && (
                  <div className="rounded-xl border border-border">
                    <button
                      type="button"
                      className={`${opcao} border-0`}
                      onClick={() => setEscolha(escolha === "mbw" ? null : "mbw")}
                    >
                      <Smartphone className="h-4 w-4 text-muted-foreground" />
                      {tp.mbw}
                    </button>
                    {escolha === "mbw" && (
                      <div className="space-y-2 border-t border-border px-4 py-3">
                        {mbwEnviado ? (
                          <>
                            <p className="text-sm text-foreground">{tp.mbwInstrucoes}</p>
                            <p className="text-xs text-muted-foreground">{tp.aguardar}</p>
                          </>
                        ) : (
                          <>
                            <label className="block text-xs text-muted-foreground">
                              {tp.telefone}
                              <input
                                inputMode="tel"
                                autoComplete="tel"
                                className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                                placeholder="912 345 678"
                                value={telefone}
                                onChange={(e) => setTelefone(e.target.value)}
                              />
                            </label>
                            <button
                              type="button"
                              disabled={aEnviar}
                              onClick={() => void iniciar("mbw")}
                              className="w-full rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
                            >
                              {tp.enviarMbw}
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {info.metodos.includes("mb") && (
                  <div className="rounded-xl border border-border">
                    <button
                      type="button"
                      disabled={aEnviar}
                      className={`${opcao} border-0`}
                      onClick={() => {
                        setEscolha("mb");
                        if (!info.mb_referencia) void iniciar("mb");
                      }}
                    >
                      <Landmark className="h-4 w-4 text-muted-foreground" />
                      {tp.mb}
                    </button>
                    {escolha === "mb" && info.mb_referencia && (
                      <div className="border-t border-border px-4 py-3 text-sm">
                        <p className="text-xs text-muted-foreground">{tp.mbInstrucoes}</p>
                        <dl className="tabular mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                          <dt className="text-muted-foreground">{tp.entidade}</dt>
                          <dd className="text-foreground">{info.mb_entidade}</dd>
                          <dt className="text-muted-foreground">{tp.referencia}</dt>
                          <dd className="text-foreground">
                            {info.mb_referencia.replace(/(\d{3})(?=\d)/g, "$1 ")}
                          </dd>
                          <dt className="text-muted-foreground">{tp.valor}</dt>
                          <dd className="text-foreground">{euros(Number(info.valor))}</dd>
                        </dl>
                        {info.mb_expira && (
                          <p className="mt-2 text-xs text-muted-foreground">
                            {tp.validaAte(data(info.mb_expira))}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => void verificar()}
                          className="mt-3 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-accent"
                        >
                          {tp.jaPaguei}
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {info.metodos.includes("cc") && (
                  <button
                    type="button"
                    disabled={aEnviar}
                    className={opcao}
                    onClick={() => void iniciar("cc")}
                  >
                    <CreditCard className="h-4 w-4 text-muted-foreground" />
                    {tp.pagarCartao}
                  </button>
                )}
                {erro && <p className="text-sm text-state-alert">{erro}</p>}
                <p className="pt-2 text-xs text-muted-foreground">
                  {tp.pagavelAte(data(info.expira_em))}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
