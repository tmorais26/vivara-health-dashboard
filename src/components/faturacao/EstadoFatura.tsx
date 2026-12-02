import { useState } from "react";
import { FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { abrirDocumentoFaturacao, processarFaturacao } from "@/lib/faturacao-programa.functions";
import { useT } from "@/lib/i18n";

type Doc = Tables<"documentos_faturacao">;

function abrirPdf(r: { url?: string; base64?: string }) {
  if (r.url) {
    window.open(r.url, "_blank", "noopener");
    return;
  }
  if (!r.base64) return;
  const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Estado da fatura (e da nota de crédito) de um pagamento no programa de faturação da clínica.
export function EstadoFatura({
  espacoId,
  pagamentoId,
  fr,
  nc,
  podeEmitir,
  onAlterado,
}: {
  espacoId: string;
  pagamentoId: string;
  fr: Doc | undefined;
  nc: Doc | undefined;
  podeEmitir: boolean;
  onAlterado: () => void;
}) {
  const tf = useT().progFat;
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  async function emitir() {
    setOcupado(true);
    setAviso(null);
    const { error } = await supabase.rpc("pedir_fatura_pagamento", { p_pagamento: pagamentoId });
    if (!error) await processarFaturacao({ data: { espacoId } }).catch(() => null);
    setOcupado(false);
    onAlterado();
  }

  async function tentarJa() {
    setOcupado(true);
    await processarFaturacao({ data: { espacoId } }).catch(() => null);
    setOcupado(false);
    onAlterado();
  }

  async function pdf(d: Doc) {
    setOcupado(true);
    setAviso(null);
    const r = await abrirDocumentoFaturacao({ data: { documentoId: d.id } }).catch(() => null);
    setOcupado(false);
    if (r?.estado === "ok") abrirPdf(r as { url?: string; base64?: string });
    else setAviso(tf.pdfIndisponivel);
  }

  const botao =
    "rounded-full border border-border px-2 py-0.5 text-[11px] hover:bg-accent disabled:opacity-50";
  const linha = (d: Doc, tipo: "FR" | "NC") => {
    if (d.estado === "cancelado") return null;
    if (d.estado === "emitido")
      return (
        <span className="inline-flex items-center gap-1.5">
          <FileText className="h-3 w-3" />
          {tipo === "FR" ? tf.emitida(d.numero ?? "") : tf.ncEmitida(d.numero ?? "")}
          <button type="button" className={botao} disabled={ocupado} onClick={() => void pdf(d)}>
            {tf.pdf}
          </button>
        </span>
      );
    if (d.estado === "erro")
      return (
        <span className="inline-flex flex-wrap items-center gap-1.5 text-state-alert">
          <span title={d.erro ?? undefined}>{tf.erroEmissao}</span>
          <button type="button" className={botao} disabled={ocupado} onClick={() => void emitir()}>
            {tf.tentarDeNovo}
          </button>
        </span>
      );
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {tipo === "FR" ? tf.aEmitir : tf.ncAEmitir}
        {d.erro && (
          <>
            <span className="text-state-alert">{tf.ultimoErro(d.erro)}</span>
            <button
              type="button"
              className={botao}
              disabled={ocupado}
              onClick={() => void tentarJa()}
            >
              {tf.tentarJa}
            </button>
          </>
        )}
      </span>
    );
  };

  const partes = [fr && linha(fr, "FR"), nc && linha(nc, "NC")].filter(Boolean);
  if (!partes.length && !podeEmitir) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
      {partes.map((p, i) => (
        <span key={i}>{p}</span>
      ))}
      {!fr && podeEmitir && (
        <button type="button" className={botao} disabled={ocupado} onClick={() => void emitir()}>
          {tf.emitirFatura}
        </button>
      )}
      {aviso && <span className="text-state-alert">{aviso}</span>}
    </div>
  );
}
