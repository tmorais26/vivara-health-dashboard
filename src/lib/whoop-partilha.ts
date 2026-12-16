// Partilha dos dados da Whoop com a equipa clínica de cada ficha (portal).
// Só há partilha quando o utente a liga aqui; ligar a Whoop não chega.
// As funções vivem na base de dados do portal: partilhas_whoop_app e
// definir_partilha_whoop. O texto mostrado fica guardado, tal como foi visto.
import { supabase } from "@/integrations/supabase/client";

export interface PartilhaWhoop { utente_id: string; espaco_nome: string; profissionais: string; partilhada: boolean; alterada_em: string | null }
export type RespostaPartilha = "ok" | "nao_ligada" | "texto_em_falta" | "erro";

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase as unknown as { rpc: Rpc }).rpc(fn, args);

export async function listarPartilhas(): Promise<PartilhaWhoop[]> {
  const { data, error } = await rpc("partilhas_whoop_app");
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as PartilhaWhoop[]) : [];
}

export async function definirPartilha(utente: string, partilhar: boolean, texto?: string): Promise<RespostaPartilha> {
  const args: Record<string, unknown> = { p_utente: utente, p_partilhar: partilhar };
  if (partilhar) args.p_texto = texto ?? "";
  const { data, error } = await rpc("definir_partilha_whoop", args);
  if (error) return "erro";
  return data === "ok" || data === "nao_ligada" || data === "texto_em_falta" ? data : "erro";
}

/** «A», «A e B», «A, B e C». */
export function juntarNomes(lista: string, lang: "pt" | "en" = "pt"): string {
  const n = lista.split(",").map((x) => x.trim()).filter(Boolean);
  if (n.length <= 1) return n[0] ?? "";
  const e = lang === "en" ? " and " : " e ";
  return `${n.slice(0, -1).join(", ")}${e}${n[n.length - 1]}`;
}

/** Texto aprovado do pedido de autorização (é este que fica guardado). */
export function textoPartilha(p: Pick<PartilhaWhoop, "profissionais" | "espaco_nome">, lang: "pt" | "en" = "pt"): string {
  const quem = juntarNomes(p.profissionais, lang) || p.espaco_nome;
  return lang === "en"
    ? `Do you authorise ${quem} to see your Whoop data (recovery, HRV, resting HR, SpO2, temperature, sleep, strain and workouts)? You can stop sharing at any time.`
    : `Autoriza ${quem} a ver os dados da sua Whoop (recuperação, HRV, FC em repouso, SpO2, temperatura, sono, strain e treinos)? Pode deixar de partilhar a qualquer momento.`;
}
