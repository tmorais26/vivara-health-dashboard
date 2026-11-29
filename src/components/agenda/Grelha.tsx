import { useEffect, useMemo, useState } from "react";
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
} from "@/lib/agenda";
import { useT } from "@/lib/i18n";

export type Coluna = { chave: string; titulo: string; sub?: string; membroId: string; dia: Date };

const PASSO = 15; // minutos por linha
const ALTURA = 15; // px por linha de 15 minutos (1 hora = 60px)

// Cor de cada consulta conforme o estado (marcada, confirmada, na sala, em consulta, realizada, falta).
function estilo(c: ConsultaDb) {
  if (c.estado === "realizada") return "border-state-ok/40 bg-state-ok-soft text-foreground";
  if (c.estado === "falta") return "border-state-alert/40 bg-state-alert-soft text-foreground";
  if (c.presenca === "em_consulta") return "border-primary bg-primary text-primary-foreground";
  if (c.presenca === "chegou") return "border-state-warn bg-state-warn-soft text-foreground";
  if (c.confirmacao === "confirmada") return "border-state-ok bg-surface-raised text-foreground";
  return "border-border bg-accent text-foreground";
}

export function Grelha({
  colunas,
  consultas,
  horarios,
  ausencias,
  nomeUtente,
  onVaga,
  onConsulta,
}: {
  colunas: Coluna[];
  consultas: ConsultaDb[];
  horarios: HorarioDb[];
  ausencias: AusenciaDb[];
  nomeUtente: (id: string) => string;
  onVaga: (membroId: string, quando: Date) => void;
  onConsulta: (c: ConsultaDb) => void;
}) {
  const t = useT();
  const tg = t.grelha;
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const i = setInterval(() => setAgora(new Date()), 60000);
    return () => clearInterval(i);
  }, []);

  // Faixa horária: abrange os horários dos profissionais mostrados e as consultas (por omissão 8h–20h).
  const { de, ate } = useMemo(() => {
    let a = 8 * 60;
    let b = 20 * 60;
    for (const col of colunas)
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

  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-surface-raised">
      <div
        className="grid min-w-full"
        style={{ gridTemplateColumns: `52px repeat(${colunas.length}, minmax(150px, 1fr))` }}
      >
        {/* Cabeçalho */}
        <div className="sticky left-0 z-10 border-b border-border bg-surface-raised" />
        {colunas.map((col) => (
          <div
            key={col.chave}
            className={`border-b border-l border-border px-2 py-2 text-center ${isoDia(col.dia) === hoje ? "bg-accent/60" : ""}`}
          >
            <div className="truncate text-xs font-medium text-foreground">{col.titulo}</div>
            {col.sub && (
              <div className="truncate text-[10.5px] text-muted-foreground">{col.sub}</div>
            )}
          </div>
        ))}

        {/* Horas */}
        <div className="sticky left-0 z-10 bg-surface-raised" style={{ height: altura }}>
          <div className="relative h-full">
            {horas.map((h) => (
              <div
                key={h}
                className="absolute right-1.5 -translate-y-1/2 text-[10px] tabular text-muted-foreground"
                style={{ top: y(h) }}
              >
                {h === de ? "" : hhmm(h)}
              </div>
            ))}
          </div>
        </div>

        {colunas.map((col) => {
          const dia = isoDia(col.dia);
          const comHorario = temHorario(horarios, col.membroId);
          const livres = intervalosDoDia(horarios, col.membroId, col.dia);
          const doDia = consultas.filter(
            (c) =>
              c.profissional_id === col.membroId &&
              isoDia(new Date(c.inicio)) === dia &&
              c.estado !== "cancelada",
          );
          const inicioDia = new Date(col.dia.getFullYear(), col.dia.getMonth(), col.dia.getDate());
          const fimDia = new Date(inicioDia.getTime() + 86400000);
          const ausente = ausenciaEm(ausencias, col.membroId, inicioDia, fimDia);
          return (
            <div
              key={col.chave}
              role="button"
              tabIndex={-1}
              aria-label={`${tg.marcarEm} ${col.titulo}`}
              className={`relative cursor-pointer border-l border-border ${comHorario ? "bg-[repeating-linear-gradient(135deg,var(--muted),var(--muted)_4px,transparent_4px,transparent_8px)] bg-muted/60" : ""}`}
              style={{ height: altura }}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const min = de + Math.floor((e.clientY - r.top) / ALTURA) * PASSO;
                const quando = new Date(
                  col.dia.getFullYear(),
                  col.dia.getMonth(),
                  col.dia.getDate(),
                  0,
                  min,
                );
                if (quando.getTime() < Date.now() - 5 * 60000) return;
                onVaga(col.membroId, quando);
              }}
            >
              {/* Horário de trabalho (fundo claro) */}
              {livres.map((i) => (
                <div
                  key={i.de}
                  className="pointer-events-none absolute inset-x-0 bg-surface-raised"
                  style={{ top: y(i.de), height: y(i.ate) - y(i.de) }}
                />
              ))}
              {/* Linhas das horas */}
              {horas.map((h) => (
                <div
                  key={h}
                  className="pointer-events-none absolute inset-x-0 border-t border-border/70"
                  style={{ top: y(h) }}
                />
              ))}
              {/* Ausência */}
              {ausente && (
                <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,var(--muted)_6px,var(--muted)_12px)] opacity-80">
                  <div className="m-1 rounded bg-background/90 px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                    {tg.ausente}
                    {ausente.motivo ? ` · ${ausente.motivo}` : ""}
                  </div>
                </div>
              )}
              {/* Agora */}
              {dia === hoje && minutosDoDia(agora) >= de && minutosDoDia(agora) <= ate && (
                <div
                  className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-state-alert"
                  style={{ top: y(minutosDoDia(agora)) }}
                />
              )}
              {/* Consultas */}
              {doDia.map((c) => {
                const ini = minutosDoDia(new Date(c.inicio));
                const h = Math.max(ALTURA * 1.4, (c.duracao_min / PASSO) * ALTURA - 2);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onConsulta(c);
                    }}
                    className={`absolute inset-x-1 z-20 overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] leading-tight shadow-sm hover:brightness-95 ${estilo(c)}`}
                    style={{ top: y(ini) + 1, height: h }}
                  >
                    <div className="flex items-center gap-1 font-medium">
                      <span className="tabular">{hhmm(ini)}</span>
                      {c.tipo === "video" && <Video className="h-3 w-3 shrink-0" />}
                      <span className="truncate">{nomeUtente(c.utente_id)}</span>
                    </div>
                    {h > ALTURA * 2 && (
                      <div className="truncate opacity-80">
                        {c.presenca === "chegou"
                          ? tg.naSala
                          : c.presenca === "em_consulta"
                            ? tg.emConsulta
                            : c.estado !== "agendada"
                              ? t.ficha.estado[c.estado]
                              : c.confirmacao === "confirmada"
                                ? t.confirmacao.confirmada
                                : (c.motivo ?? "")}
                      </div>
                    )}
                  </button>
                );
              })}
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
  ];
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
      {itens.map(([c, l]) => (
        <span key={l} className="inline-flex items-center gap-1">
          <span className={`inline-block h-2.5 w-2.5 rounded-sm border ${c}`} />
          {l}
        </span>
      ))}
    </div>
  );
}
