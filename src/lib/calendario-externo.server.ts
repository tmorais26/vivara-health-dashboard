import ICAL from "ical.js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Calendário externo por ligação iCal (Google Calendar, Outlook, Calendário da Apple).
// Só se guardam intervalos ocupados: nunca títulos, locais, participantes ou descrições.

const FORNECEDORES = [
  "calendar.google.com",
  "outlook.office365.com",
  "outlook.office.com",
  "outlook.live.com",
  "icloud.com",
];
const LIMITE_BYTES = 5 * 1024 * 1024;
const LIMITE_OCUPACOES = 3000;
export const DIAS_PASSADO = 1;
export const DIAS_FUTURO = 120;
const ZONA = "Europe/Lisbon";

export type ErroCalendario = "endereco" | "acesso" | "formato" | "rede";

export class FalhaCalendario extends Error {
  constructor(public codigo: ErroCalendario) {
    super(codigo);
  }
}

// webcal:// passa a https://; só se aceitam endereços dos fornecedores conhecidos, o que também
// impede que o servidor seja usado para ler endereços internos.
export function normalizarUrl(bruto: string): string | null {
  const texto = bruto.trim().replace(/^webcals?:\/\//i, "https://");
  let u: URL;
  try {
    u = new URL(texto);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443"))
    return null;
  const host = u.hostname.toLowerCase();
  if (!FORNECEDORES.some((f) => host === f || host.endsWith(`.${f}`))) return null;
  return u.toString();
}

export function fornecedorDe(url: string): "google" | "outlook" | "apple" | "outro" {
  const host = new URL(url).hostname;
  if (host.endsWith("google.com")) return "google";
  if (host.includes("outlook")) return "outlook";
  if (host.endsWith("icloud.com")) return "apple";
  return "outro";
}

async function lerIcs(url: string): Promise<string> {
  let atual = url;
  for (let i = 0; i < 4; i++) {
    let r: Response;
    try {
      r = await fetch(atual, {
        redirect: "manual",
        signal: AbortSignal.timeout(12000),
        headers: { accept: "text/calendar, text/plain;q=0.8, */*;q=0.1" },
      });
    } catch {
      throw new FalhaCalendario("rede");
    }
    if (r.status >= 300 && r.status < 400) {
      const destino = r.headers.get("location");
      const seguinte = destino ? normalizarUrl(new URL(destino, atual).toString()) : null;
      if (!seguinte) throw new FalhaCalendario("endereco");
      atual = seguinte;
      continue;
    }
    if (r.status === 401 || r.status === 403 || r.status === 404)
      throw new FalhaCalendario("acesso");
    if (!r.ok) throw new FalhaCalendario("rede");
    if (Number(r.headers.get("content-length") ?? 0) > LIMITE_BYTES)
      throw new FalhaCalendario("formato");
    const texto = await r.text();
    if (texto.length > LIMITE_BYTES || !texto.includes("BEGIN:VCALENDAR"))
      throw new FalhaCalendario("formato");
    return texto;
  }
  throw new FalhaCalendario("endereco");
}

// Desvio (ms) de uma zona horária num instante.
function desvio(instante: number, zona: string): number {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instante));
  const v = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return (
    Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second")) - instante
  );
}

function zonaValida(z: string | undefined | null): z is string {
  if (!z) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: z });
    return true;
  } catch {
    return false;
  }
}

// Hora "de parede" numa zona → instante.
function deParede(t: ICAL.Time, zona: string): number {
  const guess = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second);
  const d1 = desvio(guess, zona);
  const d2 = desvio(guess - d1, zona);
  return guess - d2;
}

function instante(t: ICAL.Time): number {
  const tzid = t.zone?.tzid;
  if (!t.isDate && tzid && tzid !== "floating") return t.toJSDate().getTime();
  // Datas (dia inteiro), horas flutuantes ou zonas sem definição no ficheiro.
  const tz = (t as unknown as { timezone?: string }).timezone;
  return deParede(t, !t.isDate && zonaValida(tz) ? tz : ZONA);
}

type Intervalo = { de: number; ate: number };

export function ocupacoesDoIcs(texto: string, de: Date, ate: Date): Intervalo[] {
  let raiz: ICAL.Component;
  try {
    raiz = new ICAL.Component(ICAL.parse(texto));
  } catch {
    throw new FalhaCalendario("formato");
  }
  ICAL.TimezoneService.reset();
  for (const vtz of raiz.getAllSubcomponents("vtimezone")) {
    try {
      ICAL.TimezoneService.register(new ICAL.Timezone(vtz));
    } catch {
      // zona mal definida: as horas dessa zona são lidas pelo nome
    }
  }

  const inicioJanela = de.getTime();
  const fimJanela = ate.getTime();
  const out: Intervalo[] = [];
  const ocupa = (c: ICAL.Component) =>
    String(c.getFirstPropertyValue("transp") ?? "OPAQUE").toUpperCase() !== "TRANSPARENT" &&
    String(c.getFirstPropertyValue("status") ?? "").toUpperCase() !== "CANCELLED";
  const juntar = (s: ICAL.Time, e: ICAL.Time | null) => {
    const ini = instante(s);
    let fim = e ? instante(e) : ini;
    if (fim <= ini && s.isDate) fim = ini + 86400000;
    if (fim > ini && fim > inicioJanela && ini < fimJanela) out.push({ de: ini, ate: fim });
  };

  const vevents = raiz.getAllSubcomponents("vevent");
  const excecoes = new Map<string, ICAL.Component[]>();
  for (const v of vevents)
    if (v.hasProperty("recurrence-id")) {
      const uid = String(v.getFirstPropertyValue("uid") ?? "");
      excecoes.set(uid, [...(excecoes.get(uid) ?? []), v]);
    }

  for (const v of vevents) {
    if (v.hasProperty("recurrence-id")) continue;
    let ev: ICAL.Event;
    try {
      ev = new ICAL.Event(v);
    } catch {
      continue;
    }
    if (!ev.startDate) continue;
    if (!ev.isRecurring()) {
      if (ocupa(v)) juntar(ev.startDate, ev.endDate);
      continue;
    }
    for (const x of excecoes.get(ev.uid) ?? []) {
      try {
        ev.relateException(x);
      } catch {
        // exceção inválida: fica a ocorrência normal
      }
    }
    const it = ev.iterator();
    let n = 0;
    for (let prox = it.next(); prox && n < 1500; prox = it.next(), n++) {
      if (instante(prox) > fimJanela) break;
      const det = ev.getOccurrenceDetails(prox);
      if (!ocupa(det.item.component)) continue;
      juntar(det.startDate, det.endDate);
    }
  }

  // Junta intervalos sobrepostos.
  out.sort((a, b) => a.de - b.de);
  const juntos: Intervalo[] = [];
  for (const i of out) {
    const ult = juntos[juntos.length - 1];
    if (ult && i.de <= ult.ate) ult.ate = Math.max(ult.ate, i.ate);
    else juntos.push({ ...i });
  }
  return juntos.slice(0, LIMITE_OCUPACOES);
}

// Lê o calendário e substitui os intervalos guardados. Devolve o erro (se houver).
export async function sincronizarCalendario(id: string): Promise<{
  erro: ErroCalendario | null;
  n: number;
}> {
  const { data: cal } = await supabaseAdmin
    .from("calendarios_externos")
    .select("id, espaco_id, membro_id, url")
    .eq("id", id)
    .maybeSingle();
  if (!cal) return { erro: "endereco", n: 0 };
  const agora = new Date();
  try {
    const url = normalizarUrl(cal.url);
    if (!url) throw new FalhaCalendario("endereco");
    const texto = await lerIcs(url);
    const de = new Date(agora.getTime() - DIAS_PASSADO * 86400000);
    const ate = new Date(agora.getTime() + DIAS_FUTURO * 86400000);
    const lista = ocupacoesDoIcs(texto, de, ate);
    await supabaseAdmin.from("ocupacoes_externas").delete().eq("calendario_id", cal.id);
    for (let i = 0; i < lista.length; i += 500) {
      const { error } = await supabaseAdmin.from("ocupacoes_externas").insert(
        lista.slice(i, i + 500).map((o) => ({
          calendario_id: cal.id,
          espaco_id: cal.espaco_id,
          membro_id: cal.membro_id,
          de: new Date(o.de).toISOString(),
          ate: new Date(o.ate).toISOString(),
        })),
      );
      if (error) throw new FalhaCalendario("rede");
    }
    await supabaseAdmin
      .from("calendarios_externos")
      .update({
        ultima_sincronizacao: agora.toISOString(),
        ultimo_erro: null,
        n_ocupacoes: lista.length,
      })
      .eq("id", cal.id);
    return { erro: null, n: lista.length };
  } catch (e) {
    const codigo = e instanceof FalhaCalendario ? e.codigo : "formato";
    await supabaseAdmin
      .from("calendarios_externos")
      .update({ ultima_sincronizacao: agora.toISOString(), ultimo_erro: codigo })
      .eq("id", cal.id);
    return { erro: codigo, n: 0 };
  }
}

const INTERVALO_MIN = 10 * 60000;

export function precisaDeSincronizar(ultima: string | null): boolean {
  return !ultima || Date.now() - new Date(ultima).getTime() > INTERVALO_MIN;
}

// Página pública de marcação: atualiza os calendários dos profissionais desse espaço
// (no máximo de 10 em 10 minutos), para não oferecer horas já ocupadas.
export async function sincronizarDoEspacoPublico(slug: string): Promise<void> {
  const { data: e } = await supabaseAdmin
    .from("espacos")
    .select("id")
    .eq("slug", slug.toLowerCase())
    .eq("marcacao_online", true)
    .maybeSingle();
  if (!e) return;
  const { data: cals } = await supabaseAdmin
    .from("calendarios_externos")
    .select("id, ultima_sincronizacao")
    .eq("espaco_id", e.id);
  await Promise.all(
    (cals ?? [])
      .filter((c) => precisaDeSincronizar(c.ultima_sincronizacao))
      .slice(0, 10)
      .map((c) => sincronizarCalendario(c.id)),
  );
}
