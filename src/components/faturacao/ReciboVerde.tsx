// Depois de registar um pagamento, no médico individual a recibos verdes: dados prontos a copiar
// para a página «Emitir fatura-recibo» do Portal das Finanças e o número do recibo, que fica no
// pagamento. A Vivara não emite o recibo: o Portal das Finanças não deixa outros programas fazê-lo.
import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ErroCampo, inputClass } from "@/components/portal/SimpleModal";
import { nifValido } from "@/components/ficha/EditarUtenteModal";
import { useIdioma, useT } from "@/lib/i18n";

export const URL_PORTAL_RECIBOS =
  "https://irs.portaldasfinancas.gov.pt/recibos/portal/emitir/emitirfaturaV2";

export type DadosRecibo = {
  pagamentoId: string;
  utenteId: string;
  valor: number;
  data: string;
  consultaInicio: string;
  servicoId: string | null;
};

export function ReciboVerde({ dados, onFeito }: { dados: DadosRecibo; onFeito: () => void }) {
  const t = useT().reciboVerde;
  const idioma = useIdioma();
  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const [utente, setUtente] = useState<{ nome: string; nif: string | null } | null>(null);
  const [servico, setServico] = useState<{ nome: string; iva_taxa: number } | null>(null);
  const [nif, setNif] = useState("");
  const [numero, setNumero] = useState("");
  const [copiado, setCopiado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [erroNif, setErroNif] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  useEffect(() => {
    void supabase
      .from("utentes")
      .select("nome, nif")
      .eq("id", dados.utenteId)
      .maybeSingle()
      .then(({ data }) => setUtente(data ?? null));
    if (dados.servicoId)
      void supabase
        .from("servicos")
        .select("nome, iva_taxa")
        .eq("id", dados.servicoId)
        .maybeSingle()
        .then(({ data }) => setServico(data ? { ...data, iva_taxa: Number(data.iva_taxa) } : null));
  }, [dados.utenteId, dados.servicoId]);

  const dataConsulta = new Date(dados.consultaInicio).toLocaleDateString(local);
  const descricao = `${servico?.nome ?? t.consulta} — ${dataConsulta}`;
  const valor = dados.valor.toLocaleString("pt-PT", { minimumFractionDigits: 2 });
  const isento = !servico || servico.iva_taxa === 0;

  function copiar(chave: string, texto: string) {
    void navigator.clipboard?.writeText(texto).then(() => {
      setCopiado(chave);
      setTimeout(() => setCopiado((c) => (c === chave ? null : c)), 1500);
    });
  }

  async function guardarNif() {
    const limpo = nif.replace(/\D/g, "");
    if (!nifValido(limpo)) return setErroNif(t.nifInvalido);
    setErroNif(null);
    const { error } = await supabase
      .from("utentes")
      .update({ nif: limpo })
      .eq("id", dados.utenteId);
    if (error) return setErro(t.erro);
    setErro(null);
    setUtente((u) => (u ? { ...u, nif: limpo } : u));
  }

  async function guardarRef(ref: string) {
    setAGuardar(true);
    const { error } = await supabase
      .from("pagamentos")
      .update({ fatura_ref: ref.slice(0, 60) })
      .eq("id", dados.pagamentoId);
    setAGuardar(false);
    if (error) return setErro(t.erro);
    onFeito();
  }
  async function guardarNumero() {
    if (!numero.trim()) return onFeito();
    await guardarRef(numero.trim());
  }
  // O recibo não é passado aqui (por exemplo, é emitido por uma empresa ou pela clínica):
  // o pagamento deixa de aparecer em «Recibos por passar».
  async function naoAplicavel() {
    if (!window.confirm(t.naoAplicavelConfirmar)) return;
    await guardarRef(t.naoAplicavelRef);
  }

  const linhas: { chave: string; rotulo: string; valor: string }[] = [
    { chave: "nome", rotulo: t.nome, valor: utente?.nome ?? "…" },
    ...(utente?.nif ? [{ chave: "nif", rotulo: t.nif, valor: utente.nif }] : []),
    { chave: "valor", rotulo: t.valor, valor },
    { chave: "data", rotulo: t.dataPrestacao, valor: dataConsulta },
    { chave: "descricao", rotulo: t.descricao, valor: descricao },
    ...(isento ? [{ chave: "iva", rotulo: t.iva, valor: t.ivaIsento }] : []),
  ];

  return (
    <div>
      <p className="text-sm text-foreground">{t.registado}</p>
      <p className="mt-1 text-xs text-muted-foreground">{t.explica}</p>

      <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
        {linhas.map((l) => (
          <li key={l.chave} className="flex items-center justify-between gap-3 px-3 py-2">
            <div className="min-w-0">
              <div className="text-[11px] text-muted-foreground">{l.rotulo}</div>
              <div className="truncate text-sm text-foreground">{l.valor}</div>
            </div>
            <button
              type="button"
              onClick={() => copiar(l.chave, l.valor)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] text-foreground hover:bg-accent"
            >
              {copiado === l.chave ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiado === l.chave ? t.copiado : t.copiar}
            </button>
          </li>
        ))}
        {utente && !utente.nif && (
          <li className="px-3 py-2">
            <div className="text-[11px] text-muted-foreground">{t.nif}</div>
            <p className="text-xs text-foreground">{t.semNif}</p>
            <div className="mt-2 flex gap-2">
              <input
                className={`${inputClass} max-w-[10rem] ${erroNif ? "border-state-alert" : ""}`}
                inputMode="numeric"
                placeholder={t.nifPlaceholder}
                value={nif}
                aria-invalid={!!erroNif}
                onChange={(e) => {
                  setNif(e.target.value);
                  setErroNif(null);
                }}
              />
              <button
                type="button"
                onClick={() => void guardarNif()}
                className="rounded-full border border-border px-3 py-1.5 text-xs text-foreground hover:bg-accent"
              >
                {t.guardarNif}
              </button>
            </div>
            <ErroCampo texto={erroNif ?? undefined} />
          </li>
        )}
      </ul>

      <a
        href={URL_PORTAL_RECIBOS}
        target="_blank"
        rel="noreferrer"
        className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
      >
        <ExternalLink className="h-4 w-4" />
        {t.abrirPortal}
      </a>
      <p className="mt-1 text-[11px] text-muted-foreground">{t.portalAjuda}</p>

      <label className="mt-4 block text-xs text-foreground">
        {t.numero}
        <input
          className={`${inputClass} mt-1`}
          value={numero}
          onChange={(e) => setNumero(e.target.value)}
          placeholder="FR ATSIRE01FR/12"
          maxLength={60}
        />
      </label>
      {erro && (
        <p role="alert" className="mt-2 text-xs text-state-alert">
          {erro}
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={aGuardar}
          onClick={() => void naoAplicavel()}
          className="mr-auto rounded-full px-3 py-2 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          {t.naoAplicavel}
        </button>
        <button
          type="button"
          onClick={onFeito}
          className="rounded-full border border-border px-4 py-2 text-xs text-foreground hover:bg-accent"
        >
          {t.depois}
        </button>
        <button
          type="button"
          disabled={!numero.trim() || aGuardar}
          onClick={() => void guardarNumero()}
          className="rounded-full bg-foreground px-4 py-2 text-xs font-medium text-background disabled:opacity-40"
        >
          {t.guardarNumero}
        </button>
      </div>
      <p className="mt-2 text-right text-[11px] text-muted-foreground">{t.depoisAjuda}</p>
    </div>
  );
}
