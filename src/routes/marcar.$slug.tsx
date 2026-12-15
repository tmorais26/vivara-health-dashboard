import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { euros } from "@/lib/faturacao";
import { atualizarCalendariosPublicos } from "@/lib/calendario-externo.functions";
import { useIdioma, useT } from "@/lib/i18n";
import { useErrosCampo } from "@/lib/validacao";
import { ComErro } from "@/components/portal/SimpleModal";

// Página pública de marcação online de um consultório/clínica. Sem sessão.
export const Route = createFileRoute("/marcar/$slug")({
  head: () => ({
    meta: [
      { title: "Marcar consulta — Vivara Health" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: MarcarPage,
});

type Pagina = {
  espaco: string;
  mensagem: string | null;
  auto: boolean;
  dias: number;
  servicos: { id: string; nome: string; duracao: number; preco: number }[];
  profissionais: { id: string; nome: string; profissao: string | null }[];
};

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const maisDias = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

const cartao = "rounded-2xl border border-border bg-surface-raised p-5";
const opcao = (ativa: boolean) =>
  `w-full rounded-xl border px-4 py-3 text-left text-sm transition-colors ${ativa ? "border-foreground bg-accent" : "border-border bg-background hover:bg-accent/50"}`;
const input =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:border-foreground/40";

function MarcarPage() {
  const { slug } = Route.useParams();
  const t = useT();
  const tm = t.marcarOnline;
  const ec = useErrosCampo();
  const idioma = useIdioma();
  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const [pagina, setPagina] = useState<Pagina | null | undefined>(undefined);
  const [servico, setServico] = useState("");
  const [prof, setProf] = useState("");
  const [inicioJanela, setInicioJanela] = useState(() => new Date());
  const [vagas, setVagas] = useState<string[] | null>(null);
  const [dia, setDia] = useState("");
  const [hora, setHora] = useState("");
  const [f, setF] = useState({ nome: "", telefone: "", email: "", nasc: "", nota: "", site: "" });
  const [consent, setConsent] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, setAEnviar] = useState(false);
  const [feito, setFeito] = useState<{ estado: string; token: string | null } | null>(null);
  // Calendários pessoais dos profissionais: atualizados antes de mostrar as vagas.
  const [calendariosProntos, setCalendariosProntos] = useState(false);

  useEffect(() => {
    void atualizarCalendariosPublicos({ data: { slug } })
      .catch(() => undefined)
      .finally(() => setCalendariosProntos(true));
  }, [slug]);

  useEffect(() => {
    void supabase.rpc("pagina_marcacao", { p_slug: slug }).then(({ data, error }) => {
      const p = error || !data ? null : (data as unknown as Pagina);
      setPagina(p);
      if (p?.servicos.length === 1) setServico(p.servicos[0].id);
      if (p?.profissionais.length === 1) setProf(p.profissionais[0].id);
    });
  }, [slug]);

  useEffect(() => {
    if (!servico || !prof || !calendariosProntos) return;
    setVagas(null);
    setHora("");
    void supabase
      .rpc("vagas_online", {
        p_slug: slug,
        p_servico: servico,
        p_profissional: prof,
        p_de: iso(inicioJanela),
        p_ate: iso(maisDias(inicioJanela, 13)),
      })
      .then(({ data }) => {
        const v = ((data as unknown as string[]) ?? []).map(String);
        setVagas(v);
        const primeiro = v[0] ? iso(new Date(v[0])) : "";
        setDia((d) => (v.some((x) => iso(new Date(x)) === d) ? d : primeiro));
      });
  }, [slug, servico, prof, inicioJanela, calendariosProntos]);

  const porDia = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const v of vagas ?? []) {
      const k = iso(new Date(v));
      (m.get(k) ?? m.set(k, []).get(k)!).push(v);
    }
    return m;
  }, [vagas]);

  const s = pagina?.servicos.find((x) => x.id === servico);
  const p = pagina?.profissionais.find((x) => x.id === prof);
  const hhmm = (v: string) =>
    new Date(v).toLocaleTimeString(local, { hour: "2-digit", minute: "2-digit" });
  const quando = hora
    ? new Date(hora).toLocaleString(local, {
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  async function enviar() {
    setErro(null);
    if (f.site) return; // armadilha para robôs
    if (
      ec.mostrar({
        nome: f.nome.trim().length < 2 ? t.validacao.obrigatorio : undefined,
        telefone: /^[0-9 +()-]{9,20}$/.test(f.telefone.trim())
          ? undefined
          : t.validacao.telefoneInvalido,
        email: f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim()) ? tm.erroEmail : undefined,
        consent: consent ? undefined : tm.erroConsent,
      })
    )
      return;
    setAEnviar(true);
    const { data, error } = await supabase.rpc("marcar_online", {
      p_slug: slug,
      p_servico: servico,
      p_profissional: prof,
      p_inicio: hora,
      p_nome: f.nome.trim(),
      p_email: f.email.trim() || null,
      p_telefone: f.telefone.trim(),
      p_data_nascimento: f.nasc || null,
      p_nota: f.nota.trim() || null,
      p_consentimento: true,
    });
    setAEnviar(false);
    if (error) {
      if (/vaga/i.test(error.message)) {
        setHora("");
        setInicioJanela((d) => new Date(d));
        return setErro(tm.erroVaga);
      }
      return setErro(/demasiados/i.test(error.message) ? tm.erroLimite : tm.erro);
    }
    const r = data as unknown as { estado: string; token: string | null };
    setFeito(r);
  }

  if (pagina === undefined)
    return (
      <Moldura>
        <div className="h-40 animate-pulse rounded-2xl bg-accent" />
      </Moldura>
    );
  if (pagina === null)
    return (
      <Moldura>
        <p className="text-sm text-foreground">{tm.indisponivel}</p>
      </Moldura>
    );

  if (feito)
    return (
      <Moldura titulo={pagina.espaco}>
        <div className={cartao}>
          <CalendarCheck className="h-6 w-6 text-state-ok" />
          <h2 className="font-serif mt-3 text-2xl text-foreground">
            {feito.estado === "marcada" ? tm.marcadaTitulo : tm.pedidoTitulo}
          </h2>
          <p className="mt-2 text-sm text-foreground">
            {s?.nome} · {p?.nome}
            <br />
            <span className="first-letter:uppercase">{quando}</span>
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            {feito.estado === "marcada" ? tm.marcadaTexto : tm.pedidoTexto}
          </p>
          {feito.token && (
            <Link
              to="/confirmar/$token"
              params={{ token: feito.token }}
              search={{ r: undefined }}
              className="mt-4 inline-block text-sm underline"
            >
              {tm.gerir}
            </Link>
          )}
        </div>
      </Moldura>
    );

  const dias = Array.from({ length: 14 }, (_, i) => maisDias(inicioJanela, i));
  const podeRecuar = iso(inicioJanela) > iso(new Date());

  return (
    <Moldura titulo={pagina.espaco} sub={pagina.mensagem ?? tm.sub}>
      {pagina.servicos.length === 0 || pagina.profissionais.length === 0 ? (
        <p className={`${cartao} text-sm text-muted-foreground`}>{tm.semOferta}</p>
      ) : (
        <div className="space-y-4">
          <section className={cartao}>
            <h2 className="text-[11px] uppercase tracking-wider text-muted-foreground">
              1 · {tm.servico}
            </h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {pagina.servicos.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className={opcao(servico === x.id)}
                  onClick={() => setServico(x.id)}
                >
                  <div className="font-medium text-foreground">{x.nome}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {x.duracao} min · {euros(Number(x.preco))}
                  </div>
                </button>
              ))}
            </div>
            {pagina.profissionais.length > 1 && (
              <>
                <h2 className="mt-5 text-[11px] uppercase tracking-wider text-muted-foreground">
                  2 · {tm.profissional}
                </h2>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {pagina.profissionais.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      className={opcao(prof === x.id)}
                      onClick={() => setProf(x.id)}
                    >
                      <div className="font-medium text-foreground">{x.nome}</div>
                      {x.profissao && (
                        <div className="text-xs text-muted-foreground">{x.profissao}</div>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>

          {servico && prof && (
            <section className={cartao}>
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  {pagina.profissionais.length > 1 ? 3 : 2} · {tm.diaHora}
                </h2>
                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label={tm.anteriores}
                    disabled={!podeRecuar}
                    onClick={() => setInicioJanela(maisDias(inicioJanela, -14))}
                    className="rounded-full p-1.5 hover:bg-accent disabled:opacity-30"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={tm.seguintes}
                    disabled={
                      iso(maisDias(inicioJanela, 14)) > iso(maisDias(new Date(), pagina.dias))
                    }
                    onClick={() => setInicioJanela(maisDias(inicioJanela, 14))}
                    className="rounded-full p-1.5 hover:bg-accent disabled:opacity-30"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {vagas === null ? (
                <div className="mt-3 h-20 animate-pulse rounded-xl bg-accent" />
              ) : vagas.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">{tm.semVagas}</p>
              ) : (
                <>
                  <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
                    {dias.map((d) => {
                      const k = iso(d);
                      const n = porDia.get(k)?.length ?? 0;
                      return (
                        <button
                          key={k}
                          type="button"
                          disabled={n === 0}
                          onClick={() => {
                            setDia(k);
                            setHora("");
                          }}
                          className={`flex min-w-[3.6rem] flex-col items-center rounded-xl border px-2 py-2 text-xs ${dia === k ? "border-foreground bg-accent" : "border-border"} disabled:opacity-30`}
                        >
                          <span className="text-muted-foreground">
                            {d.toLocaleDateString(local, { weekday: "short" })}
                          </span>
                          <span className="text-base font-medium text-foreground">
                            {d.getDate()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(porDia.get(dia) ?? []).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setHora(v)}
                        className={`tabular rounded-full border px-3 py-1.5 text-sm ${hora === v ? "border-foreground bg-foreground text-background" : "border-border hover:bg-accent"}`}
                      >
                        {hhmm(v)}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {hora && (
            <section className={cartao}>
              <h2 className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {pagina.profissionais.length > 1 ? 4 : 3} · {tm.dados}
              </h2>
              <p className="mt-2 text-sm text-foreground">
                {s?.nome} · {p?.nome} · <span className="first-letter:uppercase">{quando}</span>
              </p>
              <form
                noValidate
                className="mt-4 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void enviar();
                }}
              >
                <ComErro error={ec.erros.nome} onEditar={() => ec.limpar("nome")}>
                  <input
                    className={input}
                    placeholder={`${tm.nome} *`}
                    aria-label={tm.nome}
                    autoComplete="name"
                    value={f.nome}
                    onChange={(e) => setF({ ...f, nome: e.target.value })}
                  />
                </ComErro>
                <div className="grid gap-3 sm:grid-cols-2">
                  <ComErro error={ec.erros.telefone} onEditar={() => ec.limpar("telefone")}>
                    <input
                      className={input}
                      type="tel"
                      placeholder={`${tm.telefone} *`}
                      aria-label={tm.telefone}
                      autoComplete="tel"
                      value={f.telefone}
                      onChange={(e) => setF({ ...f, telefone: e.target.value })}
                    />
                  </ComErro>
                  <ComErro error={ec.erros.email} onEditar={() => ec.limpar("email")}>
                    <input
                      className={input}
                      type="email"
                      placeholder={tm.email}
                      aria-label={tm.email}
                      autoComplete="email"
                      value={f.email}
                      onChange={(e) => setF({ ...f, email: e.target.value })}
                    />
                  </ComErro>
                </div>
                <label className="block text-xs text-muted-foreground">
                  {tm.nascimento}
                  <input
                    className={`${input} mt-1`}
                    type="date"
                    max={iso(new Date())}
                    value={f.nasc}
                    onChange={(e) => setF({ ...f, nasc: e.target.value })}
                  />
                </label>
                <textarea
                  className={`${input} min-h-[72px]`}
                  maxLength={500}
                  placeholder={tm.nota}
                  value={f.nota}
                  onChange={(e) => setF({ ...f, nota: e.target.value })}
                />
                {/* Armadilha para robôs: invisível para pessoas. */}
                <input
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="hidden"
                  value={f.site}
                  onChange={(e) => setF({ ...f, site: e.target.value })}
                />
                <ComErro error={ec.erros.consent} onEditar={() => ec.limpar("consent")}>
                  <label className="flex items-start gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 shrink-0 accent-foreground"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                    />
                    <span>{tm.consentimento(pagina.espaco)}</span>
                  </label>
                </ComErro>
                {erro && (
                  <p role="alert" className="text-sm text-state-alert">
                    {erro}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={aEnviar}
                  className="w-full rounded-full bg-primary px-4 py-3 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {pagina.auto ? tm.marcar : tm.pedir}
                </button>
                <p className="text-center text-[11px] text-muted-foreground">
                  {pagina.auto ? tm.notaAuto : tm.notaPedido}
                </p>
              </form>
            </section>
          )}
        </div>
      )}
    </Moldura>
  );
}

function Moldura({
  titulo,
  sub,
  children,
}: {
  titulo?: string;
  sub?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto w-full max-w-xl">
        <div className="mb-6 flex items-center gap-2 text-sm text-muted-foreground">
          <span className="inline-block h-2 w-2 rounded-full bg-state-ok" />
          <span className="font-serif">Vivara Health</span>
        </div>
        {titulo && <h1 className="font-serif text-3xl text-foreground">{titulo}</h1>}
        {sub && <p className="mt-1 mb-5 text-sm text-muted-foreground">{sub}</p>}
        {!sub && titulo && <div className="mb-5" />}
        {children}
      </div>
    </main>
  );
}
