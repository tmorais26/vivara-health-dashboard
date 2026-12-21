import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  CalendarClock,
  Check,
  DoorOpen,
  Receipt,
  ShieldPlus,
  Stethoscope,
  UserX,
  Video,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  CAMPO_COM_ERRO,
  ErroCampo,
  inputClass,
  SimpleModal,
} from "@/components/portal/SimpleModal";
import { RegistarPagamento } from "@/components/faturacao/RegistarPagamento";
import { RegimeConsultaModal } from "@/components/seguros/RegimeConsultaModal";
import { MarcarConsultaModal } from "@/components/portal/MarcarConsultaModal";
import { ConfirmacaoBadge, CopiarLigacaoConfirmacao } from "@/components/agenda/Confirmacao";
import type { ConsultaDb } from "@/lib/dados";
import { hhmm, isoDia, minutosDoDia } from "@/lib/agenda";
import { euros, gestaoCompleta, podeFaturar } from "@/lib/faturacao";
import { useIdioma, useT } from "@/lib/i18n";
import { e_clinico, useSessao } from "@/lib/sessao";
import { garantirVideoConsulta } from "@/lib/video.functions";
import { avisarCancelamento } from "@/lib/cancelamento.functions";

const botao =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50";
const principal =
  "inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50";

const momento = "text-xs font-medium text-muted-foreground";
// Painel de uma consulta na agenda: o que cada perfil pode fazer (receção, profissional, faturação).
export function ConsultaAcoes({
  consulta,
  utenteNome,
  profissionalNome,
  onClose,
  onMudou,
}: {
  consulta: ConsultaDb | null;
  utenteNome: string;
  profissionalNome: string;
  onClose: () => void;
  onMudou: () => void;
}) {
  const t = useT();
  const ta = t.acoesConsulta;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const clinico = e_clinico(atual);
  const faturacao = gestaoCompleta(atual);
  // Cobrar: também o médico individual (dono do consultório), para registar o pagamento e passar
  // o recibo verde. Seguros e acordos continuam só nas clínicas.
  const cobra = podeFaturar(atual);
  const [c, setC] = useState<ConsultaDb | null>(consulta);
  const [pago, setPago] = useState(0);
  const [reagendar, setReagendar] = useState(false);
  const [data, setData] = useState("");
  const [hora, setHora] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);
  const [cobrar, setCobrar] = useState(false);
  // Erro da nova data/hora ao reagendar: fica junto desses campos.
  const [erroHora, setErroHora] = useState<string | null>(null);
  const [proxima, setProxima] = useState(false);
  const [regimeAberto, setRegimeAberto] = useState(false);
  const [entidadeNome, setEntidadeNome] = useState<string | null>(null);
  // Cancelar: confirmação dentro da janela, com a opção de avisar o utente por email.
  const [aCancelar, setACancelar] = useState(false);
  const [emailUtente, setEmailUtente] = useState<string | null>(null);
  const [avisar, setAvisar] = useState(true);
  const [avisoCancel, setAvisoCancel] = useState<string | null>(null);

  useEffect(() => {
    setC(consulta);
    setReagendar(false);
    setErro(null);
    setACancelar(false);
    setAvisoCancel(null);
    setAvisar(true);
    setEmailUtente(null);
    if (!consulta) return;
    void supabase
      .from("utentes")
      .select("email")
      .eq("id", consulta.utente_id)
      .maybeSingle()
      .then(({ data: u }) => setEmailUtente(u?.email ?? null));
    const d = new Date(consulta.inicio);
    setData(isoDia(d));
    setHora(hhmm(minutosDoDia(d)));
    if (podeFaturar(atual))
      void supabase
        .from("pagamentos")
        .select("valor")
        .eq("consulta_id", consulta.id)
        .eq("estado", "valido")
        .then(({ data: ps }) => setPago((ps ?? []).reduce((s, p) => s + Number(p.valor), 0)));
  }, [consulta, atual]);

  const entidadeId = c?.entidade_id ?? null;
  useEffect(() => {
    if (!entidadeId) return setEntidadeNome(null);
    void supabase
      .from("entidades")
      .select("nome")
      .eq("id", entidadeId)
      .maybeSingle()
      .then(({ data }) => setEntidadeNome(data?.nome ?? null));
  }, [entidadeId]);

  if (!c) return null;

  async function atualizar(campos: Partial<Omit<ConsultaDb, "valor_utente">>) {
    if (!c) return;
    setAGuardar(true);
    setErro(null);
    const { data: nova, error } = await supabase
      .from("consultas")
      .update(campos)
      .eq("id", c.id)
      .select("*")
      .single();
    setAGuardar(false);
    if (error || !nova) {
      if (/sobreposi/i.test(error?.message ?? "") && reagendar)
        return setErroHora(t.marcar.sobreposicao);
      return setErro(/sobreposi/i.test(error?.message ?? "") ? t.marcar.sobreposicao : ta.erro);
    }
    setC(nova);
    setReagendar(false);
    // Videoconsulta: a sala automática acompanha a nova hora.
    if (nova.tipo === "video" && "inicio" in campos)
      void garantirVideoConsulta({ data: { consultaId: nova.id } }).catch(() => null);
    onMudou();
  }

  async function cancelar() {
    const id = c!.id;
    await atualizar({ estado: "cancelada" });
    setACancelar(false);
    if (avisar && emailUtente) {
      const r = await avisarCancelamento({ data: { consultaId: id } }).catch(() => null);
      setAvisoCancel(
        r?.estado === "enviado"
          ? ta.emailEnviado
          : r?.estado === "nao_configurado"
            ? ta.emailNaoConfigurado
            : ta.emailFalhou,
      );
    }
  }

  async function guardarNovaHora() {
    const inicio = new Date(`${data}T${hora}:00`);
    if (Number.isNaN(inicio.getTime()) || inicio.getTime() < Date.now())
      return setErroHora(t.validacao.dataFutura);
    setErroHora(null);
    await atualizar({ inicio: inicio.toISOString() });
  }

  const quando = new Date(c.inicio);
  const futura = quando.getTime() + c.duracao_min * 60000 > Date.now();
  // Antes da hora, uma consulta ainda não pode ter corrido: «Realizada», «Faltou» e «Cobrar»
  // aparecem a partir da hora marcada (ou logo que o utente chegue). «Chegou» só no próprio dia.
  const agoraMs = Date.now();
  const comecou = quando.getTime() <= agoraMs || !!c.presenca;
  const hojeDia = new Date(agoraMs).toDateString() === quando.toDateString();
  const falta = c.valor_utente === null ? null : Number(c.valor_utente) - pago;

  return (
    <>
      <SimpleModal
        open={!cobrar && !proxima && !regimeAberto}
        onClose={onClose}
        title={utenteNome}
        description={`${quando.toLocaleString(idioma === "pt" ? "pt-PT" : "en-GB", {
          weekday: "long",
          day: "numeric",
          month: "long",
          hour: "2-digit",
          minute: "2-digit",
        })} · ${t.ficha.duracao(c.duracao_min)} · ${profissionalNome}`}
        width="sm"
      >
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="rounded-full bg-accent px-2 py-0.5 text-foreground">
            {c.tipo === "video" ? t.ficha.video : t.ficha.presencial}
          </span>
          <span className="rounded-full bg-accent px-2 py-0.5 text-foreground">
            {c.presenca === "chegou"
              ? t.grelha.naSala
              : c.presenca === "em_consulta"
                ? t.grelha.emConsulta
                : t.ficha.estado[c.estado]}
          </span>
          <ConfirmacaoBadge c={c} />
          {c.regime !== "particular" && entidadeNome && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-foreground">
              {c.regime === "acordo"
                ? t.seguros.resumoAcordo(entidadeNome, euros(Number(c.copagamento ?? 0)))
                : t.seguros.resumoReembolso(entidadeNome)}
            </span>
          )}
          {c.valor !== null && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-foreground">
              {euros(Number(c.valor))}
              {cobra && pago > 0 ? ` · ${ta.pago(euros(pago))}` : ""}
            </span>
          )}
        </div>
        {c.motivo && <p className="mt-3 text-sm text-foreground">{c.motivo}</p>}

        {/* Antes da consulta: chegada, reagendar, cancelar */}
        {c.estado === "agendada" && (
          <section className="mt-4">
            <h3 className={momento}>{ta.momentoAntes}</h3>
            {aCancelar ? (
              <div className="mt-2 rounded-xl border border-border bg-background p-3">
                <p className="text-sm text-foreground">{ta.cancelarPergunta}</p>
                {emailUtente ? (
                  <label className="mt-2 flex items-start gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={avisar}
                      onChange={(e) => setAvisar(e.target.checked)}
                      className="mt-1 accent-foreground"
                    />
                    <span>
                      {ta.avisarEmail}
                      <span className="block text-xs text-muted-foreground">
                        {ta.avisarEmailAjuda(emailUtente)}
                      </span>
                    </span>
                  </label>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">{ta.semEmailCancelar}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={aGuardar}
                    className="inline-flex items-center gap-1.5 rounded-full bg-state-alert px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                    onClick={() => void cancelar()}
                  >
                    <X className="h-3.5 w-3.5" />
                    {ta.confirmarCancelar}
                  </button>
                  <button type="button" className={botao} onClick={() => setACancelar(false)}>
                    {ta.voltar}
                  </button>
                </div>
              </div>
            ) : reagendar ? (
              <div className="mt-2">
                <div
                  data-erro-campo={erroHora ? "true" : undefined}
                  onChangeCapture={() => setErroHora(null)}
                  className={`flex w-full flex-wrap items-end gap-2 ${erroHora ? CAMPO_COM_ERRO : ""}`}
                >
                  <input
                    type="date"
                    aria-invalid={!!erroHora}
                    className={`${inputClass} w-auto`}
                    value={data}
                    min={isoDia(new Date())}
                    onChange={(e) => setData(e.target.value)}
                  />
                  <input
                    type="time"
                    aria-invalid={!!erroHora}
                    step={300}
                    className={`${inputClass} w-auto`}
                    value={hora}
                    onChange={(e) => setHora(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={aGuardar}
                    className={principal}
                    onClick={() => void guardarNovaHora()}
                  >
                    {ta.guardar}
                  </button>
                  <button type="button" className={botao} onClick={() => setReagendar(false)}>
                    {ta.voltar}
                  </button>
                  {erroHora && (
                    <span className="basis-full">
                      <ErroCampo texto={erroHora} />
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {!c.presenca && hojeDia && (
                  <button
                    type="button"
                    disabled={aGuardar}
                    className={principal}
                    onClick={() => void atualizar({ presenca: "chegou" })}
                  >
                    <DoorOpen className="h-3.5 w-3.5" />
                    {ta.chegou}
                  </button>
                )}
                {c.presenca === "chegou" && (
                  <button
                    type="button"
                    disabled={aGuardar}
                    className={principal}
                    onClick={() => void atualizar({ presenca: "em_consulta" })}
                  >
                    <Stethoscope className="h-3.5 w-3.5" />
                    {ta.chamar}
                  </button>
                )}
                {c.presenca && (
                  <button
                    type="button"
                    disabled={aGuardar}
                    className={botao}
                    onClick={() => void atualizar({ presenca: null })}
                  >
                    {ta.desfazerChegada}
                  </button>
                )}
                {futura && !c.presenca && (
                  <>
                    <button type="button" className={botao} onClick={() => setReagendar(true)}>
                      <CalendarClock className="h-3.5 w-3.5" />
                      {ta.reagendar}
                    </button>
                    <button type="button" className={botao} onClick={() => setACancelar(true)}>
                      <X className="h-3.5 w-3.5" />
                      {ta.cancelar}
                    </button>
                    <CopiarLigacaoConfirmacao c={c} />
                  </>
                )}
              </div>
            )}
          </section>
        )}

        {/* A consulta: entrar, abrir o diário, registar como correu */}
        {c.estado !== "cancelada" && (
          <section className="mt-4 border-t border-border pt-4">
            <h3 className={momento}>{ta.momentoConsulta}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {clinico && c.tipo === "video" && c.video_link && c.estado === "agendada" && (
                <a
                  href={c.video_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-state-ok px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                >
                  <Video className="h-3.5 w-3.5" />
                  {t.video.entrar}
                </a>
              )}
              {clinico && (
                <Link to="/consulta/$eventoId" params={{ eventoId: c.id }} className={botao}>
                  {ta.abrirConsulta}
                </Link>
              )}
              {c.estado === "agendada" ? (
                comecou && (
                  <>
                    <button
                      type="button"
                      disabled={aGuardar}
                      className={botao}
                      onClick={() => void atualizar({ estado: "realizada" })}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {ta.realizada}
                    </button>
                    {!c.presenca && (
                      <button
                        type="button"
                        disabled={aGuardar}
                        className={botao}
                        onClick={() => void atualizar({ estado: "falta" })}
                      >
                        <UserX className="h-3.5 w-3.5" />
                        {ta.falta}
                      </button>
                    )}
                  </>
                )
              ) : (
                <button
                  type="button"
                  disabled={aGuardar}
                  className={botao}
                  onClick={() => void atualizar({ estado: "agendada" })}
                >
                  {ta.reabrir}
                </button>
              )}
            </div>
          </section>
        )}

        {/* Depois: cobrar, seguro, próxima consulta */}
        <section className="mt-4 border-t border-border pt-4">
          <h3 className={momento}>{ta.momentoDepois}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {cobra &&
              c.estado !== "cancelada" &&
              (comecou || c.estado === "realizada") &&
              (falta === null || falta > 0) && (
                <button
                  type="button"
                  className={c.estado === "realizada" ? principal : botao}
                  onClick={() => setCobrar(true)}
                >
                  <Receipt className="h-3.5 w-3.5" />
                  {falta ? `${ta.cobrar} ${euros(falta)}` : ta.cobrar}
                </button>
              )}
            {faturacao && c.estado !== "cancelada" && (
              <button type="button" className={botao} onClick={() => setRegimeAberto(true)}>
                <ShieldPlus className="h-3.5 w-3.5" />
                {t.seguros.definir}
              </button>
            )}
            {cobra && falta !== null && falta <= 0 && (
              <span className="rounded-full bg-state-ok-soft px-3 py-1.5 text-xs text-state-ok">
                {ta.pagoTudo}
              </span>
            )}
            {c.estado !== "cancelada" && (
              <button type="button" className={botao} onClick={() => setProxima(true)}>
                <CalendarClock className="h-3.5 w-3.5" />
                {ta.proxima}
              </button>
            )}
            <Link
              to="/utentes/$utenteId"
              params={{ utenteId: c.utente_id }}
              className="px-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              {ta.ficha}
            </Link>
          </div>
        </section>
        {avisoCancel && (
          <p role="status" className="mt-3 rounded-xl bg-accent px-3 py-2 text-xs text-foreground">
            {avisoCancel}
          </p>
        )}
        {erro && (
          <p role="alert" className="mt-3 text-xs text-state-alert">
            {erro}
          </p>
        )}
      </SimpleModal>
      <MarcarConsultaModal
        open={proxima}
        utenteFixo={{ id: c.utente_id, nome: utenteNome }}
        inicial={{ profissionalId: c.profissional_id }}
        onClose={() => setProxima(false)}
        onMarcada={() => {
          setProxima(false);
          onMudou();
          onClose();
        }}
      />
      <RegimeConsultaModal
        consulta={regimeAberto ? c : null}
        onClose={() => setRegimeAberto(false)}
        onGuardado={(nova) => {
          setC(nova);
          setRegimeAberto(false);
          onMudou();
        }}
      />
      <RegistarPagamento
        consulta={cobrar ? c : null}
        jaPago={pago}
        onClose={() => setCobrar(false)}
        onGuardado={() => {
          setCobrar(false);
          onMudou();
          onClose();
        }}
      />
    </>
  );
}
