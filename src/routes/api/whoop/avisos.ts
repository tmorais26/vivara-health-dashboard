// Avisos da Whoop: chamado pela Whoop quando há recuperação, sono ou treino
// novo, alterado ou apagado. Só aceita avisos assinados pela Whoop (com o
// segredo da app) e recentes. Nada pessoal no corpo: só identificadores.
// Endereço a registar no painel de developer da Whoop (webhooks v2).
import { createFileRoute } from "@tanstack/react-router";
import { avisoValido, lerAviso } from "@/lib/whoop.aviso";
import { tratarAviso } from "@/lib/whoop.conta.server";

export const Route = createFileRoute("/api/whoop/avisos")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const segredo = process.env.WHOOP_CLIENT_SECRET?.trim();
        if (!segredo) return new Response("not configured", { status: 503 });
        const corpo = await request.text();
        if (!avisoValido(segredo, request.headers.get("x-whoop-signature-timestamp"), corpo, request.headers.get("x-whoop-signature"))) {
          return new Response("forbidden", { status: 401 });
        }
        const aviso = lerAviso(corpo);
        if (!aviso) return new Response("ignored", { status: 200 });
        try {
          const r = await tratarAviso(aviso);
          return Response.json({ ok: true, r });
        } catch (e) {
          console.error("[whoop aviso]", e instanceof Error ? e.message : e);
          // 500 para a Whoop voltar a tentar mais tarde.
          return new Response("error", { status: 500 });
        }
      },
    },
  },
});
