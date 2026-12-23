import { useEffect, useState, type ReactNode } from "react";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import {
  Activity,
  Bell,
  Calendar,
  MessagesSquare,
  UsersRound,
  Receipt,
  LogOut,
  Settings,
  Sunrise,
  ShieldCheck,
  Users,
  Sparkles,
  Menu,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LanguageToggle } from "./LanguageToggle";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n";
import { useNotificacoesDb } from "@/lib/notificacoes";
import { usePrefsMedico } from "@/lib/medico-prefs";
import { e_clinico, iniciais, nomeAtual, useSessaoOpcional } from "@/lib/sessao";
import { podeFaturar } from "@/lib/faturacao";

type NavItem = {
  label: string;
  to:
    | "/hoje"
    | "/"
    | "/agenda"
    | "/mensagens"
    | "/notificacoes"
    | "/validacoes"
    | "/equipa"
    | "/faturacao"
    | "/definicoes";
  soDesktop?: boolean;
  icon: typeof Users;
  match?: (pathname: string) => boolean;
  badge?: number;
};

// Rascunhos da IA à espera de decisão (do próprio). Atualiza a cada minuto.
function usePorValidar(espacoId?: string, membroId?: string) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!espacoId || !membroId) return;
    let vivo = true;
    const ler = () =>
      void supabase
        .from("rascunhos_ia")
        .select("id", { count: "exact", head: true })
        .eq("espaco_id", espacoId)
        .eq("autor_id", membroId)
        .eq("estado", "pendente")
        .then(({ count }) => vivo && setN(count ?? 0));
    ler();
    const h = setInterval(ler, 60_000);
    return () => {
      vivo = false;
      clearInterval(h);
    };
  }, [espacoId, membroId]);
  return n;
}

function useNavItems(): NavItem[] {
  const t = useT();
  const { porTratar } = useNotificacoesDb();
  const { usarAgenda } = usePrefsMedico();
  const sessao = useSessaoOpcional();
  const clinica = sessao?.atual?.espaco.tipo === "clinica";
  const porValidar = usePorValidar(sessao?.atual?.espaco_id, sessao?.atual?.id);
  const mostrarValidacoes =
    e_clinico(sessao?.atual ?? null) &&
    (!!sessao?.atual?.espaco.ia_transcricao || !!sessao?.atual?.espaco.ia_plano || porValidar > 0);
  const items: NavItem[] = [
    { label: t.hoje.nav, to: "/hoje", icon: Sunrise },
    {
      label: t.nav.utentes,
      to: "/",
      icon: Users,
      match: (p) => p === "/" || p.startsWith("/utentes"),
    },
    { label: t.nav.agenda, to: "/agenda", icon: Calendar },
    ...(clinica
      ? [{ label: t.mensagens.nav, to: "/mensagens" as const, icon: MessagesSquare }]
      : []),
    ...(podeFaturar(sessao?.atual)
      ? [
          {
            label: clinica ? t.gestao.nav : t.gestao.navInsights,
            to: "/faturacao" as const,
            icon: Receipt,
            soDesktop: true,
          },
        ]
      : clinica && e_clinico(sessao?.atual ?? null)
        ? [
            {
              label: t.gestao.navProfissional,
              to: "/faturacao" as const,
              icon: Receipt,
              soDesktop: true,
            },
          ]
        : []),
    ...(mostrarValidacoes
      ? [
          {
            label: t.validacoes.nav,
            to: "/validacoes" as const,
            icon: Sparkles,
            badge: porValidar,
            soDesktop: true,
          },
        ]
      : []),
    { label: t.notifDb.titulo, to: "/notificacoes", icon: Bell, badge: porTratar },
    ...(clinica
      ? [{ label: t.equipa.nav, to: "/equipa" as const, icon: UsersRound, soDesktop: true }]
      : []),
    { label: t.nav.definicoes, to: "/definicoes", icon: Settings },
  ];
  return usarAgenda ? items : items.filter((i) => i.to !== "/agenda");
}

export function PortalShell({
  children,
  hideSidebarChrome = false,
}: {
  children: ReactNode;
  /** Quando true, não renderiza o topbar interno (rotas com header próprio como o perfil). */
  hideSidebarChrome?: boolean;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const t = useT();
  const items = useNavItems();
  const sessao = useSessaoOpcional();
  const nome = sessao ? nomeAtual(sessao) : "";
  const ini = iniciais(nome);

  async function handleLogout() {
    await supabase.auth.signOut();
    navigate({ to: "/auth", search: { saiu: 1 } });
  }

  return (
    <div className="flex min-h-screen w-full bg-background">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="flex items-center gap-2 border-b border-border px-5 py-4">
          <span className="inline-block h-2 w-2 rounded-full bg-state-ok" />
          <span className="font-serif text-base text-foreground">Vivara Health</span>
        </div>
        <SeletorEspaco />

        <nav className="flex-1 space-y-1 px-3 py-4">
          {items.map((it) => {
            const active = it.match ? it.match(pathname) : pathname === it.to;
            return (
              <Link
                key={it.to}
                to={it.to}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <it.icon className="h-4 w-4" />
                  {it.label}
                </span>
                {it.badge ? (
                  <span className="tabular rounded-full bg-foreground/10 px-2 py-0.5 text-[11px] font-medium text-foreground">
                    {it.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border px-3 py-3 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3 w-3 text-state-ok" />
            {t.nav.dadosSaude}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-2 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <LogOut className="h-3 w-3" />
            {t.nav.sair}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar — sempre visível em <lg, mesmo nas rotas com header próprio */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-surface-raised px-4 py-2.5 lg:hidden">
          <Link to="/hoje" className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-state-ok" />
            <span className="font-serif text-sm text-foreground">Vivara Health</span>
          </Link>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <LanguageToggle />
            <Link
              to="/definicoes"
              aria-label={nome}
              title={nome}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-[11px] font-medium text-primary-foreground"
            >
              {ini}
            </Link>
          </div>
        </header>
        {!hideSidebarChrome && (
          <header className="hidden border-b border-border bg-surface-raised lg:block">
            <div className="flex items-center justify-between px-6 py-3">
              <div className="flex items-center gap-3 text-xs text-muted-foreground lg:hidden">
                <span className="inline-block h-2 w-2 rounded-full bg-state-ok" />
                <span className="font-serif text-sm text-foreground">Vivara Health</span>
              </div>
              <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
                <LanguageToggle />
                <ThemeToggle />
                <span>{nome}</span>
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-[11px] font-medium text-primary-foreground">
                  {ini}
                </div>
              </div>
            </div>
          </header>
        )}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

// Separadores de baixo em ecrãs estreitos (<lg): os quatro destinos do dia a dia
// e «Mais» com o resto (Validações, Insights, Equipa, Mensagens, Definições, Sair),
// para que nenhuma página fique inacessível no telemóvel.
const PRINCIPAIS_MOVEL = new Set(["/hoje", "/", "/agenda", "/notificacoes"]);

export function MobileNavTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const t = useT();
  const todos = useNavItems();
  const [aberto, setAberto] = useState(false);
  const principais = todos.filter((i) => PRINCIPAIS_MOVEL.has(i.to));
  const resto = todos.filter((i) => !PRINCIPAIS_MOVEL.has(i.to));
  const ativo = (it: NavItem) => (it.match ? it.match(pathname) : pathname === it.to);
  const maisAtivo = resto.some(ativo);
  const maisBadge = resto.reduce((n, i) => n + (i.badge ?? 0), 0);

  useEffect(() => setAberto(false), [pathname]);
  useEffect(() => {
    if (!aberto) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [aberto]);

  async function sair() {
    await supabase.auth.signOut();
    navigate({ to: "/auth", search: { saiu: 1 } });
  }

  const separador = "relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px]";
  const Contador = ({ n }: { n?: number }) =>
    n ? (
      <span className="tabular absolute -right-2 -top-1.5 inline-flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-state-alert px-1 text-[9px] font-medium text-primary-foreground">
        {n}
      </span>
    ) : null;

  return (
    <>
      {aberto && (
        <div
          className="fixed inset-0 z-30 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t.nav.mais}
        >
          <button
            type="button"
            aria-label={t.nav.fechar}
            className="absolute inset-0 bg-foreground/20"
            onClick={() => setAberto(false)}
          />
          <div className="absolute inset-x-0 bottom-[57px] rounded-t-2xl border-t border-border bg-surface-raised p-3 shadow-lg">
            <ul className="space-y-1">
              {resto.map((it) => (
                <li key={it.to}>
                  <Link
                    to={it.to}
                    className={`flex items-center justify-between rounded-xl px-3 py-3 text-sm ${
                      ativo(it) ? "bg-accent text-foreground" : "text-foreground hover:bg-accent/50"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <it.icon className="h-4 w-4 text-muted-foreground" />
                      {it.label}
                    </span>
                    {it.badge ? (
                      <span className="tabular rounded-full bg-foreground/10 px-2 py-0.5 text-[11px] font-medium">
                        {it.badge}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
              <li className="mt-1 border-t border-border pt-1">
                <button
                  type="button"
                  onClick={sair}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-muted-foreground hover:bg-accent/50"
                >
                  <LogOut className="h-4 w-4" />
                  {t.nav.sair}
                </button>
              </li>
            </ul>
          </div>
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid h-[57px] auto-cols-fr grid-flow-col border-t border-border bg-surface-raised lg:hidden">
        {principais.map((it) => (
          <Link
            key={it.to}
            to={it.to}
            aria-current={ativo(it) ? "page" : undefined}
            className={`${separador} ${ativo(it) ? "text-foreground" : "text-muted-foreground"}`}
          >
            <span className="relative">
              <it.icon className="h-4 w-4" />
              <Contador n={it.badge} />
            </span>
            {it.label}
          </Link>
        ))}
        <button
          type="button"
          aria-expanded={aberto}
          onClick={() => setAberto((v) => !v)}
          className={`${separador} ${maisAtivo || aberto ? "text-foreground" : "text-muted-foreground"}`}
        >
          <span className="relative">
            <Menu className="h-4 w-4" />
            <Contador n={maisBadge} />
          </span>
          {t.nav.mais}
        </button>
      </nav>
    </>
  );
}

// Pequeno componente decorativo usado em headers vazios (para evitar warning de import não usado).
export function PortalActivityDot() {
  return <Activity className="h-3 w-3 text-muted-foreground" />;
}
function SeletorEspaco() {
  const sessao = useSessaoOpcional();
  const t = useT();
  if (!sessao?.atual) return null;
  const { membros, atual, escolherEspaco } = sessao;
  const tipo = atual.espaco.tipo === "individual" ? t.espaco.planoMedico : t.espaco.planoClinica;
  return (
    <div className="border-b border-border px-3 py-3">
      {membros.length > 1 ? (
        <label className="block">
          <span className="sr-only">{t.espaco.escolher}</span>
          <select
            value={atual.espaco_id}
            onChange={(e) => escolherEspaco(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground"
          >
            {membros.map((m) => (
              <option key={m.espaco_id} value={m.espaco_id}>
                {m.espaco.nome}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="truncate px-2 text-sm font-medium text-foreground">{atual.espaco.nome}</div>
      )}
      <div className="mt-1 px-2 text-[11px] text-muted-foreground">{tipo}</div>
    </div>
  );
}
