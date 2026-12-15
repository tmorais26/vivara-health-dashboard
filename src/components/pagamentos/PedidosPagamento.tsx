import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Link2, Mail, Smartphone, Landmark } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  Field,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
  inputClass,
} from "@/components/portal/SimpleModal";
import { enviarPedidoPagamento, iniciarPagamentoOnline } from "@/lib/pagamentos.functions";
import { lerNumero } from "@/lib/marcadores";
import { euros } from "@/lib/faturacao";
import { soData, type UtenteDb } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";
import { envioRotulo } from "@/components/pagamentos/PagamentosEmAberto";
import { useErrosCampo } from "@/lib/validacao";

type Pedido = Tables<"pedidos_pagamento">;

const estadoDe = (p: Pedido) =>
  p.estado === "pendente" && new Date(p.expira_em) < new Date() ? "expirado" : p.estado;

// Pedidos de pagamento online de um utente (na conta corrente). Só aparece com a Easypay ligada.
export function PedidosPagamento({
  utente,
  sugerido,
  onPago,
}: {
  utente: UtenteDb;
  sugerido: number | null;
  onPago: () => void;
}) {
  const tp = useT().pagOnline;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const [ativo, setAtivo] = useState(false);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<Pedido | null>(null);
  const anteriores = useRef<Pedido[]>([]);

  const carregar = useCallback(async () => {
    const { data } = await supabase
      .from("pedidos_pagamento")
      .select("*")
      .eq("utente_id", utente.id)
      .neq("estado", "cancelado")
      .order("criado_em", { ascending: false })
      .limit(20);
    const agora = data ?? [];
    const ficouPago = anteriores.current.some(
      (a) => a.estado === "pendente" && agora.find((x) => x.id === a.id)?.estado === "pago",
    );
    anteriores.current = agora;
    setPedidos(agora);
    if (ficouPago) onPago();
  }, [utente.id, onPago]);

  useEffect(() => {
    if (!atual) return;
    void supabase
      .from("pagamentos_config")
      .select("ativo")
      .eq("espaco_id", atual.espaco_id)
      .maybeSingle()
      .then(({ data }) => setAtivo(!!data?.ativo));
    void carregar();
  }, [atual, carregar]);

  // Enquanto houver pedidos por pagar, atualiza de 15 em 15 segundos.
  const pendentes = pedidos.some((p) => estadoDe(p) === "pendente");
  useEffect(() => {
    if (!pendentes) return;
    const id = setInterval(() => void carregar(), 15000);
    return () => clearInterval(id);
  }, [pendentes, carregar]);

  if (!ativo && pedidos.length === 0) return null;

  async function cancelar(p: Pedido) {
    if (!window.confirm(tp.confirmarAnular)) return;
    await supabase.rpc("cancelar_pedido_pagamento", { p_pedido: p.id });
    void carregar();
  }

  return (
    <section className="rounded-2xl border border-border bg-surface-raised px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-foreground">{tp.pedidos}</h3>
          <p className="text-[11px] text-muted-foreground">{tp.nota}</p>
        </div>
        {ativo && (
          <button
            type="button"
            onClick={() => setNovo(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent"
          >
            <Link2 className="h-3.5 w-3.5" />
            {tp.pedir}
          </button>
        )}
      </div>
      {pedidos.length > 0 && (
        <ul className="mt-3 divide-y divide-border">
          {pedidos.map((p) => {
            const e = estadoDe(p);
            return (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <div className="min-w-0">
                  <span className="text-foreground">{p.descricao}</span>{" "}
                  <span className="tabular text-foreground">· {euros(Number(p.valor))}</span>
                  <div className="text-[11px] text-muted-foreground">
                    {soData(p.criado_em, idioma)}
                    {p.origem === "auto" ? ` · ${tp.automatico}` : ""}
                    {e === "pendente" ? ` · ${envioRotulo(p, tp)}` : ""}
                    {p.metodo ? ` · ${tp[p.metodo as "mbw" | "mb" | "cc"]}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] ${e === "pago" ? "bg-state-ok/10 text-state-ok" : e === "pendente" ? "bg-accent text-foreground" : "text-muted-foreground"}`}
                  >
                    {tp.estados[e]}
                  </span>
                  {e === "pendente" && (
                    <>
                      <button
                        type="button"
                        onClick={() => setAberto(p)}
                        className="rounded-full border border-border px-2.5 py-1 text-[11px] hover:bg-accent"
                      >
                        {tp.enviarUtente}
                      </button>
                      <button
                        type="button"
                        onClick={() => void cancelar(p)}
                        className="rounded-full px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent"
                      >
                        {tp.anular}
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <NovoPedido
        open={novo}
        utente={utente}
        sugerido={sugerido}
        onClose={() => setNovo(false)}
        onCriado={async (id) => {
          setNovo(false);
          const { data } = await supabase
            .from("pedidos_pagamento")
            .select("*")
            .eq("id", id)
            .maybeSingle();
          void carregar();
          if (data) setAberto(data);
        }}
      />
      {aberto && <EnviarPedido pedido={aberto} utente={utente} onClose={() => setAberto(null)} />}
    </section>
  );
}

function NovoPedido({
  open,
  utente,
  sugerido,
  onClose,
  onCriado,
}: {
  open: boolean;
  utente: UtenteDb;
  sugerido: number | null;
  onClose: () => void;
  onCriado: (id: string) => void;
}) {
  const ec = useErrosCampo();
  const tv = useT().validacao;
  const tp = useT().pagOnline;
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);
  useEffect(() => {
    if (!open) return;
    setValor(sugerido ? String(sugerido).replace(".", ",") : "");
    setDescricao(tp.descricaoPadrao);
    setErro(null);
    ec.limpar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sugerido, tp.descricaoPadrao]);

  async function criar() {
    const v = lerNumero(valor);
    if (
      ec.mostrar({
        descricao: descricao.trim() ? undefined : tv.obrigatorio,
        valor: v == null || !(v > 0) || v > 10000 ? tp.erroValor : undefined,
      }) ||
      v == null
    )
      return;
    setAGuardar(true);
    const { data, error } = await supabase.rpc("criar_pedido_pagamento", {
      p_utente: utente.id,
      p_consulta: null,
      p_valor: v,
      p_descricao: descricao.trim(),
    });
    setAGuardar(false);
    const id = (data as { id?: string } | null)?.id;
    if (error || !id) return setErro(tp.erroCriar);
    onCriado(id);
  }

  return (
    <SimpleModal open={open} onClose={onClose} title={tp.novo}>
      <div className="space-y-3">
        <Field label={tp.descricao} {...ec.campo("descricao")}>
          <input
            className={inputClass}
            maxLength={120}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </Field>
        <Field label={tp.valor} {...ec.campo("valor")}>
          <input
            className={inputClass}
            inputMode="decimal"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
        </Field>
        {erro && <p className="text-sm text-state-alert">{erro}</p>}
      </div>
      <ModalActions>
        <SecondaryButton onClick={onClose}>{tp.cancelar}</SecondaryButton>
        <PrimaryButton disabled={aGuardar} onClick={() => void criar()}>
          {tp.criar}
        </PrimaryButton>
      </ModalActions>
    </SimpleModal>
  );
}

// Depois de criar: copiar a ligação, enviar por email, MB WAY no momento ou referência Multibanco.
function EnviarPedido({
  pedido,
  utente,
  onClose,
}: {
  pedido: Pedido;
  utente: UtenteDb;
  onClose: () => void;
}) {
  const tp = useT().pagOnline;
  const ligacao = `${typeof window !== "undefined" ? window.location.origin : ""}/pagar/${pedido.token}`;
  const [copiado, setCopiado] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [telefone, setTelefone] = useState(
    (utente.telefone ?? "").replace(/\D/g, "").replace(/^351/, ""),
  );
  const [mb, setMb] = useState<{ entidade: string | null; referencia: string | null } | null>(
    pedido.mb_referencia
      ? { entidade: pedido.mb_entidade, referencia: pedido.mb_referencia }
      : null,
  );
  const [aEnviar, setAEnviar] = useState(false);

  async function email() {
    setAEnviar(true);
    const r = await enviarPedidoPagamento({ data: { pedidoId: pedido.id } }).catch(() => ({
      estado: "erro" as const,
    }));
    setAEnviar(false);
    setMsg(
      r.estado === "ok"
        ? { ok: true, texto: tp.enviado }
        : {
            ok: false,
            texto:
              r.estado === "sem_email"
                ? tp.semEmail
                : r.estado === "nao_configurado"
                  ? tp.emailNaoConfig
                  : tp.erroEnvio,
          },
    );
  }

  async function iniciar(metodo: "mbw" | "mb") {
    setAEnviar(true);
    setMsg(null);
    const r = await iniciarPagamentoOnline({
      data: { token: pedido.token, metodo, telefone: metodo === "mbw" ? telefone : null },
    }).catch(() => ({ estado: "erro" as const }));
    setAEnviar(false);
    if (r.estado !== "ok")
      return setMsg({ ok: false, texto: tp.erroInicio[r.estado] ?? tp.erroInicio.erro });
    if (metodo === "mbw") setMsg({ ok: true, texto: tp.mbwEnviado });
    else setMb({ entidade: r.entidade, referencia: r.referencia });
  }

  const botao =
    "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50";
  return (
    <SimpleModal
      open
      onClose={onClose}
      title={`${pedido.descricao} · ${euros(Number(pedido.valor))}`}
    >
      <p className="text-sm text-muted-foreground">{tp.criado}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={botao}
          onClick={() => {
            void navigator.clipboard?.writeText(ligacao).catch(() => undefined);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2000);
          }}
        >
          {copiado ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copiado ? tp.copiado : tp.copiarLigacao}
        </button>
        <button type="button" className={botao} disabled={aEnviar} onClick={() => void email()}>
          <Mail className="h-3.5 w-3.5" />
          {tp.enviarEmail}
        </button>
        <button
          type="button"
          className={botao}
          disabled={aEnviar}
          onClick={() => void iniciar("mb")}
        >
          <Landmark className="h-3.5 w-3.5" />
          {tp.gerarReferencia}
        </button>
      </div>
      <div className="mt-4 flex items-end gap-2">
        <label className="block flex-1 text-[11px] uppercase tracking-wider text-muted-foreground">
          {tp.mbwAgora} · {tp.telefone}
          <input
            className={`${inputClass} mt-1`}
            inputMode="tel"
            value={telefone}
            onChange={(e) => setTelefone(e.target.value)}
          />
        </label>
        <button
          type="button"
          className={botao}
          disabled={aEnviar}
          onClick={() => void iniciar("mbw")}
        >
          <Smartphone className="h-3.5 w-3.5" />
          {tp.enviarMbw}
        </button>
      </div>
      {mb?.referencia && (
        <dl className="tabular mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl border border-border bg-background px-4 py-3 text-sm">
          <dt className="text-muted-foreground">{tp.entidade}</dt>
          <dd>{mb.entidade}</dd>
          <dt className="text-muted-foreground">{tp.referencia}</dt>
          <dd>{mb.referencia.replace(/(\d{3})(?=\d)/g, "$1 ")}</dd>
          <dt className="text-muted-foreground">{tp.valor}</dt>
          <dd>{euros(Number(pedido.valor))}</dd>
        </dl>
      )}
      {msg && (
        <p className={`mt-3 text-sm ${msg.ok ? "text-state-ok" : "text-state-alert"}`}>
          {msg.texto}
        </p>
      )}
      <ModalActions>
        <SecondaryButton onClick={onClose}>{tp.fechar}</SecondaryButton>
      </ModalActions>
    </SimpleModal>
  );
}
