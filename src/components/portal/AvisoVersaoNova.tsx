import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useT } from "@/lib/i18n";

// Depois de uma publicação, uma página aberta há mais tempo pode pedir ficheiros da versão
// anterior que já não existem (o PDF, a leitura de análises, outras páginas). O Vite avisa com
// «vite:preloadError»; mostramos um aviso para recarregar, sem recarregar sozinho (não se perde
// o que a pessoa estava a escrever).
export function AvisoVersaoNova() {
  const t = useT().comum;
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    const mostrar = () => setVisivel(true);
    window.addEventListener("vite:preloadError", mostrar);
    return () => window.removeEventListener("vite:preloadError", mostrar);
  }, []);

  if (!visivel) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-0 bottom-4 z-[100] mx-auto flex w-[calc(100%-2rem)] max-w-xl items-center gap-3 rounded-2xl border border-border bg-surface-raised px-4 py-3 text-sm text-foreground shadow-lg"
    >
      <span className="flex-1">{t.versaoNova}</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        {t.recarregar}
      </button>
    </div>
  );
}
