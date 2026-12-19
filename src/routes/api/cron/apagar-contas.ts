// Tarefa diária (Vercel Cron, ver vercel.json): apaga as contas encerradas cuja
// janela de exportação terminou, incluindo os ficheiros da cópia das análises.
// Só aceita pedidos com o segredo CRON_SECRET (a Vercel envia-o sozinha).
import { createFileRoute } from "@tanstack/react-router";
import { purgeDueAccounts } from "@/lib/account-purge.server";

export const Route = createFileRoute("/api/cron/apagar-contas")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const secret = process.env.CRON_SECRET;
        if (!secret) return new Response("not configured", { status: 503 });
        if (request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("forbidden", { status: 403 });
        const r = await purgeDueAccounts();
        return Response.json(r);
      },
    },
  },
});
