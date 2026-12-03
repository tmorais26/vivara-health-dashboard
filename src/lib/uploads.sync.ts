// Cópia na conta das análises carregadas (conta real, com a sessão do utente).
// As regras estão na base de dados: cada pessoa só lê e escreve o que é seu
// (tabelas app_analises / app_definicoes, armazenamento «app-analises»).
// O telemóvel continua a ter a sua cópia; isto junta as duas.
import { supabase } from "@/integrations/supabase/client";
import * as store from "./uploads.store";
import type { StoredUpload } from "./uploads.store";

type Res<T = unknown> = PromiseLike<{ data: T; error: { message: string } | null }>;
// O cliente gerado ainda não conhece estas tabelas.
const sb = supabase as unknown as {
  from: (t: string) => {
    select: (c: string) => { eq: (k: string, v: string) => Res & { maybeSingle: () => Res } };
    upsert: (row: Record<string, unknown> | Record<string, unknown>[], o?: { onConflict: string }) => Res;
    delete: () => { eq: (k: string, v: string) => Res };
  };
  storage: {
    from: (b: string) => {
      upload: (path: string, file: Blob, o: { contentType: string; upsert: boolean }) => Res;
      download: (path: string) => Res<Blob | null>;
      remove: (paths: string[]) => Res;
      list: (prefix: string, o: { limit: number }) => Res<{ name: string }[] | null>;
    };
  };
};

const BUCKET = "app-analises";

interface Row { id: string; dados: StoredUpload | Record<string, never>; tem_ficheiro: boolean; apagada: boolean }

export async function getCopiaLigada(uid: string): Promise<boolean> {
  const { data, error } = await sb.from("app_definicoes").select("copia_analises").eq("user_id", uid).maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as { copia_analises?: boolean } | null;
  return row?.copia_analises ?? true;
}

/** Liga ou desliga a cópia. Desligar apaga a cópia da conta (fica só no telemóvel). */
export async function setCopiaLigada(uid: string, on: boolean): Promise<void> {
  const { error } = await sb.from("app_definicoes").upsert({ user_id: uid, copia_analises: on, atualizada_em: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
  if (on) return;
  const { error: delErr } = await sb.from("app_analises").delete().eq("user_id", uid);
  if (delErr) throw new Error(delErr.message);
  const { data: files } = await sb.storage.from(BUCKET).list(uid, { limit: 1000 });
  if (files?.length) await sb.storage.from(BUCKET).remove(files.map((f) => `${uid}/${f.name}`));
}

async function downloadFile(uid: string, u: StoredUpload): Promise<File | null> {
  const { data, error } = await sb.storage.from(BUCKET).download(`${uid}/${u.id}`);
  if (error || !data) return null;
  return new File([data], u.filename, { type: u.mime || data.type });
}

let running: Promise<SyncResult> | null = null;
export interface SyncResult { enviadas: number; recebidas: number; apagadas: number }

/**
 * Junta o telemóvel e a conta:
 * - o que só está no telemóvel vai para a conta (com o original, se houver);
 * - o que só está na conta vem para o telemóvel (o original só quando se abre);
 * - o que foi apagado num lado apaga-se no outro.
 */
export function syncUploads(uid: string): Promise<SyncResult> {
  if (running) return running;
  running = doSync(uid).finally(() => { running = null; });
  return running;
}

async function doSync(uid: string): Promise<SyncResult> {
  if (store.uploadsOwner() !== uid) return { enviadas: 0, recebidas: 0, apagadas: 0 };
  if (!(await getCopiaLigada(uid))) return { enviadas: 0, recebidas: 0, apagadas: 0 };

  const { data, error } = await sb.from("app_analises").select("id, dados, tem_ficheiro, apagada").eq("user_id", uid);
  if (error) throw new Error(error.message);
  const remote = new Map(((data as Row[] | null) ?? []).map((r) => [r.id, r]));
  const deleted = store.loadDeleted();
  let local = store.loadUploads();
  const res: SyncResult = { enviadas: 0, recebidas: 0, apagadas: 0 };

  // 1) Apagadas neste telemóvel → marcar apagadas na conta e tirar o original.
  if (deleted.length) {
    const now = new Date().toISOString();
    const { error: e } = await sb.from("app_analises").upsert(
      deleted.map((id) => ({ user_id: uid, id, dados: {}, tem_ficheiro: false, apagada: true, atualizada_em: now })), { onConflict: "user_id,id" });
    if (e) throw new Error(e.message);
    await sb.storage.from(BUCKET).remove(deleted.map((id) => `${uid}/${id}`));
    store.clearDeleted(deleted);
    for (const id of deleted) remote.set(id, { id, dados: {}, tem_ficheiro: false, apagada: true });
    res.apagadas += deleted.length;
  }

  // 2) Apagadas noutro telemóvel → sair daqui também.
  const goneHere = local.filter((u) => remote.get(u.id)?.apagada);
  if (goneHere.length) {
    for (const u of goneHere) await store.deleteFile(u.id);
    local = local.filter((u) => !remote.get(u.id)?.apagada);
    res.apagadas += goneHere.length;
  }

  // 3) Só na conta → trazer para o telemóvel.
  const localIds = new Set(local.map((u) => u.id));
  const incoming: StoredUpload[] = [];
  for (const r of remote.values()) {
    if (r.apagada || localIds.has(r.id) || !r.dados || !("id" in r.dados)) continue;
    incoming.push({ ...(r.dados as StoredUpload), hasFile: r.tem_ficheiro });
  }
  if (incoming.length || goneHere.length) {
    local = [...local, ...incoming].sort((a, b) => b.uploadedISO.localeCompare(a.uploadedISO));
    store.replaceUploads(local);
    res.recebidas = incoming.length;
  }

  // 4) Só no telemóvel → enviar para a conta (primeiro o original, depois o registo).
  for (const u of local) {
    if (remote.has(u.id)) continue;
    let temFicheiro = false;
    if (u.hasFile) {
      const f = await store.getLocalFile(u.id);
      if (f) {
        const { error: upErr } = await sb.storage.from(BUCKET).upload(`${uid}/${u.id}`, f, { contentType: f.type || u.mime, upsert: true });
        temFicheiro = !upErr;
      }
    }
    const { error: e } = await sb.from("app_analises").upsert(
      { user_id: uid, id: u.id, dados: { ...u, hasFile: false }, tem_ficheiro: temFicheiro, apagada: false, atualizada_em: new Date().toISOString() },
      { onConflict: "user_id,id" });
    if (e) throw new Error(e.message);
    res.enviadas++;
  }
  return res;
}

/** Liga a cópia à conta com sessão: ficheiros em falta vêm da conta. */
export function attachRemoteFiles(uid: string) {
  store.setRemoteFileFetcher(async (id) => {
    const u = store.loadUploads().find((x) => x.id === id);
    if (!u || !u.hasFile) return null;
    return downloadFile(uid, u);
  });
}
