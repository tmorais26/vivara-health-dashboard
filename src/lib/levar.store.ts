// Lista «Para levar à consulta», guardada no telemóvel, no espaço da conta
// (o mesmo critério das análises carregadas: nunca se mistura entre contas).
import { uploadsOwner } from "./uploads.store";
import { parseItems, type LevarItem } from "./levar-consulta";

const KEY = "rv-levar-v1";
export const LEVAR_EVENT = "rv-levar-changed";
const key = () => { const o = uploadsOwner(); return o ? `${KEY}:${o}` : KEY; };

export function loadLevar(): LevarItem[] {
  if (typeof window === "undefined") return [];
  try { return parseItems(window.localStorage.getItem(key())); } catch { return []; }
}

export function saveLevar(list: LevarItem[]) {
  try { window.localStorage.setItem(key(), JSON.stringify(list)); } catch { /* modo privado */ }
  try { window.dispatchEvent(new Event(LEVAR_EVENT)); } catch { /* sem janela */ }
}
