// Definições › Calendário pessoal: ligar o Google Calendar, o Outlook ou o Calendário da Apple.
// 1) As horas ocupadas no calendário pessoal entram na agenda (só início e fim).
// 2) As consultas da Vivara aparecem no calendário pessoal (ligação privada, sem nomes).
import { useCallback, useEffect, useState } from "react";
import { CalendarSync, Copy, Link2, RefreshCw, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  ligarCalendarioExterno,
  sincronizarMeusCalendarios,
} from "@/lib/calendario-externo.functions";
import { useIdioma, useT } from "@/lib/i18n";
import { e_clinico, useSessao } from "@/lib/sessao";
import { ErroCampo } from "@/components/portal/SimpleModal";

type Calendario = Pick<
  Tables<"calendarios_externos">,
  "id" | "nome" | "ultima_sincronizacao" | "ultimo_erro" | "n_ocupacoes"
>;
type Feed = Tables<"feeds_calendario">;

const botao =
  "inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] text-foreground hover:bg-accent disabled:opacity-50";

export function CalendarioExternoCard() {
  const t = useT().calendarioExterno;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [cals, setCals] = useState<Calendario[]>([]);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [url, setUrl] = useState("");
  const [ajuda, setAjuda] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [erroUrl, setErroUrl] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const [c, f] = await Promise.all([
      supabase
        .from("calendarios_externos")
        .select("id, nome, ultima_sincronizacao, ultimo_erro, n_ocupacoes")
        .eq("espaco_id", atual.espaco_id)
        .order("criado_em"),
      supabase.from("feeds_calendario").select("*").eq("membro_id", atual.id).maybeSingle(),
    ]);
    setCals(c.data ?? []);
    setFeed(f.data ?? null);
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (!atual || !e_clinico(atual)) return null;

  async function ligar() {
    if (!atual || !url.trim()) return;
    setMsg(null);
    setOcupado("ligar");
    const r = await ligarCalendarioExterno({
      data: { espacoId: atual.espaco_id, url: url.trim() },
    }).catch(() => ({ estado: "erro" as const }));
    setOcupado(null);
    if (r.estado === "ok") {
      setUrl("");
      setMsg({ ok: true, texto: t.ligado(r.n) });
    } else setErroUrl(t.erros[r.estado]);
    void carregar();
  }

  async function atualizar() {
    if (!atual) return;
    setOcupado("atualizar");
    await sincronizarMeusCalendarios({ data: { espacoId: atual.espaco_id, forcar: true } }).catch(
      () => undefined,
    );
    setOcupado(null);
    void carregar();
  }

  async function desligar(id: string) {
    if (!window.confirm(t.confirmarDesligar)) return;
    await supabase.from("calendarios_externos").delete().eq("id", id);
    void carregar();
  }

  async function criarFeed() {
    if (!atual) return;
    setOcupado("feed");
    await supabase
      .from("feeds_calendario")
      .insert({ membro_id: atual.id, espaco_id: atual.espaco_id });
    setOcupado(null);
    void carregar();
  }

  async function novaLigacao() {
    if (!atual || !feed || !window.confirm(t.confirmarNova)) return;
    setOcupado("feed");
    await supabase.from("feeds_calendario").delete().eq("membro_id", atual.id);
    await supabase
      .from("feeds_calendario")
      .insert({ membro_id: atual.id, espaco_id: atual.espaco_id, iniciais: feed.iniciais });
    setOcupado(null);
    void carregar();
  }

  async function desligarFeed() {
    if (!atual || !window.confirm(t.confirmarDesligarFeed)) return;
    await supabase.from("feeds_calendario").delete().eq("membro_id", atual.id);
    void carregar();
  }

  async function mudarIniciais(v: boolean) {
    if (!atual || !feed) return;
    setFeed({ ...feed, iniciais: v });
    await supabase.from("feeds_calendario").update({ iniciais: v }).eq("membro_id", atual.id);
  }

  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const feedUrl = feed ? `${origem}/api/calendario/${feed.token}.ics` : "";
  const webcal = feedUrl.replace(/^https?:\/\//, "webcal://");
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const quando = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString(local, {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—";

  return (
    <section className="rounded-2xl border border-border bg-surface-raised px-5 py-4">
      <div className="flex items-start gap-3">
        <CalendarSync className="mt-0.5 h-4 w-4 text-muted-foreground" />
        <div>
          <h2 className="text-sm font-medium text-foreground">{t.titulo}</h2>
          <p className="mt-0.5 max-w-xl text-[11px] text-muted-foreground">{t.sub}</p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {/* 1) Do calendário pessoal para a Vivara */}
        <div className="rounded-xl border border-border p-3">
          <div className="text-xs font-medium text-foreground">{t.entradaTitulo}</div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{t.entradaAjuda}</p>

          {cals.length > 0 && (
            <ul className="mt-3 space-y-2">
              {cals.map((c) => (
                <li key={c.id} className="rounded-lg border border-border bg-background px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">
                      {t.fornecedores[c.nome ?? "outro"] ?? t.fornecedores.outro}
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        className={botao}
                        onClick={() => void atualizar()}
                        disabled={ocupado !== null}
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${ocupado === "atualizar" ? "animate-spin" : ""}`}
                        />
                        {t.atualizar}
                      </button>
                      <button type="button" className={botao} onClick={() => void desligar(c.id)}>
                        <Trash2 className="h-3 w-3" />
                        {t.desligar}
                      </button>
                    </div>
                  </div>
                  <div
                    className={`mt-1 text-[11px] ${c.ultimo_erro ? "text-state-alert" : "text-muted-foreground"}`}
                  >
                    {c.ultimo_erro
                      ? (t.erros[c.ultimo_erro as keyof typeof t.erros] ?? t.erros.erro)
                      : t.estado(quando(c.ultima_sincronizacao), c.n_ocupacoes)}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 flex gap-2">
            <input
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setErroUrl(null);
              }}
              placeholder={t.placeholder}
              aria-label={t.endereco}
              aria-invalid={!!erroUrl}
              className={`min-w-0 flex-1 rounded-lg border bg-background px-3 py-2 text-xs text-foreground ${erroUrl ? "border-state-alert" : "border-border"}`}
            />
            <button
              type="button"
              onClick={() => void ligar()}
              disabled={!url.trim() || ocupado !== null}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <Link2 className="h-3.5 w-3.5" />
              {ocupado === "ligar" ? t.aLigar : t.ligar}
            </button>
          </div>
          <ErroCampo texto={erroUrl ?? undefined} />
          <button
            type="button"
            onClick={() => setAjuda((x) => !x)}
            className="mt-2 text-[11px] text-foreground underline"
          >
            {t.ondeEncontro}
          </button>
          {ajuda && (
            <div className="mt-2 space-y-2 text-[11px] text-muted-foreground">
              {(["google", "outlook", "apple"] as const).map((k) => (
                <div key={k}>
                  <div className="font-medium text-foreground">{t.fornecedores[k]}</div>
                  <ol className="ml-4 list-decimal">
                    {t.passos[k].map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-[11px] text-muted-foreground">{t.privacidadeEntrada}</p>
        </div>

        {/* 2) Da Vivara para o calendário pessoal */}
        <div className="rounded-xl border border-border p-3">
          <div className="text-xs font-medium text-foreground">{t.saidaTitulo}</div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{t.saidaAjuda}</p>
          {!feed ? (
            <button
              type="button"
              onClick={() => void criarFeed()}
              disabled={ocupado !== null}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <Link2 className="h-3.5 w-3.5" />
              {t.criarLigacao}
            </button>
          ) : (
            <>
              <div className="mt-3 flex gap-2">
                <input
                  readOnly
                  value={feedUrl}
                  aria-label={t.ligacaoPrivada}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 font-mono text-[11px] text-foreground"
                />
                <button
                  type="button"
                  className={botao}
                  onClick={() => {
                    void navigator.clipboard?.writeText(feedUrl).then(() => {
                      setCopiado(true);
                      setTimeout(() => setCopiado(false), 2000);
                    });
                  }}
                >
                  <Copy className="h-3 w-3" />
                  {copiado ? t.copiado : t.copiar}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <a href={google} target="_blank" rel="noreferrer" className={botao}>
                  {t.abrirGoogle}
                </a>
                <a href={webcal} className={botao}>
                  {t.abrirApple}
                </a>
              </div>
              <label className="mt-3 flex items-start gap-2 text-[11px] text-foreground">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={feed.iniciais}
                  onChange={(e) => void mudarIniciais(e.target.checked)}
                />
                <span>
                  {t.iniciais}
                  <span className="block text-muted-foreground">{t.iniciaisAjuda}</span>
                </span>
              </label>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  className={botao}
                  onClick={() => void novaLigacao()}
                  disabled={ocupado !== null}
                >
                  <RefreshCw className="h-3 w-3" />
                  {t.novaLigacao}
                </button>
                <button type="button" className={botao} onClick={() => void desligarFeed()}>
                  <Trash2 className="h-3 w-3" />
                  {t.desligar}
                </button>
              </div>
            </>
          )}
          <p className="mt-3 text-[11px] text-muted-foreground">{t.privacidadeSaida}</p>
        </div>
      </div>

      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`mt-3 text-xs ${msg.ok ? "text-state-ok" : "text-state-alert"}`}
        >
          {msg.texto}
        </p>
      )}
    </section>
  );
}
