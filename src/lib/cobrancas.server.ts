import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { iniciarPagamento } from "@/lib/pagamentos.server";

const escapar = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

export type TipoEnvio = "inicial" | "lembrete1" | "lembrete2";

// Email de pagamento (como as faturas das grandes clínicas: referência Multibanco no próprio email
// e ligação para MB WAY ou cartão). Sem dados de saúde: só o valor, a descrição e o consultório.
export function emailPagamento(p: {
  tipo: TipoEnvio;
  nome: string;
  espaco: string;
  valor: number;
  descricao: string;
  entidade: string | null;
  referencia: string | null;
  ate: string;
  ligacao: string;
}) {
  const valor = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(
    p.valor,
  );
  const ate = new Date(p.ate).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" });
  const nome = p.nome.trim().split(/\s+/)[0];
  const lembrete = p.tipo !== "inicial";
  const assunto = lembrete
    ? `Lembrete: pagamento pendente — ${p.espaco}`
    : `Pagamento — ${p.espaco}`;
  const abertura = lembrete
    ? `Ainda não recebemos o pagamento de ${valor} (${p.descricao}) em ${p.espaco}.`
    : `Tem um pagamento de ${valor} (${p.descricao}) em ${p.espaco}.`;
  const ref = p.referencia ? p.referencia.replace(/(\d{3})(?=\d)/g, "$1 ") : null;

  const texto = [
    `Olá ${nome},`,
    "",
    abertura,
    "",
    ...(ref
      ? [
          "Pagamento por Multibanco (num multibanco ou no homebanking):",
          `Entidade: ${p.entidade}`,
          `Referência: ${ref}`,
          `Valor: ${valor}`,
          "",
          "Ou pague por MB WAY ou cartão:",
        ]
      : ["Pode pagar por MB WAY, referência Multibanco ou cartão:"]),
    p.ligacao,
    "",
    `Pode pagar até ${ate}.`,
    "Se já pagou, ignore este email.",
  ].join("\n");

  const tabela = ref
    ? `<table style="border-collapse:collapse;margin:8px 0 16px;font-size:15px">
<tr><td style="padding:4px 16px 4px 0;color:#555">Entidade</td><td style="font-weight:600">${escapar(p.entidade ?? "")}</td></tr>
<tr><td style="padding:4px 16px 4px 0;color:#555">Referência</td><td style="font-weight:600">${escapar(ref)}</td></tr>
<tr><td style="padding:4px 16px 4px 0;color:#555">Valor</td><td style="font-weight:600">${escapar(valor)}</td></tr>
</table>`
    : "";
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111;max-width:520px">
<p>Olá ${escapar(nome)},</p>
<p>${escapar(abertura)}</p>
${ref ? `<p style="margin-bottom:0">Pagamento por <strong>Multibanco</strong> (num multibanco ou no homebanking):</p>${tabela}<p>Ou pague por MB WAY ou cartão:</p>` : "<p>Pode pagar por MB WAY, referência Multibanco ou cartão:</p>"}
<p><a href="${escapar(p.ligacao)}" style="display:inline-block;background:#111;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none">Pagar</a></p>
<p style="font-size:13px;color:#555">Pode pagar até ${escapar(ate)}. Se já pagou, ignore este email.</p>
<p style="font-size:12px;color:#666">Este é um email automático; não responda a esta mensagem.</p>
</div>`;
  return { assunto, texto, html };
}

export async function enviarEmail(
  para: string,
  e: { assunto: string; texto: string; html: string },
) {
  const chave = process.env.RESEND_API_KEY;
  const remetente = process.env.EMAIL_REMETENTE;
  if (!chave || !remetente) return false;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: remetente,
      to: [para],
      subject: e.assunto,
      text: e.texto,
      html: e.html,
    }),
  }).catch(() => null);
  return !!r?.ok;
}

export const emailConfigurado = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_REMETENTE);

// Garante a referência Multibanco do pedido (gera-a se o método estiver ativo e ainda não existir).
export async function garantirReferencia(token: string) {
  const r = await iniciarPagamento(token, "mb", null);
  return r.estado === "ok" ? { entidade: r.entidade, referencia: r.referencia } : null;
}

// Corre de hora a hora: cria os pedidos das consultas por pagar e envia emails e lembretes.
export async function processarCobrancas(base: string) {
  const res = { pedidos: 0, emails: 0, falhados: 0, email: emailConfigurado() };

  const { data: devidas } = await supabaseAdmin.rpc("cobrancas_devidas");
  for (const d of devidas ?? []) {
    const { data: token } = await supabaseAdmin.rpc("criar_pedido_auto", {
      p_consulta: d.consulta_id,
      p_valor: Number(d.valor),
    });
    if (!token) continue;
    res.pedidos++;
    await garantirReferencia(token).catch(() => null);
  }

  if (!res.email) return res;
  const { data: envios } = await supabaseAdmin.rpc("envios_cobranca_pendentes");
  for (const e of envios ?? []) {
    let entidade = e.mb_entidade;
    let referencia = e.mb_referencia;
    if (!referencia && e.metodos.includes("mb")) {
      const r = await garantirReferencia(e.token).catch(() => null);
      entidade = r?.entidade ?? null;
      referencia = r?.referencia ?? null;
    }
    const ok = await enviarEmail(
      e.email,
      emailPagamento({
        tipo: e.tipo as TipoEnvio,
        nome: e.nome,
        espaco: e.espaco,
        valor: Number(e.valor),
        descricao: e.descricao,
        entidade,
        referencia,
        ate: e.expira_em,
        ligacao: `${base}/pagar/${e.token}`,
      }),
    );
    if (ok) {
      await supabaseAdmin.rpc("marcar_envio_cobranca", { p_pedido: e.pedido_id, p_tipo: e.tipo });
      res.emails++;
    } else res.falhados++;
  }
  return res;
}
