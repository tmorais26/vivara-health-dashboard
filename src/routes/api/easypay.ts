import { createFileRoute } from "@tanstack/react-router";
import { verificarPedido, verificarTentativa } from "@/lib/pagamentos.server";

// Notificações da Easypay (configurar este endereço no backoffice da Easypay: Notificações → Genérica).
// A notificação não é assinada: nunca se confia no conteúdo; o servidor confirma sempre o estado
// do pagamento diretamente na Easypay antes de o registar.
export const Route = createFileRoute("/api/easypay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const corpo = (await request.json().catch(() => null)) as {
          id?: unknown;
          key?: unknown;
        } | null;
        const uuid = (v: unknown) =>
          typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null;
        const id = uuid(corpo?.id);
        const r = id ? await verificarTentativa(id).catch(() => "erro") : "desconhecido";
        // A chave enviada à Easypay é o id do pedido: se o id não for de uma tentativa, verifica o pedido.
        const chave = uuid(corpo?.key);
        if (r === "desconhecido" && chave)
          await verificarPedido(chave, true).catch(() => undefined);
        return new Response("ok", { status: 200 });
      },
    },
  },
});
