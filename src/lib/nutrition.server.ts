// Chamada ao Claude para a orientação nutricional. Só corre no servidor.
//
// Residência dos dados: o pedido vai SEMPRE para a multi-região «eu» do
// Google Vertex AI (aiplatform.eu.rep.googleapis.com), ou seja, o
// processamento fica na União Europeia. Não há caminho alternativo para a API
// direta da Anthropic (que não oferece processamento só na UE): se o Vertex
// não estiver configurado, a orientação simplesmente não é gerada.
//
// A IA recebe apenas o que selectAiInput deixou passar e responde num formato
// JSON fixo (structured outputs). A resposta é depois verificada em código
// (checkOutput); se não passar, não é mostrada.
//
// Configuração (variáveis de ambiente, só no servidor):
//   GOOGLE_VERTEX_PROJECT_ID   id do projeto Google Cloud
//   GOOGLE_VERTEX_CREDENTIALS  JSON da conta de serviço (segredo; com o papel
//                              «Vertex AI User» e o modelo Claude ativado no Model Garden)
import { AnthropicVertex } from "@anthropic-ai/vertex-sdk";
import { GoogleAuth } from "google-auth-library";
import {
  GUIDANCE_SCHEMA, checkOutput, systemPrompt, userPrompt,
  type AiInput, type GuidanceContent, type OutputProblem,
} from "./nutrition.rules";

export const NUTRITION_MODEL = "claude-opus-5-5";
/** Multi-região da UE no Vertex AI. Não mudar sem rever a política de privacidade. */
export const NUTRITION_REGION = "eu";

export type GenerationResult =
  | { kind: "ok"; content: GuidanceContent; model: string }
  | { kind: "refused" }
  | { kind: "invalid"; problems: OutputProblem[] };

function vertexConfig(): { projectId: string; credentials: Record<string, unknown> } | null {
  const projectId = process.env.GOOGLE_VERTEX_PROJECT_ID?.trim();
  const raw = process.env.GOOGLE_VERTEX_CREDENTIALS?.trim();
  if (!projectId || !raw) return null;
  try {
    const credentials = JSON.parse(raw) as Record<string, unknown>;
    return credentials && typeof credentials === "object" ? { projectId, credentials } : null;
  } catch {
    return null;
  }
}

/** A orientação com IA só está ativa com o Vertex AI (UE) configurado. */
export const isAnthropicConfigured = () => vertexConfig() !== null;

function euClient(): AnthropicVertex {
  const cfg = vertexConfig();
  if (!cfg) throw new Error("Vertex AI (UE) não configurado");
  return new AnthropicVertex({
    projectId: cfg.projectId,
    region: NUTRITION_REGION,
    googleAuth: new GoogleAuth({ credentials: cfg.credentials, scopes: "https://www.googleapis.com/auth/cloud-platform" }),
  });
}

async function once(client: AnthropicVertex, input: AiInput): Promise<GenerationResult> {
  const response = await client.messages.create({
    model: NUTRITION_MODEL,
    max_tokens: 16000,
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema: GUIDANCE_SCHEMA as unknown as Record<string, unknown> },
    },
    system: systemPrompt(input.lang),
    messages: [{ role: "user", content: userPrompt(input) }],
  });
  // Sem «fallback» noutro modelo (não existe no Vertex): uma recusa fica recusada.
  if (response.stop_reason === "refusal") return { kind: "refused" };
  const block = response.content.find((b) => b.type === "text");
  const text = block && block.type === "text" ? block.text : "";
  let parsed: GuidanceContent;
  try {
    parsed = JSON.parse(text) as GuidanceContent;
  } catch {
    return { kind: "invalid", problems: [{ kind: "empty" }] };
  }
  const problems = checkOutput(parsed, input.markers.map((m) => m.name));
  if (problems.length) return { kind: "invalid", problems };
  return { kind: "ok", content: { itens: parsed.itens, nota: parsed.nota }, model: response.model };
}

/** Gera a orientação; uma segunda tentativa se a primeira não passar nas verificações. */
export async function generateGuidance(input: AiInput): Promise<GenerationResult> {
  const client = euClient();
  const first = await once(client, input);
  if (first.kind !== "invalid") return first;
  const second = await once(client, input);
  return second.kind === "invalid" ? { kind: "invalid", problems: [...first.problems, ...second.problems] } : second;
}
