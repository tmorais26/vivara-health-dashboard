// Assinatura e vinheta do profissional (imagens privadas, só o próprio as vê).
// Usadas no PDF das declarações, que é gerado no browser de quem emite.
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export const BUCKET_IDENTIDADE = "identidade-profissional";
export const TAMANHO_MAX_IMAGEM = 1024 * 1024;

export type IdentidadeProfissional = Tables<"identidade_profissional">;
export type ImagemPdf = {
  dataUrl: string;
  largura: number;
  altura: number;
  formato: "PNG" | "JPEG";
};
export type IdentidadePdf = { assinatura: ImagemPdf | null; vinheta: ImagemPdf | null };

export async function lerIdentidade(userId: string): Promise<IdentidadeProfissional | null> {
  const { data } = await supabase
    .from("identidade_profissional")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  return data ?? null;
}

function blobParaDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}

function dimensoes(dataUrl: string): Promise<{ largura: number; altura: number }> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res({ largura: img.naturalWidth, altura: img.naturalHeight });
    img.onerror = () => rej(new Error("imagem inválida"));
    img.src = dataUrl;
  });
}

export async function imagemDeFicheiro(b: Blob): Promise<ImagemPdf> {
  const dataUrl = await blobParaDataUrl(b);
  const { largura, altura } = await dimensoes(dataUrl);
  return { dataUrl, largura, altura, formato: b.type === "image/jpeg" ? "JPEG" : "PNG" };
}

async function baixar(path: string | null): Promise<ImagemPdf | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from(BUCKET_IDENTIDADE).download(path);
  if (!data) return null;
  try {
    return await imagemDeFicheiro(data);
  } catch {
    return null;
  }
}

// Imagens a pôr no PDF, conforme as escolhas do profissional.
export async function identidadeParaPdf(userId: string): Promise<IdentidadePdf> {
  const id = await lerIdentidade(userId);
  if (!id) return { assinatura: null, vinheta: null };
  const [assinatura, vinheta] = await Promise.all([
    id.usar_assinatura ? baixar(id.assinatura_path) : Promise.resolve(null),
    id.usar_vinheta ? baixar(id.vinheta_path) : Promise.resolve(null),
  ]);
  return { assinatura, vinheta };
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const urlVerificacao = (codigo: string) =>
  `${typeof window !== "undefined" ? window.location.origin : ""}/verificar/${codigo}`;
