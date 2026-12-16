// Tarefa diária (Vercel Cron, ver vercel.json): apaga as contas encerradas cuja
// janela de exportação terminou, incluindo os ficheiros da cópia das análises,
// e apaga o histórico da Whoop com mais de 12 meses.
// Só aceita pedidos com o segredo CRON_SECRET (a Vercel envia-o sozinha).
import { createFileRoute } from "@tanstack/react-router";
import { purgeDueAccounts } from "@/lib/account-purge.server";
import { limparAntigos } from "@/lib/whoop.conta.server";

export const Route = createFileRoute("/api/cron/apagar-contas")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const secret = process.env.CRON_SECRET;
        if (!secret) return new Response("not configured", { status: 503 });
        if (request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("forbidden", { status: 403 });
        const r = await purgeDueAccounts();
        // Histórico da Whoop com mais de 12 meses.
        let whoopApagados: number | null = null;
        try { whoopApagados = await limparAntigos(); } catch (e) { console.error("[cron] whoop", e instanceof Error ? e.message : e); }
        return Response.json({ ...r, whoopApagados });
      },
    },
  },
});
