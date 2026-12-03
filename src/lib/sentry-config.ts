import type * as Sentry from "@sentry/tanstackstart-react";

// Monitorização de erros (Sentry, região UE). A Vivara trata dados de saúde: o Sentry recebe o
// erro, a pilha de chamadas e o caminho da página, mas NÃO dados de utentes nem de utilizadores.
// - sem identificação do utilizador, IP, cookies nem corpos de pedidos/respostas;
// - sem parâmetros de URL nem valores das variáveis locais;
// - sem o conteúdo enviado à IA (resumos clínicos, notas de pagamento) nem dados das consultas
//   à base de dados;
// - sem gravação de sessão (Session Replay) e sem mensagens da consola.
type Opcoes = NonNullable<Parameters<typeof Sentry.init>[0]>;

export const recolhaSentry: NonNullable<Opcoes["dataCollection"]> = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { allow: ["user-agent", "content-type"] }, response: false },
  httpBodies: [],
  urlQueryParams: false,
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
};

// As mensagens da consola podem conter dados de utentes: não vão para o Sentry.
export const filtrarRastos: NonNullable<Opcoes["beforeBreadcrumb"]> = (rasto) =>
  rasto.category === "console" ? null : rasto;
