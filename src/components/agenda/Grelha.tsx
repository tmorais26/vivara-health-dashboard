import { useEffect, useMemo, useRef, useState } from "react";
import { Video } from "lucide-react";
import type { ConsultaDb } from "@/lib/dados";
import {
  ausenciaEm,
  hhmm,
  intervalosDoDia,
  isoDia,
  minutosDoDia,
  temHorario,
  type AusenciaDb,
  type HorarioDb,
  type OcupacaoDb,
} from "@/lib/agenda";
import { useT } from "@/lib/i18n";

/** Coluna da grelha: um profissional num dia, ou (membroId = null) todos os profissionais num dia. */
export type Coluna = {
  chave: string;
  titulo: string;
  sub?: string;
  membroId: string | null;
  dia: Date;
};

const PASSO = 15; // minutos por linha
const ALTURA = 15; // px por linha de 15 minutos (1 hora = 60px)

// Uma cor por profissional (vista com vários profissionais na mesma coluna).
export const CORES = [
  "#2563eb",
  "#16a34a",
  "#d97706",
  "#9333ea",
  "#db2777",
  "#0891b2",
  "#65a30d",
  "#dc2626",
];

// Cor de cada consulta conforme o estado (marcada, confirmada, na sala, em consulta, realizada, falta).
function estilo(c: ConsultaDb) {
  if (c.estado === "realizada") return "border-state-ok/40 bg-state-ok-soft text-foreground";
  if (c.estado === "falta") return "border-state-alert/40 bg-state-alert-soft text-foreground";
  if (c.presenca === "em_consulta") return "border-primary bg-primary text-primary-foreground";
  if (c.presenca === "chegou") return "border-state-warn bg-state-warn-soft text-foreground";
  // Já passou e ninguém disse se foi realizada ou falta: contorno tracejado.
  if (c.estado === "agendada" && Date.parse(c.inicio) + c.duracao_min * 60000 < Date.now())
    return "border-dashed border-foreground/40 bg-surface-raised text-foreground";
  if (c.confirmacao === "confirmada") return "border-state-ok bg-surface-raised text-foreground";
  return "border-border bg-accent text-foreground";
}

// Uma consulta só se arrasta se ainda não começou e não está em curso.
const editavel = (c: ConsultaDb) =>
  c.estado === "agendada" && !c.presenca && new Date(c.inicio).getTime() > Date.now();

// Distribui consultas sobrepostas lado a lado (como no Google Calendar / Outlook).
function faixas(cs: ConsultaDb[]) {
  const ord = [...cs].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const res = new Map<string, { faixa: number; total: number }>();
  let grupo: ConsultaDb[] = [];
  let fimGrupo = 0;
  const fechar = () => {
    const fins: number[] = [];
    const idx = new Map<string, number>();
    for (const c of grupo) {
      const ini = new Date(c.inicio).getTime();
      let f = fins.findIndex((x) => x <= ini);
      if (f === -1) f = fins.push(0) - 1;
      fins[f] = ini + c.duracao_min * 60000;
      idx.set(c.id, f);
    }
    for (const c of grupo) res.set(c.id, { faixa: idx.get(c.id)!, total: fins.length });
    grupo = [];
  };
  for (const c of ord) {
    const ini = new Date(c.inicio).getTime();
    if (grupo.length && ini >= fimGrupo) fechar();
    grupo.push(c);
    fimGrupo = Math.max(fimGrupo, ini + c.duracao_min * 60000);
  }
  if (grupo.length) fechar();
  return res;
}

type Arrasto =
  | {
      tipo: "mover" | "redim";
      c: ConsultaDb;
      y0: number;
      col0: string;
      col: string;
      delta: number;
      dur: number;
      mexeu: boolean;
    }
  | { tipo: "criar"; col: string; de: number; ate: number; mexeu: boolean };

export function Grelha({
  colunas,
  consultas,
  horarios,
  ausencias,
  ocupacoes = [],
  nomeUtente,
  corDe,
  onVaga,
  onConsulta,
  onMover,
}: {
  colunas: Coluna[];
  consultas: ConsultaDb[];
  horarios: HorarioDb[];
  ausencias: AusenciaDb[];
  /** Horas ocupadas no calendário pessoal do profissional (só início e fim). */
  ocupacoes?: OcupacaoDb[];
  nomeUtente: (id: string) => string;
  /** Cor do profissional (vista com vários profissionais na mesma coluna). */
  corDe?: (membroId: string) => string;
  onVaga: (membroId: string | null, quando: Date, duracao?: number) => void;
  onConsulta: (c: ConsultaDb) => void;
  /** Arrastar/redimensionar: nova hora, duração e profissional. */
  onMover?: (c: ConsultaDb, inicio: Date, duracao: number, membroId: string) => void;
}) {
  const t = useT();
  const tg = t.grelha;
  const [agora, setAgora] = useState(() => new Date());
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const arrastoRef = useRef<Arrasto | null>(null);
  arrastoRef.current = arrasto;
  const ultimoPonteiro = useRef("mouse");

  useEffect(() => {
    const i = setInterval(() => setAgora(new Date()), 60000);
    return () => clearInterval(i);
  }, []);

  // Faixa horária: abrange os horários dos profissionais mostrados e as consultas (por omissão 8h–20h).
  const { de, ate } = useMemo(() => {
    let a = 8 * 60;
    let b = 20 * 60;
    for (const col of colunas)
      if (col.membroId)
        for (const i of intervalosDoDia(horarios, col.membroId, col.dia)) {
          a = Math.min(a, i.de);
          b = Math.max(b, i.ate);
        }
    for (const c of consultas) {
      const m = minutosDoDia(new Date(c.inicio));
      a = Math.min(a, m);
      b = Math.max(b, m + c.duracao_min);
    }
    return { de: Math.floor(a / 60) * 60, ate: Math.min(24 * 60, Math.ceil(b / 60) * 60) };
  }, [colunas, horarios, consultas]);

  const linhas = (ate - de) / PASSO;
  const altura = linhas * ALTURA;
  const y = (min: number) => ((min - de) / PASSO) * ALTURA;
  const horas = Array.from({ length: (ate - de) / 60 }, (_, i) => de + i * 60);
  const hoje = isoDia(agora);
  const colPorChave = useMemo(() => new Map(colunas.map((c) => [c.chave, c])), [colunas]);

  const minutoEm = (el: HTMLElement, clientY: number) => {
    const r = el.getBoundingClientRect();
    return Math.max(de, Math.min(ate - PASSO, de + Math.floor((clientY - r.top) / ALTURA) * PASSO));
  };
  const colunaSob = (x: number, yy: number) =>
    (document.elementFromPoint(x, yy) as HTMLElement | null)?.closest<HTMLElement>("[data-col]")
      ?.dataset.col ?? null;
  const quandoEm = (col: Coluna, min: number) =>
    new Date(col.dia.getFullYear(), col.dia.getMonth(), col.dia.getDate(), 0, min);

  // Seguir o rato durante o arrasto e concluir ao largar.
  useEffect(() => {
    if (!arrasto) return;
    function mover(e: PointerEvent) {
      const a = arrastoRef.current;
      if (!a) return;
      if (a.tipo === "criar") {
        const el = document.querySelector<HTMLElement>(`[data-col="${a.col}"]`);
        if (!el) return;
        const m = minutoEm(el, e.clientY) + PASSO;
        setArrasto({ ...a, ate: Math.max(a.de + PASSO, m), mexeu: true });
        return;
      }
      const passos = Math.round((e.clientY - a.y0) / ALTURA);
      if (a.tipo === "mover") {
        const col = colunaSob(e.clientX, e.clientY) ?? a.col;
        setArrasto({
          ...a,
          delta: passos * PASSO,
          col,
          mexeu: a.mexeu || passos !== 0 || col !== a.col0,
        });
      } else {
        setArrasto({
          ...a,
          dur: Math.max(PASSO, a.c.duracao_min + passos * PASSO),
          mexeu: a.mexeu || passos !== 0,
        });
      }
    }
    function largar() {
      const a = arrastoRef.current;
      setArrasto(null);
      if (!a) return;
      if (a.tipo === "criar") {
        const col = colPorChave.get(a.col);
        if (!col) return;
        const quando = quandoEm(col, a.de);
        if (quando.getTime() < Date.now() - 5 * 60000) return;
        onVaga(col.membroId, quando, a.mexeu ? a.ate - a.de : undefined);
        return;
      }
      if (!a.mexeu) return onConsulta(a.c);
      const col = colPorChave.get(a.col);
      if (!col || !onMover) return;
      const iniOrig = minutosDoDia(new Date(a.c.inicio));
      const novo = quandoEm(col, iniOrig + (a.tipo === "mover" ? a.delta : 0));
      if (novo.getTime() < Date.now()) return;
      onMover(
        a.c,
        novo,
        a.tipo === "redim" ? a.dur : a.c.duracao_min,
        col.membroId ?? a.c.profissional_id,
      );
    }
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", largar, { once: true });
    return () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", largar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrasto !== null]);

  return (
    <div
      className={`overflow-x-auto rounded-2xl border border-border bg-surface-raised ${arrasto ? "select-none" : ""}`}
    >
      <div
        className="grid min-w-full"
        style={{ gridTemplateColumns: `52px repeat(${colunas.length}, minmax(140px, 1fr))` }}
      >
        {/* Cabeçalho */}
        <div className="sticky left-0 z-10 border-b border-border bg-surface-raised" />
        {colunas.map((col) => (
          <div
            key={col.chave}
            className={`border-b border-l border-border px-2 py-2 text-center ${isoDia(col.dia) === hoje ? "bg-accent/60" : ""}`}
          >
            <div className="truncate text-xs font-medium text-foreground">{col.titulo}</div>
            {col.sub && <div className="truncate text-[11px] text-muted-foreground">{col.sub}</div>}
          </div>
        ))}

        {/* Horas */}
        <div className="sticky left-0 z-10 bg-surface-raised" style={{ height: altura }}>
          <div className="relative h-full">
            {horas.map((h) => (
              <div
                key={h}
                // A primeira hora fica encostada ao topo (centrada na linha, seria cortada).
                className={`absolute right-1.5 text-[11px] tabular text-muted-foreground ${h === de ? "translate-y-0.5" : "-translate-y-1/2"}`}
                style={{ top: y(h) }}
              >
                {hhmm(h)}
              </div>
            ))}
          </div>
        </div>

        {colunas.map((col) => {
          const dia = isoDia(col.dia);
          const comHorario = col.membroId ? temHorario(horarios, col.membroId) : false;
          const livres = col.membroId ? intervalosDoDia(horarios, col.membroId, col.dia) : [];
          const doDia = consultas.filter(
            (c) =>
              (col.membroId === null || c.profissional_id === col.membroId) &&
              isoDia(new Date(c.inicio)) === dia &&
              c.estado !== "cancelada",
          );
          const lanes = faixas(doDia);
          const inicioDia = new Date(col.dia.getFullYear(), col.dia.getMonth(), col.dia.getDate());
          const ausente = col.membroId
            ? ausenciaEm(
                ausencias,
                col.membroId,
                inicioDia,
                new Date(inicioDia.getTime() + 86400000),
              )
            : null;
          const fantasma =
            arrasto && arrasto.tipo !== "criar" && arrasto.mexeu && arrasto.col === col.chave
              ? arrasto
              : null;
          const selecao =
            arrasto && arrasto.tipo === "criar" && arrasto.col === col.chave ? arrasto : null;
          return (
            <div
              key={col.chave}
              data-col={col.chave}
              role="button"
              tabIndex={-1}
              aria-label={`${tg.marcarEm} ${col.titulo}`}
              className={`relative cursor-pointer border-l border-border ${comHorario ? "bg-[repeating-linear-gradient(135deg,var(--muted),var(--muted)_4px,transparent_4px,transparent_8px)] bg-muted/60" : ""}`}
              style={{ height: altura }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                const min = minutoEm(e.currentTarget, e.clientY);
                if (e.pointerType === "touch") {
                  // Toque: marca na hora tocada (sem arrastar, para não impedir o deslizamento da página).
                  const quando = quandoEm(col, min);
                  if (quando.getTime() >= Date.now() - 5 * 60000) onVaga(col.membroId, quando);
                  return;
                }
                setArrasto({
                  tipo: "criar",
                  col: col.chave,
                  de: min,
                  ate: min + 2 * PASSO,
                  mexeu: false,
                });
              }}
            >
              {livres.map((i) => (
                <div
                  key={i.de}
                  className="pointer-events-none absolute inset-x-0 bg-surface-raised"
                  style={{ top: y(i.de), height: y(i.ate) - y(i.de) }}
                />
              ))}
              {horas.map((h) => (
                <div
                  key={h}
                  className="pointer-events-none absolute inset-x-0 border-t border-border/70"
                  style={{ top: y(h) }}
                />
              ))}
              {col.membroId &&
                ocupacoes
                  .filter((o) => o.membro_id === col.membroId)
                  .map((o) => {
                    const ini = Math.max(new Date(o.de).getTime(), inicioDia.getTime());
                    const fim = Math.min(new Date(o.ate).getTime(), inicioDia.getTime() + 86400000);
                    if (fim <= ini) return null;
                    const a = Math.max(de, (ini - inicioDia.getTime()) / 60000);
                    const b = Math.min(ate, (fim - inicioDia.getTime()) / 60000);
                    if (b <= a) return null;
                    return (
                      <div
                        key={o.id}
                        title={t.calendarioExterno.ocupadoAgenda}
                        className="pointer-events-none absolute inset-x-0.5 overflow-hidden rounded border border-dashed border-border bg-[repeating-linear-gradient(135deg,var(--muted),var(--muted)_3px,transparent_3px,transparent_7px)]"
                        style={{ top: y(a), height: Math.max(8, y(b) - y(a)) }}
                      >
                        {y(b) - y(a) >= 18 && (
                          <span className="m-0.5 inline-block rounded bg-background/90 px-1 text-[11px] text-muted-foreground">
                            {t.calendarioExterno.ocupadoAgenda}
                          </span>
                        )}
                      </div>
                    );
                  })}
              {ausente && (
                <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,var(--muted)_6px,var(--muted)_12px)] opacity-80">
                  <div className="m-1 rounded bg-background/90 px-1.5 py-0.5 text-[11px] text-muted-foreground">
                    {tg.ausente}
                    {ausente.motivo ? ` · ${ausente.motivo}` : ""}
                  </div>
                </div>
              )}
              {dia === hoje && minutosDoDia(agora) >= de && minutosDoDia(agora) <= ate && (
                <div
                  className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-state-alert"
                  style={{ top: y(minutosDoDia(agora)) }}
                />
              )}

              {/* Seleção ao arrastar numa zona vazia */}
              {selecao && (
                <div
                  className="pointer-events-none absolute inset-x-1 z-30 rounded-md border-2 border-primary bg-primary/15 px-1.5 text-[11px] font-medium text-foreground"
                  style={{ top: y(selecao.de), height: y(selecao.ate) - y(selecao.de) }}
                >
                  {hhmm(selecao.de)}–{hhmm(selecao.ate)}
                </div>
              )}

              {/* Consultas */}
              {doDia.map((c) => {
                const ini = minutosDoDia(new Date(c.inicio));
                const h = Math.max(ALTURA * 1.4, (c.duracao_min / PASSO) * ALTURA - 2);
                const l = lanes.get(c.id) ?? { faixa: 0, total: 1 };
                const aMexer =
                  arrasto && arrasto.tipo !== "criar" && arrasto.c.id === c.id && arrasto.mexeu;
                const pode = editavel(c) && !!onMover;
                const cor = corDe?.(c.profissional_id);
                return (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      ultimoPonteiro.current = e.pointerType;
                      if (e.button !== 0) return;
                      if (!pode || e.pointerType === "touch") return;
                      setArrasto({
                        tipo: "mover",
                        c,
                        y0: e.clientY,
                        col0: col.chave,
                        col: col.chave,
                        delta: 0,
                        dur: c.duracao_min,
                        mexeu: false,
                      });
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      // Com o rato, o clique numa consulta arrastável é tratado ao largar.
                      if (!pode || ultimoPonteiro.current === "touch") onConsulta(c);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") onConsulta(c);
                    }}
                    className={`absolute z-20 overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] leading-tight shadow-sm hover:brightness-95 ${estilo(c)} ${pode ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${aMexer ? "opacity-40" : ""}`}
                    style={{
                      top: y(ini) + 1,
                      height: h,
                      left: `calc(${(l.faixa / l.total) * 100}% + 2px)`,
                      width: `calc(${100 / l.total}% - 4px)`,
                      ...(cor ? { borderLeftWidth: 4, borderLeftColor: cor } : {}),
                    }}
                  >
                    <div className="flex items-center gap-1 font-medium">
                      <span className="tabular">{hhmm(ini)}</span>
                      {c.tipo === "video" && <Video className="h-3 w-3 shrink-0" />}
                      <span className="truncate">
                        {nomeUtente(c.utente_id)}
                        {/* Blocos curtos: o motivo vai na mesma linha. */}
                        {h <= ALTURA * 2 && c.motivo && (
                          <span className="font-normal opacity-75"> · {c.motivo}</span>
                        )}
                      </span>
                    </div>
                    {h > ALTURA * 2 && (
                      <div className="truncate opacity-80">
                        {c.presenca === "chegou"
                          ? tg.naSala
                          : c.presenca === "em_consulta"
                            ? tg.emConsulta
                            : [
                                c.estado !== "agendada"
                                  ? t.ficha.estado[c.estado]
                                  : c.confirmacao === "confirmada"
                                    ? t.confirmacao.confirmada
                                    : null,
                                c.motivo,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                      </div>
                    )}
                    {pode && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (e.button !== 0 || e.pointerType === "touch") return;
                          setArrasto({
                            tipo: "redim",
                            c,
                            y0: e.clientY,
                            col0: col.chave,
                            col: col.chave,
                            delta: 0,
                            dur: c.duracao_min,
                            mexeu: false,
                          });
                        }}
                      />
                    )}
                  </div>
                );
              })}

              {/* Pré-visualização ao arrastar/redimensionar */}
              {fantasma && (
                <div
                  className="pointer-events-none absolute inset-x-1 z-30 rounded-md border-2 border-dashed border-primary bg-primary/10 px-1.5 text-[11px] font-medium text-foreground"
                  style={{
                    top:
                      y(
                        minutosDoDia(new Date(fantasma.c.inicio)) +
                          (fantasma.tipo === "mover" ? fantasma.delta : 0),
                      ) + 1,
                    height: Math.max(
                      ALTURA * 1.4,
                      ((fantasma.tipo === "redim" ? fantasma.dur : fantasma.c.duracao_min) /
                        PASSO) *
                        ALTURA -
                        2,
                    ),
                  }}
                >
                  {hhmm(
                    minutosDoDia(new Date(fantasma.c.inicio)) +
                      (fantasma.tipo === "mover" ? fantasma.delta : 0),
                  )}{" "}
                  · {fantasma.tipo === "redim" ? fantasma.dur : fantasma.c.duracao_min} min
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Legenda() {
  const tg = useT().grelha;
  const itens: [string, string][] = [
    ["border-border bg-accent", tg.legMarcada],
    ["border-state-ok bg-surface-raised", tg.legConfirmada],
    ["border-state-warn bg-state-warn-soft", tg.naSala],
    ["border-primary bg-primary", tg.emConsulta],
    ["border-state-ok/40 bg-state-ok-soft", tg.legRealizada],
    ["border-state-alert/40 bg-state-alert-soft", tg.legFalta],
    ["border-dashed border-foreground/40 bg-surface-raised", tg.legPorFechar],
  ];
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      {itens.map(([c, l]) => (
        <span key={l} className="inline-flex items-center gap-1">
          <span className={`inline-block h-2.5 w-2.5 rounded-sm border ${c}`} />
          {l}
        </span>
      ))}
    </div>
  );
}
