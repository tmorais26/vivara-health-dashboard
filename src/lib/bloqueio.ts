// Bloqueio da app neste telemóvel: código de 6 dígitos e, se o telemóvel tiver,
// Face ID / impressão digital (WebAuthn, autenticador do próprio aparelho).
// É um cadeado local: não substitui a palavra-passe da conta. Num telemóvel
// novo, entra-se sempre com email e palavra-passe.
//
// O código nunca fica guardado: guarda-se só um resumo PBKDF2-SHA256 com sal.

export const PIN_LEN = 6;
export const MAX_FALHAS = 5;
export const MINUTOS_OPCOES = [0, 1, 5, 15] as const;

export interface LockCfg {
  v: 1;
  salt: string;          // base64
  hash: string;          // base64 (PBKDF2)
  iter: number;
  bio: string | null;    // id da credencial WebAuthn (base64url), se ativado
  minutos: number;       // bloqueia depois de X minutos fora da app (0 = sempre)
  falhas: number;
}

/** Código aceitável: 6 dígitos, não todos iguais, não uma sequência simples. */
export function pinFraco(pin: string): "formato" | "fraco" | null {
  if (!new RegExp(`^\\d{${PIN_LEN}}$`).test(pin)) return "formato";
  if (/^(\d)\1+$/.test(pin)) return "fraco";
  const asc = "01234567890123456789", desc = "98765432109876543210";
  if (asc.includes(pin) || desc.includes(pin)) return "fraco";
  return null;
}

/** Bloqueia ao voltar? (fora há pelo menos `minutos`; 0 = sempre que sai) */
export function deveBloquear(saiuEm: number | null, agora: number, minutos: number): boolean {
  if (saiuEm == null) return false;
  return agora - saiuEm >= Math.max(0, minutos) * 60_000;
}

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (u: Uint8Array) => b64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64url = (s: string) => unb64(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));

async function derivar(pin: string, salt: Uint8Array, iter: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: iter }, key, 256);
  return b64(new Uint8Array(bits));
}

export async function novaConfig(pin: string, minutos = 5): Promise<LockCfg> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iter = 150_000;
  return { v: 1, salt: b64(salt), hash: await derivar(pin, salt, iter), iter, bio: null, minutos, falhas: 0 };
}

/** Compara em tempo constante (o que for possível em JS). */
export async function confere(pin: string, cfg: LockCfg): Promise<boolean> {
  const h = await derivar(pin, unb64(cfg.salt), cfg.iter);
  if (h.length !== cfg.hash.length) return false;
  let d = 0;
  for (let i = 0; i < h.length; i++) d |= h.charCodeAt(i) ^ cfg.hash.charCodeAt(i);
  return d === 0;
}

export function parseCfg(v: unknown): LockCfg | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.v !== 1 || typeof o.salt !== "string" || typeof o.hash !== "string" || typeof o.iter !== "number") return null;
  return {
    v: 1, salt: o.salt, hash: o.hash, iter: o.iter,
    bio: typeof o.bio === "string" && o.bio ? o.bio : null,
    minutos: typeof o.minutos === "number" && (MINUTOS_OPCOES as readonly number[]).includes(o.minutos) ? o.minutos : 5,
    falhas: typeof o.falhas === "number" && o.falhas >= 0 ? Math.min(o.falhas, MAX_FALHAS) : 0,
  };
}
