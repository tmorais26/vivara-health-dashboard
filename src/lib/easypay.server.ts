// Cliente mínimo da API 2.0 da Easypay (pagamentos únicos). Só corre no servidor.
// Documentação: https://docs.easypay.pt/

export type CredEasypay = { ambiente: string; account_id: string; api_key: string };
export type MetodoOnline = "mbw" | "mb" | "cc";

const base = (ambiente: string) =>
  ambiente === "producao" ? "https://api.prod.easypay.pt/2.0" : "https://api.test.easypay.pt/2.0";

const cabecalhos = (c: CredEasypay) => ({
  AccountId: c.account_id,
  ApiKey: c.api_key,
  "Content-Type": "application/json",
});

const METODO_API: Record<MetodoOnline, string> = { mbw: "MBW", mb: "MB", cc: "CC" };

export type SingleCriado = {
  id: string;
  entidade: string | null;
  referencia: string | null;
  url: string | null;
};

export async function criarSingle(
  cred: CredEasypay,
  p: {
    metodo: MetodoOnline;
    valor: number;
    chave: string;
    descricao: string;
    nome: string;
    email: string | null;
    telefone: string | null; // 9 dígitos (obrigatório para MB WAY)
    expira: Date; // validade da referência Multibanco
  },
): Promise<SingleCriado> {
  const corpo: Record<string, unknown> = {
    type: "sale",
    value: Math.round(p.valor * 100) / 100,
    currency: "EUR",
    method: METODO_API[p.metodo],
    key: p.chave,
    customer: {
      name: p.nome.slice(0, 100),
      ...(p.email ? { email: p.email } : {}),
      ...(p.telefone ? { phone: p.telefone, phone_indicative: "+351" } : {}),
      language: "PT",
    },
    capture: { descriptive: p.descricao.slice(0, 50), transaction_key: p.chave },
  };
  if (p.metodo === "mb") {
    corpo.multibanco = { expiration_time: p.expira.toISOString().replace(/\.\d{3}Z$/, "Z") };
  }
  const r = await fetch(`${base(cred.ambiente)}/single`, {
    method: "POST",
    headers: cabecalhos(cred),
    body: JSON.stringify(corpo),
  });
  const j = (await r.json().catch(() => null)) as {
    status?: string;
    id?: string;
    method?: { entity?: string; reference?: string; url?: string };
  } | null;
  if (!r.ok || j?.status !== "ok" || !j.id) throw new Error("easypay_criar");
  return {
    id: j.id,
    entidade: j.method?.entity ?? null,
    referencia: j.method?.reference ?? null,
    url: j.method?.url ?? null,
  };
}

export type SingleEstado = { pago: boolean; falhado: boolean; valor: number };

// Estado verificado diretamente na Easypay (nunca se confia só na notificação recebida).
export async function obterSingle(cred: CredEasypay, id: string): Promise<SingleEstado | null> {
  const r = await fetch(`${base(cred.ambiente)}/single/${encodeURIComponent(id)}`, {
    headers: cabecalhos(cred),
  }).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json().catch(() => null)) as {
    payment_status?: string;
    value?: number;
  } | null;
  if (!j) return null;
  return {
    pago: j.payment_status === "paid",
    falhado: ["failed", "deleted", "error"].includes(j.payment_status ?? ""),
    valor: Number(j.value ?? 0),
  };
}
