import { useEffect, useMemo, useState } from "react";
import { CalendarSearch, TriangleAlert, Video } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Field,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
  inputClass,
} from "@/components/portal/SimpleModal";
import { useErrosCampo } from "@/lib/validacao";
import { useT } from "@/lib/i18n";
import { e_clinico, useSessao } from "@/lib/sessao";
import { membrosDoEspaco, rotuloMembro, type MembroDb, type UtenteDb } from "@/lib/dados";
import { euros } from "@/lib/faturacao";
import type { Tables } from "@/integrations/supabase/types";
import {
  ausenciaEm,
  ocupacaoEm,
  dentroDoHorario,
  hhmm,
  isoDia,
  minutosDoDia,
  proximaVaga,
  type AusenciaDb,
  type OcupacaoDb,
  type HorarioDb,
} from "@/lib/agenda";
import { useVideoAutomatico } from "@/lib/video";
import { garantirVideoConsulta } from "@/lib/video.functions";

const DURACOES = [15, 20, 30, 45, 60, 75, 90, 105, 120, 150, 180];
const LINK_VALIDO = /^https:\/\/\S{4,500}$/;

function amanhaIso() {
  const d = new Date(Date.now() + 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export function MarcarConsultaModal({
  open,
  onClose,
  onMarcada,
  utenteFixo,
  inicial,
}: {
  open: boolean;
  onClose: () => void;
  onMarcada: () => void;
  utenteFixo?: Pick<UtenteDb, "id" | "nome">;
  /** Vaga escolhida na grelha da agenda. */
  inicial?: { data?: string; hora?: string; profissionalId?: string; duracao?: number };
}) {
  const t = useT();
  const tm = t.marcar;
  const tce = t.calendarioExterno;
  const tv = t.validacao;
  const ec = useErrosCampo();
  // Sala de videoconsulta criada automaticamente (sem ligações escritas à mão).
  const videoAuto = useVideoAutomatico();
  const { atual } = useSessao();
  const [profissionais, setProfissionais] = useState<MembroDb[]>([]);
  const [utentes, setUtentes] = useState<Pick<UtenteDb, "id" | "nome">[]>([]);
  const [utenteId, setUtenteId] = useState(utenteFixo?.id ?? "");
  const [profissionalId, setProfissionalId] = useState("");
  const [data, setData] = useState(amanhaIso());
  const [hora, setHora] = useState("09:00");
  const [duracao, setDuracao] = useState(30);
  const [tipo, setTipo] = useState<"presencial" | "video">("presencial");
  const [motivo, setMotivo] = useState("");
  const [servicos, setServicos] = useState<Tables<"servicos">[]>([]);
  const [servicoId, setServicoId] = useState("");
  const [videoLink, setVideoLink] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);
  const [horarios, setHorarios] = useState<HorarioDb[]>([]);
  const [ausencias, setAusencias] = useState<AusenciaDb[]>([]);
  const [ocupacoesExt, setOcupacoesExt] = useState<OcupacaoDb[]>([]);
  const [ocupadas, setOcupadas] = useState<
    Pick<Tables<"consultas">, "id" | "inicio" | "duracao_min" | "estado" | "profissional_id">[]
  >([]);
  const [semVaga, setSemVaga] = useState(false);

  // Vaga escolhida na grelha.
  useEffect(() => {
    if (!open) return;
    if (inicial?.data) setData(inicial.data);
    if (inicial?.hora) setHora(inicial.hora);
    if (inicial?.profissionalId) setProfissionalId(inicial.profissionalId);
    if (inicial?.duracao) setDuracao(inicial.duracao);
    setErro(null);
    setSemVaga(false);
    ec.limpar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, inicial?.data, inicial?.hora, inicial?.profissionalId, inicial?.duracao]);

  // Horários, ausências e consultas dos próximos 30 dias (para avisos e "próxima vaga").
  useEffect(() => {
    if (!open || !atual) return;
    const agora = new Date();
    const ate = new Date(agora.getTime() + 31 * 86400000);
    void Promise.all([
      supabase.from("horarios").select("*").eq("espaco_id", atual.espaco_id),
      supabase
        .from("ausencias")
        .select("*")
        .eq("espaco_id", atual.espaco_id)
        .gte("ate", agora.toISOString()),
      supabase
        .from("consultas")
        .select("id, inicio, duracao_min, estado, profissional_id")
        .eq("espaco_id", atual.espaco_id)
        .in("estado", ["agendada", "realizada"])
        .gte("inicio", new Date(agora.getTime() - 86400000).toISOString())
        .lt("inicio", ate.toISOString()),
      supabase
        .from("ocupacoes_externas")
        .select("id, membro_id, de, ate")
        .eq("espaco_id", atual.espaco_id)
        .gte("ate", agora.toISOString())
        .lt("de", ate.toISOString())
        .limit(2000),
    ]).then(([h, a, c, o]) => {
      setHorarios(h.data ?? []);
      setAusencias(a.data ?? []);
      setOcupadas(c.data ?? []);
      setOcupacoesExt(o.data ?? []);
    });
  }, [open, atual]);

  const aviso = useMemo(() => {
    if (!profissionalId || !data || !hora) return null;
    const ini = new Date(`${data}T${hora}:00`);
    if (Number.isNaN(ini.getTime())) return null;
    const fim = new Date(ini.getTime() + duracao * 60000);
    const aus = ausenciaEm(ausencias, profissionalId, ini, fim);
    if (aus) return tm.ausente(aus.motivo ?? "");
    if (!dentroDoHorario(horarios, profissionalId, ini, duracao)) return tm.foraHorario;
    if (ocupacaoEm(ocupacoesExt, profissionalId, ini, fim)) return tce.avisoOcupado;
    return null;
  }, [profissionalId, data, hora, duracao, horarios, ausencias, ocupacoesExt, tm, tce]);

  function irParaProximaVaga() {
    const v = proximaVaga({
      horarios,
      ausencias,
      ocupacoes: ocupacoesExt,
      consultas: ocupadas,
      membroId: profissionalId,
      duracao,
      desde: new Date(Date.now() + 15 * 60000),
    });
    setSemVaga(!v);
    if (!v) return;
    setData(isoDia(v));
    setHora(hhmm(minutosDoDia(v)));
  }

  useEffect(() => {
    if (!open || !atual) return;
    void supabase
      .from("servicos")
      .select("*")
      .eq("espaco_id", atual.espaco_id)
      .eq("ativo", true)
      .order("nome")
      .then(({ data: ss }) => setServicos(ss ?? []));
    void membrosDoEspaco(atual.espaco_id).then((ms) => {
      const ps = ms.filter(
        (m) => m.estado === "ativo" && (m.funcao === "medico" || m.funcao === "profissional"),
      );
      setProfissionais(ps);
      setProfissionalId((cur) => cur || (e_clinico(atual) ? atual.id : (ps[0]?.id ?? "")));
    });
    if (!utenteFixo) {
      void supabase
        .from("utentes")
        .select("id, nome")
        .eq("espaco_id", atual.espaco_id)
        .order("nome")
        .then(({ data: us }) => setUtentes(us ?? []));
    }
  }, [open, atual, utenteFixo]);

  // O link da sala do profissional escolhido entra por omissão nas videoconsultas.
  useEffect(() => {
    if (tipo !== "video") return;
    const prof = profissionais.find((m) => m.id === profissionalId);
    setVideoLink(prof?.video_link_padrao ?? "");
  }, [tipo, profissionalId, profissionais]);

  // Abre já na próxima vaga livre (quando não veio uma hora escolhida na grelha), em vez
  // de amanhã às 09:00, que muitas vezes está fora do horário.
  const [vagaAuto, setVagaAuto] = useState(false);
  useEffect(() => {
    if (open) setVagaAuto(false);
  }, [open]);
  useEffect(() => {
    if (!open || vagaAuto || inicial?.data || inicial?.hora) return;
    if (!profissionalId || horarios.length === 0) return;
    setVagaAuto(true);
    irParaProximaVaga();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, vagaAuto, profissionalId, horarios, ocupadas, inicial?.data, inicial?.hora]);

  // Serviço habitual: o da última consulta deste utente; se só houver um serviço, esse.
  useEffect(() => {
    if (!open || servicoId || servicos.length === 0) return;
    if (servicos.length === 1) return escolherServico(servicos[0].id);
    if (!utenteFixo) return;
    void supabase
      .from("consultas")
      .select("servico_id")
      .eq("utente_id", utenteFixo.id)
      .not("servico_id", "is", null)
      .order("inicio", { ascending: false })
      .limit(1)
      .then(({ data: cs }) => {
        const id = cs?.[0]?.servico_id;
        if (id && servicos.some((x) => x.id === id)) escolherServico(id);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, servicos, utenteFixo?.id]);

  function escolherServico(id: string) {
    setServicoId(id);
    const s = servicos.find((x) => x.id === id);
    if (s) setDuracao(s.duracao_min);
  }

  async function marcar(e: React.FormEvent) {
    e.preventDefault();
    if (!atual) return;
    setErro(null);
    const uid = utenteFixo?.id ?? utenteId;
    const inicio = new Date(`${data}T${hora}:00`);
    if (
      ec.mostrar({
        utente: uid ? undefined : tv.escolherUtente,
        profissional: profissionalId ? undefined : tv.escolherProfissional,
        video:
          tipo === "video" && !videoAuto && videoLink.trim() && !LINK_VALIDO.test(videoLink.trim())
            ? t.video.linkInvalido
            : undefined,
        hora:
          Number.isNaN(inicio.getTime()) || inicio.getTime() < Date.now()
            ? tv.dataFutura
            : undefined,
      })
    )
      return;
    const fim = new Date(inicio.getTime() + duracao * 60000);

    setAGuardar(true);
    const { data: sobrepostas } = await supabase
      .from("consultas")
      .select("id, inicio, duracao_min")
      .eq("profissional_id", profissionalId)
      .eq("estado", "agendada")
      .gte("inicio", new Date(inicio.getTime() - 8 * 3600000).toISOString())
      .lt("inicio", fim.toISOString());
    const conflito = (sobrepostas ?? []).some(
      (c) => new Date(c.inicio).getTime() + c.duracao_min * 60000 > inicio.getTime(),
    );
    if (conflito) {
      setAGuardar(false);
      return ec.mostrar({ hora: tm.sobreposicao });
    }
    const { data: nova, error } = await supabase
      .from("consultas")
      .insert({
        espaco_id: atual.espaco_id,
        utente_id: uid,
        profissional_id: profissionalId,
        inicio: inicio.toISOString(),
        duracao_min: duracao,
        tipo,
        motivo: motivo.trim() || null,
        criado_por: atual.id,
        servico_id: servicoId || null,
        valor: servicos.find((x) => x.id === servicoId)?.preco ?? null,
        video_link: tipo === "video" && !videoAuto ? videoLink.trim() || null : null,
      })
      .select("id")
      .single();
    if (!error && nova && tipo === "video" && videoAuto)
      await garantirVideoConsulta({ data: { consultaId: nova.id } }).catch(() => null);
    setAGuardar(false);
    if (error)
      return setErro(/sobreposi/i.test(error.message) ? tm.sobreposicao : t.conta.erroGenerico);
    setMotivo("");
    setServicoId("");
    onMarcada();
  }

  return (
    <SimpleModal
      open={open}
      onClose={onClose}
      title={utenteFixo ? `${tm.titulo} · ${utenteFixo.nome}` : tm.titulo}
      width="md"
    >
      <form onSubmit={marcar} noValidate className="space-y-4">
        {!utenteFixo && (
          <Field label={tm.utente} {...ec.campo("utente")}>
            <select
              className={inputClass}
              value={utenteId}
              onChange={(e) => setUtenteId(e.target.value)}
            >
              <option value="">{tm.escolherUtente}</option>
              {utentes.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={tm.profissional} {...ec.campo("profissional")}>
          {profissionais.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tm.semProfissionais}</p>
          ) : (
            <select
              className={inputClass}
              value={profissionalId}
              onChange={(e) => setProfissionalId(e.target.value)}
            >
              {profissionais.map((m) => (
                <option key={m.id} value={m.id}>
                  {rotuloMembro(m, {
                    medico: t.ficha.medico,
                    administrativo: t.ficha.administrativo,
                  })}
                </option>
              ))}
            </select>
          )}
        </Field>
        {servicos.length > 0 && (
          <Field label={tm.servico}>
            <select
              className={inputClass}
              value={servicoId}
              onChange={(e) => escolherServico(e.target.value)}
            >
              <option value="">{tm.semServico}</option>
              {servicos.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome} · {euros(Number(s.preco))} · {s.duracao_min} min
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label={tm.data}>
            <input
              type="date"
              className={inputClass}
              value={data}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setData(e.target.value)}
            />
          </Field>
          <Field label={tm.hora} {...ec.campo("hora")}>
            <input
              type="time"
              step={300}
              className={inputClass}
              value={hora}
              onChange={(e) => setHora(e.target.value)}
            />
          </Field>
          <Field label={tm.duracao}>
            <select
              className={inputClass}
              value={duracao}
              onChange={(e) => setDuracao(Number(e.target.value))}
            >
              {[...new Set([...DURACOES, duracao])]
                .sort((a, b) => a - b)
                .map((d) => (
                  <option key={d} value={d}>
                    {t.ficha.duracao(d)}
                  </option>
                ))}
            </select>
          </Field>
          <Field label={tm.tipo}>
            <select
              className={inputClass}
              value={tipo}
              onChange={(e) => setTipo(e.target.value as "presencial" | "video")}
            >
              <option value="presencial">{t.ficha.presencial}</option>
              <option value="video">{t.ficha.video}</option>
            </select>
          </Field>
        </div>
        {tipo === "video" && videoAuto && (
          <p className="flex items-start gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs text-foreground">
            <Video className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t.video.automatica}
          </p>
        )}
        {tipo === "video" && videoAuto === false && (
          <Field
            label={t.video.linkConsulta}
            hint={videoLink ? undefined : t.video.semLink}
            {...ec.campo("video")}
          >
            <input
              className={inputClass}
              type="url"
              value={videoLink}
              onChange={(e) => setVideoLink(e.target.value)}
              placeholder="https://meet.google.com/…"
            />
          </Field>
        )}
        {aviso && (
          <p className="flex items-start gap-1.5 rounded-xl bg-state-warn-soft px-3 py-2 text-xs text-foreground">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {aviso}
          </p>
        )}
        {profissionalId && horarios.some((h) => h.membro_id === profissionalId) && (
          <button
            type="button"
            onClick={irParaProximaVaga}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline hover:text-foreground"
          >
            <CalendarSearch className="h-3.5 w-3.5" />
            {semVaga ? tm.semVaga : tm.proximaVaga}
          </button>
        )}
        <Field label={tm.motivo}>
          <input
            className={inputClass}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={300}
          />
        </Field>
        {erro && (
          <p role="alert" className="text-xs text-state-alert">
            {erro}
          </p>
        )}
        <ModalActions>
          <SecondaryButton onClick={onClose}>{tm.cancelar}</SecondaryButton>
          <PrimaryButton type="submit">{aGuardar ? t.conta.aProcessar : tm.marcar}</PrimaryButton>
        </ModalActions>
      </form>
    </SimpleModal>
  );
}
