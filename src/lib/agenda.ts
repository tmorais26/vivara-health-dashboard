import type { Tables } from "@/integrations/supabase/types";

export type HorarioDb = Tables<"horarios">;
export type AusenciaDb = Tables<"ausencias">;
/** Hora ocupada no calendário pessoal (Google, Outlook, Apple): só início e fim. */
export type OcupacaoDb = Pick<Tables<"ocupacoes_externas">, "id" | "membro_id" | "de" | "ate">;
type Consulta = Pick<
  Tables<"consultas">,
  "id" | "inicio" | "duracao_min" | "estado" | "profissional_id"
>;

// 1 = segunda … 7 = domingo (como na base de dados).
export const diaSemana = (d: Date) => ((d.getDay() + 6) % 7) + 1;

const minutos = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
};
export const minutosDoDia = (d: Date) => d.getHours() * 60 + d.getMinutes();
export const hhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export const isoDia = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const maisDias = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const segundaDaSemana = (d: Date) => maisDias(inicioDoDia(d), -(diaSemana(d) - 1));

/** Intervalos de trabalho (em minutos do dia) de um profissional num dia. */
export function intervalosDoDia(horarios: HorarioDb[], membroId: string, dia: Date) {
  const ds = diaSemana(dia);
  return horarios
    .filter((h) => h.membro_id === membroId && h.dia_semana === ds)
    .map((h) => ({ de: minutos(h.inicio), ate: minutos(h.fim) }))
    .sort((a, b) => a.de - b.de);
}

/** Tem horário definido (em qualquer dia)? Sem horário, não se avisa de nada. */
export const temHorario = (horarios: HorarioDb[], membroId: string) =>
  horarios.some((h) => h.membro_id === membroId);

export function ocupacaoEm(ocupacoes: OcupacaoDb[], membroId: string, inicio: Date, fim: Date) {
  return (
    ocupacoes.find(
      (o) =>
        o.membro_id === membroId &&
        new Date(o.de).getTime() < fim.getTime() &&
        new Date(o.ate).getTime() > inicio.getTime(),
    ) ?? null
  );
}

export function ausenciaEm(ausencias: AusenciaDb[], membroId: string, inicio: Date, fim: Date) {
  return (
    ausencias.find(
      (a) =>
        a.membro_id === membroId &&
        new Date(a.de).getTime() < fim.getTime() &&
        new Date(a.ate).getTime() > inicio.getTime(),
    ) ?? null
  );
}

export function dentroDoHorario(
  horarios: HorarioDb[],
  membroId: string,
  inicio: Date,
  duracao: number,
) {
  if (!temHorario(horarios, membroId)) return true;
  const de = minutosDoDia(inicio);
  return intervalosDoDia(horarios, membroId, inicio).some(
    (i) => de >= i.de && de + duracao <= i.ate,
  );
}

const sobrepoe = (
  consultas: Consulta[],
  membroId: string,
  inicio: Date,
  duracao: number,
  ignorar?: string,
) =>
  consultas.some((c) => {
    if (c.profissional_id !== membroId || c.id === ignorar) return false;
    if (c.estado !== "agendada" && c.estado !== "realizada") return false;
    const a = new Date(c.inicio).getTime();
    const b = a + c.duracao_min * 60000;
    return a < inicio.getTime() + duracao * 60000 && b > inicio.getTime();
  });

/** Primeira vaga livre a partir de `desde` (em passos de 15 min), dentro do horário, até 30 dias. */
export function proximaVaga(opts: {
  horarios: HorarioDb[];
  ausencias: AusenciaDb[];
  /** Horas ocupadas no calendário pessoal. */
  ocupacoes?: OcupacaoDb[];
  consultas: Consulta[];
  membroId: string;
  duracao: number;
  desde: Date;
}): Date | null {
  const { horarios, ausencias, consultas, membroId, duracao, desde } = opts;
  const ocupacoes = opts.ocupacoes ?? [];
  if (!temHorario(horarios, membroId)) return null;
  const passo = 15;
  for (let n = 0; n < 30; n++) {
    const dia = maisDias(inicioDoDia(desde), n);
    for (const i of intervalosDoDia(horarios, membroId, dia)) {
      for (let m = i.de; m + duracao <= i.ate; m += passo) {
        const t = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, m);
        if (t.getTime() < desde.getTime()) continue;
        const fim = new Date(t.getTime() + duracao * 60000);
        if (ausenciaEm(ausencias, membroId, t, fim)) continue;
        if (ocupacaoEm(ocupacoes, membroId, t, fim)) continue;
        if (sobrepoe(consultas, membroId, t, duracao)) continue;
        return t;
      }
    }
  }
  return null;
}

export const haSobreposicao = sobrepoe;
