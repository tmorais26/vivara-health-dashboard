import { useEffect, useState } from "react";
import { estadoVideoAutomatico } from "@/lib/video.functions";

// Se a criação automática das salas está ligada (pergunta-se uma vez por visita).
let cache: boolean | null = null;
let pedido: Promise<boolean> | null = null;

export function useVideoAutomatico(): boolean | null {
  const [v, setV] = useState<boolean | null>(cache);
  useEffect(() => {
    if (cache !== null) return;
    pedido ??= estadoVideoAutomatico()
      .then((r) => (cache = r.automatico))
      .catch(() => (cache = false));
    void pedido.then(setV);
  }, []);
  return v;
}
