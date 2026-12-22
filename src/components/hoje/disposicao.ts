import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

// Módulos da página «Hoje». A ordem aqui é a do catálogo.
export const MODULOS = [
  "pedidos",
  "sala",
  "hoje",
  "amanha",
  "porFechar",
  "vagas",
  "mensagens",
  "exames",
  "recibos",
  "porCobrar",
  "aniversarios",
  "faturacaoMes",
  "foraReferencia",
  "semConsulta",
  "proximos7",
  "validacoes",
  "atalhos",
  "nota",
] as const;
export type ModuloId = (typeof MODULOS)[number];

// Módulos acrescentados com a personalização: aparecem como «Novo» no catálogo.
export const MODULOS_NOVOS: ModuloId[] = [
  "faturacaoMes",
  "foraReferencia",
  "semConsulta",
  "proximos7",
  "validacoes",
  "atalhos",
  "nota",
];

// Mesmo removidos, aparecem quando há algo por tratar (se a opção estiver ligada).
export const MODULOS_URGENTES: ModuloId[] = ["pedidos", "sala"];

export const ATALHOS = [
  "novoUtente",
  "marcar",
  "documento",
  "agenda",
  "faturacao",
  "mensagens",
] as const;
export type AtalhoId = (typeof ATALHOS)[number];

export const MESES_SEM_CONSULTA = [3, 6, 12] as const;

export type Disposicao = {
  esquerda: ModuloId[];
  direita: ModuloId[];
  urgentesSempre: boolean;
  opcoes: { semConsultaMeses: number; atalhos: AtalhoId[] };
};

// A disposição de sempre: quem nunca personaliza vê o Hoje como antes.
export const PREDEFINICAO: Disposicao = {
  esquerda: ["pedidos", "sala", "hoje", "amanha", "porFechar"],
  direita: ["vagas", "mensagens", "exames", "recibos", "porCobrar", "aniversarios"],
  urgentesSempre: true,
  opcoes: { semConsultaMeses: 6, atalhos: ["novoUtente", "marcar", "documento"] },
};

const eModulo = (x: unknown): x is ModuloId =>
  typeof x === "string" && (MODULOS as readonly string[]).includes(x);
const eAtalho = (x: unknown): x is AtalhoId =>
  typeof x === "string" && (ATALHOS as readonly string[]).includes(x);

/** Lê o que está guardado, sem confiar na forma: ids desconhecidos e repetidos saem. */
export function lerDisposicao(raw: unknown): Disposicao {
  if (!raw || typeof raw !== "object" || !("esquerda" in raw)) return PREDEFINICAO;
  const r = raw as Record<string, unknown>;
  const vistos = new Set<ModuloId>();
  const lista = (v: unknown) =>
    (Array.isArray(v) ? v : []).filter((x): x is ModuloId => {
      if (!eModulo(x) || vistos.has(x)) return false;
      vistos.add(x);
      return true;
    });
  const esquerda = lista(r.esquerda);
  const direita = lista(r.direita);
  const o = (r.opcoes && typeof r.opcoes === "object" ? r.opcoes : {}) as Record<string, unknown>;
  const meses = Number(o.semConsultaMeses);
  const atalhos = Array.isArray(o.atalhos)
    ? [...new Set(o.atalhos.filter(eAtalho))]
    : PREDEFINICAO.opcoes.atalhos;
  return {
    esquerda,
    direita,
    urgentesSempre: r.urgentesSempre !== false,
    opcoes: {
      semConsultaMeses: (MESES_SEM_CONSULTA as readonly number[]).includes(meses)
        ? meses
        : PREDEFINICAO.opcoes.semConsultaMeses,
      atalhos,
    },
  };
}

export type Coluna = "esquerda" | "direita";

export function mover(d: Disposicao, id: ModuloId, passo: -1 | 1): Disposicao {
  const col: Coluna = d.esquerda.includes(id) ? "esquerda" : "direita";
  const l = [...d[col]];
  const i = l.indexOf(id);
  const j = i + passo;
  if (i < 0 || j < 0 || j >= l.length) return d;
  [l[i], l[j]] = [l[j], l[i]];
  return { ...d, [col]: l };
}

export function trocarColuna(d: Disposicao, id: ModuloId): Disposicao {
  const de: Coluna = d.esquerda.includes(id) ? "esquerda" : "direita";
  const para: Coluna = de === "esquerda" ? "direita" : "esquerda";
  return { ...d, [de]: d[de].filter((x) => x !== id), [para]: [...d[para], id] };
}

export function remover(d: Disposicao, id: ModuloId): Disposicao {
  return {
    ...d,
    esquerda: d.esquerda.filter((x) => x !== id),
    direita: d.direita.filter((x) => x !== id),
  };
}

export function adicionar(d: Disposicao, id: ModuloId, col: Coluna): Disposicao {
  const sem = remover(d, id);
  return { ...sem, [col]: [...sem[col], id] };
}

/** Disposição e nota rápida do membro, guardadas na base (uma linha por membro). */
export function useDisposicao(membroId: string | undefined) {
  const [disposicao, setDisposicao] = useState<Disposicao | null>(null);
  const [nota, setNota] = useState("");
  const [erro, setErro] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!membroId) return;
    let vivo = true;
    void supabase
      .from("disposicao_hoje")
      .select("layout, nota")
      .eq("membro_id", membroId)
      .maybeSingle()
      .then(({ data }) => {
        if (!vivo) return;
        setDisposicao(lerDisposicao(data?.layout));
        setNota(data?.nota ?? "");
      });
    return () => {
      vivo = false;
    };
  }, [membroId]);

  const guardar = useCallback(
    (d: Disposicao) => {
      setDisposicao(d);
      if (!membroId) return;
      if (temporizador.current) clearTimeout(temporizador.current);
      temporizador.current = setTimeout(() => {
        void supabase
          .from("disposicao_hoje")
          .upsert(
            {
              membro_id: membroId,
              layout: d as unknown as Json,
              atualizado_em: new Date().toISOString(),
            },
            { onConflict: "membro_id" },
          )
          .then(({ error }) => setErro(!!error));
      }, 400);
    },
    [membroId],
  );

  const guardarNota = useCallback(
    async (texto: string) => {
      if (!membroId) return false;
      const { error } = await supabase
        .from("disposicao_hoje")
        .upsert(
          { membro_id: membroId, nota: texto, atualizado_em: new Date().toISOString() },
          { onConflict: "membro_id" },
        );
      return !error;
    },
    [membroId],
  );

  return { disposicao, guardar, nota, guardarNota, erro };
}

/** Arrastar e largar: põe `id` na coluna `col`, antes de `antesDe` (ou no fim). */
export function colocar(
  d: Disposicao,
  id: ModuloId,
  col: Coluna,
  antesDe: ModuloId | null,
): Disposicao {
  if (id === antesDe) return d;
  const sem = remover(d, id);
  const l = [...sem[col]];
  const i = antesDe ? l.indexOf(antesDe) : -1;
  if (i < 0) l.push(id);
  else l.splice(i, 0, id);
  return { ...sem, [col]: l };
}
