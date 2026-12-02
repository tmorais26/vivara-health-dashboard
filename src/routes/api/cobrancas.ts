import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { processarCobrancas } from "@/lib/cobrancas.server";
import { processarDocumentosFaturacao } from "@/lib/faturacao-programa.server";

// Chamada de hora a hora pelo pg_cron do Supabase (pg_net), com o segredo guardado no Vault.
// Cria os pedidos de pagamento das consultas por pagar e envia emails e lembretes.
// Emite também, no programa de faturação de cada clínica, as faturas que ficaram em fila.
export const Route = createFileRoute("/api/cobrancas")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const segredo = request.headers.get("x-cron-secret") ?? "";
        const { data: valido } = await supabaseAdmin.rpc("validar_segredo_cron", {
          p_segredo: segredo,
        });
        if (valido !== true) return new Response("Não autorizado", { status: 401 });
        try {
          const base = (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");
          const cobrancas = await processarCobrancas(base);
          const faturas = await processarDocumentosFaturacao(null).catch(() => null);
          return Response.json({ ...cobrancas, faturas });
        } catch {
          return Response.json({ estado: "erro" }, { status: 500 });
        }
      },
    },
  },
});
