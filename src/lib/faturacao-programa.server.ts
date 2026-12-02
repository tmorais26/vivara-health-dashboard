import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  ErroPrograma,
  codigoIsencao,
  programaFaturacao,
  type CredFaturacao,
  type DocumentoAEmitir,
  type LinhaDoc,
  type ProgramaFaturacao,
} from "@/lib/faturacao-programas.server";

export async function credenciaisFaturacao(espacoId: string): Promise<CredFaturacao | null> {
  const { data } = await supabaseAdmin.rpc("faturacao_credenciais", { p_espaco: espacoId });
  const c = data?.[0];
  return c?.api_key ? c : null;
}

type Servico = { nome: string; iva_taxa: number; iva_isencao: string | null } | null;
type PagamentoDoc = {
  id: string;
  valor: number;
  metodo: string;
  recebido_em: string;
  utente_id: string;
  utentes: { nome: string; nif: string | null; email: string | null } | null;
  consultas: { servico_id: string | null; servicos: Servico } | null;
  itens_cobranca: { descricao: string; servico_id: string | null; servicos: Servico } | null;
};

// Monta o documento a partir do pagamento: uma linha com o serviço pago.
async function montar(d: {
  id: string;
  tipo: string;
  pagamento_id: string;
  origem_id: string | null;
  motivo: string | null;
}): Promise<DocumentoAEmitir> {
  const { data } = await supabaseAdmin
    .from("pagamentos")
    .select(
      "id, valor, metodo, recebido_em, utente_id, utentes(nome, nif, email), consultas(servico_id, servicos(nome, iva_taxa, iva_isencao)), itens_cobranca(descricao, servico_id, servicos(nome, iva_taxa, iva_isencao))",
    )
    .eq("id", d.pagamento_id)
    .single();
  const p = data as unknown as PagamentoDoc | null;
  if (!p) throw new ErroPrograma("Pagamento não encontrado");
  const servico = p.itens_cobranca?.servicos ?? p.consultas?.servicos ?? null;
  const servicoId = p.itens_cobranca?.servico_id ?? p.consultas?.servico_id ?? null;
  const taxa = Number(servico?.iva_taxa ?? 0);
  const isencao = taxa === 0 ? codigoIsencao(servico?.iva_isencao) : null;
  const linha: LinhaDoc = {
    referencia: servicoId ? `VIV-${servicoId.slice(0, 8).toUpperCase()}` : "VIV-CONSULTA",
    descricao:
      p.itens_cobranca?.descricao ??
      servico?.nome ??
      (p.consultas ? "Consulta" : "Serviços de saúde"),
    bruto: Number(p.valor),
    taxa,
    isencao: isencao?.codigo ?? null,
    isencaoTexto: isencao?.texto ?? null,
  };
  const nif = p.utentes?.nif?.replace(/\s/g, "") ?? "";
  let origem: DocumentoAEmitir["origem"] = null;
  if (d.tipo === "NC") {
    const { data: o } = await supabaseAdmin
      .from("documentos_faturacao")
      .select("numero, externo_id")
      .eq("id", d.origem_id ?? "")
      .single();
    if (!o?.numero || !o.externo_id) throw new ErroPrograma("Fatura de origem por emitir");
    origem = { numero: o.numero, externoId: o.externo_id };
  }
  return {
    id: d.id,
    tipo: d.tipo === "NC" ? "NC" : "FR",
    data: d.tipo === "NC" ? new Date().toISOString().slice(0, 10) : p.recebido_em,
    cliente: {
      codigo: `VIV-${p.utente_id.slice(0, 8).toUpperCase()}`,
      nome: p.utentes?.nome ?? "Consumidor final",
      nif: /^\d{9}$/.test(nif) && nif !== "999999990" ? nif : null,
      email: p.utentes?.email ?? null,
    },
    linhas: [linha],
    metodo: p.metodo,
    observacoes: d.tipo === "NC" ? `Anulação: ${d.motivo ?? ""}`.slice(0, 300) : null,
    origem,
  };
}

// Emite os documentos em fila (de um espaço, ou de todos quando chamado pelo cron).
export async function processarDocumentosFaturacao(espacoId: string | null) {
  const res = { emitidos: 0, erros: 0 };
  const { data: docs } = await supabaseAdmin.rpc("reservar_documentos_faturacao", {
    p_espaco: espacoId,
    p_limite: 20,
  });
  const programas = new Map<string, ProgramaFaturacao | null>();
  for (const d of docs ?? []) {
    try {
      if (!programas.has(d.espaco_id)) {
        const cred = await credenciaisFaturacao(d.espaco_id);
        programas.set(d.espaco_id, cred ? programaFaturacao(cred) : null);
      }
      const prog = programas.get(d.espaco_id);
      if (!prog) throw new ErroPrograma("Programa de faturação desligado");
      const doc = await montar(d);
      const e = await prog.emitir(doc);
      await supabaseAdmin.rpc("concluir_documento_faturacao", {
        p_id: d.id,
        p_numero: e.numero,
        p_externo: e.externoId,
        p_erro: null,
      });
      res.emitidos++;
    } catch (e) {
      res.erros++;
      await supabaseAdmin.rpc("concluir_documento_faturacao", {
        p_id: d.id,
        p_numero: null,
        p_externo: null,
        p_erro: e instanceof ErroPrograma ? e.message : "Erro inesperado ao emitir",
      });
    }
  }
  return res;
}
