// Adaptadores para os programas de faturação certificados das clínicas.
// A Vivara não emite faturas: pede ao programa da clínica que as emita (com o NIF, a série e o
// certificado da clínica) e guarda o número. Cada programa é um adaptador com a mesma interface.

export type LinhaDoc = {
  referencia: string; // código do serviço no programa
  descricao: string;
  bruto: number; // valor com IVA incluído
  taxa: number; // 0, 6, 13 ou 23
  isencao: string | null; // código AT (M07…) quando a taxa é 0
  isencaoTexto: string | null;
};
export type DocumentoAEmitir = {
  id: string; // usado como chave de idempotência no programa
  tipo: "FR" | "NC";
  data: string; // AAAA-MM-DD
  cliente: { codigo: string; nome: string; nif: string | null; email: string | null };
  linhas: LinhaDoc[];
  metodo: string; // numerario, multibanco, mbway, cartao, transferencia, …
  observacoes: string | null;
  origem: { numero: string; externoId: string } | null; // fatura a creditar (NC)
};
export type Emitido = { numero: string; externoId: string };
export type Pdf = { url: string } | { base64: string };

export type CredFaturacao = {
  fornecedor: string;
  conta: string | null;
  modo: string;
  api_key: string;
};

export interface ProgramaFaturacao {
  testar(): Promise<boolean>;
  emitir(doc: DocumentoAEmitir): Promise<Emitido>;
  pdf(externoId: string): Promise<Pdf | null>;
}

export class ErroPrograma extends Error {}

const r2 = (n: number) => Math.round(n * 100) / 100;
const total = (doc: DocumentoAEmitir) => r2(doc.linhas.reduce((s, l) => s + l.bruto, 0));
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Atos de saúde: isenção do art. 9.º do CIVA (M07), salvo outro código indicado no serviço.
export function codigoIsencao(texto: string | null | undefined): { codigo: string; texto: string } {
  const t = (texto ?? "").trim();
  const m = t.match(/\bM\d{2}\b/);
  if (m) return { codigo: m[0], texto: t };
  return { codigo: "M07", texto: "Isento artigo 9.º do CIVA" };
}

async function pedir(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
  } catch {
    throw new ErroPrograma("Sem resposta do programa de faturação");
  }
}

async function erroDe(r: Response, programa: string): Promise<never> {
  let detalhe = "";
  try {
    detalhe = (await r.text()).slice(0, 300);
  } catch {
    /* sem corpo */
  }
  if (r.status === 401 || r.status === 403)
    throw new ErroPrograma(`${programa}: chave da API inválida ou sem permissões`);
  if (r.status === 429) throw new ErroPrograma(`${programa}: demasiados pedidos, tenta mais tarde`);
  throw new ErroPrograma(`${programa}: erro ${r.status}${detalhe ? ` — ${detalhe}` : ""}`);
}

// ---------------------------------------------------------------- InvoiceXpress (API v2)
// Autenticação: api_key na query string; conta no subdomínio. Documento criado em rascunho,
// finalizado com change-state; PDF assíncrono (202 até estar pronto).
function invoiceXpress(cred: CredFaturacao): ProgramaFaturacao {
  if (!cred.conta) throw new ErroPrograma("InvoiceXpress: falta o nome da conta");
  const base = `https://${cred.conta}.app.invoicexpress.com`;
  const url = (path: string, extra = "") =>
    `${base}${path}?api_key=${encodeURIComponent(cred.api_key)}${extra}`;
  const json = { "Content-Type": "application/json; charset=utf-8", Accept: "application/json" };
  const dataPt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const recurso = (tipo: DocumentoAEmitir["tipo"]) =>
    tipo === "FR" ? "invoice_receipts" : "credit_notes";
  const corpo = (j: Record<string, unknown>) =>
    (j.invoice ?? j.invoice_receipt ?? j.credit_note ?? Object.values(j)[0]) as Record<
      string,
      unknown
    >;

  return {
    async testar() {
      const r = await pedir(url("/clients.json", "&per_page=1"), { headers: json });
      return r.ok;
    },
    async emitir(doc) {
      const isento = doc.linhas.find((l) => l.taxa === 0);
      const invoice: Record<string, unknown> = {
        date: dataPt(doc.data),
        due_date: dataPt(doc.data),
        proprietary_uid: doc.id,
        observations: doc.observacoes ?? undefined,
        client: {
          name: doc.cliente.nome,
          code: doc.cliente.codigo,
          fiscal_id: doc.cliente.nif ?? undefined,
          email: doc.cliente.email ?? undefined,
          country: "Portugal",
        },
        items: doc.linhas.map((l) => ({
          name: l.referencia,
          description: l.descricao,
          // O InvoiceXpress recebe o preço sem IVA e acrescenta o imposto indicado.
          unit_price: Math.round((l.bruto / (1 + l.taxa / 100)) * 10000) / 10000,
          quantity: 1,
          tax: { name: `IVA${l.taxa}` },
        })),
      };
      if (isento?.isencao) invoice.tax_exemption = isento.isencao;
      if (doc.tipo === "NC" && doc.origem) invoice.owner_invoice_id = Number(doc.origem.externoId);

      const tipo = recurso(doc.tipo);
      const r = await pedir(url(`/${tipo}.json`), {
        method: "POST",
        headers: json,
        body: JSON.stringify({ invoice }),
      });
      if (r.status === 409) throw new ErroPrograma("InvoiceXpress: pedido ainda em curso");
      if (!r.ok) await erroDe(r, "InvoiceXpress");
      const criado = corpo(await r.json());
      const id = String(criado.id ?? "");
      if (!id) throw new ErroPrograma("InvoiceXpress: resposta sem identificador");
      // Proteção: se os impostos da conta não tiverem os nomes esperados, o InvoiceXpress aplica
      // a taxa por omissão. Não se finaliza um documento com o total errado.
      const tot = Number(criado.total ?? NaN);
      if (Number.isFinite(tot) && Math.abs(tot - total(doc)) > 0.02)
        throw new ErroPrograma(
          `InvoiceXpress: o total (${tot}) não corresponde ao valor pago (${total(doc)}). Confirme que a conta tem os impostos IVA0, IVA6, IVA13 e IVA23.`,
        );
      const f = await pedir(url(`/${tipo}/${id}/change-state.json`), {
        method: "PUT",
        headers: json,
        body: JSON.stringify({ invoice: { state: "finalized" } }),
      });
      if (!f.ok) await erroDe(f, "InvoiceXpress");
      const g = await pedir(url(`/${tipo}/${id}.json`), { headers: json });
      const final = g.ok ? corpo(await g.json()) : criado;
      const seq = final.inverted_sequence_number ?? final.sequence_number;
      return { numero: `${doc.tipo} ${seq ?? id}`, externoId: id };
    },
    async pdf(externoId) {
      for (let i = 0; i < 8; i++) {
        const r = await pedir(url(`/api/pdf/${externoId}.json`), { headers: json });
        if (r.status === 202) {
          await espera(1500);
          continue;
        }
        if (!r.ok) return null;
        const j = (await r.json()) as { output?: { pdfUrl?: string } };
        return j.output?.pdfUrl ? { url: j.output.pdfUrl } : null;
      }
      return null;
    },
  };
}

// ---------------------------------------------------------------- Vendus (API v1.1)
// Autenticação: HTTP Basic com a chave como utilizador. Documento emitido num só pedido;
// modo "tests" para ensaios. tx_id evita documentos duplicados quando se repete o pedido.
function vendus(cred: CredFaturacao): ProgramaFaturacao {
  const base = "https://www.vendus.pt/ws/v1.1";
  const headers = {
    Authorization: `Basic ${Buffer.from(`${cred.api_key}:`).toString("base64")}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const modo = cred.modo === "teste" ? "tests" : "normal";
  const taxa = (t: number) => (t >= 23 ? "NOR" : t >= 13 ? "INT" : t > 0 ? "RED" : "ISE");

  async function metodos(): Promise<{ id: number; title: string }[]> {
    const r = await pedir(`${base}/documents/paymentmethods/`, { headers });
    if (!r.ok) await erroDe(r, "Vendus");
    const j = (await r.json()) as unknown;
    return Array.isArray(j) ? (j as { id: number; title: string }[]) : [];
  }
  function escolher(lista: { id: number; title: string }[], metodo: string) {
    const padroes: Record<string, RegExp> = {
      numerario: /numer|dinheiro|cash/i,
      multibanco: /multibanco|\bmb\b|tpa|d[ée]bito/i,
      cartao: /cart[ãa]o|cr[ée]dito|tpa/i,
      mbway: /mb ?way/i,
      transferencia: /transfer/i,
    };
    const p = padroes[metodo];
    return (p && lista.find((m) => p.test(m.title))) || lista[0] || null;
  }

  return {
    async testar() {
      const r = await pedir(`${base}/documents/paymentmethods/`, { headers });
      return r.ok;
    },
    async emitir(doc) {
      const nc = doc.tipo === "NC";
      const m = nc ? null : escolher(await metodos(), doc.metodo);
      const cliente: Record<string, unknown> = {
        name: doc.cliente.nome,
        email: doc.cliente.email ?? undefined,
      };
      if (doc.cliente.nif) cliente.fiscal_id = doc.cliente.nif;
      const body: Record<string, unknown> = {
        type: doc.tipo,
        mode: modo,
        tx_id: doc.id,
        date: doc.data,
        client: cliente,
        notes: doc.observacoes ?? undefined,
        items: doc.linhas.map((l, i) => ({
          reference: l.referencia,
          title: l.descricao,
          qty: 1,
          gross_price: r2(l.bruto),
          type_id: "S",
          tax_id: taxa(l.taxa),
          ...(l.taxa === 0 && l.isencao
            ? { tax_exemption: l.isencao, tax_exemption_law: l.isencaoTexto ?? undefined }
            : {}),
          ...(nc && doc.origem
            ? { reference_document: { document_number: doc.origem.numero, document_row: i + 1 } }
            : {}),
        })),
      };
      if (m) body.payments = [{ id: m.id, amount: total(doc) }];
      const r = await pedir(`${base}/documents/`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      if (!r.ok) await erroDe(r, "Vendus");
      const j = (await r.json()) as { id?: number | string; number?: string };
      if (!j.id) throw new ErroPrograma("Vendus: resposta sem identificador");
      return { numero: j.number ?? `${doc.tipo} ${j.id}`, externoId: String(j.id) };
    },
    async pdf(externoId) {
      const r = await pedir(`${base}/documents/${encodeURIComponent(externoId)}.pdf?mode=${modo}`, {
        headers: { Authorization: headers.Authorization },
      });
      if (!r.ok) return null;
      return { base64: Buffer.from(await r.arrayBuffer()).toString("base64") };
    },
  };
}

export function programaFaturacao(cred: CredFaturacao): ProgramaFaturacao {
  if (cred.fornecedor === "invoicexpress") return invoiceXpress(cred);
  if (cred.fornecedor === "vendus") return vendus(cred);
  throw new ErroPrograma("Programa de faturação não suportado");
}
