import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Video,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PortalShell, MobileNavTabs } from "@/components/portal/PortalShell";
import { MarcarConsultaModal } from "@/components/portal/MarcarConsultaModal";
import { ListaEspera, useListaEspera } from "@/components/agenda/ListaEspera";
import { ConfirmacaoBadge, CopiarLigacaoConfirmacao } from "@/components/agenda/Confirmacao";
import { Grelha, Legenda, type Coluna } from "@/components/agenda/Grelha";
import { ConsultaAcoes } from "@/components/agenda/ConsultaAcoes";
import { HorariosModal } from "@/components/agenda/HorariosModal";
import { PedidosMarcacao } from "@/components/marcacao/PedidosMarcacao";
import { definirUsarAgenda, usePrefsMedico } from "@/lib/medico-prefs";
import { useIdioma, useT } from "@/lib/i18n";
import { e_clinico, iniciais, useSessao } from "@/lib/sessao";
import { e_rececao } from "@/lib/faturacao";
import { membrosDoEspaco, rotuloMembro, soData, type ConsultaDb, type MembroDb } from "@/lib/dados";
import {
  hhmm,
  inicioDoDia,
  isoDia,
  maisDias,
  minutosDoDia,
  segundaDaSemana,
  type AusenciaDb,
  type HorarioDb,
} from "@/lib/agenda";

export const Route = createFileRoute("/agenda")({
  head: () => ({ meta: [{ title: "Agenda — Vivara Health" }] }),
  component: AgendaPage,
});

type Vista = "dia" | "semana" | "lista";
const CHAVE_VISTA = "vivara-agenda-vista";

function vistaInicial(): Vista {
  try {
    const v = localStorage.getItem(CHAVE_VISTA);
    if (v === "dia" || v === "semana" || v === "lista") return v;
  } catch {
    /* sem armazenamento */
  }
  return typeof window !== "undefined" && window.innerWidth < 640 ? "lista" : "dia";
}

function AgendaPage() {
  const t = useT();
  const ta = t.agendaDb;
  const tg = t.grelha;
  const idioma = useIdioma();
  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const { usarAgenda } = usePrefsMedico();
  const { atual } = useSessao();
  const clinico = e_clinico(atual);
  const rececao = e_rececao(atual);
  const clinica = atual?.espaco.tipo === "clinica";

  const [vista, setVistaEstado] = useState<Vista>("dia");
  useEffect(() => setVistaEstado(vistaInicial()), []);
  const setVista = (v: Vista) => {
    setVistaEstado(v);
    try {
      localStorage.setItem(CHAVE_VISTA, v);
    } catch {
      /* sem armazenamento */
    }
  };
  const [dia, setDia] = useState(() => inicioDoDia(new Date()));
  const [soMinhas, setSoMinhas] = useState(clinico && !rececao);
  const [profSemana, setProfSemana] = useState("");
  const [membros, setMembros] = useState<MembroDb[]>([]);
  const [consultas, setConsultas] = useState<ConsultaDb[] | null>(null);
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());
  const [horarios, setHorarios] = useState<HorarioDb[]>([]);
  const [ausencias, setAusencias] = useState<AusenciaDb[]>([]);
  const [marcar, setMarcar] = useState<{
    data?: string;
    hora?: string;
    profissionalId?: string;
  } | null>(null);
  const [aberta, setAberta] = useState<ConsultaDb | null>(null);
  const [horariosOpen, setHorariosOpen] = useState(false);
  const [quando, setQuando] = useState<"proximas" | "anteriores">("proximas");
  const espera = useListaEspera();

  useEffect(() => {
    if (atual) void membrosDoEspaco(atual.espaco_id).then(setMembros);
  }, [atual]);

  const profissionais = useMemo(
    () =>
      membros.filter(
        (m) => m.estado === "ativo" && (m.funcao === "medico" || m.funcao === "profissional"),
      ),
    [membros],
  );
  useEffect(() => {
    if (!profSemana && profissionais.length)
      setProfSemana(clinico && atual ? atual.id : profissionais[0].id);
  }, [profissionais, profSemana, clinico, atual]);

  const rot = { medico: t.ficha.medico, administrativo: t.ficha.administrativo };
  const nomeDe = (id: string) => {
    const m = membros.find((x) => x.id === id);
    return m ? rotuloMembro(m, rot) : "";
  };

  // Intervalo carregado conforme a vista.
  const intervalo = useMemo(() => {
    if (vista === "dia") return { de: dia, ate: maisDias(dia, 1) };
    if (vista === "semana") {
      const s = segundaDaSemana(dia);
      return { de: s, ate: maisDias(s, 7) };
    }
    return null;
  }, [vista, dia]);

  const carregar = useCallback(async () => {
    if (!atual) return;
    let q = supabase.from("consultas").select("*").eq("espaco_id", atual.espaco_id);
    if (intervalo) {
      q = q
        .gte("inicio", intervalo.de.toISOString())
        .lt("inicio", intervalo.ate.toISOString())
        .order("inicio");
    } else {
      const hoje = inicioDoDia(new Date()).toISOString();
      q =
        quando === "proximas"
          ? q.gte("inicio", hoje).order("inicio")
          : q.lt("inicio", hoje).order("inicio", { ascending: false });
    }
    if (vista === "lista" && soMinhas) q = q.eq("profissional_id", atual.id);
    const [{ data }, h, a] = await Promise.all([
      q.limit(500),
      supabase.from("horarios").select("*").eq("espaco_id", atual.espaco_id),
      supabase
        .from("ausencias")
        .select("*")
        .eq("espaco_id", atual.espaco_id)
        .gte("ate", (intervalo?.de ?? new Date()).toISOString()),
    ]);
    const ids = [...new Set((data ?? []).map((c) => c.utente_id))];
    const { data: us } = ids.length
      ? await supabase.from("utentes").select("id, nome").in("id", ids)
      : { data: [] };
    setNomes(new Map((us ?? []).map((u) => [u.id, u.nome])));
    setConsultas(data ?? []);
    setHorarios(h.data ?? []);
    setAusencias(a.data ?? []);
  }, [atual, intervalo, quando, vista, soMinhas]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Atualiza sozinho (outra pessoa marcou, o utente chegou…).
  useEffect(() => {
    if (!atual) return;
    const canal = supabase
      .channel(`agenda-${atual.espaco_id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "consultas",
          filter: `espaco_id=eq.${atual.espaco_id}`,
        },
        () => void carregar(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(canal);
    };
  }, [atual, carregar]);

  const colunas: Coluna[] = useMemo(() => {
    if (vista === "dia") {
      const ps = soMinhas && atual ? profissionais.filter((p) => p.id === atual.id) : profissionais;
      return ps.map((p) => ({
        chave: p.id,
        titulo: p.nome_exibicao,
        sub: p.profissao ?? undefined,
        membroId: p.id,
        dia,
      }));
    }
    if (vista === "semana" && profSemana) {
      const s = segundaDaSemana(dia);
      return Array.from({ length: 7 }, (_, i) => {
        const d = maisDias(s, i);
        return {
          chave: isoDia(d),
          titulo: d.toLocaleDateString(local, { weekday: "short", day: "numeric" }),
          membroId: profSemana,
          dia: d,
        };
      });
    }
    return [];
  }, [vista, dia, profissionais, soMinhas, atual, profSemana, local]);

  if (!usarAgenda) {
    return (
      <PortalShell>
        <main className="mx-auto max-w-[640px] px-4 py-16 text-center">
          <p className="text-sm text-foreground">{t.agendaPref.desligada}</p>
          <button
            type="button"
            onClick={() => definirUsarAgenda(true)}
            className="mt-4 rounded-full bg-foreground px-4 py-2 text-xs font-medium text-background hover:opacity-90"
          >
            {t.agendaPref.ligar}
          </button>
        </main>
        <MobileNavTabs />
      </PortalShell>
    );
  }

  const segmento = "rounded-full px-3 py-1.5";
  const passo = vista === "semana" ? 7 : 1;
  const tituloPeriodo =
    vista === "dia"
      ? dia.toLocaleDateString(local, { weekday: "long", day: "numeric", month: "long" })
      : vista === "semana"
        ? `${segundaDaSemana(dia).toLocaleDateString(local, { day: "numeric", month: "short" })} – ${maisDias(segundaDaSemana(dia), 6).toLocaleDateString(local, { day: "numeric", month: "short" })}`
        : "";

  return (
    <PortalShell>
      <main className="mx-auto max-w-[1400px] px-4 py-6 pb-24 sm:px-6 sm:py-10 lg:pb-10">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {atual?.espaco.nome}
            </div>
            <h1 className="font-serif mt-2 text-3xl text-foreground sm:text-4xl">{ta.titulo}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(clinico || rececao) && (
              <button
                type="button"
                onClick={() => setHorariosOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                {tg.horarios}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMarcar({})}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              {t.marcar.titulo}
            </button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3 text-xs">
          <div
            role="group"
            aria-label={tg.vista}
            className="flex rounded-full border border-border bg-surface-raised p-0.5"
          >
            {(["dia", "semana", "lista"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={vista === v}
                onClick={() => setVista(v)}
                className={`${segmento} ${vista === v ? "bg-foreground text-background" : "text-muted-foreground"}`}
              >
                {tg.vistas[v]}
              </button>
            ))}
          </div>

          {vista !== "lista" && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={tg.anterior}
                onClick={() => setDia(maisDias(dia, -passo))}
                className="rounded-full p-1.5 hover:bg-accent"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setDia(inicioDoDia(new Date()))}
                className="rounded-full border border-border px-3 py-1.5 hover:bg-accent"
              >
                {tg.hoje}
              </button>
              <button
                type="button"
                aria-label={tg.seguinte}
                onClick={() => setDia(maisDias(dia, passo))}
                className="rounded-full p-1.5 hover:bg-accent"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <input
                type="date"
                aria-label={tg.irPara}
                value={isoDia(dia)}
                onChange={(e) => e.target.value && setDia(new Date(`${e.target.value}T00:00:00`))}
                className="rounded-full border border-border bg-background px-2 py-1"
              />
              <span className="ml-1 text-sm font-medium text-foreground">
                {tituloPeriodo.charAt(0).toUpperCase() + tituloPeriodo.slice(1)}
              </span>
            </div>
          )}

          {vista === "lista" && (
            <div
              role="group"
              className="flex rounded-full border border-border bg-surface-raised p-0.5"
            >
              {(["proximas", "anteriores"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={quando === v}
                  onClick={() => setQuando(v)}
                  className={`${segmento} ${quando === v ? "bg-foreground text-background" : "text-muted-foreground"}`}
                >
                  {ta[v]}
                </button>
              ))}
            </div>
          )}

          {vista === "semana" && profissionais.length > 1 && (
            <select
              aria-label={tg.profissional}
              value={profSemana}
              onChange={(e) => setProfSemana(e.target.value)}
              className="rounded-full border border-border bg-background px-3 py-1.5"
            >
              {profissionais.map((p) => (
                <option key={p.id} value={p.id}>
                  {nomeDe(p.id)}
                </option>
              ))}
            </select>
          )}

          {vista !== "semana" && clinica && clinico && (
            <div
              role="group"
              className="flex rounded-full border border-border bg-surface-raised p-0.5"
            >
              {([true, false] as const).map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={soMinhas === v}
                  onClick={() => setSoMinhas(v)}
                  className={`${segmento} ${soMinhas === v ? "bg-foreground text-background" : "text-muted-foreground"}`}
                >
                  {v ? ta.minhas : ta.todas}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mb-4">
          <PedidosMarcacao nomeDe={nomeDe} onMudou={() => void carregar()} />
        </div>

        {vista !== "lista" && (
          <>
            {consultas === null ? (
              <div className="h-96 animate-pulse rounded-2xl border border-border bg-surface-raised" />
            ) : colunas.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-12 text-center text-sm text-muted-foreground">
                {t.marcar.semProfissionais}
              </p>
            ) : (
              <Grelha
                colunas={colunas}
                consultas={consultas}
                horarios={horarios}
                ausencias={ausencias}
                nomeUtente={(id) => nomes.get(id) ?? "—"}
                onVaga={(membroId, q) =>
                  setMarcar({
                    data: isoDia(q),
                    hora: hhmm(minutosDoDia(q)),
                    profissionalId: membroId,
                  })
                }
                onConsulta={setAberta}
              />
            )}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <Legenda />
              <span className="text-[10.5px] text-muted-foreground">{tg.ajudaClique}</span>
            </div>
          </>
        )}

        {vista === "lista" && (
          <Lista
            consultas={consultas}
            quando={quando}
            nomes={nomes}
            nomeDe={nomeDe}
            mostrarProf={!soMinhas || !clinico}
            espera={espera.lista?.length ?? 0}
            onAbrir={setAberta}
          />
        )}

        <div className="mt-5">
          <ListaEspera
            lista={espera.lista}
            carregar={espera.carregar}
            membros={membros}
            nomeDe={nomeDe}
            onMarcada={() => void carregar()}
          />
        </div>
      </main>
      <MobileNavTabs />
      <MarcarConsultaModal
        open={marcar !== null}
        inicial={marcar ?? undefined}
        onClose={() => setMarcar(null)}
        onMarcada={() => {
          setMarcar(null);
          void carregar();
        }}
      />
      <ConsultaAcoes
        consulta={aberta}
        utenteNome={aberta ? (nomes.get(aberta.utente_id) ?? "—") : ""}
        profissionalNome={aberta ? nomeDe(aberta.profissional_id) : ""}
        onClose={() => setAberta(null)}
        onMudou={() => void carregar()}
      />
      <HorariosModal
        open={horariosOpen}
        onClose={() => setHorariosOpen(false)}
        membros={membros}
        onGuardado={() => void carregar()}
      />
    </PortalShell>
  );
}

function Lista({
  consultas,
  quando,
  nomes,
  nomeDe,
  mostrarProf,
  espera,
  onAbrir,
}: {
  consultas: ConsultaDb[] | null;
  quando: "proximas" | "anteriores";
  nomes: Map<string, string>;
  nomeDe: (id: string) => string;
  mostrarProf: boolean;
  espera: number;
  onAbrir: (c: ConsultaDb) => void;
}) {
  const t = useT();
  const ta = t.agendaDb;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const clinico = e_clinico(atual);
  const porDia = useMemo(() => {
    const m = new Map<string, ConsultaDb[]>();
    for (const c of consultas ?? []) {
      const k = isoDia(new Date(c.inicio));
      (m.get(k) ?? m.set(k, []).get(k)!).push(c);
    }
    return [...m.entries()];
  }, [consultas]);
  const hojeK = isoDia(new Date());

  if (consultas === null)
    return (
      <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
    );
  if (porDia.length === 0)
    return (
      <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-12 text-center text-sm text-muted-foreground">
        {quando === "proximas" ? ta.vazia : ta.vaziaAnteriores}
      </p>
    );
  return (
    <div className="space-y-4">
      {porDia.map(([dia, cs]) => (
        <section
          key={dia}
          className="overflow-hidden rounded-2xl border border-border bg-surface-raised"
        >
          <header className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
              {dia === hojeK ? `${ta.hoje} · ` : ""}
              {soData(cs[0].inicio, idioma)}
            </h2>
            <span className="text-[11px] text-muted-foreground">{ta.nConsultas(cs.length)}</span>
          </header>
          <ul className="divide-y divide-border">
            {cs.map((c) => {
              const nome = nomes.get(c.utente_id) ?? "—";
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
                  <span
                    className={`tabular w-12 text-sm text-foreground ${c.estado === "cancelada" ? "opacity-50" : ""}`}
                  >
                    {new Date(c.inicio).toLocaleTimeString(idioma === "pt" ? "pt-PT" : "en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-[11px] font-medium text-foreground">
                    {iniciais(nome)}
                  </span>
                  <div className={`min-w-0 flex-1 ${c.estado === "cancelada" ? "opacity-50" : ""}`}>
                    <button
                      type="button"
                      onClick={() => onAbrir(c)}
                      className="text-left text-sm text-foreground hover:underline"
                    >
                      {nome}
                    </button>
                    <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                      {c.tipo === "video" && <Video className="h-3 w-3" />}
                      <span>
                        {t.ficha.duracao(c.duracao_min)} ·{" "}
                        {c.tipo === "video" ? t.ficha.video : t.ficha.presencial}
                      </span>
                      {mostrarProf && <span>· {nomeDe(c.profissional_id)}</span>}
                      {c.motivo && <span>· {c.motivo}</span>}
                      {c.presenca && (
                        <span className="rounded-full bg-state-warn-soft px-1.5 text-foreground">
                          {c.presenca === "chegou" ? t.grelha.naSala : t.grelha.emConsulta}
                        </span>
                      )}
                      {c.estado !== "agendada" && c.confirmacao !== "nao_vem" && (
                        <span className="rounded-full bg-accent px-1.5 text-foreground">
                          {t.ficha.estado[c.estado]}
                        </span>
                      )}
                      <ConfirmacaoBadge c={c} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {c.estado === "cancelada" &&
                      quando === "proximas" &&
                      new Date(c.inicio).getTime() > Date.now() &&
                      espera > 0 && (
                        <a
                          href="#lista-espera"
                          className="rounded-full bg-state-ok-soft px-3 py-1.5 text-xs font-medium text-state-ok hover:opacity-90"
                        >
                          {ta.vagaLivre(espera)}
                        </a>
                      )}
                    <CopiarLigacaoConfirmacao c={c} />
                    {clinico && c.tipo === "video" && c.video_link && c.estado === "agendada" && (
                      <a
                        href={c.video_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-state-ok px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                      >
                        <Video className="h-3 w-3" />
                        {t.video.entrar}
                      </a>
                    )}
                    {c.estado !== "cancelada" && (
                      <button
                        type="button"
                        onClick={() => onAbrir(c)}
                        className="rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90"
                      >
                        {ta.gerir}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
