// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// Na Vercel, as funções de servidor correm em Frankfurt (fra1), na UE, ao lado
// do Supabase (eu-central-1). Os pedidos com dados de saúde, consentimentos e IP
// não devem sair da UE. Só se aplica ao preset "vercel"; os outros ignoram.
// O tipo do defineConfig só declara algumas opções do nitro; as restantes
// (como `vercel`) passam tal e qual para o nitro.
// Tarefas diárias: apaga as contas encerradas cuja janela de exportação acabou
// (incluindo os ficheiros da cópia das análises) e sincroniza todas as ligações
// à Whoop. Ver src/routes/api/cron.
const nitro = {
  vercel: {
    functions: { regions: ["fra1"], maxDuration: 60 },
    config: { crons: [{ path: "/api/cron/apagar-contas", schedule: "7 3 * * *" }, { path: "/api/cron/whoop", schedule: "23 4 * * *" }] },
  },
} as unknown as { preset?: string };

// Identificador desta versão: o mesmo na app e no servidor da mesma build.
// A app compara-o com o do servidor para avisar que há uma versão nova.
const BUILD_ID = `${(process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7)}-${Date.now().toString(36)}`;

export default defineConfig({ nitro, vite: { define: { __BUILD_ID__: JSON.stringify(BUILD_ID) } } });
