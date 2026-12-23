import {
  Outlet,
  Link,
  createRootRoute,
  HeadContent,
  Scripts,
  useRouterState,
  useNavigate,
} from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { precisaSegundoFator, VerificarSegundoFator } from "@/components/conta/DoisFatores";
import { estadoConsentimento } from "@/lib/consent.functions";
import { SessaoProvider, useSessao } from "@/lib/sessao";
import { NotificacoesProvider } from "@/lib/notificacoes";
import { AvisoVersaoNova } from "@/components/portal/AvisoVersaoNova";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#111111" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Vivara" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { title: "Vivara Health — Portal Clínico" },
      {
        name: "description",
        content:
          "Plataforma de medicina de longevidade. Vista longitudinal de marcadores, alertas funcionais e plano integrado do utente.",
      },
      { name: "author", content: "Vivara Health" },
      { property: "og:title", content: "Vivara Health — Portal Clínico" },
      {
        property: "og:description",
        content:
          "Plataforma de medicina de longevidade. Vista longitudinal de marcadores, alertas funcionais e plano integrado do utente.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:site", content: "@VivaraHealth" },
      { name: "twitter:title", content: "Vivara Health — Portal Clínico" },
      {
        name: "twitter:description",
        content:
          "Plataforma de medicina de longevidade. Vista longitudinal de marcadores, alertas funcionais e plano integrado do utente.",
      },
      {
        property: "og:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/b64e4bf8-bcc3-4325-b2a7-28fca4a17857/id-preview-821a575e--64d2db24-842c-4393-a6fc-a246bd0495a8.lovable.app-1778049508289.png",
      },
      {
        name: "twitter:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/b64e4bf8-bcc3-4325-b2a7-28fca4a17857/id-preview-821a575e--64d2db24-842c-4393-a6fc-a246bd0495a8.lovable.app-1778049508289.png",
      },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "/icons/icon-192.png" },
      { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Inter+Tight:wght@300;400;500;600;700&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  const themeInitScript = `(()=>{try{var t=localStorage.getItem('vivara-theme');if(!t){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}var r=document.documentElement;if(t==='dark'){r.classList.add('dark');}r.style.colorScheme=t;if(localStorage.getItem('vivara-idioma')==='en'){r.lang='en';}}catch(e){}})();`;
  return (
    <html lang="pt-PT" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  return (
    <>
      <AuthGate>
        <Outlet />
      </AuthGate>
      <AvisoVersaoNova />
    </>
  );
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [precisaConsentir, setPrecisaConsentir] = useState<boolean | null>(null);

  useEffect(() => {
    // Listener primeiro, depois leitura inicial.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const isAuthRoute = pathname === "/auth";
  const isReconsentRoute = pathname === "/reconsentimento";
  const isNovaPalavraPasse = pathname === "/nova-palavra-passe";
  // Páginas públicas (ligações enviadas aos utentes por email): sem sessão nem espaço.
  const isPublica =
    pathname.startsWith("/confirmar/") ||
    pathname.startsWith("/marcar/") ||
    pathname.startsWith("/pagar/") ||
    pathname.startsWith("/verificar/");
  const userId = session?.user.id;
  // Conta com 2FA e sessão ainda sem o segundo fator validado → pede o código antes de tudo.
  const [precisaMfa, setPrecisaMfa] = useState<boolean | null>(null);
  const tokenSessao = session?.access_token;
  useEffect(() => {
    if (!tokenSessao) {
      setPrecisaMfa(null);
      return;
    }
    let cancelado = false;
    precisaSegundoFator()
      .then((v) => !cancelado && setPrecisaMfa(v))
      .catch(() => !cancelado && setPrecisaMfa(false));
    return () => {
      cancelado = true;
    };
  }, [tokenSessao]);

  // Nova versão de um documento legal (ou aceitação em falta) → pede nova aceitação.
  useEffect(() => {
    if (!userId || precisaMfa !== false) {
      setPrecisaConsentir(null);
      return;
    }
    let cancelled = false;
    estadoConsentimento()
      .then((r) => !cancelled && setPrecisaConsentir(r.precisaConsentir))
      .catch((err) => {
        console.warn("[consentimento] não foi possível verificar o estado", err);
        if (!cancelled) setPrecisaConsentir(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, precisaMfa]);

  useEffect(() => {
    if (!ready || isPublica) return;
    if (!session && !isAuthRoute && !isNovaPalavraPasse) {
      navigate({ to: "/auth" });
    }
    if (session && isAuthRoute) {
      navigate({ to: "/hoje" });
    }
    if (session && precisaConsentir && !isReconsentRoute && !isNovaPalavraPasse) {
      navigate({ to: "/reconsentimento" });
    }
  }, [
    ready,
    session,
    isAuthRoute,
    isReconsentRoute,
    isNovaPalavraPasse,
    isPublica,
    precisaConsentir,
    navigate,
  ]);

  if (isPublica) return <>{children}</>;
  if (!ready) return <Carregar />;

  if (!session && !isAuthRoute && !isNovaPalavraPasse) return null;
  if (!session) return <>{children}</>;
  if (isNovaPalavraPasse) return <>{children}</>;
  if (precisaMfa === null) return <Carregar />;
  if (precisaMfa)
    return (
      <VerificarSegundoFator
        onOk={() => {
          void supabase.auth.getSession().then(({ data }) => setSession(data.session));
          setPrecisaMfa(false);
        }}
      />
    );
  if (isReconsentRoute) return <>{children}</>;
  if (!isAuthRoute && precisaConsentir !== false) return <Carregar />;

  return (
    <SessaoProvider user={session.user}>
      <NotificacoesProvider>
        <EspacoGate>{children}</EspacoGate>
      </NotificacoesProvider>
    </SessaoProvider>
  );
}

function Carregar() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-xs text-muted-foreground">A carregar…</div>
    </div>
  );
}

// Quem ainda não pertence a nenhum espaço (Plano Médico ou clínica) começa por /comecar.
function EspacoGate({ children }: { children: React.ReactNode }) {
  const { carregando, membros } = useSessao();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const semEspaco = !carregando && membros.length === 0;
  const naComecar = pathname === "/comecar";

  useEffect(() => {
    if (semEspaco && !naComecar && pathname !== "/auth") navigate({ to: "/comecar" });
    if (!carregando && !semEspaco && naComecar) navigate({ to: "/hoje" });
  }, [semEspaco, naComecar, carregando, pathname, navigate]);

  if (carregando) return <Carregar />;
  if (semEspaco && !naComecar) return <Carregar />;
  return <>{children}</>;
}
