import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  CAMPO_COM_ERRO,
  ErroCampo,
  Field,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
  inputClass,
} from "@/components/portal/SimpleModal";
import { rotuloMembro, soData, type MembroDb } from "@/lib/dados";
import { isoDia, type AusenciaDb } from "@/lib/agenda";
import { useIdioma, useT } from "@/lib/i18n";
import { e_clinico, useSessao } from "@/lib/sessao";
import { e_rececao } from "@/lib/faturacao";
import { useErrosCampo } from "@/lib/validacao";

type Intervalo = { inicio: string; fim: string };

// Horário semanal e ausências de cada profissional. A receção gere todos; cada profissional o seu.
export function HorariosModal({
  open,
  onClose,
  membros,
  onGuardado,
}: {
  open: boolean;
  onClose: () => void;
  membros: MembroDb[];
  onGuardado: () => void;
}) {
  const t = useT();
  const th = t.horarios;
  const ec = useErrosCampo();
  const idioma = useIdioma();
  const { atual } = useSessao();
  const rececao = e_rececao(atual);
  const profissionais = membros.filter(
    (m) =>
      m.estado === "ativo" &&
      (m.funcao === "medico" || m.funcao === "profissional") &&
      (rececao || m.id === atual?.id),
  );
  const [membroId, setMembroId] = useState("");
  const [dias, setDias] = useState<Record<number, Intervalo[]>>({});
  const [ausencias, setAusencias] = useState<AusenciaDb[]>([]);
  const [nova, setNova] = useState({ de: "", ate: "", motivo: "" });
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErro(null);
    setMembroId(
      (cur) => cur || (e_clinico(atual) ? (atual?.id ?? "") : (profissionais[0]?.id ?? "")),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const carregar = useCallback(async () => {
    if (!atual || !membroId) return;
    const [h, a] = await Promise.all([
      supabase.from("horarios").select("*").eq("membro_id", membroId).order("inicio"),
      supabase
        .from("ausencias")
        .select("*")
        .eq("membro_id", membroId)
        .gte("ate", new Date().toISOString())
        .order("de"),
    ]);
    const d: Record<number, Intervalo[]> = {};
    for (const x of h.data ?? [])
      (d[x.dia_semana] ??= []).push({ inicio: x.inicio.slice(0, 5), fim: x.fim.slice(0, 5) });
    setDias(d);
    setAusencias(a.data ?? []);
  }, [atual, membroId]);

  useEffect(() => {
    if (open) void carregar();
  }, [open, carregar]);

  const mudar = (dia: number, i: number, campo: keyof Intervalo, v: string) => {
    ec.limpar(`dia-${dia}`);
    setDias((d) => ({
      ...d,
      [dia]: (d[dia] ?? []).map((x, j) => (j === i ? { ...x, [campo]: v } : x)),
    }));
  };

  async function guardar() {
    if (!atual || !membroId) return;
    const linhas = Object.entries(dias).flatMap(([dia, xs]) =>
      xs.map((x) => ({ dia_semana: Number(dia), inicio: x.inicio, fim: x.fim })),
    );
    const errados = Object.fromEntries(
      linhas
        .filter((l) => !l.inicio || !l.fim || l.fim <= l.inicio)
        .map((l) => [`dia-${l.dia_semana}`, th.intervaloInvalido]),
    );
    if (ec.mostrar(errados)) return;
    setAGuardar(true);
    setErro(null);
    const { error: e1 } = await supabase.from("horarios").delete().eq("membro_id", membroId);
    const { error: e2 } = linhas.length
      ? await supabase
          .from("horarios")
          .insert(linhas.map((l) => ({ ...l, espaco_id: atual.espaco_id, membro_id: membroId })))
      : { error: null };
    setAGuardar(false);
    if (e1 || e2) return setErro(th.erro);
    onGuardado();
    onClose();
  }

  async function adicionarAusencia() {
    if (!atual || !membroId || !nova.de) return;
    const ate = nova.ate || nova.de;
    if (ate < nova.de) return void ec.mostrar({ ate: th.ausenciaInvalida });
    const [a, m, d] = ate.split("-").map(Number);
    const { error } = await supabase.from("ausencias").insert({
      espaco_id: atual.espaco_id,
      membro_id: membroId,
      de: new Date(`${nova.de}T00:00:00`).toISOString(),
      ate: new Date(a, m - 1, d + 1).toISOString(),
      motivo: nova.motivo.trim() || null,
    });
    if (error) return setErro(th.erro);
    setNova({ de: "", ate: "", motivo: "" });
    setErro(null);
    void carregar();
    onGuardado();
  }

  async function apagarAusencia(id: string) {
    await supabase.from("ausencias").delete().eq("id", id);
    void carregar();
    onGuardado();
  }

  const rot = { medico: t.ficha.medico, administrativo: t.ficha.administrativo };

  return (
    <SimpleModal open={open} onClose={onClose} title={th.titulo} description={th.ajuda} width="lg">
      <div className="space-y-5">
        {profissionais.length > 1 && (
          <Field label={th.profissional}>
            <select
              className={inputClass}
              value={membroId}
              onChange={(e) => setMembroId(e.target.value)}
            >
              {profissionais.map((m) => (
                <option key={m.id} value={m.id}>
                  {rotuloMembro(m, rot)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {profissionais.length === 0 && (
          <p className="text-sm text-muted-foreground">{th.semProfissionais}</p>
        )}

        {membroId && (
          <>
            <div>
              <h4 className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {th.semanal}
              </h4>
              <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
                {[1, 2, 3, 4, 5, 6, 7].map((dia) => (
                  <li
                    key={dia}
                    data-erro-campo={ec.erros[`dia-${dia}`] ? "true" : undefined}
                    className={`flex flex-wrap items-center gap-2 px-3 py-2 ${ec.erros[`dia-${dia}`] ? CAMPO_COM_ERRO : ""}`}
                  >
                    <span className="w-20 text-sm text-foreground">{th.dias[dia - 1]}</span>
                    {(dias[dia] ?? []).length === 0 && (
                      <span className="text-xs text-muted-foreground">{th.fechado}</span>
                    )}
                    {(dias[dia] ?? []).map((x, i) => (
                      <span key={i} className="inline-flex items-center gap-1">
                        <input
                          type="time"
                          step={900}
                          aria-label={th.das}
                          className={`${inputClass} w-[6.5rem] py-1`}
                          value={x.inicio}
                          onChange={(e) => mudar(dia, i, "inicio", e.target.value)}
                        />
                        –
                        <input
                          type="time"
                          step={900}
                          aria-label={th.as}
                          className={`${inputClass} w-[6.5rem] py-1`}
                          value={x.fim}
                          onChange={(e) => mudar(dia, i, "fim", e.target.value)}
                        />
                        <button
                          type="button"
                          aria-label={th.remover}
                          onClick={() =>
                            setDias((d) => ({
                              ...d,
                              [dia]: (d[dia] ?? []).filter((_, j) => j !== i),
                            }))
                          }
                          className="rounded-full p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setDias((d) => {
                          const xs = d[dia] ?? [];
                          const novo =
                            xs.length === 0
                              ? { inicio: "09:00", fim: "13:00" }
                              : { inicio: "14:00", fim: "18:00" };
                          return { ...d, [dia]: [...xs, novo] };
                        })
                      }
                      className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <Plus className="h-3 w-3" />
                      {th.adicionarPeriodo}
                    </button>
                    {ec.erros[`dia-${dia}`] && (
                      <span className="basis-full">
                        <ErroCampo texto={ec.erros[`dia-${dia}`]} />
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    setDias((d) => {
                      const base = d[1] ?? [];
                      return { ...d, 2: [...base], 3: [...base], 4: [...base], 5: [...base] };
                    })
                  }
                  className="text-xs text-muted-foreground underline hover:text-foreground"
                >
                  {th.copiarSegunda}
                </button>
              </div>
            </div>

            <div>
              <h4 className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {th.ausencias}
              </h4>
              {ausencias.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {ausencias.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-center justify-between rounded-lg bg-accent/60 px-3 py-1.5 text-sm"
                    >
                      <span>
                        {soData(a.de, idioma)} –{" "}
                        {soData(new Date(new Date(a.ate).getTime() - 1).toISOString(), idioma)}
                        {a.motivo ? ` · ${a.motivo}` : ""}
                      </span>
                      <button
                        type="button"
                        aria-label={th.remover}
                        onClick={() => void apagarAusencia(a.id)}
                        className="rounded-full p-1 text-muted-foreground hover:text-foreground"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <Field label={th.de}>
                  <input
                    type="date"
                    className={`${inputClass} w-auto`}
                    min={isoDia(new Date())}
                    value={nova.de}
                    onChange={(e) => setNova({ ...nova, de: e.target.value })}
                  />
                </Field>
                <Field label={th.ate} {...ec.campo("ate")}>
                  <input
                    type="date"
                    className={`${inputClass} w-auto`}
                    min={nova.de || isoDia(new Date())}
                    value={nova.ate}
                    onChange={(e) => setNova({ ...nova, ate: e.target.value })}
                  />
                </Field>
                <div className="min-w-[10rem] flex-1">
                  <Field label={th.motivo}>
                    <input
                      className={inputClass}
                      maxLength={200}
                      placeholder={th.motivoExemplo}
                      value={nova.motivo}
                      onChange={(e) => setNova({ ...nova, motivo: e.target.value })}
                    />
                  </Field>
                </div>
                <button
                  type="button"
                  disabled={!nova.de}
                  onClick={() => void adicionarAusencia()}
                  className="mb-0.5 rounded-full border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50"
                >
                  {th.adicionarAusencia}
                </button>
              </div>
            </div>
          </>
        )}
        {erro && (
          <p role="alert" className="text-xs text-state-alert">
            {erro}
          </p>
        )}
      </div>
      <ModalActions>
        <SecondaryButton onClick={onClose}>{th.fechar}</SecondaryButton>
        {membroId && (
          <PrimaryButton disabled={aGuardar} onClick={() => void guardar()}>
            {th.guardar}
          </PrimaryButton>
        )}
      </ModalActions>
    </SimpleModal>
  );
}
