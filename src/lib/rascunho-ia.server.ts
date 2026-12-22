// Rascunho do diário a partir da conversa da consulta (só servidor).
// 1) transcrição: AssemblyAI, região UE (ASSEMBLYAI_API_KEY); o áudio sai do nosso armazenamento
//    para o fornecedor e é apagado logo a seguir; a transcrição é apagada no fornecedor no fim;
// 2) rascunho S/O/A/P: Claude (ANTHROPIC_API_KEY), só com o texto da conversa;
// 3) fica só o rascunho, até o profissional o aprovar ou rejeitar.
import Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { MODELO } from "@/lib/resumo-ia.functions";

const AAI = "https://api.eu.assemblyai.com/v2";
const BUCKET = "gravacoes";

export type Soap = { s: string; o: string; a: string; p: string };

export const transcricaoConfigurada = () =>
  !!process.env.ASSEMBLYAI_API_KEY && !!process.env.ANTHROPIC_API_KEY;

async function aai(caminho: string, init: RequestInit = {}) {
  return fetch(`${AAI}${caminho}`, {
    ...init,
    headers: { authorization: process.env.ASSEMBLYAI_API_KEY!, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(60000),
  });
}

async function marcarErro(id: string, erro: string) {
  await supabaseAdmin
    .from("rascunhos_ia")
    .update({ estado: "erro", erro, transcricao_ref: null })
    .eq("id", id);
}

/** Apaga a gravação (se houver) e marca o rascunho com erro. */
export async function descartar(id: string, audioPath: string | null, erro: string) {
  if (audioPath) await supabaseAdmin.storage.from(BUCKET).remove([audioPath]);
  await supabaseAdmin
    .from("rascunhos_ia")
    .update({ estado: "erro", erro, audio_path: null, transcricao_ref: null })
    .eq("id", id);
}

/** Envia a gravação para transcrever e apaga-a do nosso armazenamento. */
export async function iniciarTranscricao(id: string, audioPath: string) {
  const { data: blob, error } = await supabaseAdmin.storage.from(BUCKET).download(audioPath);
  if (error || !blob) {
    await descartar(id, audioPath, "audio");
    return { estado: "erro" as const };
  }
  try {
    const up = await aai("/upload", {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: Buffer.from(await blob.arrayBuffer()),
    });
    const { upload_url } = (await up.json()) as { upload_url?: string };
    if (!up.ok || !upload_url) throw new Error(`upload ${up.status}`);
    const tr = await aai("/transcript", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ audio_url: upload_url, language_code: "pt", speaker_labels: true }),
    });
    const t = (await tr.json()) as { id?: string };
    if (!tr.ok || !t.id) throw new Error(`transcript ${tr.status}`);
    await supabaseAdmin
      .from("rascunhos_ia")
      .update({ transcricao_ref: t.id, audio_path: null })
      .eq("id", id);
    return { estado: "a_processar" as const };
  } catch (e) {
    console.error("[rascunho-ia] transcrição", e instanceof Error ? e.message : "falha");
    await marcarErro(id, "transcricao");
    return { estado: "erro" as const };
  } finally {
    // A gravação nunca fica guardada do nosso lado.
    await supabaseAdmin.from("rascunhos_ia").update({ audio_path: null }).eq("id", id);
    await supabaseAdmin.storage.from(BUCKET).remove([audioPath]);
  }
}

const SISTEMA = `És um assistente que ajuda um médico, em Portugal, a escrever a nota da consulta que acabou de fazer.
Recebes a transcrição automática da conversa entre o médico e o utente (pode ter erros de reconhecimento; os falantes vêm como A, B…).
Escreve em português de Portugal, em linguagem clínica concisa, no formato S/O/A/P:
- s (Subjetivo): queixas e contexto referidos pelo utente.
- o (Objetivo): o que o médico disse ter observado ou medido (sinais vitais, exame físico, resultados referidos).
- a (Avaliação): só a avaliação que o MÉDICO disse em voz alta. Não acrescentes diagnósticos, hipóteses nem interpretações tuas.
- p (Plano): só o que o médico disse que vai fazer ou pediu (exames, medicação, seguimento, conselhos).
Regras:
- Usa só o que está na conversa. Não inventes valores, doses, datas nem nomes de medicamentos.
- Se algo for ambíguo ou mal percebido, escreve-o com «[confirmar]».
- Se uma secção não tiver conteúdo na conversa, deixa-a vazia.
- Não incluas o nome do utente nem dados de identificação.
- Pontos curtos, uma ideia por linha (podes usar «- » no início).`;

const ESQUEMA = {
  type: "object",
  properties: {
    s: { type: "string" },
    o: { type: "string" },
    a: { type: "string" },
    p: { type: "string" },
  },
  required: ["s", "o", "a", "p"],
  additionalProperties: false,
} as const;

async function gerarSoap(conversa: string): Promise<Soap | null> {
  const client = new Anthropic();
  const pedido = {
    model: MODELO,
    max_tokens: 16000,
    output_config: {
      effort: "low" as const,
      format: { type: "json_schema" as const, schema: ESQUEMA },
    },
    system: SISTEMA,
    messages: [{ role: "user" as const, content: conversa.slice(0, 120000) }],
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
  return JSON.parse(t.text) as Soap;
}

/** Vê se a transcrição terminou; se sim, prepara o rascunho e apaga a transcrição no fornecedor. */
export async function verificarTranscricao(id: string, ref: string) {
  const r = await aai(`/transcript/${encodeURIComponent(ref)}`);
  const t = (await r.json().catch(() => ({}))) as {
    status?: string;
    text?: string;
    utterances?: { speaker: string; text: string }[];
  };
  if (!r.ok || t.status === "error") {
    await aai(`/transcript/${encodeURIComponent(ref)}`, { method: "DELETE" }).catch(() => null);
    await marcarErro(id, "transcricao");
    return { estado: "erro" as const };
  }
  if (t.status !== "completed") return { estado: "a_processar" as const };

  const conversa = t.utterances?.length
    ? t.utterances.map((u) => `${u.speaker}: ${u.text}`).join("\n")
    : (t.text ?? "");
  try {
    const soap = conversa.trim() ? await gerarSoap(conversa) : null;
    if (!soap) {
      await marcarErro(id, conversa.trim() ? "rascunho" : "vazio");
      return { estado: "erro" as const };
    }
    await supabaseAdmin
      .from("rascunhos_ia")
      .update({ estado: "pendente", conteudo: soap, transcricao_ref: null })
      .eq("id", id);
    return { estado: "pendente" as const, conteudo: soap };
  } catch (e) {
    console.error(
      "[rascunho-ia] rascunho",
      e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : "falha",
    );
    await marcarErro(id, "rascunho");
    return { estado: "erro" as const };
  } finally {
    // A transcrição não fica no fornecedor.
    await aai(`/transcript/${encodeURIComponent(ref)}`, { method: "DELETE" }).catch(() => null);
  }
}

/**
 * Gravações que ficaram para trás (o browser fechou antes de a transcrição começar, ou a
 * transcrição nunca terminou): apaga o áudio e marca o rascunho com erro. Com `autorId`, só as
 * desse profissional; sem, todas (tarefa diária).
 */
export async function limparPendurados(autorId?: string) {
  const limite = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  let q = supabaseAdmin
    .from("rascunhos_ia")
    .select("id, audio_path, transcricao_ref")
    .eq("estado", "a_processar")
    .lt("criado_em", limite)
    .limit(200);
  if (autorId) q = q.eq("autor_id", autorId);
  const { data } = await q;
  for (const r of data ?? []) {
    if (r.transcricao_ref)
      await aai(`/transcript/${encodeURIComponent(r.transcricao_ref)}`, {
        method: "DELETE",
      }).catch(() => null);
    await descartar(r.id, r.audio_path, "expirado");
  }
  return (data ?? []).length;
}
