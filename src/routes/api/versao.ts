// Versão que o servidor está a servir. A app compara-a com a sua e, se forem
// diferentes, oferece «Atualizar» (a app é uma página única e não se recarrega
// sozinha). Nada pessoal; não fica em cache.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/versao")({
  server: {
    handlers: {
      GET: async () => Response.json({ id: __BUILD_ID__ }, { headers: { "cache-control": "no-store" } }),
    },
  },
});
