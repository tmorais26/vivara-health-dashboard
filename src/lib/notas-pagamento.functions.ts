import Anthropic from "@anthropic-ai/sdk";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Leitura de notas de pagamento das seguradoras (PDF ou imagem) com IA.
// Só extrai as linhas da nota; a associação às consultas é feita no browser, com os dados
// que a clínica já tem, para não enviar a lista de utentes ao serviço de IA.

export type LinhaNota = {
  data: string;
  nome: string;
  beneficiario: string;
  autorizacao: string;
  descricao: string;
  valor: number;
};
export type NotaPagamento = {
  referencia: string;
  data: string;
  valorTotal: number;
  linhas: LinhaNota[];
};
export type RespostaNota =
  | { estado: "ok"; nota: NotaPagamento }
  | { estado: "nao_configurado" | "sem_acesso" | "invalido" | "erro" };

const MODELO = "claude-opus-5-5";
const TIPOS = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
type Tipo = (typeof TIPOS)[number];
const MAX_BYTES = 8 * 1024 * 1024;

const SISTEMA = `Extrais dados de notas de pagamento (avisos de pagamento, notas de liquidação) enviadas por seguradoras e subsistemas de saúde a clínicas em Portugal.
Copia os dados tal como aparecem no documento; não os completes nem os inventes.

- referencia: n.º da nota, do lote, da transferência ou do documento; "" se não houver.
- data: data do pagamento em AAAA-MM-DD; "" se não houver.
- valorTotal: valor total pago (líquido transferido) em euros; 0 se não houver.
- linhas: uma por ato ou consulta paga. Para cada uma:
  - data: data do ato em AAAA-MM-DD ("" se não houver);
  - nome: nome do beneficiário/utente como aparece ("" se não houver);
  - beneficiario: n.º de beneficiário, apólice ou cartão ("" se não houver);
  - autorizacao: n.º de autorização ou processo ("" se não houver);
  - descricao: ato, código ou descrição curta ("" se não houver);
  - valor: valor pago pela entidade nessa linha, em euros (0 se recusado ou não pago).
Valores com vírgula decimal (ex.: 37,50) convertem-se para número (37.5).`;

const ESQUEMA = {
  type: "object",
  properties: {
    referencia: { type: "string" },
    data: { type: "string" },
    valorTotal: { type: "number" },
    linhas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          data: { type: "string" },
          nome: { type: "string" },
          beneficiario: { type: "string" },
          autorizacao: { type: "string" },
          descricao: { type: "string" },
          valor: { type: "number" },
        },
        required: ["data", "nome", "beneficiario", "autorizacao", "descricao", "valor"],
        additionalProperties: false,
      },
    },
  },
  required: ["referencia", "data", "valorTotal", "linhas"],
  additionalProperties: false,
} as const;

export const lerNotaPagamento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: { espacoId: string; tipo: string; base64: string }) => {
    if (
      typeof x?.espacoId !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(x.espacoId) ||
      typeof x.base64 !== "string" ||
      !TIPOS.includes(x.tipo as Tipo)
    )
      throw new Error("Dados inválidos");
    return { espacoId: x.espacoId, tipo: x.tipo as Tipo, base64: x.base64 };
  })
  .handler(async ({ data, context }): Promise<RespostaNota> => {
    if (!process.env.ANTHROPIC_API_KEY) return { estado: "nao_configurado" };
    if (data.base64.length > Math.ceil((MAX_BYTES * 4) / 3) + 4) return { estado: "invalido" };

    // Só a faturação de uma clínica (administração ou administrativos).
    const { data: m } = await context.supabase
      .from("membros")
      .select("estado, papel_admin, funcao, espacos(tipo)")
      .eq("espaco_id", data.espacoId)
      .eq("user_id", context.userId)
      .maybeSingle();
    const membro = m as unknown as {
      estado: string;
      papel_admin: string | null;
      funcao: string | null;
      espacos: { tipo: string } | null;
    } | null;
    if (
      !membro ||
      membro.estado !== "ativo" ||
      !(membro.papel_admin || membro.funcao === "administrativo") ||
      membro.espacos?.tipo !== "clinica"
    )
      return { estado: "sem_acesso" };

    const anexo =
      data.tipo === "application/pdf"
        ? {
            type: "document" as const,
            source: { type: "base64" as const, media_type: data.tipo, data: data.base64 },
          }
        : {
            type: "image" as const,
            source: { type: "base64" as const, media_type: data.tipo, data: data.base64 },
          };

    try {
      const client = new Anthropic();
      const pedido = {
        model: MODELO,
        max_tokens: 16000,
        output_config: {
          effort: "low" as const,
          format: { type: "json_schema" as const, schema: ESQUEMA },
        },
        system: SISTEMA,
        messages: [
          {
            role: "user" as const,
            content: [
              anexo,
              { type: "text" as const, text: "Extrai os dados desta nota de pagamento." },
            ],
          },
        ],
      };
      // Com fallback automático para outro modelo se este recusar; se a API não aceitar a
      // combinação de opções, repete o pedido simples.
      const resposta = await client.beta.messages
        .create({ ...pedido, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
        .catch((e: unknown) => {
          if (e instanceof Anthropic.BadRequestError) return client.beta.messages.create(pedido);
          throw e;
        });
      if (resposta.stop_reason === "refusal" || resposta.stop_reason === "max_tokens")
        return { estado: "erro" };
      const texto = resposta.content.find((b) => b.type === "text");
      if (!texto || texto.type !== "text") return { estado: "erro" };
      const nota = JSON.parse(texto.text) as NotaPagamento;
      return { estado: "ok", nota };
    } catch (e) {
      console.error(
        "[nota-pagamento]",
        e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : "falha",
      );
      return { estado: "erro" };
    }
  });
