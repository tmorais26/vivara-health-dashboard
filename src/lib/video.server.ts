import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Videoconsultas com sala própria, criada automaticamente no Daily (daily.co).
// Cada consulta tem uma sala com nome aleatório, que só abre perto da hora e fecha pouco depois
// do fim. Sem chave configurada (DAILY_API_KEY), nada muda: fica a ligação escrita pelo médico.
// Não se envia ao Daily nada sobre o utente: só as horas de abertura e fecho da sala.

const API = "https://api.daily.co/v1";
const ABRE_ANTES_MIN = 30;
const FECHA_DEPOIS_MIN = 120;

export function videoAutomaticoLigado(): boolean {
  return !!process.env.DAILY_API_KEY;
}

const segundos = (d: Date) => Math.floor(d.getTime() / 1000);

function janela(inicio: Date, duracaoMin: number) {
  return {
    nbf: segundos(new Date(inicio.getTime() - ABRE_ANTES_MIN * 60000)),
    exp: segundos(new Date(inicio.getTime() + (duracaoMin + FECHA_DEPOIS_MIN) * 60000)),
  };
}

async function pedido(
  caminho: string,
  corpo: unknown,
): Promise<{ url?: string; name?: string } | null> {
  const chave = process.env.DAILY_API_KEY;
  if (!chave) return null;
  const r = await fetch(`${API}${caminho}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!r || !r.ok) return null;
  return (await r.json().catch(() => null)) as { url?: string; name?: string } | null;
}

/** Cria uma sala nova para uma consulta. Devolve a ligação ou null. */
export async function criarSala(inicio: Date, duracaoMin: number): Promise<string | null> {
  const nome = `v-${crypto.randomUUID().replace(/-/g, "").slice(0, 28)}`;
  const sala = await pedido("/rooms", {
    name: nome,
    privacy: "public",
    properties: {
      ...janela(inicio, duracaoMin),
      eject_at_room_exp: true,
      enable_prejoin_ui: true,
      enable_chat: false,
      max_participants: 6,
    },
  });
  return sala?.url ?? null;
}

const eSalaDaily = (link: string | null) =>
  !!link && /^https:\/\/[a-z0-9-]+\.daily\.co\//i.test(link);

/** Atualiza as horas de abertura e fecho (por exemplo, depois de reagendar). */
async function renovarSala(link: string, inicio: Date, duracaoMin: number) {
  const nome = new URL(link).pathname.replace(/^\//, "");
  if (!/^[\w-]{1,64}$/.test(nome)) return;
  await pedido(`/rooms/${nome}`, { properties: janela(inicio, duracaoMin) });
}

/**
 * Garante que uma videoconsulta agendada tem sala: cria-a se não tiver ligação e, se a sala já
 * for do Daily, acerta as horas. Ligações escritas à mão (outros serviços) ficam como estão.
 */
export async function garantirSalaConsulta(
  consultaId: string,
): Promise<{ estado: "ok" | "sem_chave" | "nao_aplicavel" | "erro"; link?: string | null }> {
  if (!videoAutomaticoLigado()) return { estado: "sem_chave" };
  const { data: c } = await supabaseAdmin
    .from("consultas")
    .select("id, tipo, estado, inicio, duracao_min, video_link")
    .eq("id", consultaId)
    .maybeSingle();
  if (!c || c.tipo !== "video" || c.estado !== "agendada") return { estado: "nao_aplicavel" };
  const inicio = new Date(c.inicio);
  if (c.video_link) {
    if (eSalaDaily(c.video_link)) await renovarSala(c.video_link, inicio, c.duracao_min);
    return { estado: "ok", link: c.video_link };
  }
  const link = await criarSala(inicio, c.duracao_min);
  if (!link) return { estado: "erro" };
  const { error } = await supabaseAdmin
    .from("consultas")
    .update({ video_link: link })
    .eq("id", c.id)
    .is("video_link", null);
  if (error) return { estado: "erro" };
  return { estado: "ok", link };
}

/** Videoconsultas dos próximos dias sem sala (por exemplo, marcadas pela app): cria-as. */
export async function garantirSalasProximas(dias = 2): Promise<number> {
  if (!videoAutomaticoLigado()) return 0;
  const agora = new Date();
  const { data } = await supabaseAdmin
    .from("consultas")
    .select("id")
    .eq("tipo", "video")
    .eq("estado", "agendada")
    .gte("inicio", agora.toISOString())
    .lt("inicio", new Date(agora.getTime() + dias * 86400000).toISOString())
    .limit(500);
  let n = 0;
  for (const c of data ?? []) {
    const r = await garantirSalaConsulta(c.id);
    if (r.estado === "ok") n++;
  }
  return n;
}
