// Onde fica o bloqueio da app: só neste telemóvel, uma chave por conta.
// Apagar os dados do dispositivo (rv-*) apaga também o bloqueio.
import { parseCfg, type LockCfg } from "./bloqueio";

const KEY = "rv-bloqueio-v1";
const OFERTA = "rv-bloqueio-oferta-v1";
export const LOCK_EVENT = "rv-bloqueio-mudou";

const k = (base: string, uid: string) => `${base}:${uid}`;

export function loadLock(uid: string): LockCfg | null {
  try { const raw = localStorage.getItem(k(KEY, uid)); return raw ? parseCfg(JSON.parse(raw)) : null; }
  catch { return null; }
}

export function saveLock(uid: string, cfg: LockCfg): void {
  try { localStorage.setItem(k(KEY, uid), JSON.stringify(cfg)); } catch { /* privado */ }
  try { window.dispatchEvent(new Event(LOCK_EVENT)); } catch { /* SSR */ }
}

export function clearLock(uid: string): void {
  try { localStorage.removeItem(k(KEY, uid)); } catch { /* privado */ }
  try { window.dispatchEvent(new Event(LOCK_EVENT)); } catch { /* SSR */ }
}

/** A pessoa já respondeu à sugestão de proteger a app (ativou ou disse «agora não»). */
export function ofertaRespondida(uid: string): boolean {
  try { return localStorage.getItem(k(OFERTA, uid)) === "1"; } catch { return true; }
}
export function marcarOferta(uid: string): void {
  try { localStorage.setItem(k(OFERTA, uid), "1"); } catch { /* privado */ }
}
