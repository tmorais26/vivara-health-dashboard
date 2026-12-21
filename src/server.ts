import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import type { ServerEntry } from "@tanstack/react-start/server-entry";

// Entrada do servidor. Sem o wrapFetchWithSentry: com ele, cada função do servidor ficava a
// correr na Vercel até ao limite de 300 s depois de responder. Os erros continuam a ir para o
// Sentry (instrument.server.ts).
const requestHandler: ServerEntry = {
  fetch(request, opts) {
    return handler.fetch(request, opts);
  },
};

export default createServerEntry(requestHandler);
