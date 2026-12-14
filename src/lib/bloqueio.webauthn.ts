// Face ID / impressão digital através do autenticador do próprio telemóvel
// (WebAuthn, "platform authenticator"). Serve só para destrancar a app neste
// aparelho: a credencial nunca sai do telemóvel e não entra na conta.
import { b64url, unb64url } from "./bloqueio";

/** O telemóvel tem Face ID / impressão digital disponível para o navegador? */
export async function bioDisponivel(): Promise<boolean> {
  try {
    if (typeof window === "undefined" || !window.PublicKeyCredential || !navigator.credentials) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}

const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));

// Enquanto o pedido de Face ID está no ecrã (e logo a seguir), a página pode
// perder o foco; isso não conta como «saiu da app».
let ocupadoAte = 0;
export const bioOcupado = () => Date.now() < ocupadoAte;
async function comPausa<T>(fn: () => Promise<T>): Promise<T> {
  ocupadoAte = Number.MAX_SAFE_INTEGER;
  try { return await fn(); } finally { ocupadoAte = Date.now() + 2000; }
}

/** Regista o Face ID neste telemóvel. Devolve o id da credencial, ou null se a pessoa cancelar. */
export async function registarBio(nome: string): Promise<string | null> {
  try {
    const cred = await comPausa(() => navigator.credentials.create({
      publicKey: {
        challenge: rnd(32),
        rp: { name: "Vivara" },
        // Identificador aleatório: não leva o id da conta para o autenticador.
        user: { id: rnd(16), name: nome || "Vivara", displayName: nome || "Vivara" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
        timeout: 60_000,
        attestation: "none",
      },
    })) as PublicKeyCredential | null;
    return cred ? b64url(new Uint8Array(cred.rawId)) : null;
  } catch { return null; }
}

/** Pede o Face ID. true só se o telemóvel confirmou a pessoa. */
export async function verificarBio(credId: string): Promise<boolean> {
  try {
    const res = await comPausa(() => navigator.credentials.get({
      publicKey: {
        challenge: rnd(32),
        allowCredentials: [{ type: "public-key", id: unb64url(credId) as BufferSource, transports: ["internal"] }],
        userVerification: "required",
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!res) return false;
    const flags = new Uint8Array((res.response as AuthenticatorAssertionResponse).authenticatorData)[32];
    return (flags & 0x04) !== 0; // UV: o telemóvel verificou a pessoa
  } catch { return false; }
}
