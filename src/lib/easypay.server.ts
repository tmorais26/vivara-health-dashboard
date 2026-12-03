// Cliente da API 2.0 da Easypay (só no servidor). A Vivara nunca vê o número do
// cartão nem o IBAN: o utente escreve-os no checkout da Easypay.
//
// Variáveis de ambiente:
//   EASYPAY_ENV          "test" (sandbox, por omissão) ou "prod"
//   EASYPAY_ACCOUNT_ID   AccountId da conta Easypay da Vivara
//   EASYPAY_API_KEY      ApiKey dessa conta
//   EASYPAY_WEBHOOK_CODE código que a Easypay envia no cabeçalho x-easypay-code
//                        (definido no backoffice: Developers › Configuration API 2.0)

const BASE = {
  test: "https://api.test.easypay.pt/2.0",
  prod: "https://api.prod.easypay.pt/2.0",
} as const;

export const easypayEnv = (): "test" | "prod" => (process.env.EASYPAY_ENV === "prod" ? "prod" : "test");
export const easypayConfigurado = () => !!process.env.EASYPAY_ACCOUNT_ID && !!process.env.EASYPAY_API_KEY;

async function call(method: "GET" | "POST" | "DELETE" | "PATCH", path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
  if (!easypayConfigurado()) throw new Error("easypay: sem credenciais");
  const res = await fetch(`${BASE[easypayEnv()]}${path}`, {
    method,
    headers: {
      AccountId: process.env.EASYPAY_ACCOUNT_ID!,
      ApiKey: process.env.EASYPAY_API_KEY!,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 300) }; }
  if (res.status >= 400) throw new Error(`easypay ${method} ${path.split("/")[1]}: ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
  return { status: res.status, json };
}

export interface CheckoutSubscricao {
  userId: string;
  nome: string;
  email: string;
  valor: number;
  frequencia: "1M" | "1Y";
  inicio: string;          // "AAAA-MM-DD HH:MM" UTC
  cobrarJa: boolean;       // sem teste grátis: cobra já e repete a partir de `inicio`
  descricao: string;
}

/** Abre um checkout de subscrição (cartão ou débito direto). Devolve o manifesto para o SDK. */
export async function criarCheckoutSubscricao(c: CheckoutSubscricao): Promise<{ id: string; session: string }> {
  const { json } = await call("POST", "/checkout", {
    type: ["subscription"],
    payment: {
      methods: ["cc", "dd"],
      type: "sale",
      currency: "EUR",
      frequency: c.frequencia,
      start_time: c.inicio,
      unlimited_payments: true,
      capture_now: c.cobrarJa,
      retries: 2,
      key: c.userId,
      capture: { descriptive: c.descricao.slice(0, 50) },
    },
    order: { items: [{ description: c.descricao, value: c.valor, quantity: 1, key: c.frequencia }], value: c.valor, key: c.userId },
    customer: { name: c.nome.slice(0, 100) || "Utente Vivara", email: c.email, key: c.userId, language: "PT" },
  });
  const r = json as { id?: unknown; session?: unknown };
  if (typeof r?.id !== "string" || typeof r?.session !== "string") throw new Error("easypay checkout: resposta inesperada");
  return { id: r.id, session: r.session };
}

export const obterSubscricao = async (id: string) => (await call("GET", `/subscription/${encodeURIComponent(id)}`)).json;
export const obterCiclos = async (id: string) => (await call("GET", `/subscription/${encodeURIComponent(id)}/cycle`)).json;
export async function apagarSubscricao(id: string): Promise<void> {
  try { await call("DELETE", `/subscription/${encodeURIComponent(id)}`); }
  catch (e) { if (!/ 404 /.test(e instanceof Error ? e.message : "")) throw e; }
}
