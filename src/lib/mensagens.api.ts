// Mensagens com a clínica, com a sessão do utente. As regras de acesso estão
// no portal: o utente só lê e escreve na conversa da sua ficha, e só escreve
// se a clínica a tiver ativa. As mensagens novas chegam em tempo real.
import { supabase } from "@/integrations/supabase/client";
import { asConversas, asMensagem, asMensagens, caminhoAnexo, type Anexo, type Conversa, type Mensagem } from "./mensagens";

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
// O cliente gerado não conhece estas tabelas e funções do portal.
const sb = supabase as unknown as {
  rpc: Rpc;
  from: (t: string) => {
    select: (c: string) => {
      eq: (k: string, v: string) => { order: (k: string, o: { ascending: boolean }) => { limit: (n: number) => PromiseLike<{ data: unknown; error: { message: string } | null }> } };
    };
  };
  storage: {
    from: (b: string) => {
      upload: (path: string, file: File, o: { contentType: string; upsert: boolean }) => PromiseLike<{ error: { message: string } | null }>;
      createSignedUrl: (path: string, seconds: number) => PromiseLike<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
    };
  };
  channel: (name: string) => {
    on: (ev: string, filter: Record<string, string>, cb: (p: { new: unknown }) => void) => { subscribe: () => unknown };
  };
  removeChannel: (ch: unknown) => unknown;
};

const BUCKET = "chat-anexos";

export async function minhasConversas(): Promise<Conversa[]> {
  const { data, error } = await sb.rpc("minhas_conversas");
  if (error) throw new Error(error.message);
  return asConversas(data);
}

export async function lerMensagens(utenteId: string): Promise<Mensagem[]> {
  const { data, error } = await sb.from("chat_mensagens").select("id, do_utente, texto, anexos, criada_em")
    .eq("utente_id", utenteId).order("criada_em", { ascending: false }).limit(300);
  if (error) throw new Error(error.message);
  return asMensagens(data);
}

export async function enviarMensagem(utenteId: string, texto: string, anexos: Anexo[]): Promise<string> {
  const { data, error } = await sb.rpc("enviar_mensagem_app", { p_utente: utenteId, p_texto: texto, p_anexos: anexos });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function carregarAnexo(espacoId: string, utenteId: string, file: File): Promise<Anexo> {
  const unico = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now());
  const path = caminhoAnexo(espacoId, utenteId, file.name, unico);
  const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(error.message);
  return { path, nome: file.name, tipo: file.type, tamanho: file.size };
}

/** Ligação temporária (5 min) para abrir um anexo. */
export async function abrirAnexo(path: string): Promise<string> {
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 300);
  if (error || !data) throw new Error(error?.message ?? "sem ligação");
  return data.signedUrl;
}

/** Recebe as mensagens novas desta conversa. Devolve a função para parar. */
export function ouvirMensagens(utenteId: string, onNova: (m: Mensagem) => void): () => void {
  const ch = sb.channel(`chat-${utenteId}`).on(
    "postgres_changes",
    { event: "INSERT", schema: "public", table: "chat_mensagens", filter: `utente_id=eq.${utenteId}` },
    (p) => { const m = asMensagem(p.new); if (m) onNova(m); },
  ).subscribe();
  return () => { sb.removeChannel(ch); };
}
