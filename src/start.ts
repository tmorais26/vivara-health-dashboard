import {
  sentryGlobalFunctionMiddleware,
  sentryGlobalRequestMiddleware,
} from "@sentry/tanstackstart-react";
import { createCsrfMiddleware, createStart } from "@tanstack/react-start";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

// Proteção CSRF das funções do servidor (um createStart próprio desliga a proteção por omissão).
// Em variável: o plugin do Sentry não instrumenta listas com chamadas de funções.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// O Sentry vem primeiro, para apanhar todos os erros dos pedidos e das funções do servidor.
export const startInstance = createStart(() => ({
  requestMiddleware: [sentryGlobalRequestMiddleware, csrfMiddleware],
  functionMiddleware: [sentryGlobalFunctionMiddleware, attachSupabaseAuth],
}));
