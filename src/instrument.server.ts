import * as Sentry from "@sentry/tanstackstart-react";
import { filtrarRastos, recolhaSentry } from "./lib/sentry-config";

// Erros do servidor (funções do servidor, rotas /api, cron). Carregado pelo plugin do Sentry
// quando o servidor arranca. Sem DSN, o Sentry fica desligado.
const dsn = process.env.SENTRY_DSN;
const ambiente = process.env.VERCEL_ENV ?? "development";

Sentry.init({
  dsn,
  enabled: !!dsn,
  environment: ambiente,
  tracesSampleRate: ambiente === "production" ? 0.1 : 1.0,
  dataCollection: recolhaSentry,
  beforeBreadcrumb: filtrarRastos,
  // Recebe os eventos do browser enviados pelo próprio domínio (tunnel: true no cliente).
  integrations: [Sentry.serveTunnelIntegration()],
});
