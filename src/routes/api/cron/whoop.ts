// Tarefa diária (Vercel Cron): sincroniza todas as ligações à Whoop, mesmo de
// quem não abre a app, e continua a trazer o histórico antigo. Cobre também os
// avisos da Whoop que se percam. Só aceita pedidos com o segredo CRON_SECRET.
import { createFileRoute } from "@tanstack/react-router";
import { sincronizarTodas } from "@/lib/whoop.conta.server";

export const Route = createFileRoute("/api/cron/whoop")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const secret = process.env.CRON_SECRET;
        if (!secret) return new Response("not configured", { status: 503 });
        if (request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("forbidden", { status: 403 });
        if (!process.env.WHOOP_CLIENT_ID || !process.env.WHOOP_CLIENT_SECRET) return Response.json({ feitas: 0, motivo: "whoop não configurada" });
        return Response.json(await sincronizarTodas());
      },
    },
  },
});
