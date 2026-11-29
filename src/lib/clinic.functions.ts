// Funções de servidor de «A minha clínica».
//
// As tabelas são do portal e não se alteram aqui. O utente não tem leitura
// direta nelas (as políticas são para membros da clínica), por isso lemos com a
// chave de serviço, SEMPRE filtrando pelas fichas ligadas à conta da pessoa
// (utente_contas.user_id = utilizador autenticado). Nada sai sem esse filtro.
//
//  - getMinhaClinica: consultas, exames pedidos, requisições, documentos
//    (só declarações e atestados) e os dados administrativos.
//  - entrarVideoconsulta: devolve o link só dentro da janela da consulta.
//  - descarregarDocumentoClinico: gera o PDF de uma requisição ou documento.
//  - guardarMeusDados: grava NIF, n.º SNS, seguro e n.º de beneficiário.
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DOC_TIPOS_UTENTE, safeVideoLink, validateMeusDados, videoState,
  type ConsultaView, type DocumentoTipo, type DocumentoView, type ExamePedidoView,
  type DadosErro, type MeusDados, type MinhaClinica, type RequisicaoView,
} from "./clinic";
import { buildClinicPdf, type PdfCabecalho } from "./clinic.pdf";

// Tabelas do portal que não estão nos tipos gerados desta app.
const db = supabaseAdmin as unknown as SupabaseClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Ficha { id: string; espaco_id: string; nome: string; nif: string | null; numero_sns: string | null; subsistema: string | null; numero_beneficiario: string | null; criado_em: string }

async function minhasFichas(userId: string): Promise<Ficha[]> {
  const { data: links, error } = await db.from("utente_contas").select("utente_id").eq("user_id", userId);
  if (error) throw new Error(`utente_contas: ${error.message}`);
  const ids = (links ?? []).map((l: { utente_id: string }) => l.utente_id);
  if (!ids.length) return [];
  const { data, error: e2 } = await db.from("utentes")
    .select("id, espaco_id, nome, nif, numero_sns, subsistema, numero_beneficiario, criado_em").in("id", ids);
  if (e2) throw new Error(`utentes: ${e2.message}`);
  return (data ?? []) as Ficha[];
}

async function audit(espacoId: string, userId: string, acao: string, alvo: string, detalhe: Record<string, unknown> = {}) {
  await db.from("auditoria").insert({ espaco_id: espacoId, user_id: userId, acao, alvo, detalhe: { ...detalhe, origem: "app_utente" } });
}

async function nomesMembros(ids: string[]): Promise<Map<string, { nome: string | null; video: string | null }>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return new Map();
  const { data } = await db.from("membros").select("id, nome_exibicao, video_link_padrao").in("id", uniq);
  return new Map((data ?? []).map((m: { id: string; nome_exibicao: string | null; video_link_padrao: string | null }) => [m.id, { nome: m.nome_exibicao, video: m.video_link_padrao }]));
}

const EMPTY_DADOS: MeusDados = { nif: "", numeroSns: "", seguro: "", numeroBeneficiario: "" };

export const getMinhaClinica = createServerFn({ method: "GET" })
  .middleware([attachSupabaseAuth, requireSupabaseAuth])
  .handler(async ({ context }): Promise<MinhaClinica> => {
    const fichas = await minhasFichas(context.userId);
    if (!fichas.length) {
      return { ligado: false, clinicas: [], consultas: [], exames: [], requisicoes: [], documentos: [], dados: EMPTY_DADOS };
    }
    const ids = fichas.map((f) => f.id);
    const espacoIds = [...new Set(fichas.map((f) => f.espaco_id))];
    const desde = new Date(Date.now() - 2 * 365 * 86_400_000).toISOString();

    const [esp, cons, ped, req, docs] = await Promise.all([
      db.from("espacos").select("id, nome").in("id", espacoIds),
      db.from("consultas").select("id, espaco_id, profissional_id, inicio, duracao_min, tipo, estado, servico_id, video_link")
        .in("utente_id", ids).gte("inicio", desde).order("inicio", { ascending: false }).limit(60),
      db.from("pedidos_exame").select("id, descricao, pedido_em, prazo, estado")
        .in("utente_id", ids).neq("estado", "cancelado").order("pedido_em", { ascending: false }).limit(80),
      db.from("requisicoes").select("id, autor_id, entidade, entidade_nome, exames, urgente, emitida_em")
        .in("utente_id", ids).order("emitida_em", { ascending: false }).limit(40),
      db.from("documentos_emitidos").select("id, autor_id, tipo, titulo, emitido_em")
        .in("utente_id", ids).in("tipo", DOC_TIPOS_UTENTE as unknown as string[]).order("emitido_em", { ascending: false }).limit(40),
    ]);
    for (const r of [esp, cons, ped, req, docs]) if (r.error) throw new Error(r.error.message);

    const espNome = new Map((esp.data ?? []).map((e: { id: string; nome: string }) => [e.id, e.nome]));
    type C = { id: string; espaco_id: string; profissional_id: string | null; inicio: string; duracao_min: number | null; tipo: string; estado: string; servico_id: string | null; video_link: string | null };
    type Q = { id: string; autor_id: string | null; entidade: string; entidade_nome: string | null; exames: { nome?: string }[]; urgente: boolean; emitida_em: string };
    type D = { id: string; autor_id: string | null; tipo: string; titulo: string; emitido_em: string };
    const consRows = (cons.data ?? []) as C[];
    const reqRows = (req.data ?? []) as Q[];
    const docRows = (docs.data ?? []) as D[];

    const servIds = [...new Set(consRows.map((c) => c.servico_id).filter(Boolean))] as string[];
    const [membros, serv] = await Promise.all([
      nomesMembros([...consRows.map((c) => c.profissional_id ?? ""), ...reqRows.map((r) => r.autor_id ?? ""), ...docRows.map((d) => d.autor_id ?? "")]),
      servIds.length ? db.from("servicos").select("id, nome").in("id", servIds) : Promise.resolve({ data: [] as { id: string; nome: string }[] }),
    ]);
    const servNome = new Map(((serv.data ?? []) as { id: string; nome: string }[]).map((s) => [s.id, s.nome]));

    const consultas: ConsultaView[] = consRows.map((c) => ({
      id: c.id,
      inicio: c.inicio,
      duracaoMin: c.duracao_min ?? 30,
      tipo: c.tipo === "video" ? "video" : "presencial",
      estado: c.estado as ConsultaView["estado"],
      titulo: (c.servico_id && servNome.get(c.servico_id)) || null,
      profissional: (c.profissional_id && membros.get(c.profissional_id)?.nome) || null,
      clinica: espNome.get(c.espaco_id) ?? null,
      temVideo: c.tipo === "video" && !!safeVideoLink(c.video_link ?? (c.profissional_id ? membros.get(c.profissional_id)?.video : null)),
    }));
    const exames: ExamePedidoView[] = ((ped.data ?? []) as { id: string; descricao: string; pedido_em: string; prazo: string | null; estado: string }[])
      .map((p) => ({ id: p.id, descricao: p.descricao, pedidoEm: p.pedido_em, prazo: p.prazo, estado: p.estado as ExamePedidoView["estado"] }));
    const entidadeLabel = (r: Q) => r.entidade_nome?.trim() || ({ particular: "Particular", adse: "ADSE", seguro: "Seguro", outro: null } as Record<string, string | null>)[r.entidade] || null;
    const requisicoes: RequisicaoView[] = reqRows.map((r) => ({
      id: r.id,
      emitidaEm: r.emitida_em,
      exames: (Array.isArray(r.exames) ? r.exames : []).map((e) => String(e?.nome ?? "Exame")),
      entidade: entidadeLabel(r),
      urgente: !!r.urgente,
      profissional: (r.autor_id && membros.get(r.autor_id)?.nome) || null,
    }));
    const documentos: DocumentoView[] = docRows.map((d) => ({
      id: d.id, tipo: d.tipo as DocumentoTipo, titulo: d.titulo, emitidoEm: d.emitido_em,
      profissional: (d.autor_id && membros.get(d.autor_id)?.nome) || null,
    }));

    // Dados administrativos: a ficha mais recente com dados preenchidos manda.
    const f = [...fichas].sort((a, b) => b.criado_em.localeCompare(a.criado_em));
    const pick = (k: keyof Ficha) => (f.find((x) => x[k])?.[k] as string | undefined) ?? "";
    return {
      ligado: true,
      clinicas: [...new Set(fichas.map((x) => espNome.get(x.espaco_id)).filter(Boolean))] as string[],
      consultas, exames, requisicoes, documentos,
      dados: { nif: pick("nif"), numeroSns: pick("numero_sns"), seguro: pick("subsistema"), numeroBeneficiario: pick("numero_beneficiario") },
    };
  });

const idInput = (raw: unknown) => {
  const id = (raw as { id?: unknown })?.id;
  if (typeof id !== "string" || !UUID.test(id)) throw new Error("pedido inválido");
  return { id };
};

export const entrarVideoconsulta = createServerFn({ method: "POST" })
  .middleware([attachSupabaseAuth, requireSupabaseAuth])
  .inputValidator(idInput)
  .handler(async ({ data, context }): Promise<{ result: "ok"; url: string } | { result: "cedo" | "terminada" | "sem_link" | "nao_encontrada" }> => {
    const fichas = await minhasFichas(context.userId);
    if (!fichas.length) return { result: "nao_encontrada" };
    const { data: c } = await db.from("consultas")
      .select("id, espaco_id, profissional_id, inicio, duracao_min, tipo, estado, video_link")
      .eq("id", data.id).in("utente_id", fichas.map((f) => f.id)).maybeSingle();
    if (!c || c.tipo !== "video" || c.estado !== "agendada") return { result: "nao_encontrada" };
    const st = videoState(c.inicio, c.duracao_min ?? 30);
    if (st !== "aberta") return { result: st };
    let link = safeVideoLink(c.video_link);
    if (!link && c.profissional_id) link = safeVideoLink((await nomesMembros([c.profissional_id])).get(c.profissional_id)?.video);
    if (!link) return { result: "sem_link" };
    await audit(c.espaco_id, context.userId, "videoconsulta_entrada_app", c.id);
    return { result: "ok", url: link };
  });

export const descarregarDocumentoClinico = createServerFn({ method: "POST" })
  .middleware([attachSupabaseAuth, requireSupabaseAuth])
  .inputValidator((raw: unknown) => {
    const kind = (raw as { kind?: unknown })?.kind;
    if (kind !== "requisicao" && kind !== "documento") throw new Error("pedido inválido");
    return { kind, ...idInput(raw) } as { kind: "requisicao" | "documento"; id: string };
  })
  .handler(async ({ data, context }): Promise<{ ok: true; base64: string; filename: string } | { ok: false }> => {
    const fichas = await minhasFichas(context.userId);
    const ids = fichas.map((f) => f.id);
    if (!ids.length) return { ok: false };
    const day = (iso: string) => new Date(iso).toISOString().slice(0, 10);

    if (data.kind === "requisicao") {
      const { data: r } = await db.from("requisicoes")
        .select("id, espaco_id, utente_id, entidade, entidade_nome, numero_beneficiario, exames, informacao_clinica, urgente, cabecalho, emitida_em")
        .eq("id", data.id).in("utente_id", ids).maybeSingle();
      if (!r) return { ok: false };
      const ficha = fichas.find((f) => f.id === r.utente_id)!;
      const entidade = r.entidade_nome?.trim() || ({ particular: "Particular", adse: "ADSE", seguro: "Seguro" } as Record<string, string>)[r.entidade] || null;
      const bytes = await buildClinicPdf({
        kind: "requisicao",
        cabecalho: (r.cabecalho ?? {}) as PdfCabecalho,
        utente: { nome: ficha.nome, numeroSns: ficha.numero_sns, nif: ficha.nif },
        entidade, numeroBeneficiario: r.numero_beneficiario ?? ficha.numero_beneficiario,
        exames: (Array.isArray(r.exames) ? r.exames : []).map((e: { nome?: string }) => String(e?.nome ?? "Exame")),
        informacaoClinica: r.informacao_clinica, urgente: !!r.urgente, emitidaEm: r.emitida_em,
      });
      await audit(r.espaco_id, context.userId, "documento_descarregado_app", r.id, { tipo: "requisicao" });
      return { ok: true, base64: Buffer.from(bytes).toString("base64"), filename: `requisicao-${day(r.emitida_em)}.pdf` };
    }

    const { data: d } = await db.from("documentos_emitidos")
      .select("id, espaco_id, tipo, titulo, corpo, cabecalho, emitido_em")
      .eq("id", data.id).in("utente_id", ids).in("tipo", DOC_TIPOS_UTENTE as unknown as string[]).maybeSingle();
    if (!d) return { ok: false };
    const bytes = await buildClinicPdf({
      kind: "documento", cabecalho: (d.cabecalho ?? {}) as PdfCabecalho,
      titulo: d.titulo, corpo: d.corpo ?? "", emitidoEm: d.emitido_em,
    });
    await audit(d.espaco_id, context.userId, "documento_descarregado_app", d.id, { tipo: d.tipo });
    return { ok: true, base64: Buffer.from(bytes).toString("base64"), filename: `${d.tipo}-${day(d.emitido_em)}.pdf` };
  });

export const guardarMeusDados = createServerFn({ method: "POST" })
  .middleware([attachSupabaseAuth, requireSupabaseAuth])
  .inputValidator((raw: unknown) => raw)
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; erros?: DadosErro; error?: "sem_ficha" | "servidor" }> => {
    const v = validateMeusDados(data);
    if (!v.ok) return { ok: false, erros: v.erros };
    const fichas = await minhasFichas(context.userId);
    if (!fichas.length) return { ok: false, error: "sem_ficha" };
    const d = v.dados;
    const { error } = await db.from("utentes").update({
      nif: d.nif || null,
      numero_sns: d.numeroSns || null,
      subsistema: d.seguro || null,
      numero_beneficiario: d.numeroBeneficiario || null,
    }).in("id", fichas.map((f) => f.id));
    if (error) { console.error("[clinica] dados", error.message); return { ok: false, error: "servidor" }; }
    // Auditoria por clínica, sem os valores (só que campos mudaram).
    for (const f of fichas) {
      const mudou = [
        (f.nif ?? "") !== d.nif && "nif", (f.numero_sns ?? "") !== d.numeroSns && "numero_sns",
        (f.subsistema ?? "") !== d.seguro && "subsistema", (f.numero_beneficiario ?? "") !== d.numeroBeneficiario && "numero_beneficiario",
      ].filter(Boolean);
      if (mudou.length) await audit(f.espaco_id, context.userId, "dados_utente_app", f.id, { campos: mudou });
    }
    return { ok: true };
  });
