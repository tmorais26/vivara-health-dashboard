import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CalendarCheck,
  CalendarClock,
  CalendarX2,
  GripVertical,
  DoorOpen,
  FileText,
  Cake,
  ClipboardList,
  MessageSquare,
  Receipt,
  LayoutGrid,
  Plus,
  Video,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PortalShell, MobileNavTabs } from "@/components/portal/PortalShell";
import { ConfirmacaoBadge, CopiarLigacaoConfirmacao } from "@/components/agenda/Confirmacao";
import { ConsultaAcoes } from "@/components/agenda/ConsultaAcoes";
import { ReciboVerde } from "@/components/faturacao/ReciboVerde";
import { SimpleModal } from "@/components/portal/SimpleModal";
import { PedidosMarcacao } from "@/components/marcacao/PedidosMarcacao";
import { Cartao, Vazio } from "@/components/hoje/Cartao";
import {
  adicionar,
  colocar,
  MODULOS,
  MODULOS_NOVOS,
  MODULOS_URGENTES,
  mover,
  PREDEFINICAO,
  remover,
  trocarColuna,
  useDisposicao,
  type Coluna,
  type ModuloId,
} from "@/components/hoje/disposicao";
import {
  ModuloAtalhos,
  ModuloFaturacaoMes,
  ModuloForaReferencia,
  ModuloNota,
  ModuloProximos7,
  ModuloSemConsulta,
  ModuloValidacoes,
} from "@/components/hoje/ModulosNovos";
import { membrosDoEspaco, rotuloMembro, soData, type ConsultaDb, type MembroDb } from "@/lib/dados";
import { euros, gestaoCompleta, podeFaturar } from "@/lib/faturacao";
import { useIdioma, useT } from "@/lib/i18n";
import { e_clinico, iniciais, nomeAtual, useSessao } from "@/lib/sessao";

export const Route = createFileRoute("/hoje")({
  head: () => ({ meta: [{ title: "Hoje — Vivara Health" }] }),
  component: HojePage,
});

type Pedido = {
  id: string;
  utente_id: string;
  descricao: string;
  pedido_em: string;
  prazo: string | null;
};

type Recibo = {
  id: string;
  utente_id: string;
  valor: number;
  recebido_em: string;
  consultas: { inicio: string; servico_id: string | null } | null;
};

type Dados = {
  hoje: ConsultaDb[];
  amanha: ConsultaDb[];
  amanhaTotal: number;
  porFechar: ConsultaDb[];
  vagas: ConsultaDb[];
  espera: number;
  mensagens: { utente_id: string; criada_em: string }[];
  exames: Pedido[];
  porCobrar: { n: number; valor: number } | null;
  recibos: Recibo[];
  aniversarios: { id: string; nome: string; anos: number }[];
  nomes: Map<string, string>;
};

const dia = (d: Date, mais = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + mais);
const isoDia = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function HojePage() {
  const t = useT();
  const th = t.hoje;
  const idioma = useIdioma();
  const sessao = useSessao();
  const { atual } = sessao;
  const clinico = e_clinico(atual);
  const faturacao = podeFaturar(atual);
  const cobrancas = gestaoCompleta(atual);
  const [dados, setDados] = useState<Dados | null>(null);
  const [membros, setMembros] = useState<MembroDb[]>([]);
  const [aberta, setAberta] = useState<ConsultaDb | null>(null);
  const [recibo, setRecibo] = useState<Recibo | null>(null);
  const [verTodasFechar, setVerTodasFechar] = useState(false);
  const tmh = t.modulosHoje;
  const { disposicao: disp, guardar, nota, guardarNota, erro: erroDisp } = useDisposicao(atual?.id);
  const [editar, setEditar] = useState(false);
  // Coluna para onde vai o módulo escolhido no catálogo (null = catálogo fechado).
  const [catalogo, setCatalogo] = useState<Coluna | null>(null);
  // Arrastar e largar (no computador; no telemóvel ficam as setas).
  const [aArrastar, setAArrastar] = useState<ModuloId | null>(null);
  const [alvo, setAlvo] = useState<{ col: Coluna; antes: ModuloId | null } | null>(null);
  const largar = () => {
    if (disp && aArrastar && alvo) guardar(colocar(disp, aArrastar, alvo.col, alvo.antes));
    setAArrastar(null);
    setAlvo(null);
  };
  // Hora atual, atualizada a cada minuto (para «A seguir» e consultas que já passaram).
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  useEffect(() => {
    const h = setInterval(() => setAgoraMs(Date.now()), 60_000);
    return () => clearInterval(h);
  }, []);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const agora = new Date();
    const d0 = dia(agora);
    const d1 = dia(agora, 1);
    const d2 = dia(agora, 2);
    const d7 = dia(agora, 7);
    const meu = <T extends { eq: (c: string, v: string) => T }>(q: T) =>
      clinico && !faturacao ? q.eq("profissional_id", atual.id) : q;

    const [cHoje, cAmanha, cFechar, cVagas, esp, msgs, ex, us, ms] = await Promise.all([
      meu(
        supabase
          .from("consultas")
          .select("*")
          .eq("espaco_id", atual.espaco_id)
          .gte("inicio", d0.toISOString())
          .lt("inicio", d1.toISOString())
          .neq("estado", "cancelada"),
      ).order("inicio"),
      meu(
        supabase
          .from("consultas")
          .select("*")
          .eq("espaco_id", atual.espaco_id)
          .gte("inicio", d1.toISOString())
          .lt("inicio", d2.toISOString())
          .eq("estado", "agendada"),
      ).order("inicio"),
      meu(
        supabase
          .from("consultas")
          .select("*")
          .eq("espaco_id", atual.espaco_id)
          .eq("estado", "agendada")
          .lt("inicio", d0.toISOString()),
      )
        .order("inicio", { ascending: false })
        .limit(20),
      meu(
        supabase
          .from("consultas")
          .select("*")
          .eq("espaco_id", atual.espaco_id)
          .eq("estado", "cancelada")
          .eq("confirmacao", "nao_vem")
          .gte("inicio", agora.toISOString())
          .lt("inicio", d7.toISOString()),
      ).order("inicio"),
      supabase
        .from("lista_espera")
        .select("id", { count: "exact", head: true })
        .eq("espaco_id", atual.espaco_id)
        .eq("estado", "ativo"),
      clinico
        ? supabase
            .from("chat_mensagens")
            .select("utente_id, do_utente, criada_em")
            .eq("espaco_id", atual.espaco_id)
            .order("criada_em", { ascending: false })
            .limit(300)
        : Promise.resolve({
            data: [] as { utente_id: string; do_utente: boolean; criada_em: string }[],
          }),
      clinico
        ? supabase
            .from("pedidos_exame")
            .select("id, utente_id, descricao, pedido_em, prazo")
            .eq("espaco_id", atual.espaco_id)
            .eq("estado", "pendente")
            .order("pedido_em")
        : Promise.resolve({ data: [] as Pedido[] }),
      supabase
        .from("utentes")
        .select("id, nome, data_nascimento")
        .eq("espaco_id", atual.espaco_id)
        .limit(5000),
      membrosDoEspaco(atual.espaco_id),
    ]);

    // Mensagens de utentes cuja última mensagem é do utente (por responder).
    const ultima = new Map<string, { do_utente: boolean; criada_em: string }>();
    for (const m of msgs.data ?? []) if (!ultima.has(m.utente_id)) ultima.set(m.utente_id, m);
    const mensagens = [...ultima.entries()]
      .filter(([, m]) => m.do_utente)
      .map(([utente_id, m]) => ({ utente_id, criada_em: m.criada_em }));

    // Exames pedidos fora de prazo (ou há mais de 30 dias, sem prazo).
    const hojeIso = isoDia(agora);
    const limite = isoDia(dia(agora, -30));
    const exames = ((ex.data ?? []) as Pedido[]).filter((p) =>
      p.prazo ? p.prazo < hojeIso : p.pedido_em < limite,
    );

    let porCobrar: Dados["porCobrar"] = null;
    if (cobrancas) {
      const [c, p] = await Promise.all([
        supabase
          .from("consultas")
          .select("id, valor_utente")
          .eq("espaco_id", atual.espaco_id)
          .eq("estado", "realizada")
          .not("valor_utente", "is", null)
          .limit(1000),
        supabase
          .from("pagamentos")
          .select("consulta_id, valor")
          .eq("espaco_id", atual.espaco_id)
          .eq("estado", "valido"),
      ]);
      const pagas = new Map<string, number>();
      for (const x of p.data ?? [])
        if (x.consulta_id)
          pagas.set(x.consulta_id, (pagas.get(x.consulta_id) ?? 0) + Number(x.valor));
      let n = 0;
      let valor = 0;
      for (const x of c.data ?? []) {
        const falta = Number(x.valor_utente) - (pagas.get(x.id) ?? 0);
        if (falta > 0) {
          n++;
          valor += falta;
        }
      }
      porCobrar = { n, valor };
    }

    // Médico individual a recibos verdes: pagamentos sem n.º de recibo (os «Fazer depois»).
    let recibos: Recibo[] = [];
    if (atual.espaco.tipo !== "clinica" && clinico) {
      const { data: fc } = await supabase
        .from("faturacao_config")
        .select("fornecedor")
        .eq("espaco_id", atual.espaco_id)
        .maybeSingle();
      if (!fc || fc.fornecedor === "manual") {
        const { data: ps } = await supabase
          .from("pagamentos")
          .select("id, utente_id, valor, recebido_em, consultas(inicio, servico_id)")
          .eq("espaco_id", atual.espaco_id)
          .eq("estado", "valido")
          .is("fatura_ref", null)
          .gte("recebido_em", isoDia(dia(agora, -120)))
          .order("recebido_em", { ascending: false })
          .limit(30);
        recibos = (ps ?? []) as unknown as Recibo[];
      }
    }

    const mmdd = hojeIso.slice(5);
    const aniversarios = (us.data ?? [])
      .filter((u) => u.data_nascimento?.slice(5) === mmdd)
      .map((u) => ({
        id: u.id,
        nome: u.nome,
        anos: agora.getFullYear() - Number(u.data_nascimento!.slice(0, 4)),
      }));

    setMembros(ms);
    setDados({
      hoje: cHoje.data ?? [],
      amanha: (cAmanha.data ?? []).filter((c) => c.confirmacao !== "confirmada"),
      amanhaTotal: (cAmanha.data ?? []).length,
      porFechar: cFechar.data ?? [],
      vagas: cVagas.data ?? [],
      espera: esp.count ?? 0,
      mensagens,
      exames,
      porCobrar,
      recibos,
      aniversarios,
      nomes: new Map((us.data ?? []).map((u) => [u.id, u.nome])),
    });
  }, [atual, clinico, faturacao, cobrancas]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Atualiza sozinho quando a receção marca uma chegada ou alguém mexe na agenda.
  useEffect(() => {
    if (!atual) return;
    const canal = supabase
      .channel(`hoje-${atual.espaco_id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "consultas",
          filter: `espaco_id=eq.${atual.espaco_id}`,
        },
        () => void carregar(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(canal);
    };
  }, [atual, carregar]);

  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const hora = (s: string) =>
    new Date(s).toLocaleTimeString(local, { hour: "2-digit", minute: "2-digit" });
  const nome = (id: string) => dados?.nomes.get(id) ?? "—";
  const rot = { medico: t.ficha.medico, administrativo: t.ficha.administrativo };
  const prof = (id: string) => {
    const m = membros.find((x) => x.id === id);
    return m ? rotuloMembro(m, rot) : "";
  };
  const proxima = dados?.hoje.find(
    (c) => c.estado === "agendada" && Date.parse(c.inicio) + c.duracao_min * 60000 >= agoraMs,
  );
  async function fechar(id: string, estado: "realizada" | "falta") {
    await supabase.from("consultas").update({ estado }).eq("id", id);
    void carregar();
  }
  const h = new Date().getHours();
  const saudacao = h < 13 ? th.bomDia : h < 20 ? th.boaTarde : th.boaNoite;
  // "Dra. Ana Teste" → "Dra. Ana"; "Ana Teste" → "Ana".
  const partes = nomeAtual(sessao).trim().split(/\s+/);
  const primeiro = (partes[0]?.endsWith(".") ? partes.slice(0, 2) : partes.slice(0, 1)).join(" ");

  const modulos: Record<ModuloId, () => ReactNode> | null =
    dados === null
      ? null
      : {
          pedidos: () => <PedidosMarcacao nomeDe={prof} onMudou={() => void carregar()} />,
          sala: () =>
            clinico &&
            atual &&
            dados.hoje.some((c) => c.presenca === "chegou" && c.profissional_id === atual.id) && (
              <Cartao icone={DoorOpen} titulo={th.salaEspera}>
                <ul className="divide-y divide-border">
                  {dados.hoje
                    .filter((c) => c.presenca === "chegou" && c.profissional_id === atual.id)
                    .map((c) => (
                      <li
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <span className="text-sm text-foreground">
                          {nome(c.utente_id)}
                          <span className="ml-2 text-[11px] text-muted-foreground">
                            {th.marcadaChegou(
                              hora(c.inicio),
                              c.chegou_em ? hora(c.chegou_em) : "—",
                            )}
                          </span>
                        </span>
                        <Link
                          to="/consulta/$eventoId"
                          params={{ eventoId: c.id }}
                          className="rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90"
                        >
                          {t.agendaDb.abrir}
                        </Link>
                      </li>
                    ))}
                </ul>
              </Cartao>
            ),
          hoje: () => (
            <Cartao
              icone={CalendarCheck}
              titulo={th.consultasHoje(dados.hoje.length)}
              acao={
                <Link to="/agenda" className="text-xs text-muted-foreground hover:text-foreground">
                  {th.verAgenda}
                </Link>
              }
            >
              {dados.hoje.length === 0 ? (
                <Vazio>{th.semConsultas}</Vazio>
              ) : (
                <ul className="divide-y divide-border">
                  {dados.hoje.map((c) => {
                    const fim = Date.parse(c.inicio) + c.duracao_min * 60000;
                    const passou = c.estado === "agendada" && fim < agoraMs;
                    const aSeguir = proxima?.id === c.id;
                    return (
                      <li
                        key={c.id}
                        className={`flex flex-wrap items-center gap-3 py-2.5 ${aSeguir ? "-mx-3 rounded-xl bg-accent/60 px-3" : ""}`}
                      >
                        <span className="tabular w-12 text-sm text-foreground">
                          {hora(c.inicio)}
                        </span>
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[11px] font-medium">
                          {iniciais(nome(c.utente_id))}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to="/utentes/$utenteId"
                              params={{ utenteId: c.utente_id }}
                              className="text-sm font-medium text-foreground hover:underline"
                            >
                              {nome(c.utente_id)}
                            </Link>
                            {aSeguir && (
                              <span className="rounded-full bg-foreground px-2 py-0.5 text-[11px] font-medium text-background">
                                {th.aSeguir}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                            {c.tipo === "video" && (
                              <span className="inline-flex items-center gap-1">
                                <Video className="h-3 w-3" />
                                {t.ficha.video}
                              </span>
                            )}
                            {c.motivo && <span className="text-foreground/80">{c.motivo}</span>}
                            {!clinico && <span>{prof(c.profissional_id)}</span>}
                            {c.estado !== "agendada" && (
                              <span className="rounded-full bg-accent px-1.5 text-foreground">
                                {t.ficha.estado[c.estado]}
                              </span>
                            )}
                            {c.presenca && (
                              <span className="rounded-full bg-state-warn-soft px-1.5 text-foreground">
                                {c.presenca === "chegou" ? t.grelha.naSala : t.grelha.emConsulta}
                              </span>
                            )}
                            <ConfirmacaoBadge c={c} />
                          </div>
                        </div>
                        {passou ? (
                          <span className="flex items-center gap-1.5">
                            <span className="sr-only">{th.correuBem}</span>
                            <button
                              type="button"
                              onClick={() => void fechar(c.id, "realizada")}
                              className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                            >
                              {t.ficha.estado.realizada}
                            </button>
                            <button
                              type="button"
                              onClick={() => void fechar(c.id, "falta")}
                              className="rounded-full border border-border px-3 py-1.5 text-xs text-foreground hover:bg-accent"
                            >
                              {th.faltou}
                            </button>
                          </span>
                        ) : (
                          clinico &&
                          c.tipo === "video" &&
                          c.video_link &&
                          c.estado === "agendada" && (
                            <a
                              href={c.video_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full bg-state-ok px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                            >
                              <Video className="h-3 w-3" />
                              {t.video.entrar}
                            </a>
                          )
                        )}
                        {!passou && (
                          <button
                            type="button"
                            onClick={() => setAberta(c)}
                            className={`rounded-full px-3 py-1.5 text-xs font-medium ${clinico || !aSeguir ? "border border-border text-foreground hover:bg-accent" : "bg-foreground text-background hover:opacity-90"}`}
                          >
                            {t.agendaDb.gerir}
                          </button>
                        )}
                        {clinico && (
                          <Link
                            to="/consulta/$eventoId"
                            params={{ eventoId: c.id }}
                            className={`rounded-full px-3 py-1.5 text-xs font-medium ${aSeguir ? "bg-foreground text-background hover:opacity-90" : "border border-border text-foreground hover:bg-accent"}`}
                          >
                            {t.agendaDb.abrir}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Cartao>
          ),
          amanha: () => (
            <Cartao icone={CalendarClock} titulo={th.amanhaPorConfirmar(dados.amanha.length)}>
              {dados.amanha.length === 0 ? (
                <Vazio>{th.amanhaTudo(dados.amanhaTotal)}</Vazio>
              ) : (
                <>
                  <p className="mb-2 text-[11px] text-muted-foreground">{th.amanhaAjuda}</p>
                  <ul className="divide-y divide-border">
                    {dados.amanha.map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center gap-3 py-2">
                        <span className="tabular w-12 text-sm text-foreground">
                          {hora(c.inicio)}
                        </span>
                        <Link
                          to="/utentes/$utenteId"
                          params={{ utenteId: c.utente_id }}
                          className="min-w-0 flex-1 text-sm text-foreground hover:underline"
                        >
                          {nome(c.utente_id)}
                          {!clinico && (
                            <span className="ml-2 text-[11px] text-muted-foreground">
                              {prof(c.profissional_id)}
                            </span>
                          )}
                        </Link>
                        <span className="text-[11px]">
                          <ConfirmacaoBadge c={c} />
                        </span>
                        <CopiarLigacaoConfirmacao c={c} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Cartao>
          ),
          porFechar: () =>
            dados.porFechar.length > 0 && (
              <Cartao icone={CalendarCheck} titulo={th.porFechar(dados.porFechar.length)}>
                <p className="mb-2 text-xs text-muted-foreground">{th.porFecharAjuda}</p>
                <ul className="divide-y divide-border">
                  {(verTodasFechar ? dados.porFechar : dados.porFechar.slice(0, 3)).map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                      <Link
                        to="/consulta/$eventoId"
                        params={{ eventoId: c.id }}
                        className="flex min-w-0 flex-col text-sm text-foreground hover:underline sm:flex-row sm:items-baseline sm:gap-2"
                      >
                        <span className="truncate">{nome(c.utente_id)}</span>
                        <span className="text-xs text-muted-foreground">
                          {soData(c.inicio, idioma)}
                        </span>
                      </Link>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void fechar(c.id, "realizada")}
                          className="rounded-full border border-border px-3 py-1 text-xs text-foreground hover:bg-accent"
                        >
                          {t.ficha.estado.realizada}
                        </button>
                        <button
                          type="button"
                          onClick={() => void fechar(c.id, "falta")}
                          className="rounded-full border border-border px-3 py-1 text-xs text-foreground hover:bg-accent"
                        >
                          {th.faltou}
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
                {dados.porFechar.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setVerTodasFechar((x) => !x)}
                    className="mt-2 text-xs text-muted-foreground underline hover:text-foreground"
                  >
                    {verTodasFechar ? th.verMenos : th.verTodas(dados.porFechar.length)}
                  </button>
                )}
              </Cartao>
            ),
          vagas: () =>
            (dados.vagas.length > 0 || dados.espera > 0) && (
              <Cartao icone={CalendarX2} titulo={th.vagas}>
                {dados.vagas.length === 0 ? (
                  <Vazio>{th.semVagas}</Vazio>
                ) : (
                  <ul className="space-y-1 text-sm text-foreground">
                    {dados.vagas.map((c) => (
                      <li key={c.id}>
                        {soData(c.inicio, idioma)} · {hora(c.inicio)}
                        {!clinico && (
                          <span className="text-[11px] text-muted-foreground">
                            {" "}
                            · {prof(c.profissional_id)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <Link
                  to="/agenda"
                  hash="lista-espera"
                  className="mt-3 inline-block text-xs text-muted-foreground underline hover:text-foreground"
                >
                  {th.emEspera(dados.espera)}
                </Link>
              </Cartao>
            ),
          mensagens: () =>
            clinico && (
              <Cartao icone={MessageSquare} titulo={th.mensagens(dados.mensagens.length)}>
                {dados.mensagens.length === 0 ? (
                  <Vazio>{th.semMensagens}</Vazio>
                ) : (
                  <ul className="space-y-1.5">
                    {dados.mensagens.map((m) => (
                      <li
                        key={m.utente_id}
                        className="flex items-center justify-between gap-2 text-sm"
                      >
                        <Link
                          to="/utentes/$utenteId"
                          params={{ utenteId: m.utente_id }}
                          className="text-foreground hover:underline"
                        >
                          {nome(m.utente_id)}
                        </Link>
                        <span className="text-[11px] text-muted-foreground">
                          {soData(m.criada_em, idioma)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
            ),
          exames: () =>
            clinico &&
            dados.exames.length > 0 && (
              <Cartao icone={ClipboardList} titulo={th.exames(dados.exames.length)}>
                <ul className="space-y-1.5">
                  {dados.exames.slice(0, 8).map((p) => (
                    <li key={p.id} className="text-sm">
                      <Link
                        to="/utentes/$utenteId"
                        params={{ utenteId: p.utente_id }}
                        search={{ separador: "analises" }}
                        className="text-foreground hover:underline"
                      >
                        {nome(p.utente_id)}
                      </Link>
                      <span className="text-[11px] text-muted-foreground"> · {p.descricao}</span>
                    </li>
                  ))}
                </ul>
              </Cartao>
            ),
          recibos: () =>
            dados.recibos.length > 0 && (
              <Cartao icone={FileText} titulo={t.reciboVerde.porPassar(dados.recibos.length)}>
                <p className="mb-2 text-xs text-muted-foreground">{t.reciboVerde.porPassarAjuda}</p>
                <ul className="divide-y divide-border">
                  {dados.recibos.slice(0, 6).map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="min-w-0 text-sm text-foreground">
                        {nome(r.utente_id)}
                        <span className="ml-2 text-xs text-muted-foreground">
                          {soData(r.recebido_em, idioma)} · {euros(Number(r.valor))}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setRecibo(r)}
                        className="shrink-0 rounded-full border border-border px-3 py-1 text-xs text-foreground hover:bg-accent"
                      >
                        {t.reciboVerde.passar}
                      </button>
                    </li>
                  ))}
                </ul>
              </Cartao>
            ),
          porCobrar: () =>
            dados.porCobrar && (
              <Cartao icone={Receipt} titulo={th.porCobrar}>
                {dados.porCobrar.n === 0 ? (
                  <Vazio>{th.nadaPorCobrar}</Vazio>
                ) : (
                  <p className="text-sm text-foreground">
                    {th.porCobrarN(dados.porCobrar.n, euros(dados.porCobrar.valor))}
                  </p>
                )}
                <Link
                  to="/faturacao"
                  className="mt-2 inline-block text-xs text-muted-foreground underline hover:text-foreground"
                >
                  {th.verFaturacao}
                </Link>
              </Cartao>
            ),
          aniversarios: () =>
            dados.aniversarios.length > 0 && (
              <Cartao icone={Cake} titulo={th.aniversarios}>
                <ul className="space-y-1 text-sm">
                  {dados.aniversarios.map((u) => (
                    <li key={u.id}>
                      <Link
                        to="/utentes/$utenteId"
                        params={{ utenteId: u.id }}
                        className="text-foreground hover:underline"
                      >
                        {u.nome}
                      </Link>
                      <span className="text-[11px] text-muted-foreground">
                        {" "}
                        · {th.anos(u.anos)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Cartao>
            ),
          faturacaoMes: () => <ModuloFaturacaoMes />,
          foraReferencia: () => <ModuloForaReferencia />,
          semConsulta: () =>
            disp && (
              <ModuloSemConsulta
                meses={disp.opcoes.semConsultaMeses}
                onMeses={(m) =>
                  guardar({ ...disp, opcoes: { ...disp.opcoes, semConsultaMeses: m } })
                }
              />
            ),
          proximos7: () => <ModuloProximos7 />,
          validacoes: () => <ModuloValidacoes />,
          atalhos: () =>
            disp && (
              <ModuloAtalhos
                atalhos={disp.opcoes.atalhos}
                editar={editar}
                onAtalhos={(a) => guardar({ ...disp, opcoes: { ...disp.opcoes, atalhos: a } })}
                onMarcada={() => void carregar()}
              />
            ),
          nota: () => <ModuloNota inicial={nota} guardar={guardarNota} />,
        };

  const disponivel = (id: ModuloId) => {
    switch (id) {
      case "sala":
      case "mensagens":
      case "exames":
      case "foraReferencia":
      case "semConsulta":
        return clinico;
      case "recibos":
        return clinico && atual?.espaco.tipo !== "clinica";
      case "porCobrar":
        return cobrancas;
      case "faturacaoMes":
        return faturacao;
      case "validacoes":
        return clinico && (!!atual?.espaco.ia_transcricao || !!atual?.espaco.ia_plano);
      default:
        return true;
    }
  };
  const naPagina = disp ? new Set([...disp.esquerda, ...disp.direita]) : new Set<ModuloId>();
  const vazio = (el: ReactNode) => el === null || el === undefined || el === false;

  function coluna(col: Coluna) {
    if (!disp || !modulos) return null;
    const ids = disp[col].filter(disponivel);
    // Pedidos e sala de espera removidos aparecem no topo quando há algo por tratar.
    const urgentes =
      col === "esquerda" && !editar && disp.urgentesSempre
        ? MODULOS_URGENTES.filter((id) => !naPagina.has(id) && disponivel(id))
        : [];
    if (!editar)
      return [...urgentes, ...ids].map((id) => {
        const el = modulos[id]();
        return vazio(el) ? null : <Fragment key={id}>{el}</Fragment>;
      });
    return (
      <>
        {ids.map((id, i) => {
          const el = modulos[id]();
          return (
            <Fragment key={id}>
              {aArrastar && alvo?.col === col && alvo.antes === id && <Marca />}
              <ModuloEditavel
                nome={tmh.nomes[id]}
                primeiro={i === 0}
                ultimo={i === ids.length - 1}
                coluna={col}
                aArrastar={aArrastar === id}
                onSubir={() => guardar(mover(disp, id, -1))}
                onDescer={() => guardar(mover(disp, id, 1))}
                onColuna={() => guardar(trocarColuna(disp, id))}
                onRemover={() => guardar(remover(disp, id))}
                onComecar={() => setAArrastar(id)}
                onAcabar={() => {
                  setAArrastar(null);
                  setAlvo(null);
                }}
                onPorCima={(metadeDeCima) => {
                  if (!aArrastar) return;
                  const antes = metadeDeCima ? id : (ids[i + 1] ?? null);
                  if (alvo?.col !== col || alvo.antes !== antes) setAlvo({ col, antes });
                }}
                onLargar={largar}
              >
                {vazio(el) ? (
                  <div className="rounded-2xl border border-border bg-surface-raised p-5 text-xs text-muted-foreground">
                    {tmh.vazioAgora}
                  </div>
                ) : (
                  el
                )}
              </ModuloEditavel>
            </Fragment>
          );
        })}
        {aArrastar && alvo?.col === col && alvo.antes === null && <Marca />}
        {aArrastar && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (alvo?.col !== col || alvo.antes !== null) setAlvo({ col, antes: null });
            }}
            onDrop={(e) => {
              e.preventDefault();
              largar();
            }}
            className="h-16 rounded-2xl border border-dashed border-border"
          />
        )}
        <button
          type="button"
          onClick={() => setCatalogo(col)}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border py-4 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Plus className="h-3.5 w-3.5" />
          {tmh.adicionar}
        </button>
      </>
    );
  }
  const emCatalogo = MODULOS.filter((id) => disponivel(id) && !naPagina.has(id));
  const paginaVazia =
    !!disp &&
    !editar &&
    disp.esquerda.filter(disponivel).length + disp.direita.filter(disponivel).length === 0;

  return (
    <PortalShell>
      <main className="mx-auto max-w-[1100px] px-4 py-6 pb-24 sm:px-6 sm:py-10 lg:pb-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {new Date().toLocaleDateString(local, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </div>
            <h1 className="font-serif mt-2 text-3xl text-foreground sm:text-4xl">
              {saudacao}
              {primeiro ? `, ${primeiro}` : ""}
            </h1>
          </div>
          {disp && !editar && (
            <button
              type="button"
              onClick={() => setEditar(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              {tmh.personalizar}
            </button>
          )}
        </div>

        {editar && disp && (
          <div className="mb-4 rounded-2xl border border-border bg-accent/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xl text-xs text-foreground">{tmh.ajudaEdicao}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCatalogo("esquerda")}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {tmh.adicionar}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(tmh.reporConfirmar)) guardar(PREDEFINICAO);
                  }}
                  className="rounded-full border border-border bg-background px-3 py-1.5 text-xs text-foreground hover:bg-accent"
                >
                  {tmh.repor}
                </button>
                <button
                  type="button"
                  onClick={() => setEditar(false)}
                  className="rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-background hover:opacity-90"
                >
                  {tmh.concluido}
                </button>
              </div>
            </div>
            <label className="mt-3 flex items-start gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={disp.urgentesSempre}
                onChange={(e) => guardar({ ...disp, urgentesSempre: e.target.checked })}
              />
              {tmh.urgentes}
            </label>
            {erroDisp && <p className="mt-2 text-xs text-state-warn">{tmh.erroGuardar}</p>}
          </div>
        )}

        {dados === null || !disp ? (
          <div className="h-40 animate-pulse rounded-2xl border border-border bg-surface-raised" />
        ) : paginaVazia ? (
          <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            {tmh.paginaVazia}
          </p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div className="space-y-4">{coluna("esquerda")}</div>
            <div className="space-y-4">{coluna("direita")}</div>
          </div>
        )}
      </main>
      <MobileNavTabs />
      <SimpleModal
        open={recibo !== null}
        onClose={() => setRecibo(null)}
        title={t.reciboVerde.titulo}
      >
        {recibo && (
          <ReciboVerde
            dados={{
              pagamentoId: recibo.id,
              utenteId: recibo.utente_id,
              valor: Number(recibo.valor),
              data: recibo.recebido_em,
              consultaInicio: recibo.consultas?.inicio ?? recibo.recebido_em,
              servicoId: recibo.consultas?.servico_id ?? null,
            }}
            onFeito={() => {
              setRecibo(null);
              void carregar();
            }}
          />
        )}
      </SimpleModal>
      <ConsultaAcoes
        consulta={aberta}
        utenteNome={aberta ? nome(aberta.utente_id) : ""}
        profissionalNome={aberta ? prof(aberta.profissional_id) : ""}
        onClose={() => setAberta(null)}
        onMudou={() => void carregar()}
      />
      <SimpleModal
        open={catalogo !== null}
        onClose={() => setCatalogo(null)}
        title={tmh.catalogo}
        description={tmh.catalogoAjuda}
      >
        {emCatalogo.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tmh.catalogoVazio}</p>
        ) : (
          <ul className="divide-y divide-border">
            {emCatalogo.map((id) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    {tmh.nomes[id]}
                    {MODULOS_NOVOS.includes(id) && (
                      <span className="rounded-full bg-accent px-1.5 text-[10px] font-medium text-foreground">
                        {tmh.novo}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{tmh.descricoes[id]}</p>
                </div>
                <div className="flex gap-1.5">
                  {(["esquerda", "direita"] as const).map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => {
                        if (disp) guardar(adicionar(disp, id, col));
                        setCatalogo(null);
                      }}
                      className={`rounded-full px-3 py-1 text-xs font-medium ${col === catalogo ? "bg-foreground text-background hover:opacity-90" : "border border-border text-foreground hover:bg-accent"}`}
                    >
                      {col === "esquerda" ? tmh.porNaEsquerda : tmh.porNaDireita}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SimpleModal>
    </PortalShell>
  );
}

function ModuloEditavel({
  nome,
  primeiro,
  ultimo,
  coluna,
  aArrastar,
  onSubir,
  onDescer,
  onColuna,
  onRemover,
  onComecar,
  onAcabar,
  onPorCima,
  onLargar,
  children,
}: {
  nome: string;
  primeiro: boolean;
  ultimo: boolean;
  coluna: Coluna;
  aArrastar: boolean;
  onSubir: () => void;
  onDescer: () => void;
  onColuna: () => void;
  onRemover: () => void;
  onComecar: () => void;
  onAcabar: () => void;
  onPorCima: (metadeDeCima: boolean) => void;
  onLargar: () => void;
  children: ReactNode;
}) {
  const tmh = useT().modulosHoje;
  // Só se arrasta pela pega: o resto do módulo (botões, nota) continua a funcionar.
  const caixa = useRef<HTMLDivElement>(null);
  const b =
    "inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-background text-foreground hover:bg-accent disabled:opacity-30";
  return (
    <div
      ref={caixa}
      onDragOver={(e) => {
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        onPorCima(e.clientY < r.top + r.height / 2);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onLargar();
      }}
      className={`rounded-[20px] border-2 border-dashed border-border p-1.5 transition-opacity ${aArrastar ? "opacity-40" : ""}`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 px-1.5">
        <span className="flex min-w-0 items-center gap-1">
          <span
            role="img"
            aria-label={`${tmh.arrastar}: ${nome}`}
            title={tmh.arrastar}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", nome);
              if (caixa.current) e.dataTransfer.setDragImage(caixa.current, 24, 16);
              onComecar();
            }}
            onDragEnd={onAcabar}
            className="hidden cursor-grab rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing lg:inline-flex"
          >
            <GripVertical className="h-4 w-4" />
          </span>
          <span className="truncate text-[11px] font-medium text-muted-foreground">{nome}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className={b}
            onClick={onSubir}
            disabled={primeiro}
            aria-label={`${tmh.subir}: ${nome}`}
            title={tmh.subir}
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className={b}
            onClick={onDescer}
            disabled={ultimo}
            aria-label={`${tmh.descer}: ${nome}`}
            title={tmh.descer}
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className={b}
            onClick={onColuna}
            aria-label={`${tmh.mudarColuna}: ${nome}`}
            title={tmh.mudarColuna}
          >
            {coluna === "esquerda" ? (
              <ArrowRight className="h-3.5 w-3.5" />
            ) : (
              <ArrowLeft className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            className={b}
            onClick={onRemover}
            aria-label={`${tmh.remover}: ${nome}`}
            title={tmh.remover}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div className="pointer-events-auto">{children}</div>
    </div>
  );
}

function Marca() {
  return <div className="h-1 rounded-full bg-foreground" aria-hidden />;
}
