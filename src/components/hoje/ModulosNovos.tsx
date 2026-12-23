import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  FlaskConical,
  Sparkles,
  StickyNote,
  TrendingUp,
  UserRoundSearch,
  Zap,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Cartao, Vazio } from "@/components/hoje/Cartao";
import { MESES_SEM_CONSULTA, type AtalhoId } from "@/components/hoje/disposicao";
import { chaveMeta } from "@/lib/objetivo";
import { MarcarConsultaModal } from "@/components/portal/MarcarConsultaModal";
import { NovoUtenteModal } from "@/components/portal/NovoUtenteModal";
import { SimpleModal } from "@/components/portal/SimpleModal";
import { intervalosDoDia, isoDia, maisDias, inicioDoDia, temHorario } from "@/lib/agenda";
import { soData } from "@/lib/dados";
import { euros, podeFaturar } from "@/lib/faturacao";
import { useIdioma, useT } from "@/lib/i18n";
import { usePrefsMedico } from "@/lib/medico-prefs";
import { e_clinico, useSessao } from "@/lib/sessao";

const nomesDe = async (ids: string[]) => {
  if (ids.length === 0) return new Map<string, string>();
  const { data } = await supabase.from("utentes").select("id, nome").in("id", ids.slice(0, 500));
  return new Map((data ?? []).map((u) => [u.id, u.nome]));
};

/* ---------- Faturação do mês ---------- */

export function ModuloFaturacaoMes() {
  const tm = useT().modulosHoje;
  const tf = tm.faturacao;
  const { atual } = useSessao();
  const espaco = atual?.espaco_id;
  const [r, setR] = useState<{ este: number; ant: number; dia: number; meta: number } | null>(null);
  useEffect(() => {
    if (!espaco) return;
    const agora = new Date();
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const inicioAnt = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
    const dia = agora.getDate();
    void supabase
      .from("pagamentos")
      .select("valor, recebido_em")
      .eq("espaco_id", espaco)
      .eq("estado", "valido")
      .gte("recebido_em", isoDia(inicioAnt))
      .limit(10000)
      .then(({ data }) => {
        const im = isoDia(inicioMes);
        let este = 0;
        let ant = 0;
        for (const p of data ?? []) {
          if (p.recebido_em >= im) este += Number(p.valor);
          else if (Number(p.recebido_em.slice(8, 10)) <= dia) ant += Number(p.valor);
        }
        let meta = 0;
        try {
          meta = Number(window.localStorage.getItem(chaveMeta(espaco))) || 0;
        } catch {
          // sem armazenamento local
        }
        setR({ este, ant, dia, meta });
      });
  }, [espaco]);

  const variacao = r && r.ant > 0 ? Math.round(((r.este - r.ant) / r.ant) * 100) : null;
  const pct = r && r.meta > 0 ? Math.round((r.este / r.meta) * 100) : null;
  return (
    <Cartao icone={TrendingUp} titulo={tm.nomes.faturacaoMes}>
      {r === null ? (
        <div className="h-12 animate-pulse rounded-lg bg-accent/50" />
      ) : (
        <>
          <div className="text-[11px] text-muted-foreground">{tf.recebido}</div>
          <div className="flex items-baseline gap-2">
            <span className="tabular text-2xl font-medium text-foreground">{euros(r.este)}</span>
            {variacao !== null && (
              <span
                className={`text-xs font-medium ${variacao >= 0 ? "text-state-ok" : "text-state-warn"}`}
              >
                {tf.variacao(variacao)}
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            {tf.mesAnterior(euros(r.ant), r.dia)}
          </div>
          {pct !== null ? (
            <div className="mt-3">
              <div className="h-2 overflow-hidden rounded-full bg-accent">
                <div
                  className="h-full rounded-full bg-foreground"
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                {tf.objetivo(euros(r.meta), pct)}
              </div>
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-muted-foreground">{tf.semObjetivo}</p>
          )}
          <Link
            to="/faturacao"
            className="mt-3 inline-block text-xs text-muted-foreground underline hover:text-foreground"
          >
            {tf.abrir}
          </Link>
        </>
      )}
    </Cartao>
  );
}

/* ---------- Análises recentes fora da referência ---------- */

type Fora = { utente_id: string; nome: string; marcadores: string[] };

export function ModuloForaReferencia() {
  const tm = useT().modulosHoje;
  const { atual } = useSessao();
  const espaco = atual?.espaco_id;
  const [lista, setLista] = useState<Fora[] | null>(null);
  useEffect(() => {
    if (!espaco) return;
    const desde = new Date(Date.now() - 7 * 86400000).toISOString();
    void (async () => {
      const { data } = await supabase
        .from("resultados")
        .select("utente_id, marcador, valor, ref_min, ref_max, analises!inner(criado_em, estado)")
        .eq("espaco_id", espaco)
        .gte("analises.criado_em", desde)
        .neq("analises.estado", "erro")
        .limit(3000);
      const por = new Map<string, Set<string>>();
      for (const x of data ?? []) {
        if (x.valor === null) continue;
        const v = Number(x.valor);
        const fora =
          (x.ref_min !== null && v < Number(x.ref_min)) ||
          (x.ref_max !== null && v > Number(x.ref_max));
        if (!fora) continue;
        const s = por.get(x.utente_id) ?? new Set<string>();
        s.add(x.marcador);
        por.set(x.utente_id, s);
      }
      const nomes = await nomesDe([...por.keys()]);
      setLista(
        [...por.entries()]
          .map(([utente_id, s]) => ({
            utente_id,
            nome: nomes.get(utente_id) ?? "—",
            marcadores: [...s],
          }))
          .sort((a, b) => b.marcadores.length - a.marcadores.length),
      );
    })();
  }, [espaco]);

  return (
    <Cartao icone={FlaskConical} titulo={tm.nomes.foraReferencia}>
      {lista === null ? (
        <div className="h-10 animate-pulse rounded-lg bg-accent/50" />
      ) : lista.length === 0 ? (
        <Vazio>{tm.foraRef.nada}</Vazio>
      ) : (
        <ul className="space-y-1.5">
          {lista.slice(0, 8).map((u) => (
            <li key={u.utente_id} className="text-sm">
              <Link
                to="/utentes/$utenteId"
                params={{ utenteId: u.utente_id }}
                search={{ separador: "analises" }}
                className="text-foreground hover:underline"
              >
                {u.nome}
              </Link>
              <span className="text-[11px] text-muted-foreground">
                {" "}
                · {u.marcadores.slice(0, 3).join(", ")}
                {u.marcadores.length > 3 && ` ${tm.foraRef.mais(u.marcadores.length - 3)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

/* ---------- Utentes sem consulta há muito tempo ---------- */

export function ModuloSemConsulta({
  meses,
  onMeses,
}: {
  meses: number;
  onMeses: (m: number) => void;
}) {
  const t = useT();
  const tm = t.modulosHoje;
  const ts = tm.semConsulta;
  const idioma = useIdioma();
  const { atual } = useSessao();
  const clinicaClinico = atual?.espaco.tipo === "clinica" && e_clinico(atual);
  const [lista, setLista] = useState<{ id: string; nome: string; ultima: string }[] | null>(null);
  const [todos, setTodos] = useState(false);
  useEffect(() => {
    if (!atual) return;
    setLista(null);
    const limite = new Date();
    limite.setMonth(limite.getMonth() - meses);
    void (async () => {
      let q = supabase
        .from("consultas")
        .select("utente_id, inicio")
        .eq("espaco_id", atual.espaco_id)
        .eq("estado", "realizada");
      // Numa clínica, o médico vê os seus utentes; a marcação futura conta seja com quem for.
      if (clinicaClinico) q = q.eq("profissional_id", atual.id);
      const [{ data: rs }, { data: fs }] = await Promise.all([
        q.order("inicio", { ascending: false }).limit(10000),
        supabase
          .from("consultas")
          .select("utente_id")
          .eq("espaco_id", atual.espaco_id)
          .eq("estado", "agendada")
          .gte("inicio", new Date().toISOString())
          .limit(5000),
      ]);
      const futuras = new Set((fs ?? []).map((c) => c.utente_id));
      const ultima = new Map<string, string>();
      for (const c of rs ?? []) if (!ultima.has(c.utente_id)) ultima.set(c.utente_id, c.inicio);
      const cand = [...ultima.entries()]
        .filter(([id, d]) => !futuras.has(id) && new Date(d) < limite)
        .sort((a, b) => b[1].localeCompare(a[1]));
      const nomes = await nomesDe(cand.map(([id]) => id));
      setLista(
        cand
          .filter(([id]) => nomes.has(id))
          .map(([id, d]) => ({ id, nome: nomes.get(id)!, ultima: d })),
      );
    })();
  }, [atual, meses, clinicaClinico]);

  return (
    <Cartao
      icone={UserRoundSearch}
      titulo={tm.nomes.semConsulta}
      acao={
        <select
          aria-label={tm.opcoes}
          value={meses}
          onChange={(e) => onMeses(Number(e.target.value))}
          className="rounded-full border border-border bg-background px-2 py-1 text-[11px] text-foreground"
        >
          {MESES_SEM_CONSULTA.map((m) => (
            <option key={m} value={m}>
              {ts.meses(m)}
            </option>
          ))}
        </select>
      }
    >
      {lista === null ? (
        <div className="h-10 animate-pulse rounded-lg bg-accent/50" />
      ) : lista.length === 0 ? (
        <Vazio>{ts.nada(meses)}</Vazio>
      ) : (
        <>
          <ul className="space-y-1.5">
            {(todos ? lista : lista.slice(0, 6)).map((u) => (
              <li key={u.id} className="text-sm">
                <Link
                  to="/utentes/$utenteId"
                  params={{ utenteId: u.id }}
                  className="text-foreground hover:underline"
                >
                  {u.nome}
                </Link>
                <span className="text-[11px] text-muted-foreground">
                  {" "}
                  · {ts.ultima(soData(u.ultima, idioma))}
                </span>
              </li>
            ))}
          </ul>
          {lista.length > 6 && (
            <button
              type="button"
              onClick={() => setTodos((x) => !x)}
              className="mt-2 text-xs text-muted-foreground underline hover:text-foreground"
            >
              {todos ? t.hoje.verMenos : ts.verTodos(lista.length)}
            </button>
          )}
        </>
      )}
    </Cartao>
  );
}

/* ---------- Próximos 7 dias ---------- */

type Dia = { dia: Date; n: number; livres: number | null; ausente: boolean };

export function ModuloProximos7() {
  const t = useT();
  const tp = t.modulosHoje.proximos;
  const idioma = useIdioma();
  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const { atual } = useSessao();
  const clinico = e_clinico(atual);
  const [dias, setDias] = useState<Dia[] | null>(null);
  const [semHorario, setSemHorario] = useState(false);
  useEffect(() => {
    if (!atual) return;
    const agora = new Date();
    const d0 = inicioDoDia(agora);
    const d7 = maisDias(d0, 7);
    void (async () => {
      let q = supabase
        .from("consultas")
        .select("inicio, duracao_min, profissional_id")
        .eq("espaco_id", atual.espaco_id)
        .eq("estado", "agendada")
        .gte("inicio", d0.toISOString())
        .lt("inicio", d7.toISOString());
      if (clinico) q = q.eq("profissional_id", atual.id);
      const [{ data: cs }, { data: hs }, { data: as }] = await Promise.all([
        q.limit(2000),
        clinico
          ? supabase.from("horarios").select("*").eq("membro_id", atual.id)
          : Promise.resolve({ data: [] }),
        clinico
          ? supabase
              .from("ausencias")
              .select("*")
              .eq("membro_id", atual.id)
              .gte("ate", d0.toISOString())
              .lt("de", d7.toISOString())
          : Promise.resolve({ data: [] }),
      ]);
      const horarios = hs ?? [];
      const ausencias = as ?? [];
      const comHorario = clinico && temHorario(horarios, atual.id);
      setSemHorario(clinico && !comHorario);
      const res: Dia[] = [];
      for (let i = 0; i < 7; i++) {
        const dia = maisDias(d0, i);
        const fimDia = maisDias(d0, i + 1);
        const doDia = (cs ?? []).filter((c) => {
          const x = new Date(c.inicio);
          return x >= dia && x < fimDia;
        });
        let livres: number | null = null;
        let ausente = false;
        if (comHorario) {
          // Minuto a minuto: dentro do horário, sem ausência, sem consulta e (hoje) ainda por vir.
          const ocupado = new Array<boolean>(1440).fill(true);
          for (const iv of intervalosDoDia(horarios, atual.id, dia))
            for (let m = iv.de; m < iv.ate; m++) ocupado[m] = false;
          const total = ocupado.filter((x) => !x).length;
          const marcar = (de: Date, ate: Date) => {
            const a = Math.max(0, Math.floor((de.getTime() - dia.getTime()) / 60000));
            const b = Math.min(1440, Math.ceil((ate.getTime() - dia.getTime()) / 60000));
            for (let m = a; m < b; m++) ocupado[m] = true;
          };
          for (const a of ausencias) marcar(new Date(a.de), new Date(a.ate));
          const semAusencia = ocupado.filter((x) => !x).length;
          ausente = total > 0 && semAusencia === 0;
          for (const c of doDia) {
            const x = new Date(c.inicio);
            marcar(x, new Date(x.getTime() + c.duracao_min * 60000));
          }
          if (i === 0) marcar(dia, agora);
          // Arredonda a quartos de hora (sem «4h59 livres»).
          livres = total === 0 ? null : Math.floor(ocupado.filter((x) => !x).length / 15) * 15;
        }
        res.push({ dia, n: doDia.length, livres, ausente });
      }
      setDias(res);
    })();
  }, [atual, clinico]);

  const horas = (min: number) => {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
  };
  const max = Math.max(1, ...(dias ?? []).map((d) => d.n));
  return (
    <Cartao
      icone={CalendarDays}
      titulo={t.modulosHoje.nomes.proximos7}
      acao={
        <Link to="/agenda" className="text-xs text-muted-foreground hover:text-foreground">
          {t.hoje.verAgenda}
        </Link>
      }
    >
      {dias === null ? (
        <div className="h-24 animate-pulse rounded-lg bg-accent/50" />
      ) : (
        <>
          <ul className="space-y-1.5">
            {dias.map((d, i) => (
              <li key={i} className="flex items-center gap-2 text-sm sm:gap-3">
                <span className="w-[4.75rem] shrink-0 whitespace-nowrap text-xs capitalize text-muted-foreground sm:w-20">
                  {d.dia.toLocaleDateString(local, { weekday: "short", day: "numeric" })}
                </span>
                <span className="relative h-2 min-w-10 flex-1 overflow-hidden rounded-full bg-accent">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full bg-foreground/70"
                    style={{ width: `${(d.n / max) * 100}%` }}
                  />
                </span>
                <span
                  className={`w-[5.5rem] shrink-0 text-right text-xs ${d.n ? "text-foreground" : "text-muted-foreground"}`}
                >
                  {tp.consultas(d.n)}
                </span>
                {clinico && !semHorario && (
                  <span className="w-[4.5rem] shrink-0 text-right text-[11px] text-muted-foreground">
                    {d.ausente
                      ? tp.ausente
                      : d.livres === null
                        ? tp.folga
                        : tp.livres(horas(d.livres))}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {semHorario && <p className="mt-2 text-[11px] text-muted-foreground">{tp.semHorario}</p>}
        </>
      )}
    </Cartao>
  );
}

/* ---------- Validações ---------- */

export function ModuloValidacoes() {
  const tm = useT().modulosHoje;
  const { atual } = useSessao();
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!atual) return;
    void supabase
      .from("rascunhos_ia")
      .select("id", { count: "exact", head: true })
      .eq("espaco_id", atual.espaco_id)
      .eq("autor_id", atual.id)
      .eq("estado", "pendente")
      .then(({ count }) => setN(count ?? 0));
  }, [atual]);
  return (
    <Cartao icone={Sparkles} titulo={tm.nomes.validacoes}>
      {n === null ? (
        <div className="h-6 animate-pulse rounded-lg bg-accent/50" />
      ) : n === 0 ? (
        <Vazio>{tm.validacoes.nada}</Vazio>
      ) : (
        <p className="text-sm text-foreground">{tm.validacoes.n(n)}</p>
      )}
      <Link
        to="/validacoes"
        className="mt-2 inline-block text-xs text-muted-foreground underline hover:text-foreground"
      >
        {tm.validacoes.abrir}
      </Link>
    </Cartao>
  );
}

/* ---------- Atalhos ---------- */

function atalhosDisponiveis(
  atual: ReturnType<typeof useSessao>["atual"],
  usarAgenda: boolean,
): AtalhoId[] {
  const clinico = e_clinico(atual);
  const clinica = atual?.espaco.tipo === "clinica";
  return [
    "novoUtente",
    ...(usarAgenda ? (["marcar", "agenda"] as const) : []),
    ...(clinico ? (["documento"] as const) : []),
    ...(podeFaturar(atual) || (clinica && clinico) ? (["faturacao"] as const) : []),
    ...(clinica && clinico ? (["mensagens"] as const) : []),
  ];
}

export function ModuloAtalhos({
  atalhos,
  editar,
  onAtalhos,
  onMarcada,
}: {
  atalhos: AtalhoId[];
  editar: boolean;
  onAtalhos: (a: AtalhoId[]) => void;
  onMarcada: () => void;
}) {
  const tm = useT().modulosHoje;
  const ta = tm.atalhos;
  const navigate = useNavigate();
  const { atual } = useSessao();
  const { usarAgenda } = usePrefsMedico();
  const disponiveis = atalhosDisponiveis(atual, usarAgenda);
  const visiveis = disponiveis.filter((a) => atalhos.includes(a));
  const [novo, setNovo] = useState(false);
  const [marcar, setMarcar] = useState(false);
  const [documento, setDocumento] = useState(false);
  const botao =
    "rounded-full border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent";

  return (
    <Cartao icone={Zap} titulo={tm.nomes.atalhos}>
      {editar && (
        <fieldset className="mb-3 rounded-xl border border-dashed border-border p-3">
          <legend className="px-1 text-[11px] text-muted-foreground">{ta.escolher}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {disponiveis.map((a) => (
              <label key={a} className="flex items-center gap-1.5 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={atalhos.includes(a)}
                  onChange={(e) =>
                    onAtalhos(e.target.checked ? [...atalhos, a] : atalhos.filter((x) => x !== a))
                  }
                />
                {ta[a]}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        {visiveis.map((a) =>
          a === "novoUtente" ? (
            <button key={a} type="button" className={botao} onClick={() => setNovo(true)}>
              {ta.novoUtente}
            </button>
          ) : a === "marcar" ? (
            <button key={a} type="button" className={botao} onClick={() => setMarcar(true)}>
              {ta.marcar}
            </button>
          ) : a === "documento" ? (
            <button key={a} type="button" className={botao} onClick={() => setDocumento(true)}>
              {ta.documento}
            </button>
          ) : (
            <Link
              key={a}
              to={a === "agenda" ? "/agenda" : a === "faturacao" ? "/faturacao" : "/mensagens"}
              className={botao}
            >
              {ta[a]}
            </Link>
          ),
        )}
      </div>
      <NovoUtenteModal
        open={novo}
        onClose={() => setNovo(false)}
        onCriado={(id) => {
          setNovo(false);
          void navigate({ to: "/utentes/$utenteId", params: { utenteId: id } });
        }}
      />
      <MarcarConsultaModal
        open={marcar}
        onClose={() => setMarcar(false)}
        onMarcada={() => {
          setMarcar(false);
          onMarcada();
        }}
      />
      <EscolherUtente
        open={documento}
        onClose={() => setDocumento(false)}
        onEscolhido={(id) => {
          setDocumento(false);
          void navigate({
            to: "/utentes/$utenteId",
            params: { utenteId: id },
            search: { separador: "documentos" },
          });
        }}
      />
    </Cartao>
  );
}

function EscolherUtente({
  open,
  onClose,
  onEscolhido,
}: {
  open: boolean;
  onClose: () => void;
  onEscolhido: (id: string) => void;
}) {
  const ta = useT().modulosHoje.atalhos;
  const { atual } = useSessao();
  const [utentes, setUtentes] = useState<{ id: string; nome: string }[]>([]);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (!open || !atual) return;
    setQ("");
    void supabase
      .from("utentes")
      .select("id, nome")
      .eq("espaco_id", atual.espaco_id)
      .order("nome")
      .limit(5000)
      .then(({ data }) => setUtentes(data ?? []));
  }, [open, atual]);
  const filtrados = useMemo(() => {
    const n = q
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    const base = n
      ? utentes.filter((u) =>
          u.nome
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .includes(n),
        )
      : utentes;
    return base.slice(0, 30);
  }, [q, utentes]);
  return (
    <SimpleModal open={open} onClose={onClose} title={ta.escolherUtente}>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={ta.procurar}
        aria-label={ta.procurar}
        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
      />
      <ul className="mt-3 max-h-72 divide-y divide-border overflow-y-auto">
        {filtrados.length === 0 ? (
          <li className="py-2 text-xs text-muted-foreground">{ta.semResultados}</li>
        ) : (
          filtrados.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => onEscolhido(u.id)}
                className="w-full py-2 text-left text-sm text-foreground hover:underline"
              >
                {u.nome}
              </button>
            </li>
          ))
        )}
      </ul>
    </SimpleModal>
  );
}

/* ---------- Nota rápida ---------- */

export function ModuloNota({
  inicial,
  guardar,
}: {
  inicial: string;
  guardar: (texto: string) => Promise<boolean>;
}) {
  const tn = useT().modulosHoje.nota;
  const tm = useT().modulosHoje;
  const [texto, setTexto] = useState(inicial);
  const [estado, setEstado] = useState<"" | "aGuardar" | "guardado" | "erro">("");
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    },
    [],
  );
  function mudar(v: string) {
    setTexto(v);
    setEstado("aGuardar");
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      void guardar(v).then((ok) => setEstado(ok ? "guardado" : "erro"));
    }, 800);
  }
  return (
    <Cartao
      icone={StickyNote}
      titulo={tm.nomes.nota}
      acao={
        estado && (
          <span
            className={`text-[11px] ${estado === "erro" ? "text-state-warn" : "text-muted-foreground"}`}
            aria-live="polite"
          >
            {estado === "aGuardar" ? tn.aGuardar : estado === "guardado" ? tn.guardado : tn.erro}
          </span>
        )
      }
    >
      <textarea
        value={texto}
        onChange={(e) => mudar(e.target.value)}
        maxLength={4000}
        rows={4}
        placeholder={tn.placeholder}
        aria-label={tm.nomes.nota}
        className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
      />
      <p className="mt-1 text-[11px] text-muted-foreground">{tn.aviso}</p>
    </Cartao>
  );
}
