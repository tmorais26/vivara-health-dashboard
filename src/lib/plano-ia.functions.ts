// Rascunho do plano do utente a partir das notas que o próprio profissional escreveu na consulta.
// A IA só organiza em passos o que está nas notas: não acrescenta tratamentos, doses nem datas.
// O rascunho fica na fila «Validações» (só o autor o vê) até ser aprovado, editado ou rejeitado.
import Anthropic from "@anthropic-ai/sdk";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MODELO } from "@/lib/resumo-ia.functions";

export const TIPOS_PASSO = ["medicacao", "habito", "analise", "consulta", "outro"] as const;
export type TipoPasso = (typeof TIPOS_PASSO)[number];
export type PassoProposto = {
  tipo: TipoPasso;
  texto: string;
  frequencia: string;
  data_alvo: string;
};

export type RespostaPlanoIa =
  | { estado: "pendente"; rascunhoId: string; passos: PassoProposto[] }
  | { estado: "nao_configurado" | "desligado" | "sem_acesso" | "sem_notas" | "vazio" | "erro" };

const SISTEMA = `Ajudas um médico, em Portugal, a passar para a app do utente o plano que ELE PRÓPRIO combinou na consulta.
Recebes as notas da consulta escritas pelo médico (e a data da consulta). Devolves uma lista de passos curtos, em português de Portugal, dirigidos ao utente (tratamento por «você» implícito, frases no infinitivo: «Tomar…», «Caminhar…», «Repetir…»).

Regras obrigatórias:
- Usa SÓ o que o médico escreveu nas notas, sobretudo no Plano. Não acrescentes medicamentos, suplementos, doses, exames, conselhos nem datas que não estejam escritos.
- Não interpretes resultados nem dês diagnósticos. Não copies a avaliação clínica para os passos.
- Mantém as doses e as frequências exatamente como escritas. Se algo for ambíguo, acrescenta «[confirmar]» ao texto.
- Se o médico escreveu um prazo relativo («repetir em 3 meses», «voltar daqui a 6 semanas»), converte-o numa data (AAAA-MM-DD) a partir da data da consulta. Se não há prazo, data_alvo fica "".
- tipo: "medicacao" (medicamento ou suplemento), "habito" (exercício, alimentação, sono…), "analise" (análises ou exames a fazer), "consulta" (próxima consulta ou consulta com outro profissional), "outro".
- frequencia: como escrito («1 vez por dia», «3 vezes por semana»), ou "".
- Não incluas o nome do utente nem dados de identificação.
- Se as notas não têm nenhum passo para o utente, devolve a lista vazia.
- No máximo 12 passos.`;

const ESQUEMA = {
  type: "object",
  properties: {
    passos: {
      type: "array",
      items: {
        type: "object",
        properties: {
          tipo: { type: "string", enum: [...TIPOS_PASSO] },
          texto: { type: "string" },
          frequencia: { type: "string" },
          data_alvo: { type: "string" },
        },
        required: ["tipo", "texto", "frequencia", "data_alvo"],
        additionalProperties: false,
      },
    },
  },
  required: ["passos"],
  additionalProperties: false,
} as const;

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Valida e limpa o que vem do modelo (ou do browser, ao aprovar). */
export function limparPassos(x: unknown): PassoProposto[] {
  if (!Array.isArray(x)) return [];
  return x
    .slice(0, 20)
    .map((p) => {
      const o = (p ?? {}) as Record<string, unknown>;
      const tipo = TIPOS_PASSO.includes(o.tipo as TipoPasso) ? (o.tipo as TipoPasso) : "outro";
      const texto = typeof o.texto === "string" ? o.texto.trim().slice(0, 300) : "";
      const frequencia = typeof o.frequencia === "string" ? o.frequencia.trim().slice(0, 80) : "";
      const d = typeof o.data_alvo === "string" ? o.data_alvo.trim() : "";
      const data_alvo = DATA.test(d) && !Number.isNaN(Date.parse(d)) ? d : "";
      return { tipo, texto, frequencia, data_alvo };
    })
    .filter((p) => p.texto.length > 0);
}

async function gerar(notas: string, dataConsulta: string): Promise<PassoProposto[] | null> {
  const client = new Anthropic();
  const pedido = {
    model: MODELO,
    max_tokens: 8000,
    output_config: {
      effort: "low" as const,
      format: { type: "json_schema" as const, schema: ESQUEMA },
    },
    system: SISTEMA,
    messages: [
      {
        role: "user" as const,
        content: `Data da consulta: ${dataConsulta}\n\nNotas do médico:\n${notas.slice(0, 40000)}`,
      },
    ],
  };
  const r = await client.beta.messages
    .create({ ...pedido, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
    .catch((e: unknown) => {
      if (e instanceof Anthropic.BadRequestError) return client.beta.messages.create(pedido);
      throw e;
    });
  if (r.stop_reason === "refusal" || r.stop_reason === "max_tokens") return null;
  const t = r.content.find((b) => b.type === "text");
  if (!t || t.type !== "text") return null;
  return limparPassos((JSON.parse(t.text) as { passos?: unknown }).passos);
}

// Está configurada a IA no servidor?
export const estadoPlanoIa = createServerFn({ method: "GET" }).handler(async () => ({
  configurada: !!process.env.ANTHROPIC_API_KEY,
}));

export const sugerirPlano = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { consultaId: string }) => {
    if (typeof d?.consultaId !== "string" || !/^[0-9a-f-]{36}$/i.test(d.consultaId))
      throw new Error("Dados inválidos");
    return { consultaId: d.consultaId };
  })
  .handler(async ({ data, context }): Promise<RespostaPlanoIa> => {
    if (!process.env.ANTHROPIC_API_KEY) return { estado: "nao_configurado" };
    const sb = context.supabase;

    // Com a sessão do profissional: só lê o que ele já pode ver.
    const { data: c } = await sb
      .from("consultas")
      .select("id, espaco_id, utente_id, inicio")
      .eq("id", data.consultaId)
      .maybeSingle();
    if (!c?.utente_id) return { estado: "sem_acesso" };
    const [{ data: espaco }, { data: eu }] = await Promise.all([
      sb.from("espacos").select("ia_plano").eq("id", c.espaco_id).maybeSingle(),
      sb
        .from("membros")
        .select("id, funcao")
        .eq("espaco_id", c.espaco_id)
        .eq("user_id", context.userId)
        .eq("estado", "ativo")
        .maybeSingle(),
    ]);
    if (!espaco?.ia_plano) return { estado: "desligado" };
    if (!eu || !["medico", "profissional"].includes(eu.funcao)) return { estado: "sem_acesso" };

    // Só as notas do próprio profissional nesta consulta.
    const { data: notas } = await sb
      .from("diarios")
      .select("texto, criado_em")
      .eq("consulta_id", c.id)
      .eq("autor_id", eu.id)
      .order("criado_em");
    const texto = (notas ?? [])
      .map((n) => n.texto)
      .join("\n\n")
      .trim();
    if (!texto) return { estado: "sem_notas" };

    let passos: PassoProposto[] | null;
    try {
      passos = await gerar(texto, c.inicio.slice(0, 10));
    } catch (e) {
      console.error(
        "[plano-ia]",
        e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : "falha",
      );
      return { estado: "erro" };
    }
    if (!passos) return { estado: "erro" };
    if (passos.length === 0) return { estado: "vazio" };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: r, error } = await supabaseAdmin
      .from("rascunhos_ia")
      .insert({
        espaco_id: c.espaco_id,
        utente_id: c.utente_id,
        consulta_id: c.id,
        autor_id: eu.id,
        tipo: "plano",
        estado: "pendente",
        conteudo: { passos },
        consentimento_texto: null,
      })
      .select("id")
      .single();
    if (error || !r) return { estado: "erro" };
    await supabaseAdmin.from("auditoria").insert({
      espaco_id: c.espaco_id,
      user_id: context.userId,
      acao: "rascunho_ia_criado",
      alvo: c.utente_id,
      detalhe: { rascunho: r.id, tipo: "plano" },
    });
    return { estado: "pendente", rascunhoId: r.id, passos };
  });
