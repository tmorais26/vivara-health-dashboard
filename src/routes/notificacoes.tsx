import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  Download,
  FileText,
  FlaskConical,
  MessageSquare,
  Pill,
  Share2,
  UsersRound,
  CalendarX2,
  DoorOpen,
  Euro,
  Globe,
  CheckCheck,
  Mail,
  Trash2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PortalShell, MobileNavTabs } from "@/components/portal/PortalShell";
import { useIdioma, useT } from "@/lib/i18n";
import { pedeAcao, useNotificacoesDb } from "@/lib/notificacoes";
import { dataHora, soData, type NotificacaoDb } from "@/lib/dados";
import { useSessao } from "@/lib/sessao";
import { CabecalhoPagina } from "@/components/portal/CabecalhoPagina";
import { euros } from "@/lib/faturacao";

export const Route = createFileRoute("/notificacoes")({
  head: () => ({ meta: [{ title: "Notificações — Vivara Health" }] }),
  component: NotificacoesPage,
});

const ICONES: Record<string, typeof FileText> = {
  analise: FlaskConical,
  exame: FileText,
  consulta: CalendarCheck,
  mensagem: MessageSquare,
  exportacao_pedido: Download,
  exportacao_decisao: Download,
  membro: UsersRound,
  agenda_hoje: CalendarClock,
  consulta_por_fechar: CalendarCheck,
  exame_atrasado: ClipboardList,
  medicacao_fim: Pill,
  partilha: Share2,
  consulta_desmarcada: CalendarX2,
  utente_chegou: DoorOpen,
  marcacao_online: Globe,
  consulta_alterada: CalendarClock,
  pagamento_online: Euro,
};

const botaoAcao =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent";

function NotificacoesPage() {
  const t = useT();
  const tn = t.notifDb;
  const idioma = useIdioma();
  const navigate = useNavigate();
  const { lista, naoLidas, porTratar, marcarLida, marcarTodas, marcarVarias, apagarVarias } =
    useNotificacoesDb();
  const [filtro, setFiltro] = useState<"porTratar" | "todas" | "naoLidas" | null>(null);
  // Abre em «Por tratar» quando há avisos que pedem ação; senão, em «Todas».
  const filtroAtivo = filtro ?? (lista && porTratar > 0 ? "porTratar" : "todas");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const visiveis = (lista ?? []).filter((n) =>
    filtroAtivo === "todas" ? true : filtroAtivo === "naoLidas" ? !n.lida : !n.lida && pedeAcao(n),
  );
  // Agrupadas por dia: Hoje, Ontem, depois a data.
  const grupos = (() => {
    const out: { dia: string; itens: NotificacaoDb[] }[] = [];
    const hoje = new Date();
    const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
    const chave = (d: Date) => d.toDateString();
    for (const n of visiveis) {
      const d = new Date(n.criada_em);
      const k =
        chave(d) === chave(hoje)
          ? tn.diaHoje
          : chave(d) === chave(ontem)
            ? tn.diaOntem
            : soData(n.criada_em, idioma);
      const ult = out[out.length - 1];
      if (ult && ult.dia === k) ult.itens.push(n);
      else out.push({ dia: k, itens: [n] });
    }
    return out;
  })();
  const todasSel = visiveis.length > 0 && visiveis.every((n) => sel.has(n.id));
  const idsSel = visiveis.filter((n) => sel.has(n.id)).map((n) => n.id);
  function alternarSel(id: string) {
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  function alternarTodas() {
    setSel(todasSel ? new Set() : new Set(visiveis.map((n) => n.id)));
  }
  async function acao(tipo: "lidas" | "naoLidas" | "apagar") {
    if (!idsSel.length) return;
    if (tipo === "apagar") {
      if (!window.confirm(tn.confirmarApagar(idsSel.length))) return;
      await apagarVarias(idsSel);
    } else await marcarVarias(idsSel, tipo === "lidas");
    setSel(new Set());
  }
  const { membros, escolherEspaco } = useSessao();
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    const ids = [...new Set((lista ?? []).map((n) => n.utente_id).filter((x): x is string => !!x))];
    if (!ids.length) return;
    void supabase
      .from("utentes")
      .select("id, nome")
      .in("id", ids)
      .then(({ data }) => setNomes(new Map((data ?? []).map((u) => [u.id, u.nome]))));
  }, [lista]);

  // Cada notificação leva ao sítio onde se resolve. Se for de outro espaço, muda para esse espaço.
  function abrir(n: NotificacaoDb) {
    void marcarLida(n.id);
    if (n.espaco_id && membros.some((m) => m.espaco_id === n.espaco_id))
      escolherEspaco(n.espaco_id);
    const d = (n.detalhe ?? {}) as { chat?: boolean };
    if (
      (n.tipo === "consulta" ||
        n.tipo === "consulta_por_fechar" ||
        n.tipo === "utente_chegou" ||
        n.tipo === "consulta_alterada") &&
      n.ref_id
    )
      navigate({ to: "/consulta/$eventoId", params: { eventoId: n.ref_id } });
    else if (
      n.tipo === "agenda_hoje" ||
      n.tipo === "consulta_desmarcada" ||
      n.tipo === "marcacao_online"
    )
      navigate({ to: "/agenda" });
    else if (n.tipo === "mensagem" && !d.chat) navigate({ to: "/mensagens" });
    else if (n.tipo === "exportacao_pedido") navigate({ to: "/equipa" });
    else if (n.tipo === "membro") navigate({ to: "/" });
    else if (n.utente_id) {
      const separador =
        n.tipo === "pagamento_online"
          ? "conta"
          : n.tipo === "medicacao_fim"
            ? "medicacao"
            : n.tipo === "exame_atrasado" || n.tipo === "analise" || n.tipo === "exame"
              ? "analises"
              : n.tipo === "partilha"
                ? (n.detalhe as { registo?: string } | null)?.registo === "observacao"
                  ? "observacoes"
                  : "outros"
                : undefined;
      navigate({
        to: "/utentes/$utenteId",
        params: { utenteId: n.utente_id },
        search: separador ? { separador } : {},
      });
    }
  }

  function detalhe(n: NotificacaoDb): string {
    const d = (n.detalhe ?? {}) as {
      inicio?: string;
      estado?: string;
      n?: number;
      primeira?: string;
      descricao?: string;
      dci?: string;
      fim?: string;
      registo?: string;
      espaco?: string;
      chat?: boolean;
      espera?: number;
      nome?: string;
      de?: string;
      auto?: boolean;
      valor?: number;
      duplicado?: boolean;
    };
    const partes: (string | null | undefined)[] = [n.utente_id ? nomes.get(n.utente_id) : null];
    if (
      (n.tipo === "consulta" ||
        n.tipo === "consulta_por_fechar" ||
        n.tipo === "consulta_desmarcada") &&
      d.inicio
    )
      partes.push(dataHora(d.inicio, idioma));
    if (n.tipo === "exportacao_decisao" && d.estado)
      partes.push(d.estado === "aprovado" ? tn.aprovada : tn.recusada);
    if (n.tipo === "agenda_hoje" && d.n && d.primeira)
      partes.push(
        tn.agendaN(
          d.n,
          new Date(d.primeira).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }),
        ),
      );
    if (n.tipo === "consulta_desmarcada" && d.espera) partes.push(tn.emEspera(d.espera));
    if (n.tipo === "consulta_alterada") {
      if (d.inicio) partes.push(dataHora(d.inicio, idioma));
      if (d.de) partes.push(tn.alteradaDe(dataHora(d.de, idioma)));
    }
    if (n.tipo === "marcacao_online") {
      if (d.nome) partes.push(d.nome);
      if (d.inicio) partes.push(dataHora(d.inicio, idioma));
      partes.push(d.auto ? tn.marcadaOnline : tn.pedidoOnline);
    }
    if (n.tipo === "pagamento_online") {
      if (d.valor) partes.push(euros(Number(d.valor)));
      if (d.duplicado) partes.push(tn.pagoDuplicado);
    }
    if (n.tipo === "exame_atrasado" && d.descricao) partes.push(d.descricao);
    if (n.tipo === "medicacao_fim" && d.dci && d.fim)
      partes.push(tn.medicacaoAte(d.dci, soData(d.fim, idioma)));
    if (n.tipo === "partilha")
      partes.push(d.registo === "observacao" ? tn.partilhaObservacao : tn.partilhaDiario);
    if (n.tipo === "mensagem" && d.chat) partes.push(tn.mensagemChat);
    if (n.tipo === "membro" && d.espaco) partes.push(d.espaco);
    return partes.filter(Boolean).join(" · ");
  }

  return (
    <PortalShell>
      <main className="mx-auto max-w-[760px] px-4 py-6 pb-24 sm:px-6 sm:py-10 lg:pb-10">
        <CabecalhoPagina
          titulo={tn.titulo}
          className="mb-4 sm:mb-6"
          acoes={
            <div className="flex gap-1 rounded-full border border-border bg-surface-raised p-0.5">
              {(["porTratar", "naoLidas", "todas"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filtroAtivo === f}
                  onClick={() => {
                    setFiltro(f);
                    setSel(new Set());
                  }}
                  className={`rounded-full px-3 py-1 text-xs ${filtroAtivo === f ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {f === "todas"
                    ? tn.filtroTodas
                    : f === "naoLidas"
                      ? tn.filtroNaoLidas(naoLidas)
                      : tn.filtroPorTratar(porTratar)}
                </button>
              ))}
            </div>
          }
        />

        {visiveis.length > 0 && (
          <div className="mb-2 flex min-h-9 flex-wrap items-center gap-2 px-1">
            <label className="flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={todasSel}
                onChange={alternarTodas}
                className="h-4 w-4 accent-foreground"
              />
              {idsSel.length ? tn.nSelecionadas(idsSel.length) : tn.selecionarTodas}
            </label>
            <div className="ml-auto flex flex-wrap gap-1.5">
              {idsSel.length > 0 ? (
                <>
                  <button type="button" className={botaoAcao} onClick={() => void acao("lidas")}>
                    <CheckCheck className="h-3.5 w-3.5" />
                    {tn.marcarLidas}
                  </button>
                  <button type="button" className={botaoAcao} onClick={() => void acao("naoLidas")}>
                    <Mail className="h-3.5 w-3.5" />
                    {tn.marcarNaoLidas}
                  </button>
                  <button
                    type="button"
                    className={`${botaoAcao} text-state-alert`}
                    onClick={() => void acao("apagar")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {tn.apagar}
                  </button>
                </>
              ) : (
                naoLidas > 0 && (
                  <button type="button" className={botaoAcao} onClick={() => void marcarTodas()}>
                    <CheckCheck className="h-3.5 w-3.5" />
                    {tn.marcarTodas}
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {lista === null ? (
          <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-raised" />
        ) : visiveis.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-12 text-center text-sm text-muted-foreground">
            {filtroAtivo === "naoLidas"
              ? tn.semNaoLidas
              : filtroAtivo === "porTratar"
                ? tn.semPorTratar
                : tn.vazio}
          </p>
        ) : (
          <div className="space-y-4">
            {grupos.map((g) => (
              <section key={g.dia}>
                <h2 className="mb-1.5 px-1 text-xs font-medium text-muted-foreground">{g.dia}</h2>
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-raised">
                  {g.itens.map((n) => {
                    const Icone = ICONES[n.tipo] ?? FileText;
                    const titulo = (tn as Record<string, unknown>)[n.tipo];
                    return (
                      <li
                        key={n.id}
                        className={`flex items-center ${sel.has(n.id) ? "bg-chart-1/10" : n.lida ? "" : "bg-accent/40"}`}
                      >
                        <label className="flex cursor-pointer items-center self-stretch pl-4 pr-1">
                          <input
                            type="checkbox"
                            checked={sel.has(n.id)}
                            onChange={() => alternarSel(n.id)}
                            aria-label={tn.selecionar}
                            className="h-4 w-4 accent-foreground"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => abrir(n)}
                          className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-2 pr-4 text-left hover:bg-accent/60 sm:pr-5"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground">
                            <Icone className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2 text-sm text-foreground">
                              {!n.lida && (
                                <span
                                  className="inline-block h-1.5 w-1.5 rounded-full bg-state-alert"
                                  aria-hidden
                                />
                              )}
                              <span className={n.lida ? "" : "font-medium"}>
                                {typeof titulo === "string" ? titulo : n.tipo}
                              </span>
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {detalhe(n)}
                            </span>
                          </span>
                          {/* Já agrupadas por dia: basta a hora. */}
                          <span className="tabular shrink-0 text-[11px] text-muted-foreground">
                            {new Date(n.criada_em).toLocaleTimeString(
                              idioma === "pt" ? "pt-PT" : "en-GB",
                              { hour: "2-digit", minute: "2-digit" },
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </main>
      <MobileNavTabs />
    </PortalShell>
  );
}
