import { useState } from "react";
import { Check, Link2 } from "lucide-react";
import type { ConsultaDb } from "@/lib/dados";
import { useT } from "@/lib/i18n";

// Estado da confirmação de presença do utente.
export function ConfirmacaoBadge({ c }: { c: ConsultaDb }) {
  const tc = useT().confirmacao;
  if (c.estado === "cancelada" && c.confirmacao === "nao_vem")
    return (
      <span className="rounded-full bg-state-alert-soft px-1.5 text-state-alert">
        {tc.desmarcou}
      </span>
    );
  if (c.estado !== "agendada") return null;
  if (c.confirmacao === "confirmada")
    return (
      <span className="rounded-full bg-state-ok-soft px-1.5 text-state-ok">{tc.confirmada}</span>
    );
  if (c.lembrete_enviado_em)
    return (
      <span className="rounded-full bg-state-warn-soft px-1.5 text-foreground">
        {tc.porConfirmar}
      </span>
    );
  return null;
}

// Copia a ligação de confirmação (para enviar por SMS ou WhatsApp, à mão).
export function CopiarLigacaoConfirmacao({ c }: { c: ConsultaDb }) {
  const tc = useT().confirmacao;
  const [copiado, setCopiado] = useState(false);
  if (c.estado !== "agendada" || new Date(c.inicio).getTime() < Date.now()) return null;
  return (
    <button
      type="button"
      title={tc.copiarAjuda}
      onClick={async () => {
        await navigator.clipboard
          .writeText(`${window.location.origin}/confirmar/${c.confirmacao_token}`)
          .catch(() => undefined);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 2000);
      }}
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      {copiado ? <Check className="h-3 w-3" /> : <Link2 className="h-3 w-3" />}
      {copiado ? tc.copiada : tc.copiar}
    </button>
  );
}
