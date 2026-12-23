import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  Lock,
  RotateCcw,
  UserRound,
  UserX,
  Video,
} from "lucide-react";
import { MarcarConsultaModal } from "@/components/portal/MarcarConsultaModal";
import { supabase } from "@/integrations/supabase/client";
import { PortalShell, MobileNavTabs } from "@/components/portal/PortalShell";
import { Editor, ListaRegistos } from "@/components/ficha/FichaUtente";
import { ResumoConsulta } from "@/components/ficha/ResumoConsulta";
import { BarraUtente } from "@/components/ficha/BarraUtente";
import { ContextoConsulta } from "@/components/ficha/ContextoConsulta";
import { PlanoUtente } from "@/components/ficha/PlanoUtente";
import { limparPassos, type PassoProposto } from "@/lib/plano-ia.functions";
import { useIdioma, useT } from "@/lib/i18n";
import { e_clinico, useAlinharEspaco, useSessao } from "@/lib/sessao";
import { euros } from "@/lib/faturacao";
import {
  dataHora,
  membrosDoEspaco,
  rotuloMembro,
  type ConsultaDb,
  type DiarioDb,
  type MembroDb,
  type UtenteDb,
} from "@/lib/dados";
import { useVideoAutomatico } from "@/lib/video";
import { garantirVideoConsulta } from "@/lib/video.functions";

export const Route = createFileRoute("/consulta/$eventoId")({
  head: () => ({ meta: [{ title: "Consulta — Vivara Health" }] }),
  validateSearch: (s: Record<string, unknown>): { rascunho?: string } =>
    typeof s.rascunho === "string" && /^[0-9a-f-]{36}$/i.test(s.rascunho)
      ? { rascunho: s.rascunho }
      : {},
  component: ConsultaPage,
});

function ConsultaPage() {
  const { eventoId } = Route.useParams();
  const { rascunho: rascunhoParam } = Route.useSearch();
  const [rascunho, setRascunho] = useState<{
    id: string;
    conteudo: { s: string; o: string; a: string; p: string };
  } | null>(null);
  const [rascunhoPlano, setRascunhoPlano] = useState<{
    id: string;
    passos: PassoProposto[];
  } | null>(null);
  // Vindo de «Validações»: carrega o rascunho por aprovar no diário da consulta.
  useEffect(() => {
    if (!rascunhoParam) return;
    void supabase
      .from("rascunhos_ia")
      .select("id, tipo, conteudo, estado")
      .eq("id", rascunhoParam)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.estado !== "pendente" || !data.conteudo) return;
        if (data.tipo === "plano")
          setRascunhoPlano({
            id: data.id,
            passos: limparPassos((data.conteudo as { passos?: unknown }).passos),
          });
        else
          setRascunho({
            id: data.id,
            conteudo: data.conteudo as { s: string; o: string; a: string; p: string },
          });
      });
  }, [rascunhoParam]);
  const t = useT();
  const tc = t.consultaDb;
  const tf = t.ficha;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [consulta, setConsulta] = useState<ConsultaDb | null | undefined>(undefined);
  const [utente, setUtente] = useState<UtenteDb | null>(null);
  useAlinharEspaco(consulta?.espaco_id);
  const [membros, setMembros] = useState<MembroDb[]>([]);
  const [seguidores, setSeguidores] = useState<string[]>([]);
  const [registos, setRegistos] = useState<DiarioDb[]>([]);
  const [partilhas, setPartilhas] = useState<Record<string, string[]>>({});
  const [proximaOpen, setProximaOpen] = useState(false);

  const carregar = useCallback(async () => {
    const { data: c } = await supabase
      .from("consultas")
      .select("*")
      .eq("id", eventoId)
      .maybeSingle();
    setConsulta(c ?? null);
    if (!c) return;
    const [u, ms, ss, ds] = await Promise.all([
      supabase.from("utentes").select("*").eq("id", c.utente_id).maybeSingle(),
      membrosDoEspaco(c.espaco_id),
      supabase.from("seguimentos").select("membro_id").eq("utente_id", c.utente_id),
      supabase
        .from("diarios")
        .select("*")
        .eq("consulta_id", c.id)
        .order("criado_em", { ascending: false }),
    ]);
    setUtente(u.data ?? null);
    setMembros(ms);
    setSeguidores((ss.data ?? []).map((s) => s.membro_id));
    setRegistos(ds.data ?? []);
    const ids = (ds.data ?? []).map((d) => d.id);
    const { data: ps } = ids.length
      ? await supabase.from("diario_partilhas").select("*").in("diario_id", ids)
      : { data: [] };
    setPartilhas(
      (ps ?? []).reduce<Record<string, string[]>>((acc, p) => {
        (acc[p.diario_id] ??= []).push(p.membro_id);
        return acc;
      }, {}),
    );
  }, [eventoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const rot = { medico: tf.medico, administrativo: tf.administrativo };
  const porId = useMemo(() => new Map(membros.map((m) => [m.id, m])), [membros]);
  const nomeDe = (id: string) => (porId.get(id) ? rotuloMembro(porId.get(id)!, rot) : "—");

  if (consulta === undefined) {
    return (
      <PortalShell>
        <div className="px-6 py-16 text-center text-xs text-muted-foreground">
          {t.conta.aProcessar}
        </div>
      </PortalShell>
    );
  }
  if (!consulta || !utente || !atual) {
    return (
      <PortalShell>
        <main className="px-6 py-16 text-center">
          <p className="text-sm text-foreground">{tc.naoEncontrada}</p>
          <Link to="/agenda" className="mt-3 inline-block text-sm text-muted-foreground underline">
            {tc.voltar}
          </Link>
        </main>
        <MobileNavTabs />
      </PortalShell>
    );
  }

  const sigo = e_clinico(atual) && seguidores.includes(atual.id);
  const elegiveis = membros.filter(
    (m) =>
      m.id !== atual.id &&
      m.estado === "ativo" &&
      (!!m.papel_admin ||
        ((m.funcao === "medico" || m.funcao === "profissional") && seguidores.includes(m.id))),
  );

  async function mudarEstado(estado: "realizada" | "falta" | "agendada") {
    await supabase.from("consultas").update({ estado }).eq("id", consulta!.id);
    void carregar();
  }

  const botao =
    "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent";

  return (
    <PortalShell>
      <main className="mx-auto max-w-[1100px] px-4 py-6 pb-24 sm:px-6 sm:py-8 lg:pb-10">
        <Link
          to="/agenda"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {tc.voltar}
        </Link>
        <header className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl text-foreground">
              {/* O nome leva à ficha do utente. */}
              {tc.titulo("").replace(/\s*—\s*$/, "")} —{" "}
              <Link
                to="/utentes/$utenteId"
                params={{ utenteId: utente.id }}
                className="underline decoration-foreground/20 underline-offset-4 hover:decoration-foreground"
              >
                {utente.nome}
              </Link>
            </h1>
            <BarraUtente utente={utente} clinico={sigo} />
            <p className="mt-2 text-sm text-muted-foreground">
              {dataHora(consulta.inicio, idioma)} · {tf.duracao(consulta.duracao_min)} ·{" "}
              {consulta.tipo === "video" ? tf.video : tf.presencial} ·{" "}
              {nomeDe(consulta.profissional_id)}
            </p>
            {consulta.valor !== null && (
              <p className="mt-1 text-xs text-muted-foreground">{euros(Number(consulta.valor))}</p>
            )}
            {consulta.motivo && <p className="mt-1 text-sm text-foreground">{consulta.motivo}</p>}
            {consulta.tipo === "video" && (
              <VideoConsulta
                consultaId={consulta.id}
                link={consulta.video_link}
                podeEditar={consulta.estado === "agendada"}
                onGuardado={carregar}
              />
            )}
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
              <span className="rounded-full bg-accent px-2 py-0.5 text-foreground">
                {tf.estado[consulta.estado]}
              </span>
              <Link
                to="/utentes/$utenteId"
                params={{ utenteId: utente.id }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 font-medium text-foreground hover:bg-accent"
              >
                <UserRound className="h-3.5 w-3.5" />
                {tc.abrirFicha}
              </Link>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {consulta.estado === "agendada" ? (
              <>
                <button type="button" onClick={() => mudarEstado("falta")} className={botao}>
                  <UserX className="h-3.5 w-3.5" />
                  {tc.marcarFalta}
                </button>
                <button
                  type="button"
                  onClick={() => mudarEstado("realizada")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3.5 py-2 text-xs font-medium text-background hover:opacity-90"
                >
                  <Check className="h-3.5 w-3.5" />
                  {tc.marcarRealizada}
                </button>
              </>
            ) : (
              <button type="button" onClick={() => mudarEstado("agendada")} className={botao}>
                <RotateCcw className="h-3.5 w-3.5" />
                {tc.reabrir}
              </button>
            )}
            {consulta.estado !== "cancelada" && (
              <button type="button" onClick={() => setProximaOpen(true)} className={botao}>
                <CalendarPlus className="h-3.5 w-3.5" />
                {t.acoesConsulta.proxima}
              </button>
            )}
          </div>
        </header>

        <div className={`mt-6 ${sigo ? "grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]" : ""}`}>
          <div className="min-w-0 space-y-4">
            {sigo && consulta.estado === "agendada" && <ResumoConsulta utenteId={utente.id} />}
            {sigo ? (
              <Editor
                tipo="diario"
                soap
                utente={utente}
                elegiveis={elegiveis}
                consultas={[consulta]}
                rot={rot}
                consultaFixaId={consulta.id}
                rascunhoInicial={rascunho}
                onGuardado={carregar}
              />
            ) : (
              <p className="flex items-start gap-2 rounded-xl border border-border bg-surface-raised px-4 py-3 text-xs text-muted-foreground">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {tc.soClinicos}
              </p>
            )}
            {registos.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] uppercase tracking-wider text-muted-foreground">
                  {tc.jaRegistado}
                </h2>
                <ListaRegistos
                  itens={registos}
                  partilhas={partilhas}
                  nomeDe={nomeDe}
                  vazio=""
                  idioma={idioma}
                  mostrarAutor
                  podeApagar={(r) => r.autor_id === atual.id}
                  tabela="diarios"
                  onApagado={carregar}
                />
              </section>
            )}
            {sigo && (
              <PlanoUtente
                utente={utente}
                consultaId={consulta.id}
                rascunhoInicial={rascunhoPlano}
              />
            )}
          </div>
          {sigo && (
            <ContextoConsulta
              utenteId={utente.id}
              consultaId={consulta.id}
              inicio={consulta.inicio}
            />
          )}
        </div>
      </main>
      <MobileNavTabs />
      <MarcarConsultaModal
        open={proximaOpen}
        utenteFixo={{ id: utente.id, nome: utente.nome }}
        inicial={{ profissionalId: consulta.profissional_id }}
        onClose={() => setProximaOpen(false)}
        onMarcada={() => setProximaOpen(false)}
      />
    </PortalShell>
  );
}

// Videoconsulta: botão para entrar na sala e, antes da consulta, alterar o link.
function VideoConsulta({
  consultaId,
  link,
  podeEditar,
  onGuardado,
}: {
  consultaId: string;
  link: string | null;
  podeEditar: boolean;
  onGuardado: () => void;
}) {
  const tv = useT().video;
  const [aEditar, setAEditar] = useState(false);
  const [valor, setValor] = useState(link ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const auto = useVideoAutomatico();
  const [aCriar, setACriar] = useState(false);

  // Sala automática: se ainda não tem (por exemplo, marcada antes ou pela app), cria-se já.
  async function criarSala() {
    setACriar(true);
    setErro(null);
    const r = await garantirVideoConsulta({ data: { consultaId } }).catch(() => null);
    setACriar(false);
    if (r?.estado === "ok") onGuardado();
    else setErro(tv.erroCriar);
  }
  useEffect(() => {
    if (auto && !link && podeEditar) void criarSala();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, link, podeEditar]);

  async function guardar() {
    const v = valor.trim();
    if (v && !/^https:\/\/\S{4,500}$/.test(v)) return setErro(tv.linkInvalido);
    const { error } = await supabase
      .from("consultas")
      .update({ video_link: v || null })
      .eq("id", consultaId);
    if (error) return setErro(tv.linkInvalido);
    setErro(null);
    setAEditar(false);
    onGuardado();
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {link && !aEditar && (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full bg-state-ok px-3.5 py-2 text-xs font-medium text-white hover:opacity-90"
        >
          <Video className="h-3.5 w-3.5" />
          {tv.entrar}
        </a>
      )}
      {!link && !aEditar && !auto && (
        <span className="text-xs text-muted-foreground">{tv.semLink}</span>
      )}
      {!link && auto && aCriar && (
        <span className="text-xs text-muted-foreground">{tv.aCriar}</span>
      )}
      {!link && auto && !aCriar && erro && (
        <>
          <span role="alert" className="text-xs text-state-alert">
            {erro}
          </span>
          <button
            type="button"
            onClick={() => void criarSala()}
            className="rounded-full border border-border px-2.5 py-1 text-[11px] text-foreground hover:bg-accent"
          >
            {tv.tentarDeNovo}
          </button>
        </>
      )}
      {podeEditar && !aEditar && auto === false && (
        <button
          type="button"
          onClick={() => setAEditar(true)}
          className="rounded-full border border-border px-2.5 py-1 text-[11px] text-foreground hover:bg-accent"
        >
          {tv.editar}
        </button>
      )}
      {aEditar && (
        <div className="flex w-full flex-wrap items-center gap-2">
          <input
            type="url"
            value={valor}
            onChange={(e) => {
              setValor(e.target.value);
              setErro(null);
            }}
            placeholder="https://meet.google.com/…"
            aria-label={tv.linkConsulta}
            aria-invalid={!!erro}
            className={`min-w-[260px] flex-1 rounded-xl border bg-background px-3 py-1.5 text-sm text-foreground ${erro ? "border-state-alert" : "border-border"}`}
            autoFocus
          />
          <button
            type="button"
            onClick={() => void guardar()}
            className="rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background"
          >
            OK
          </button>
          {erro && (
            <span role="alert" className="text-xs text-state-alert">
              {erro}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
