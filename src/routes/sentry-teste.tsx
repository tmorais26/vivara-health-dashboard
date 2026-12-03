import { createFileRoute } from "@tanstack/react-router";

// TEMPORÁRIO: confirma que os erros do browser chegam ao Sentry.
export const Route = createFileRoute("/sentry-teste")({
  component: () => (
    <div className="p-10">
      <button
        type="button"
        className="rounded-full border border-border px-4 py-2"
        onClick={() => {
          throw new Error(`Sentry test error browser ${Date.now()}`);
        }}
      >
        Erro de teste
      </button>
    </div>
  ),
});
