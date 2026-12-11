import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, FileCheck2, FileX2, ShieldAlert, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { sha256Hex } from "@/lib/identidade-profissional";
import { useIdioma, useT } from "@/lib/i18n";

// Página pública de verificação (QR impresso nas declarações). Não mostra o conteúdo do
// documento: só o que permite confirmar que foi emitido na Vivara e por quem. O PDF escolhido
// é comparado (SHA-256) neste dispositivo, sem ser enviado.
export const Route = createFileRoute("/verificar/$codigo")({
  head: () => ({
    meta: [
      { title: "Verificação de documento — Vivara Health" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: VerificarPage,
});

type Info = {
  tipo: string;
  titulo: string;
  emitido_em: string;
  profissional: string | null;
  funcao: string | null;
  cedula: string | null;
  local: string | null;
  utente_iniciais: string | null;
  sha256: string | null;
  referencia: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function VerificarPage() {
  const { codigo } = Route.useParams();
  const t = useT().verificar;
  const idioma = useIdioma();
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [comparacao, setComparacao] = useState<"igual" | "diferente" | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!UUID.test(codigo)) return setInfo(null);
    void supabase.rpc("verificar_documento", { p_codigo: codigo }).then(({ data }) => {
      setInfo((data as Info | null) ?? null);
    });
  }, [codigo]);

  async function comparar(f: File) {
    if (!info?.sha256) return;
    const h = await sha256Hex(await f.arrayBuffer());
    setComparacao(h === info.sha256 ? "igual" : "diferente");
  }

  const linhas: [string, string | null][] = info
    ? [
        [t.tipo, info.titulo],
        [
          t.emitido,
          new Date(info.emitido_em).toLocaleString(idioma === "pt" ? "pt-PT" : "en-GB", {
            dateStyle: "long",
            timeStyle: "short",
          }),
        ],
        [t.profissional, [info.profissional, info.funcao].filter(Boolean).join(" · ") || null],
        [t.cedula, info.cedula],
        [t.local, info.local],
        [t.utente, info.utente_iniciais],
        [t.referencia, info.referencia],
      ]
    : [];

  return (
    <div className="min-h-screen bg-surface px-4 py-10">
      <main className="mx-auto max-w-lg">
        <div className="mb-6 flex items-center gap-2 text-sm font-medium text-foreground">
          <span className="h-2 w-2 rounded-full bg-state-ok" />
          Vivara Health
        </div>
        <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
          {t.titulo}
        </div>

        {info === undefined ? (
          <p className="mt-6 text-sm text-muted-foreground">{t.aVerificar}</p>
        ) : info === null ? (
          <section className="mt-4 rounded-2xl border border-state-alert/30 bg-surface-raised p-5">
            <div className="flex items-center gap-2 text-lg font-medium text-foreground">
              <ShieldAlert className="h-5 w-5 text-state-alert" />
              {t.invalido}
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{t.invalidoSub}</p>
          </section>
        ) : (
          <>
            <section className="relative mt-4 overflow-hidden rounded-2xl border border-border bg-surface-raised p-5">
              <span className="absolute inset-y-0 left-0 w-[3px] bg-state-ok" />
              <div className="flex items-center gap-2 text-lg font-medium text-foreground">
                <ShieldCheck className="h-5 w-5 text-state-ok" />
                {t.valido}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{t.validoSub}</p>
              <dl className="mt-4 divide-y divide-border text-sm">
                {linhas
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 py-2">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="text-right text-foreground">{v}</dd>
                    </div>
                  ))}
              </dl>
            </section>

            <section className="mt-3 rounded-2xl border border-border bg-surface-raised p-5">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <FileCheck2 className="h-4 w-4 text-muted-foreground" />
                {t.ficheiroTitulo}
              </div>
              {info.sha256 ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">{t.ficheiroSub}</p>
                  <input
                    ref={ref}
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void comparar(f);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => ref.current?.click()}
                    className="mt-3 rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
                  >
                    {t.escolher}
                  </button>
                  {comparacao === "igual" && (
                    <p
                      role="status"
                      className="mt-3 flex items-center gap-1.5 text-sm text-state-ok"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {t.igual}
                    </p>
                  )}
                  {comparacao === "diferente" && (
                    <p
                      role="alert"
                      className="mt-3 flex items-center gap-1.5 text-sm text-state-alert"
                    >
                      <FileX2 className="h-4 w-4" />
                      {t.diferente}
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">{t.semFicheiro}</p>
              )}
            </section>
            <p className="mt-4 text-center text-[11px] text-muted-foreground">{t.aviso}</p>
          </>
        )}
      </main>
    </div>
  );
}
