// Separador «Whoop» da ficha: os dados que o utente partilhou a partir da app.
// Só aparece a quem segue a ficha; os dados só chegam com a partilha ligada pelo utente
// (whoop_da_ficha). Mostram-se valores e tendências tal como a Whoop os mede, sem
// interpretação.
import { useEffect, useMemo, useState } from "react";
import { Activity, Info } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { dataHora, soData } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import {
  DADOS_VAZIOS,
  diaDe,
  diaLisboa,
  fmtMin,
  media,
  nomeDesporto,
  resumo,
  seriePorDia,
  sonosPrincipais,
  sonoTotal,
  type TipoWhoop,
  type WhoopDados,
} from "@/lib/whoop-ficha";

type Estado = "sem_permissao" | "sem_app" | "sem_partilha" | "sem_dados" | "ok";
type Resposta = {
  estado: Estado;
  partilhada_em?: string;
  ligada?: boolean;
  sincronizada_em?: string | null;
  registos?: { tipo: TipoWhoop; dados: unknown }[];
};

const PERIODOS = [30, 90] as const;

export function WhoopFicha({ utenteId }: { utenteId: string }) {
  const t = useT().whoop;
  const idioma = useIdioma();
  const [dias, setDias] = useState<(typeof PERIODOS)[number]>(30);
  const [r, setR] = useState<Resposta | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    let vivo = true;
    setErro(false);
    void supabase
      .rpc("whoop_da_ficha", { p_utente: utenteId, p_dias: 90 })
      .then(({ data, error }) => {
        if (!vivo) return;
        if (error) setErro(true);
        else setR(data as unknown as Resposta);
      });
    return () => {
      vivo = false;
    };
  }, [utenteId]);

  const dados: WhoopDados = useMemo(() => {
    const d: WhoopDados = { recovery: [], sleep: [], cycle: [], workout: [] };
    for (const x of r?.registos ?? []) (d[x.tipo] as unknown[]).push(x.dados);
    return r?.registos ? d : DADOS_VAZIOS;
  }, [r]);

  if (erro) return <Aviso texto={t.erro} />;
  if (!r) return <p className="text-sm text-muted-foreground">{t.aCarregar}</p>;
  if (r.estado === "sem_permissao") return <Aviso texto={t.semPermissao} />;
  if (r.estado === "sem_app") return <Aviso texto={t.semApp} />;
  if (r.estado === "sem_partilha") return <Aviso texto={t.semPartilha} />;
  if (r.estado === "sem_dados")
    return <Aviso texto={r.ligada ? t.semDadosLigada : t.semDadosDesligada} />;

  const hoje = diaLisboa(new Date().toISOString());
  const res = resumo(dados, hoje, dias);
  const sonos = sonosPrincipais(dados);
  const series = [
    {
      titulo: t.recuperacao,
      unidade: "%",
      pontos: seriePorDia(dados.recovery, (x) => x.recovery, dias, hoje),
      cor: "var(--chart-1)",
    },
    {
      titulo: t.hrv,
      unidade: "ms",
      pontos: seriePorDia(dados.recovery, (x) => x.hrv, dias, hoje),
      cor: "var(--chart-3)",
    },
    {
      titulo: t.rhr,
      unidade: "bpm",
      pontos: seriePorDia(dados.recovery, (x) => x.rhr, dias, hoje),
      cor: "var(--chart-2)",
    },
    {
      titulo: t.sono,
      unidade: "h",
      pontos: seriePorDia(
        sonos,
        (x) => {
          const m = sonoTotal(x);
          return m == null ? null : Math.round((m / 60) * 10) / 10;
        },
        dias,
        hoje,
      ),
      cor: "var(--chart-4)",
    },
  ];
  const inicio = new Date(Date.parse(`${hoje}T12:00:00Z`) - (dias - 1) * 864e5)
    .toISOString()
    .slice(0, 10);
  const treinos = dados.workout
    .filter((w) => diaDe(w) >= inicio)
    .sort((a, b) => Date.parse(b.start) - Date.parse(a.start));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-medium text-foreground">
            <Activity className="h-4 w-4" /> {t.titulo}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t.partilhadaEm(r.partilhada_em ? soData(r.partilhada_em, idioma) : "—")}
            {" · "}
            {r.ligada
              ? t.sincronizada(r.sincronizada_em ? dataHora(r.sincronizada_em, idioma) : "—")
              : t.desligada}
          </p>
        </div>
        <div
          role="group"
          aria-label={t.periodo}
          className="flex rounded-full border border-border p-0.5"
        >
          {PERIODOS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={dias === p}
              onClick={() => setDias(p)}
              className={`rounded-full px-3 py-1 text-xs ${dias === p ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
            >
              {t.dias(p)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Tile titulo={t.recuperacao} valor={res.recovery} unidade="%" />
        <Tile titulo={t.hrv} valor={res.hrv} unidade="ms" />
        <Tile titulo={t.rhr} valor={res.rhr} unidade="bpm" />
        <Tile titulo={t.sono} texto={fmtMin(res.sonoMin, idioma)} />
        <Tile titulo={t.strain} valor={res.strain} />
        <Tile titulo={t.spo2} valor={res.spo2} unidade="%" />
        <Tile titulo={t.temp} valor={res.skinTemp} unidade="°C" />
        <Tile titulo={t.resp} valor={res.respRate} unidade={t.rpm} />
        <Tile titulo={t.treinos} valor={res.treinos} />
      </div>
      <p className="text-xs text-muted-foreground">{t.medias(dias)}</p>

      <div className="grid gap-3 lg:grid-cols-2">
        {series.map((s) => (
          <CartaoSerie
            key={s.titulo}
            {...s}
            idioma={idioma}
            semValores={t.semValores}
            mediaTxt={t.media}
          />
        ))}
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised px-4 py-3.5">
        <Eyebrow>{t.ultimosTreinos}</Eyebrow>
        {treinos.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t.semTreinos}</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-3 font-normal">{t.data}</th>
                  <th className="py-1.5 pr-3 font-normal">{t.atividade}</th>
                  <th className="py-1.5 pr-3 text-right font-normal">{t.duracao}</th>
                  <th className="py-1.5 pr-3 text-right font-normal">{t.strain}</th>
                  <th className="py-1.5 text-right font-normal">{t.fcMedia}</th>
                </tr>
              </thead>
              <tbody>
                {treinos.slice(0, 10).map((w) => (
                  <tr key={w.id} className="border-t border-border">
                    <td className="whitespace-nowrap py-1.5 pr-3">{soData(w.start, idioma)}</td>
                    <td className="py-1.5 pr-3">{nomeDesporto(w.sport, idioma)}</td>
                    <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums">
                      {fmtMin(
                        Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60000),
                        idioma,
                      )}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{w.strain ?? "—"}</td>
                    <td className="py-1.5 text-right tabular-nums">
                      {w.avgHr != null ? `${w.avgHr} bpm` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {t.nota}
      </p>
    </div>
  );
}

function Aviso({ texto }: { texto: string }) {
  return (
    <div className="flex items-start gap-2 rounded-2xl border border-border bg-surface-raised px-4 py-3.5 text-sm text-muted-foreground">
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      <p>{texto}</p>
    </div>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
      {children}
    </div>
  );
}

function Tile({
  titulo,
  valor,
  unidade,
  texto,
}: {
  titulo: string;
  valor?: number | null;
  unidade?: string;
  texto?: string;
}) {
  const mostra = texto ?? (valor == null ? "—" : String(valor));
  return (
    <div className="min-w-0 rounded-2xl border border-border bg-surface-raised px-4 py-3.5">
      <Eyebrow>{titulo}</Eyebrow>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="whitespace-nowrap text-[22px] font-medium leading-none tabular-nums text-foreground">
          {mostra}
        </span>
        {unidade && valor != null && (
          <span className="text-xs text-muted-foreground">{unidade}</span>
        )}
      </div>
    </div>
  );
}

function CartaoSerie({
  titulo,
  unidade,
  pontos,
  cor,
  idioma,
  semValores,
  mediaTxt,
}: {
  titulo: string;
  unidade: string;
  pontos: { dia: string; v: number | null }[];
  cor: string;
  idioma: "pt" | "en";
  semValores: string;
  mediaTxt: string;
}) {
  const vals = pontos.filter((p): p is { dia: string; v: number } => p.v != null);
  const med = media(
    vals.map((p) => p.v),
    unidade === "h" ? 1 : 0,
  );
  const ult = vals[vals.length - 1];
  return (
    <div className="min-w-0 rounded-2xl border border-border bg-surface-raised px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <Eyebrow>{titulo}</Eyebrow>
        {ult && (
          <span className="text-xs text-muted-foreground">
            {soData(`${ult.dia}T12:00:00Z`, idioma)}:{" "}
            <span className="font-medium tabular-nums text-foreground">
              {ult.v} {unidade}
            </span>
          </span>
        )}
      </div>
      {vals.length < 2 ? (
        <p className="mt-3 text-sm text-muted-foreground">{semValores}</p>
      ) : (
        <Linha
          pontos={pontos}
          cor={cor}
          media={med}
          unidade={unidade}
          mediaTxt={mediaTxt}
          idioma={idioma}
        />
      )}
    </div>
  );
}

function Linha({
  pontos,
  cor,
  media: med,
  unidade,
  mediaTxt,
  idioma,
}: {
  pontos: { dia: string; v: number | null }[];
  cor: string;
  media: number | null;
  unidade: string;
  mediaTxt: string;
  idioma: "pt" | "en";
}) {
  const W = 520;
  const H = 120;
  const PX = 6;
  const PY = 10;
  const vals = pontos.map((p) => p.v).filter((v): v is number => v != null);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi === lo) {
    hi += 1;
    lo -= 1;
  }
  const x = (i: number) => PX + (i / Math.max(pontos.length - 1, 1)) * (W - 2 * PX);
  const y = (v: number) => H - PY - ((v - lo) / (hi - lo)) * (H - 2 * PY);
  // Linha interrompida nos dias sem valor.
  let d = "";
  let aberto = false;
  pontos.forEach((p, i) => {
    if (p.v == null) {
      aberto = false;
      return;
    }
    d += `${aberto ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)} `;
    aberto = true;
  });
  const fmt = (dia: string) =>
    new Date(`${dia}T12:00:00Z`).toLocaleDateString(idioma === "pt" ? "pt-PT" : "en-GB", {
      day: "2-digit",
      month: "short",
    });
  return (
    <div className="mt-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-[120px] w-full"
        preserveAspectRatio="none"
        aria-hidden
      >
        {med != null && (
          <line
            x1={0}
            x2={W}
            y1={y(med)}
            y2={y(med)}
            stroke="var(--muted-foreground)"
            strokeOpacity={0.5}
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <path
          d={d}
          fill="none"
          stroke={cor}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {pontos.map((p, i) =>
          p.v == null ? null : (
            <circle
              key={p.dia}
              cx={x(i)}
              cy={y(p.v)}
              r={pontos.length > 40 ? 1.5 : 2.5}
              fill={cor}
            />
          ),
        )}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
        <span>{fmt(pontos[0].dia)}</span>
        {med != null && (
          <span>
            {mediaTxt}:{" "}
            <span className="tabular-nums">
              {med} {unidade}
            </span>{" "}
            · min <span className="tabular-nums">{Math.min(...vals)}</span> · max{" "}
            <span className="tabular-nums">{Math.max(...vals)}</span>
          </span>
        )}
        <span>{fmt(pontos[pontos.length - 1].dia)}</span>
      </div>
    </div>
  );
}
