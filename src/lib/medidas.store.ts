// Onde ficam a altura e o peso introduzidos: na conta (Supabase, UE, só o
// próprio) numa conta real; neste telemóvel na demonstração.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { MedidasUtente } from "./medidas";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as SupabaseClient<any>;
const KEY = "rv-medidas-v1";
export const MEDIDAS_EVENT = "rv-medidas-mudaram";

export async function carregarMedidas(real: boolean, uid: string | null): Promise<MedidasUtente | null> {
  if (!real) {
    try { const raw = localStorage.getItem(KEY); return raw ? (JSON.parse(raw) as MedidasUtente) : null; } catch { return null; }
  }
  if (!uid) return null;
  const { data, error } = await db.from("app_medidas").select("altura_cm, peso_kg, atualizada_em").eq("user_id", uid).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return { altura_cm: data.altura_cm == null ? null : Number(data.altura_cm), peso_kg: data.peso_kg == null ? null : Number(data.peso_kg), atualizada_em: data.atualizada_em };
}

/** Guarda (ou apaga, se os dois vierem vazios). */
export async function guardarMedidas(real: boolean, uid: string | null, m: { altura_cm: number | null; peso_kg: number | null }): Promise<void> {
  const vazio = m.altura_cm == null && m.peso_kg == null;
  const agora = new Date().toISOString();
  if (!real) {
    try { if (vazio) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify({ ...m, atualizada_em: agora })); } catch { /* privado */ }
  } else {
    if (!uid) throw new Error("sem conta");
    const r = vazio
      ? await db.from("app_medidas").delete().eq("user_id", uid)
      : await db.from("app_medidas").upsert({ user_id: uid, ...m, atualizada_em: agora }, { onConflict: "user_id" });
    if (r.error) throw new Error(r.error.message);
  }
  try { window.dispatchEvent(new Event(MEDIDAS_EVENT)); } catch { /* SSR */ }
}
