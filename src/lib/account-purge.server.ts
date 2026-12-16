// Apagamento de contas: a parte que o SQL não consegue fazer.
// Os ficheiros do armazenamento (originais da cópia das análises) só se apagam
// pela API de armazenamento; apagar a linha em storage.objects deixaria o
// ficheiro órfão. Por isso o servidor apaga-os antes de apagar o utilizador.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { pararCobranca } from "./subscricao.server";
import { apagarWhoop } from "./whoop.conta.server";

const BUCKET = "app-analises";

export async function removeAnaliseFiles(uid: string): Promise<number> {
  let n = 0;
  for (let i = 0; i < 50; i++) {
    const { data: files, error } = await supabaseAdmin.storage.from(BUCKET).list(uid, { limit: 1000 });
    if (error) throw new Error(`${BUCKET} list: ${error.message}`);
    if (!files?.length) break;
    const { error: rmErr } = await supabaseAdmin.storage.from(BUCKET).remove(files.map((f) => `${uid}/${f.name}`));
    if (rmErr) throw new Error(`${BUCKET} remove: ${rmErr.message}`);
    n += files.length;
  }
  return n;
}

/** Contas encerradas cuja janela de exportação acabou: ficheiros, utilizador, registo. */
export async function purgeDueAccounts(): Promise<{ apagadas: number; erros: number }> {
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin.from("account_closures")
    .select("id, user_id").is("deleted_at", null).lte("export_until", now).limit(200);
  if (error) throw new Error(`account_closures: ${error.message}`);
  let apagadas = 0, erros = 0;
  for (const c of data ?? []) {
    try {
      await pararCobranca(c.user_id, "conta_apagada");
      await removeAnaliseFiles(c.user_id);
      await apagarWhoop(c.user_id).catch((e) => console.error("[purge] whoop", e instanceof Error ? e.message : e));
      const { error: delErr } = await supabaseAdmin.auth.admin.deleteUser(c.user_id);
      if (delErr && !/not.?found/i.test(delErr.message)) throw new Error(delErr.message);
      await supabaseAdmin.from("account_closures").update({ deleted_at: new Date().toISOString() }).eq("id", c.id);
      apagadas++;
    } catch (e) {
      erros++;
      console.error("[purge]", c.id, e instanceof Error ? e.message : e);
    }
  }
  return { apagadas, erros };
}
