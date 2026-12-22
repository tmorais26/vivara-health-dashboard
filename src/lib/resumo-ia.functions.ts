import Anthropic from "@anthropic-ai/sdk";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ResumoIa = {
  essencial: string;
  desdeUltima: string[];
  atencao: string[];
  pendentes: string[];
  perguntar: string[];
};

export type RespostaResumo =
  | { estado: "ok"; resumo: ResumoIa; geradoEm: string }
  | { estado: "nao_configurado" | "desligado" | "sem_acesso" | "sem_dados" | "erro" };

export const MODELO = "claude-opus-5-5";

const SISTEMA = `És um assistente que prepara um profissional de saúde para a próxima consulta, numa plataforma clínica usada em Portugal.
Recebes dados estruturados da ficha de um utente (sem nome nem contactos). Escreve em português de Portugal, de forma clínica, direta e curta.

Regras:
- Usa só a informação dada. Se algo não está nos dados, não o assumas nem o inventes; não preenchas secções sem dados (deixa a lista vazia).
- Não dás diagnósticos novos nem decides condutas: assinalas o que merece atenção e o que convém perguntar ou confirmar. A decisão é sempre do profissional.
- Indica datas quando ajudam (ex.: "LDL 162 mg/dL em 12/03, acima do alvo de 100").
- Cada ponto numa frase curta. No máximo 5 pontos por secção.

Secções:
- essencial: 1–2 frases com quem é o utente e o motivo/contexto do seguimento.
- desdeUltima: o que mudou desde a última consulta (novas análises, medicação iniciada/suspensa, notas).
- atencao: valores fora da referência ou do alvo, alergias graves, interações ou situações a vigiar que estejam nos dados.
- pendentes: exames pedidos sem resultado, medicação a terminar, assuntos deixados em aberto nas notas.
- perguntar: perguntas úteis a fazer ao utente nesta consulta, ligadas aos dados.`;

const ESQUEMA = {
  type: "object",
  properties: {
    essencial: { type: "string" },
    desdeUltima: { type: "array", items: { type: "string" } },
    atencao: { type: "array", items: { type: "string" } },
    pendentes: { type: "array", items: { type: "string" } },
    perguntar: { type: "array", items: { type: "string" } },
  },
  required: ["essencial", "desdeUltima", "atencao", "pendentes", "perguntar"],
  additionalProperties: false,
} as const;

const d = (s: string | null | undefined) => (s ? s.slice(0, 10) : "?");

function idade(nasc: string | null) {
  if (!nasc) return null;
  const n = new Date(nasc);
  const h = new Date();
  let a = h.getFullYear() - n.getFullYear();
  if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate()))
    a--;
  return a;
}

export const gerarResumoConsulta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: { utenteId: string }) => {
    if (typeof x?.utenteId !== "string" || !/^[0-9a-f-]{36}$/i.test(x.utenteId))
      throw new Error("Dados inválidos");
    return { utenteId: x.utenteId };
  })
  .handler(async ({ data, context }): Promise<RespostaResumo> => {
    if (!process.env.ANTHROPIC_API_KEY) return { estado: "nao_configurado" };
    const sb = context.supabase;
    const id = data.utenteId;

    // Com a sessão do profissional: só lê o que ele já pode ver.
    const { data: utente } = await sb
      .from("utentes")
      .select("id, espaco_id, data_nascimento, sexo")
      .eq("id", id)
      .maybeSingle();
    if (!utente) return { estado: "sem_acesso" };
    const { data: espaco } = await sb
      .from("espacos")
      .select("ia_resumo")
      .eq("id", utente.espaco_id)
      .maybeSingle();
    if (!espaco?.ia_resumo) return { estado: "desligado" };

    // Confirma que segue o utente e regista a utilização (sem conteúdo).
    const { error: eReg } = await sb.rpc("registar_resumo_ia", { p_utente: id });
    if (eReg) return { estado: "sem_acesso" };

    const [cons, diarios, obs, meds, alergias, analises, resultados, alvos, pedidos] =
      await Promise.all([
        sb
          .from("consultas")
          .select("inicio, estado, tipo, motivo")
          .eq("utente_id", id)
          .order("inicio", { ascending: false })
          .limit(8),
        sb
          .from("diarios")
          .select("criado_em, texto")
          .eq("utente_id", id)
          .order("criado_em", { ascending: false })
          .limit(4),
        sb
          .from("observacoes")
          .select("criado_em, texto")
          .eq("utente_id", id)
          .order("criado_em", { ascending: false })
          .limit(4),
        sb
          .from("medicacoes")
          .select("dci, dosagem, posologia, inicio, fim, estado, estado_em, cronica, motivo")
          .eq("utente_id", id)
          .order("inicio", { ascending: false })
          .limit(30),
        sb.from("alergias").select("substancia, gravidade, reacao, ativa").eq("utente_id", id),
        sb
          .from("analises")
          .select("id, data_colheita, tipo, titulo, estado")
          .eq("utente_id", id)
          .neq("estado", "erro")
          .order("data_colheita", { ascending: false })
          .limit(10),
        sb
          .from("resultados")
          .select("analise_id, marcador, valor, valor_texto, unidade, ref_min, ref_max")
          .eq("utente_id", id),
        sb.from("alvos_marcador").select("marcador, alvo_min, alvo_max").eq("utente_id", id),
        sb
          .from("pedidos_exame")
          .select("descricao, pedido_em, prazo, estado")
          .eq("utente_id", id)
          .eq("estado", "pendente"),
      ]);

    // Resultados das análises mais recentes (até 10 colheitas), agrupados por data.
    const datas = new Map((analises.data ?? []).map((a) => [a.id, a]));
    const linhasResultados = (resultados.data ?? [])
      .filter((r) => datas.has(r.analise_id))
      .sort((a, b) =>
        datas
          .get(b.analise_id)!
          .data_colheita.localeCompare(datas.get(a.analise_id)!.data_colheita),
      )
      .slice(0, 120)
      .map((r) => {
        const v = r.valor ?? r.valor_texto ?? "?";
        const ref =
          r.ref_min !== null || r.ref_max !== null
            ? ` (ref ${r.ref_min ?? ""}–${r.ref_max ?? ""})`
            : "";
        return `- ${d(datas.get(r.analise_id)!.data_colheita)} ${r.marcador}: ${v} ${r.unidade ?? ""}${ref}`;
      });

    const partes: string[] = [];
    const a = idade(utente.data_nascimento);
    partes.push(
      `Utente: ${a !== null ? `${a} anos` : "idade desconhecida"}, sexo ${utente.sexo ?? "não indicado"}. Hoje: ${new Date().toISOString().slice(0, 10)}.`,
    );
    const lista = (titulo: string, linhas: string[]) =>
      partes.push(`\n## ${titulo}\n${linhas.length ? linhas.join("\n") : "(sem registos)"}`);
    lista(
      "Consultas (mais recentes primeiro)",
      (cons.data ?? []).map(
        (c) => `- ${d(c.inicio)} ${c.estado}, ${c.tipo}${c.motivo ? ` — motivo: ${c.motivo}` : ""}`,
      ),
    );
    lista(
      "Notas do diário clínico",
      (diarios.data ?? []).map((x) => `- ${d(x.criado_em)}: ${x.texto}`),
    );
    lista(
      "Observações",
      (obs.data ?? []).map((x) => `- ${d(x.criado_em)}: ${x.texto}`),
    );
    lista(
      "Medicação",
      (meds.data ?? []).map(
        (m) =>
          `- ${m.dci}${m.dosagem ? ` ${m.dosagem}` : ""}, ${m.posologia}; desde ${d(m.inicio)}${m.fim ? ` até ${d(m.fim)}` : ""}${m.cronica ? ", crónica" : ""}; estado: ${m.estado}${m.estado_em ? ` em ${d(m.estado_em)}` : ""}${m.motivo ? `; motivo: ${m.motivo}` : ""}`,
      ),
    );
    lista(
      "Alergias",
      (alergias.data ?? []).map(
        (x) =>
          `- ${x.substancia} (${x.gravidade}${x.ativa ? "" : ", inativa"})${x.reacao ? `: ${x.reacao}` : ""}`,
      ),
    );
    lista(
      "Análises e exames registados",
      (analises.data ?? []).map(
        (x) => `- ${d(x.data_colheita)} ${x.tipo}${x.titulo ? `: ${x.titulo}` : ""}`,
      ),
    );
    lista("Resultados", linhasResultados);
    lista(
      "Alvos definidos pelo profissional",
      (alvos.data ?? []).map((x) => `- ${x.marcador}: ${x.alvo_min ?? ""}–${x.alvo_max ?? ""}`),
    );
    lista(
      "Exames pedidos sem resultado",
      (pedidos.data ?? []).map(
        (p) =>
          `- ${p.descricao}, pedido em ${d(p.pedido_em)}${p.prazo ? `, prazo ${d(p.prazo)}` : ""}`,
      ),
    );

    const semNada = !(
      cons.data?.length ||
      diarios.data?.length ||
      obs.data?.length ||
      meds.data?.length ||
      alergias.data?.length ||
      analises.data?.length ||
      pedidos.data?.length
    );
    if (semNada) return { estado: "sem_dados" };

    try {
      const client = new Anthropic();
      const pedido = {
        model: MODELO,
        max_tokens: 16000,
        output_config: {
          effort: "low" as const,
          format: { type: "json_schema" as const, schema: ESQUEMA },
        },
        system: SISTEMA,
        messages: [{ role: "user" as const, content: partes.join("\n") }],
      };
      // Com fallback automático para outro modelo se este recusar; se a API não aceitar a
      // combinação de opções, repete o pedido simples.
      const resposta = await client.beta.messages
        .create({ ...pedido, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
        .catch((e: unknown) => {
          if (e instanceof Anthropic.BadRequestError) return client.beta.messages.create(pedido);
          throw e;
        });
      if (resposta.stop_reason === "refusal" || resposta.stop_reason === "max_tokens")
        return { estado: "erro" };
      const texto = resposta.content.find((b) => b.type === "text");
      if (!texto || texto.type !== "text") return { estado: "erro" };
      const resumo = JSON.parse(texto.text) as ResumoIa;
      return { estado: "ok", resumo, geradoEm: new Date().toISOString() };
    } catch (e) {
      console.error(
        "[resumo-ia]",
        e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : "falha",
      );
      return { estado: "erro" };
    }
  });
