import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function Cartao({
  icone: Icone,
  titulo,
  acao,
  children,
}: {
  icone: LucideIcon;
  titulo: string;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface-raised p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Icone className="h-4 w-4 text-muted-foreground" />
          {titulo}
        </h2>
        {acao}
      </div>
      {children}
    </section>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted-foreground">{children}</p>;
}
