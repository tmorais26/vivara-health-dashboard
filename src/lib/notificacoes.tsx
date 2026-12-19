import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "@/integrations/supabase/client";
import { useSessaoOpcional } from "@/lib/sessao";
import type { NotificacaoDb } from "@/lib/dados";

// Avisos que pedem uma ação do profissional. Os outros (consulta marcada, agenda do dia,
// pagamento recebido…) são informativos: ficam na lista mas não contam no número do menu,
// para o número continuar a significar «há coisas para tratar».
export const TIPOS_ACAO = new Set([
  "mensagem",
  "exame_atrasado",
  "consulta_por_fechar",
  "medicacao_fim",
  "exportacao_pedido",
  "marcacao_online",
  "consulta_desmarcada",
  "utente_chegou",
  "exame",
  "analise",
]);
export const pedeAcao = (n: Pick<NotificacaoDb, "tipo">) => TIPOS_ACAO.has(n.tipo);

type Valor = {
  lista: NotificacaoDb[] | null;
  naoLidas: number;
  /** Não lidas que pedem ação (o número do menu). */
  porTratar: number;
  marcarLida: (id: string) => Promise<void>;
  marcarTodas: () => Promise<void>;
  /** Marca várias como lidas (true) ou não lidas (false), sem as abrir. */
  marcarVarias: (ids: string[], lida: boolean) => Promise<void>;
  apagarVarias: (ids: string[]) => Promise<void>;
  recarregar: () => Promise<void>;
};

const Ctx = createContext<Valor | null>(null);

export function NotificacoesProvider({ children }: { children: ReactNode }) {
  const valor = useFonte();
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useNotificacoesDb(): Valor {
  return (
    useContext(Ctx) ?? {
      lista: null,
      naoLidas: 0,
      porTratar: 0,
      marcarLida: async () => {},
      marcarTodas: async () => {},
      marcarVarias: async () => {},
      apagarVarias: async () => {},
      recarregar: async () => {},
    }
  );
}

// Notificações do utilizador (geradas pela base de dados), com atualização em tempo real.
function useFonte(): Valor {
  const sessao = useSessaoOpcional();
  const userId = sessao?.user.id;
  const [lista, setLista] = useState<NotificacaoDb[] | null>(null);

  const carregar = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase
      .from("notificacoes")
      .select("*")
      .eq("user_id", userId)
      .order("criada_em", { ascending: false })
      .limit(100);
    setLista(data ?? []);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void carregar();
    const canal = supabase
      .channel(`notificacoes-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notificacoes", filter: `user_id=eq.${userId}` },
        () => void carregar(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(canal);
    };
  }, [userId, carregar]);

  const marcarLida = useCallback(async (id: string) => {
    setLista((xs) => xs?.map((n) => (n.id === id ? { ...n, lida: true } : n)) ?? xs);
    await supabase.from("notificacoes").update({ lida: true }).eq("id", id);
  }, []);

  const marcarTodas = useCallback(async () => {
    if (!userId) return;
    setLista((xs) => xs?.map((n) => ({ ...n, lida: true })) ?? xs);
    await supabase
      .from("notificacoes")
      .update({ lida: true })
      .eq("user_id", userId)
      .eq("lida", false);
  }, [userId]);

  const marcarVarias = useCallback(async (ids: string[], lida: boolean) => {
    if (!ids.length) return;
    const conjunto = new Set(ids);
    setLista((xs) => xs?.map((n) => (conjunto.has(n.id) ? { ...n, lida } : n)) ?? xs);
    await supabase.from("notificacoes").update({ lida }).in("id", ids);
  }, []);

  const apagarVarias = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    const conjunto = new Set(ids);
    setLista((xs) => xs?.filter((n) => !conjunto.has(n.id)) ?? xs);
    await supabase.from("notificacoes").delete().in("id", ids);
  }, []);

  return useMemo(
    () => ({
      lista,
      naoLidas: (lista ?? []).filter((n) => !n.lida).length,
      porTratar: (lista ?? []).filter((n) => !n.lida && pedeAcao(n)).length,
      marcarLida,
      marcarTodas,
      marcarVarias,
      apagarVarias,
      recarregar: carregar,
    }),
    [lista, marcarLida, marcarTodas, marcarVarias, apagarVarias, carregar],
  );
}
