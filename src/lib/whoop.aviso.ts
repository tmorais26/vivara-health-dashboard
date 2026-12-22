// Avisos (webhooks) da Whoop: confirmar que vêm mesmo da Whoop.
// A Whoop assina cada aviso com HMAC-SHA256 do carimbo temporal seguido do
// corpo, com o «client secret» da app, em base64 (cabeçalhos
// X-WHOOP-Signature e X-WHOOP-Signature-Timestamp).
import { createHmac, timingSafeEqual } from "node:crypto";

export const AVISO_VALIDADE_MS = 15 * 60_000;

export function assinaturaWhoop(segredo: string, carimbo: string, corpo: string): string {
  return createHmac("sha256", segredo).update(carimbo + corpo).digest("base64");
}

/** Assinatura certa e aviso recente (protege contra repetições antigas). */
export function avisoValido(segredo: string, carimbo: string | null, corpo: string, assinatura: string | null, agora = Date.now()): boolean {
  if (!segredo || !carimbo || !assinatura) return false;
  const t = Number(carimbo);
  if (!Number.isFinite(t) || Math.abs(agora - t) > AVISO_VALIDADE_MS) return false;
  const a = Buffer.from(assinaturaWhoop(segredo, carimbo, corpo));
  const b = Buffer.from(assinatura.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface AvisoWhoop { userId: string; id: string; tipo: "recovery" | "sleep" | "workout"; apagado: boolean }

/** Corpo do aviso → o que interessa. null se não for um aviso conhecido. */
export function lerAviso(corpo: string): AvisoWhoop | null {
  try {
    const o = JSON.parse(corpo) as { user_id?: unknown; id?: unknown; type?: unknown };
    const m = typeof o.type === "string" ? o.type.match(/^(recovery|sleep|workout)\.(updated|deleted)$/) : null;
    if (!m || o.user_id == null || o.id == null) return null;
    return { userId: String(o.user_id), id: String(o.id), tipo: m[1] as AvisoWhoop["tipo"], apagado: m[2] === "deleted" };
  } catch { return null; }
}
