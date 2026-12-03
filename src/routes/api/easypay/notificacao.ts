// Avisos da Easypay (notificação genérica). O corpo não vem assinado, por isso:
// 1) só se aceita com o código partilhado no cabeçalho x-easypay-code;
// 2) nunca se confia no conteúdo: vai-se buscar a subscrição à API e atualiza-se.
// Responde sempre 200 quando o código está certo (a Easypay repete se não for 2xx).
import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";
import { db, evento, verificar, type LinhaSub } from "@/lib/subscricao.server";

const igual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export const Route = createFileRoute("/api/easypay/notificacao")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const code = process.env.EASYPAY_WEBHOOK_CODE;
        if (!code) return new Response("not configured", { status: 503 });
        if (!igual(request.headers.get("x-easypay-code") ?? "", code)) return new Response("forbidden", { status: 403 });
        let body: Record<string, unknown> = {};
        try { body = (await request.json()) as Record<string, unknown>; } catch { return new Response("ok"); }
        const tipo = typeof body.type === "string" ? body.type : "";
        const id = typeof body.id === "string" ? body.id : "";
        if (!tipo.startsWith("subscription_") || !/^[0-9a-f-]{36}$/i.test(id)) return new Response("ok");
        const { data } = await db.from("app_subscricoes").select("*").eq("easypay_id", id).maybeSingle();
        const l = data as LinhaSub | null;
        await evento(l?.user_id ?? null, id, `aviso_${tipo}`, { status: typeof body.status === "string" ? body.status : null });
        if (l) {
          try { await verificar(l); } catch (e) { console.error("[easypay aviso]", e instanceof Error ? e.message : e); return new Response("retry", { status: 500 }); }
        }
        return new Response("ok");
      },
    },
  },
});
