import * as Sentry from "@sentry/tanstackstart-react";
import { filtrarRastos, recolhaSentry } from "@/lib/sentry-config";

// Erros do browser. Sem DSN (ex.: desenvolvimento local sem configuração), o Sentry fica desligado.
const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
const ambiente =
  (import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined) ??
  (import.meta.env.DEV ? "development" : "production");

// Chamado no início de src/client.tsx (o package.json declara "sideEffects": false, por isso uma
// importação só pelos efeitos seria removida no build).
export function iniciarSentry() {
  Sentry.init({
    dsn,
    enabled: !!dsn,
    environment: ambiente,
    // Desempenho: tudo em desenvolvimento e testes, 10% em produção.
    tracesSampleRate: ambiente === "production" ? 0.1 : 1.0,
    // Os pedidos passam pelo próprio domínio, para não serem bloqueados por bloqueadores de anúncios
    // ou firewalls das clínicas.
    tunnel: true,
    dataCollection: recolhaSentry,
    beforeBreadcrumb: filtrarRastos,
  });
}
