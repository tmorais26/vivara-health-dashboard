import type { ReactNode } from "react";

/**
 * Cabeçalho comum às páginas do portal: linha pequena por cima (contexto),
 * título, subtítulo opcional e ações. No telemóvel as ações descem para
 * debaixo do título; no computador ficam à direita, alinhadas ao título.
 */
export function CabecalhoPagina({
  contexto,
  titulo,
  sub,
  acoes,
  className = "mb-6 sm:mb-8",
}: {
  contexto?: ReactNode;
  titulo: ReactNode;
  sub?: ReactNode;
  acoes?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between ${className}`}>
      <div className="min-w-0">
        {contexto ? (
          <div className="truncate text-[11px] uppercase tracking-wider text-muted-foreground">
            {contexto}
          </div>
        ) : null}
        <h1 className={`font-serif text-3xl text-foreground sm:text-4xl ${contexto ? "mt-2" : ""}`}>
          {titulo}
        </h1>
        {sub ? <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{sub}</p> : null}
      </div>
      {acoes ? <div className="flex shrink-0 flex-wrap items-center gap-2">{acoes}</div> : null}
    </div>
  );
}
