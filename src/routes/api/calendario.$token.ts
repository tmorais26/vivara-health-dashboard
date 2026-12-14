import { createFileRoute } from "@tanstack/react-router";

// Ligação privada (iCal) com as consultas do profissional, para subscrever no Google Calendar,
// no Outlook ou no Calendário da Apple. Sem dados de saúde: só «Consulta», a hora, o tipo e,
// se o próprio o ligou, as iniciais do utente.

type Feed = {
  espaco: string;
  profissional: string;
  consultas: {
    id: string;
    inicio: string;
    duracao: number;
    tipo: string;
    estado: string;
    atualizado: string;
    iniciais: string | null;
  }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const utc = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
const texto = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

// Linhas com mais de 75 octetos dobram-se (RFC 5545).
function dobrar(linha: string): string {
  const bytes = new TextEncoder().encode(linha);
  if (bytes.length <= 75) return linha;
  const partes: string[] = [];
  let atual = "";
  for (const ch of linha) {
    const limite = partes.length === 0 ? 75 : 74;
    if (new TextEncoder().encode(atual + ch).length > limite) {
      partes.push(atual);
      atual = ch;
    } else atual += ch;
  }
  partes.push(atual);
  return partes.join("\r\n ");
}

export function gerarIcs(feed: Feed, origem: string): string {
  const agora = utc(new Date());
  const linhas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Vivara Health//Agenda//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${texto(`Vivara · ${feed.espaco}`)}`,
    "X-WR-TIMEZONE:Europe/Lisbon",
    "X-PUBLISHED-TTL:PT15M",
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
  ];
  for (const c of feed.consultas) {
    const ini = new Date(c.inicio);
    const fim = new Date(ini.getTime() + c.duracao * 60000);
    const titulo = [
      c.tipo === "video" ? "Videoconsulta" : "Consulta",
      c.iniciais ? `· ${c.iniciais}` : null,
    ]
      .filter(Boolean)
      .join(" ");
    const url = `${origem}/consulta/${c.id}`;
    linhas.push(
      "BEGIN:VEVENT",
      `UID:${c.id}@vivara.health`,
      `DTSTAMP:${agora}`,
      `LAST-MODIFIED:${utc(new Date(c.atualizado))}`,
      `DTSTART:${utc(ini)}`,
      `DTEND:${utc(fim)}`,
      `SUMMARY:${texto(titulo)}`,
      `DESCRIPTION:${texto(`Abrir na Vivara: ${url}`)}`,
      `URL:${url}`,
      "STATUS:CONFIRMED",
      "TRANSP:OPAQUE",
      "END:VEVENT",
    );
  }
  linhas.push("END:VCALENDAR");
  return linhas.map(dobrar).join("\r\n") + "\r\n";
}

export const Route = createFileRoute("/api/calendario/$token")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const token = params.token.replace(/\.ics$/i, "");
        if (!UUID.test(token)) return new Response("Não encontrado", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.rpc("feed_calendario", { p_token: token });
        if (error) return new Response("Indisponível", { status: 503 });
        if (!data) return new Response("Não encontrado", { status: 404 });
        return new Response(gerarIcs(data as unknown as Feed, new URL(request.url).origin), {
          headers: {
            "content-type": "text/calendar; charset=utf-8",
            "content-disposition": 'inline; filename="vivara.ics"',
            "cache-control": "private, no-store",
            "x-robots-tag": "noindex",
          },
        });
      },
    },
  },
});
