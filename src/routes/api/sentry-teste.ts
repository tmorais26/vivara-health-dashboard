import { createFileRoute } from "@tanstack/react-router";

// TEMPORÁRIO: confirma que os erros do servidor chegam ao Sentry. Só fora de produção.
export const Route = createFileRoute("/api/sentry-teste")({
  server: {
    handlers: {
      GET: async () => {
        if (process.env.VERCEL_ENV === "production") return new Response("", { status: 404 });
        throw new Error(`Sentry test error servidor ${Date.now()}`);
      },
    },
  },
});
