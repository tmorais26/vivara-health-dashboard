import { createFileRoute, Link } from "@tanstack/react-router";
import { MarcacaoOnlineCard } from "@/components/marcacao/MarcacaoOnlineCard";
import { PagamentosOnlineCard } from "@/components/pagamentos/PagamentosOnlineCard";
import { ProgramaFaturacaoCard } from "@/components/faturacao/ProgramaFaturacaoCard";
import { DoisFatoresCard } from "@/components/conta/DoisFatores";
import { IdentidadeProfissionalCard } from "@/components/conta/IdentidadeProfissional";
import { CalendarioExternoCard } from "@/components/conta/CalendarioExterno";
import { EntidadesCard } from "@/components/seguros/EntidadesCard";
import {
  BellRing,
  Languages,
  Mail,
  Calendar,
  Database,
  Download,
  Upload,
  UserRound,
  KeyRound,
  LogOut,
  Gift,
  ChevronRight,
  AlarmClock,
  Video,
  Sparkles,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { ThemeToggle } from "@/components/ThemeToggle";
import { e_admin, e_clinico, useSessao, useSessaoOpcional } from "@/lib/sessao";
import { CabecalhoPagina } from "@/components/portal/CabecalhoPagina";
import { definirUsarAgenda, usePrefsMedico } from "@/lib/medico-prefs";
import { exportarEspaco } from "@/lib/exportacao";
import { ImportarUtentesModal } from "@/components/portal/ImportarUtentesModal";
import { useEffect, useState } from "react";
import { definirMarketing, estadoConsentimento } from "@/lib/consent.functions";
import { formatarData } from "@/data/mock-utente";
import { PortalShell, MobileNavTabs } from "@/components/portal/PortalShell";
import { setIdioma, useIdioma, useT, type Idioma } from "@/lib/i18n";
import { useVideoAutomatico } from "@/lib/video";

export const Route = createFileRoute("/definicoes")({
  head: () => ({
    meta: [
      { title: "Definições — Vivara Health" },
      { name: "description", content: "Definições da conta da médica no portal Vivara Health." },
    ],
  }),
  component: DefinicoesPage,
});

const GRUPOS = ["conta", "agenda", "faturacao", "avisos", "dados"] as const;

function Grupo({
  id,
  titulo,
  children,
}: {
  id: string;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section id={`def-${id}`} className="scroll-mt-6">
      <h2 className="mb-3 text-sm font-medium text-muted-foreground">{titulo}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function DefinicoesPage() {
  const t = useT();
  const td = t.definicoes;
  const sessao = useSessaoOpcional();
  return (
    <PortalShell>
      <main className="mx-auto max-w-[1100px] px-4 py-6 pb-24 sm:px-6 sm:py-10 lg:pb-10">
        <CabecalhoPagina contexto={sessao?.atual?.espaco.nome} titulo={t.definicoes.titulo} />

        <div className="lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-8">
          {/* Índice: salta para cada grupo (no telemóvel fica em linha, no topo). */}
          <nav
            aria-label={td.indice}
            className="mb-5 flex gap-1.5 overflow-x-auto lg:sticky lg:top-6 lg:mb-0 lg:flex-col lg:self-start"
          >
            {GRUPOS.map((g) => (
              <a
                key={g}
                href={`#def-${g}`}
                className="whitespace-nowrap rounded-full border border-border px-3 py-1.5 text-xs text-foreground hover:bg-accent lg:rounded-lg lg:border-0 lg:px-3 lg:py-2 lg:text-sm"
              >
                {td.grupos[g]}
              </a>
            ))}
          </nav>

          <div className="max-w-[860px] space-y-8">
            <Grupo id="conta" titulo={td.grupos.conta}>
              <PerfilCard />
              <ContaCard />
              <DoisFatoresCard />
              <IdentidadeProfissionalCard />
            </Grupo>
            <Grupo id="agenda" titulo={td.grupos.agenda}>
              <AgendaCard />
              <CalendarioExternoCard />
              <MarcacaoOnlineCard />
              <LembretesCard />
              <VideoCard />
            </Grupo>
            <Grupo id="faturacao" titulo={td.grupos.faturacao}>
              <PagamentosOnlineCard />
              <ProgramaFaturacaoCard />
              <EntidadesCard />
            </Grupo>
            <Grupo id="avisos" titulo={td.grupos.avisos}>
              <NotificacoesGlobais />
              <IaCard />
            </Grupo>
            <Grupo id="dados" titulo={td.grupos.dados}>
              <DadosCard />
              <IdiomaCard />
              <MarketingCard />
              <RecomendarCard />
            </Grupo>
          </div>
        </div>
      </main>
      <MobileNavTabs />
    </PortalShell>
  );
}

function PerfilCard() {
  const t = useT();
  const tp = t.perfil;
  const sessao = useSessao();
  const p = sessao.perfil;
  const [nome, setNome] = useState(p?.nome ?? sessao.atual?.nome_exibicao ?? "");
  const [especialidade, setEspecialidade] = useState(p?.especialidade ?? "");
  const [cedula, setCedula] = useState(p?.cedula_profissional ?? "");
  const [clinica, setClinica] = useState(p?.clinica ?? "");
  const [estado, setEstado] = useState<"" | "aGuardar" | "guardado" | "erro">("");
  const [erroNome, setErroNome] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) {
      setErroNome(true);
      return;
    }
    setErroNome(false);
    setEstado("aGuardar");
    const { error } = await supabase.rpc("guardar_perfil", {
      p_nome: nome,
      p_especialidade: especialidade,
      p_cedula: cedula,
      p_clinica: clinica,
    });
    if (error) return setEstado("erro");
    await sessao.recarregar();
    setEstado("guardado");
  }

  const campo =
    "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring";
  return (
    <Card icon={<UserRound className="h-4 w-4" />} title={tp.titulo} sub={sessao.user.email ?? ""}>
      <form onSubmit={guardar} noValidate className="grid gap-3 px-5 py-4 sm:grid-cols-2">
        <label className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {t.conta.nome}
          <input
            className={campo}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            aria-invalid={erroNome}
            aria-describedby={erroNome ? "perfil-nome-erro" : undefined}
          />
          {erroNome && (
            <span
              id="perfil-nome-erro"
              role="alert"
              className="mt-1 block normal-case tracking-normal text-state-alert"
            >
              {t.conta.erroObrigatorio}
            </span>
          )}
        </label>
        <label className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {t.conta.especialidade}
          <input
            className={campo}
            value={especialidade}
            onChange={(e) => setEspecialidade(e.target.value)}
          />
        </label>
        <label className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {t.conta.cedula}
          <input className={campo} value={cedula} onChange={(e) => setCedula(e.target.value)} />
          <span className="mt-1 block normal-case tracking-normal">
            {p?.cedula_validada ? tp.cedulaValidada : tp.cedulaPorValidar}
          </span>
        </label>
        <label className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {tp.clinicaHabitual}
          <input className={campo} value={clinica} onChange={(e) => setClinica(e.target.value)} />
        </label>
        <div className="flex items-center justify-end gap-3 sm:col-span-2">
          {estado === "guardado" && (
            <span role="status" className="text-xs text-state-ok">
              {tp.guardado}
            </span>
          )}
          {estado === "erro" && (
            <span role="alert" className="text-xs text-state-alert">
              {t.conta.erroGenerico}
            </span>
          )}
          <button
            type="submit"
            disabled={estado === "aGuardar"}
            className="rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-background disabled:opacity-50"
          >
            {estado === "aGuardar" ? t.conta.aProcessar : tp.guardar}
          </button>
        </div>
      </form>
    </Card>
  );
}

function ContaCard() {
  const t = useT();
  const navigate = useNavigate();
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  async function mudar(e: React.FormEvent) {
    e.preventDefault();
    if (p1.length < 6) return setMsg({ tipo: "erro", texto: t.conta.erroPalavraPasse });
    if (p1 !== p2) return setMsg({ tipo: "erro", texto: t.conta.novaDiferentes });
    setAGuardar(true);
    const { error } = await supabase.auth.updateUser({ password: p1 });
    setAGuardar(false);
    if (error)
      return setMsg({
        tipo: "erro",
        texto:
          error.code === "weak_password" || error.code === "same_password"
            ? t.conta.erroPalavraPasseFraca
            : t.conta.erroGenerico,
      });
    setP1("");
    setP2("");
    setMsg({ tipo: "ok", texto: t.conta.novaGuardada });
  }

  async function sair() {
    await supabase.auth.signOut();
    navigate({ to: "/auth", search: { saiu: 1 } });
  }

  const campo =
    "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring";
  return (
    <Card icon={<KeyRound className="h-4 w-4" />} title={t.perfil.contaTitulo}>
      <form
        onSubmit={mudar}
        noValidate
        className="grid gap-3 px-5 py-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      >
        <label className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {t.conta.novaTitulo}
          <input
            type="password"
            autoComplete="new-password"
            className={campo}
            value={p1}
            onChange={(e) => setP1(e.target.value)}
          />
        </label>
        <label className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {t.conta.novaConfirmar}
          <input
            type="password"
            autoComplete="new-password"
            className={campo}
            value={p2}
            onChange={(e) => setP2(e.target.value)}
          />
        </label>
        <button
          type="submit"
          disabled={aGuardar || !p1}
          className="rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50"
        >
          {aGuardar ? t.conta.aProcessar : t.perfil.mudarPalavraPasse}
        </button>
        {msg && (
          <p
            role={msg.tipo === "erro" ? "alert" : "status"}
            className={`text-xs sm:col-span-3 ${msg.tipo === "erro" ? "text-state-alert" : "text-state-ok"}`}
          >
            {msg.texto}
          </p>
        )}
      </form>
      <div className="flex items-center justify-between gap-4 px-5 py-3">
        <span className="text-sm text-foreground">{t.perfil.tema}</span>
        <ThemeToggle />
      </div>
      <div className="px-5 py-3">
        <button
          type="button"
          onClick={sair}
          className="inline-flex items-center gap-2 text-sm text-state-alert hover:underline"
        >
          <LogOut className="h-4 w-4" />
          {t.nav.sair}
        </button>
      </div>
    </Card>
  );
}

function RecomendarCard() {
  const t = useT().recomendar;
  return (
    <Link
      to="/definicoes/recomendar"
      className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-raised px-5 py-4 hover:bg-accent"
    >
      <span className="flex items-center gap-2">
        <Gift className="h-4 w-4 text-foreground" />
        <span>
          <span className="block text-sm font-medium text-foreground">{t.titulo}</span>
          <span className="block text-[11px] text-muted-foreground">{t.sub}</span>
        </span>
      </span>
      <ChevronRight className="h-4 w-4 text-muted-foreground" />
    </Link>
  );
}

// Link pessoal da sala de videoconsulta (por espaço de trabalho).
function VideoCard() {
  const tv = useT().video;
  const guardarTxt = useT().faturacao.guardar;
  const sessao = useSessao();
  const atual = sessao.atual;
  const [link, setLink] = useState(atual?.video_link_padrao ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const auto = useVideoAutomatico();

  useEffect(() => setLink(atual?.video_link_padrao ?? ""), [atual?.video_link_padrao]);
  if (!atual || !e_clinico(atual)) return null;

  async function guardar() {
    if (!atual) return;
    const v = link.trim();
    if (v && !/^https:\/\/\S{4,500}$/.test(v)) return setMsg({ ok: false, texto: tv.linkInvalido });
    const { error } = await supabase.rpc("definir_video_padrao", {
      p_espaco: atual.espaco_id,
      p_link: v || null,
    });
    if (error) return setMsg({ ok: false, texto: tv.linkInvalido });
    setMsg({ ok: true, texto: tv.guardado });
    await sessao.recarregar();
  }

  if (auto)
    return (
      <Card icon={<Video className="h-4 w-4" />} title={tv.titulo} sub={tv.sub}>
        <p className="px-5 py-4 text-sm text-foreground">{tv.automaticaDef}</p>
      </Card>
    );

  return (
    <Card icon={<Video className="h-4 w-4" />} title={tv.titulo} sub={tv.sub}>
      <div className="px-5 py-4">
        <label htmlFor="video-padrao" className="text-sm text-foreground">
          {tv.linkPadrao}
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            id="video-padrao"
            type="url"
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              setMsg(null);
            }}
            placeholder="https://meet.google.com/abc-defg-hij"
            aria-invalid={msg ? !msg.ok : undefined}
            className={`min-w-[240px] flex-1 rounded-xl border bg-background px-3 py-2 text-sm text-foreground ${msg && !msg.ok ? "border-state-alert" : "border-border"}`}
          />
          <button
            type="button"
            onClick={() => void guardar()}
            className="rounded-full bg-foreground px-4 py-2 text-xs font-medium text-background hover:opacity-90"
          >
            {guardarTxt}
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-muted-foreground">{tv.linkPadraoAjuda}</p>
        {msg && (
          <p
            role={msg.ok ? "status" : "alert"}
            className={`mt-1 text-xs ${msg.ok ? "text-state-ok" : "text-state-alert"}`}
          >
            {msg.texto}
          </p>
        )}
      </div>
    </Card>
  );
}

// Lembretes de consulta por email: decisão da administração do espaço.
function LembretesCard() {
  const t = useT().lembretes;
  const sessao = useSessao();
  const atual = sessao.atual;
  const admin = e_admin(atual);
  const [ativo, setAtivo] = useState(!!atual?.espaco.lembretes_email);
  const [erro, setErro] = useState<string | null>(null);
  const tc = useT().conta;

  useEffect(() => setAtivo(!!atual?.espaco.lembretes_email), [atual?.espaco.lembretes_email]);

  async function mudar(v: boolean) {
    if (!atual || !admin) return;
    setAtivo(v);
    setErro(null);
    const { error } = await supabase
      .from("espacos")
      .update({ lembretes_email: v })
      .eq("id", atual.espaco_id);
    if (error) {
      setAtivo(!v);
      setErro(tc.erroGenerico);
      return;
    }
    await sessao.recarregar();
  }

  return (
    <Card icon={<AlarmClock className="h-4 w-4" />} title={t.titulo} sub={t.sub}>
      <div className="flex items-center justify-between gap-4 px-5 py-4">
        <div>
          <p id="pref-lembretes" className="text-sm text-foreground">
            {t.ativo}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {admin ? t.explicacao : t.soAdmin}
          </p>
          {erro && (
            <p role="alert" className="mt-1 text-xs text-state-alert">
              {erro}
            </p>
          )}
        </div>
        {admin ? (
          <Toggle checked={ativo} onChange={(v) => void mudar(v)} labelledBy="pref-lembretes" />
        ) : (
          <span className="text-xs text-muted-foreground">{ativo ? "✓" : "—"}</span>
        )}
      </div>
    </Card>
  );
}

function IaCard() {
  const t = useT().resumoIa;
  const tc = useT().conta;
  const sessao = useSessao();
  const atual = sessao.atual;
  const admin = e_admin(atual);
  const [ativo, setAtivo] = useState(!!atual?.espaco.ia_resumo);
  const [erro, setErro] = useState<string | null>(null);
  const tr = useT().rascunhoIaDef;
  const [transcricao, setTranscricao] = useState(!!atual?.espaco.ia_transcricao);
  const tpl = useT().planoIaDef;
  const [plano, setPlano] = useState(!!atual?.espaco.ia_plano);
  useEffect(() => setPlano(!!atual?.espaco.ia_plano), [atual?.espaco.ia_plano]);

  async function mudarPlano(v: boolean) {
    if (!atual || !admin) return;
    if (v && !window.confirm(tpl.confirmarLigar)) return;
    setPlano(v);
    setErro(null);
    const { error } = await supabase.rpc("definir_ia_plano", {
      p_espaco: atual.espaco_id,
      p_ligar: v,
    });
    if (error) {
      setPlano(!v);
      setErro(tc.erroGenerico);
      return;
    }
    await sessao.recarregar();
  }

  useEffect(() => setAtivo(!!atual?.espaco.ia_resumo), [atual?.espaco.ia_resumo]);
  useEffect(() => setTranscricao(!!atual?.espaco.ia_transcricao), [atual?.espaco.ia_transcricao]);

  async function mudarTranscricao(v: boolean) {
    if (!atual || !admin) return;
    if (v && !window.confirm(tr.confirmarLigar)) return;
    setTranscricao(v);
    setErro(null);
    const { error } = await supabase.rpc("definir_ia_transcricao", {
      p_espaco: atual.espaco_id,
      p_ligar: v,
    });
    if (error) {
      setTranscricao(!v);
      setErro(tc.erroGenerico);
      return;
    }
    await sessao.recarregar();
  }

  async function mudar(v: boolean) {
    if (!atual || !admin) return;
    if (v && !window.confirm(t.confirmarLigar)) return;
    setAtivo(v);
    setErro(null);
    const { error } = await supabase.rpc("definir_ia_resumo", {
      p_espaco: atual.espaco_id,
      p_ligar: v,
    });
    if (error) {
      setAtivo(!v);
      setErro(tc.erroGenerico);
      return;
    }
    await sessao.recarregar();
  }

  return (
    <Card icon={<Sparkles className="h-4 w-4" />} title={t.cartaoTitulo} sub={t.cartaoSub}>
      <div className="flex items-center justify-between gap-4 px-5 py-4">
        <div>
          <p id="pref-ia" className="text-sm text-foreground">
            {t.ligar}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {admin ? t.explicacao : t.soAdmin}
          </p>
          {erro && (
            <p role="alert" className="mt-1 text-xs text-state-alert">
              {erro}
            </p>
          )}
        </div>
        {admin ? (
          <Toggle checked={ativo} onChange={(v) => void mudar(v)} labelledBy="pref-ia" />
        ) : (
          <span className="text-xs text-muted-foreground">{ativo ? "✓" : "—"}</span>
        )}
      </div>
      <div className="flex items-center justify-between gap-4 px-5 py-4">
        <div>
          <p id="pref-ia-transcricao" className="text-sm text-foreground">
            {tr.ligar}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {admin ? tr.explicacao : t.soAdmin}
          </p>
        </div>
        {admin ? (
          <Toggle
            checked={transcricao}
            onChange={(v) => void mudarTranscricao(v)}
            labelledBy="pref-ia-transcricao"
          />
        ) : (
          <span className="text-xs text-muted-foreground">{transcricao ? "✓" : "—"}</span>
        )}
      </div>
      <div className="flex items-center justify-between gap-4 px-5 py-4">
        <div>
          <p id="pref-ia-plano" className="text-sm text-foreground">
            {tpl.ligar}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {admin ? tpl.explicacao : t.soAdmin}
          </p>
        </div>
        {admin ? (
          <Toggle checked={plano} onChange={(v) => void mudarPlano(v)} labelledBy="pref-ia-plano" />
        ) : (
          <span className="text-xs text-muted-foreground">{plano ? "✓" : "—"}</span>
        )}
      </div>
    </Card>
  );
}

function AgendaCard() {
  const t = useT().agendaPref;
  const { usarAgenda } = usePrefsMedico();
  return (
    <Card icon={<Calendar className="h-4 w-4" />} title={t.titulo} sub={t.sub}>
      <div className="flex items-center justify-between gap-4 px-5 py-4">
        <div>
          <p id="pref-agenda" className="text-sm text-foreground">
            {t.usar}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{t.ajuda}</p>
        </div>
        <Toggle checked={usarAgenda} onChange={definirUsarAgenda} labelledBy="pref-agenda" />
      </div>
    </Card>
  );
}

function DadosCard() {
  const t = useT().dados;
  const tc = useT().conta;
  const sessao = useSessao();
  const [importarOpen, setImportarOpen] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  // No Plano Clínica a exportação passa por aprovação da administração (ver Equipa).
  if (sessao.atual?.espaco.tipo !== "individual") return null;
  return (
    <Card icon={<Database className="h-4 w-4" />} title={t.titulo} sub={t.sub}>
      <div className="px-5 py-4">
        <p className="text-[12px] text-muted-foreground">{t.nota}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={async () => {
              if (!sessao.atual) return;
              try {
                await exportarEspaco(sessao.atual.espaco_id);
              } catch {
                setAviso(tc.erroGenerico);
              }
            }}
            className="flex items-start gap-2.5 rounded-xl border border-border bg-background px-4 py-3 text-left hover:bg-accent"
          >
            <Download className="mt-0.5 h-4 w-4 text-muted-foreground" />
            <span>
              <span className="block text-sm text-foreground">{t.exportarTudo}</span>
              <span className="block text-[11px] text-muted-foreground">{t.exportarTudoAjuda}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setImportarOpen(true)}
            className="flex items-start gap-2.5 rounded-xl border border-border bg-background px-4 py-3 text-left hover:bg-accent"
          >
            <Upload className="mt-0.5 h-4 w-4 text-muted-foreground" />
            <span>
              <span className="block text-sm text-foreground">{t.importar}</span>
              <span className="block text-[11px] text-muted-foreground">{t.importarAjuda}</span>
            </span>
          </button>
        </div>
        {aviso && (
          <p role="status" className="mt-3 text-xs text-foreground">
            {aviso}
          </p>
        )}
      </div>
      <ImportarUtentesModal
        open={importarOpen}
        onClose={() => setImportarOpen(false)}
        onImportados={(n) => setAviso(t.importados(n))}
      />
    </Card>
  );
}

function MarketingCard() {
  const t = useT();
  const [estado, setEstado] = useState<{ aceite: boolean; desde: string | null } | null>(null);
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    estadoConsentimento()
      .then((r) => setEstado({ aceite: r.marketing, desde: r.marketingDesde }))
      .catch(() => setErro(true));
  }, []);

  async function alterar(aceite: boolean) {
    setAGuardar(true);
    setErro(false);
    try {
      await definirMarketing({ data: { aceite, texto: aceite ? t.consent.marketing : undefined } });
      setEstado({ aceite, desde: new Date().toISOString() });
    } catch {
      setErro(true);
    } finally {
      setAGuardar(false);
    }
  }

  return (
    <Card icon={<Mail className="h-4 w-4" />} title={t.consent.mkTitulo} sub={t.consent.mkSub}>
      <div className="flex items-center justify-between gap-4 px-5 py-4">
        <div>
          <p className="text-sm text-foreground">
            {estado?.aceite ? t.consent.mkAtivo : t.consent.mkInativo}
          </p>
          {estado?.desde && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {t.consent.mkDesde(formatarData(estado.desde.slice(0, 10)))}
            </p>
          )}
          {erro && (
            <p role="alert" className="mt-1 text-xs text-state-alert">
              {t.conta.erroGenerico}
            </p>
          )}
        </div>
        {estado && (
          <button
            type="button"
            disabled={aGuardar}
            onClick={() => alterar(!estado.aceite)}
            className="shrink-0 rounded-full border border-border px-3.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50"
          >
            {estado.aceite ? t.consent.mkRetirar : t.consent.mkAceitar}
          </button>
        )}
      </div>
    </Card>
  );
}

const IDIOMAS: { id: Idioma; label: string; detalhe: string }[] = [
  { id: "pt", label: "Português", detalhe: "PT" },
  { id: "en", label: "English", detalhe: "EN" },
];

function IdiomaCard() {
  const t = useT();
  const atual = useIdioma();
  return (
    <Card
      icon={<Languages className="h-4 w-4" />}
      title={t.definicoes.idioma}
      sub={t.definicoes.idiomaSub}
    >
      <div className="px-5 py-4">
        <div className="grid grid-cols-2 gap-2">
          {IDIOMAS.map((i) => {
            const activo = atual === i.id;
            return (
              <button
                key={i.id}
                type="button"
                onClick={() => setIdioma(i.id)}
                aria-pressed={activo}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                  activo
                    ? "border-foreground/40 bg-accent text-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className="text-sm font-medium">{i.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider ${
                    activo
                      ? "bg-foreground text-background"
                      : "border border-border text-muted-foreground"
                  }`}
                >
                  {i.detalhe}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">{t.definicoes.idiomaNota}</p>
      </div>
    </Card>
  );
}

// Preferências reais: os tipos desligados ficam guardados e a base de dados deixa de os criar.
function NotificacoesGlobais() {
  const tn = useT().notifDb;
  const tc = useT().conta;
  const { user } = useSessao();
  const [desligadas, setDesligadas] = useState<string[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void supabase
      .from("preferencias_notificacao")
      .select("desligadas")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => setDesligadas(data?.desligadas ?? []));
  }, [user.id]);

  async function mudar(tipo: string, ligado: boolean) {
    if (!desligadas) return;
    const antes = desligadas;
    const novas = ligado
      ? desligadas.filter((x) => x !== tipo)
      : [...new Set([...desligadas, tipo])];
    setDesligadas(novas);
    setErro(null);
    const { error } = await supabase
      .from("preferencias_notificacao")
      .upsert({ user_id: user.id, desligadas: novas, atualizado_em: new Date().toISOString() });
    if (error) {
      setDesligadas(antes);
      setErro(tc.erroGenerico);
    }
  }

  return (
    <Card icon={<BellRing className="h-4 w-4" />} title={tn.prefsTitulo} sub={tn.prefsSub}>
      {Object.entries(tn.prefs).map(([tipo, label]) => (
        <div key={tipo} className="flex items-center justify-between gap-4 px-5 py-3">
          <span id={`notif-${tipo}`} className="text-sm text-foreground">
            {label}
          </span>
          <Toggle
            checked={!!desligadas && !desligadas.includes(tipo)}
            onChange={(v) => void mudar(tipo, v)}
            labelledBy={`notif-${tipo}`}
          />
        </div>
      ))}
      <div className="px-5 py-3 text-[11px] text-muted-foreground">
        {tn.prefsAjuda}
        {erro && (
          <span role="alert" className="ml-2 text-state-alert">
            {erro}
          </span>
        )}
      </div>
    </Card>
  );
}

function Toggle({
  checked,
  onChange,
  labelledBy,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  labelledBy?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
        checked ? "bg-foreground" : "bg-muted"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-background shadow transition-transform ${
          checked ? "translate-x-4" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function Card({
  icon,
  title,
  sub,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  sub?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface-raised">
      <header className="flex items-center justify-between border-b border-border px-5 py-3">
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          {icon}
          {title}
        </div>
        {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
      </header>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}
