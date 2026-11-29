import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useIdioma, useT } from "@/lib/i18n";

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const maisDias = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// Escolha de dia e hora entre vagas livres (14 dias de cada vez).
export function SeletorVagas({
  carregar,
  diasMax = 60,
  escolhida,
  onEscolher,
}: {
  carregar: (de: string, ate: string) => Promise<string[]>;
  diasMax?: number;
  escolhida: string;
  onEscolher: (v: string) => void;
}) {
  const tm = useT().marcarOnline;
  const idioma = useIdioma();
  const local = idioma === "pt" ? "pt-PT" : "en-GB";
  const [inicio, setInicio] = useState(() => new Date());
  const [vagas, setVagas] = useState<string[] | null>(null);
  const [dia, setDia] = useState("");

  useEffect(() => {
    setVagas(null);
    let vivo = true;
    void carregar(iso(inicio), iso(maisDias(inicio, 13))).then((v) => {
      if (!vivo) return;
      setVagas(v);
      setDia((d) => (v.some((x) => iso(new Date(x)) === d) ? d : v[0] ? iso(new Date(v[0])) : ""));
    });
    return () => {
      vivo = false;
    };
  }, [carregar, inicio]);

  const porDia = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const v of vagas ?? []) {
      const k = iso(new Date(v));
      (m.get(k) ?? m.set(k, []).get(k)!).push(v);
    }
    return m;
  }, [vagas]);

  const dias = Array.from({ length: 14 }, (_, i) => maisDias(inicio, i));
  return (
    <div>
      <div className="flex justify-end gap-1">
        <button
          type="button"
          aria-label={tm.anteriores}
          disabled={iso(inicio) <= iso(new Date())}
          onClick={() => setInicio(maisDias(inicio, -14))}
          className="rounded-full p-1.5 hover:bg-accent disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={tm.seguintes}
          disabled={iso(maisDias(inicio, 14)) > iso(maisDias(new Date(), diasMax))}
          onClick={() => setInicio(maisDias(inicio, 14))}
          className="rounded-full p-1.5 hover:bg-accent disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      {vagas === null ? (
        <div className="mt-2 h-20 animate-pulse rounded-xl bg-accent" />
      ) : vagas.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{tm.semVagas}</p>
      ) : (
        <>
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
            {dias.map((d) => {
              const k = iso(d);
              const n = porDia.get(k)?.length ?? 0;
              return (
                <button
                  key={k}
                  type="button"
                  disabled={n === 0}
                  onClick={() => setDia(k)}
                  className={`flex min-w-[3.6rem] flex-col items-center rounded-xl border px-2 py-2 text-xs ${dia === k ? "border-foreground bg-accent" : "border-border"} disabled:opacity-30`}
                >
                  <span className="text-muted-foreground">
                    {d.toLocaleDateString(local, { weekday: "short" })}
                  </span>
                  <span className="text-base font-medium text-foreground">{d.getDate()}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(porDia.get(dia) ?? []).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onEscolher(v)}
                className={`tabular rounded-full border px-3 py-1.5 text-sm ${escolhida === v ? "border-foreground bg-foreground text-background" : "border-border hover:bg-accent"}`}
              >
                {new Date(v).toLocaleTimeString(local, { hour: "2-digit", minute: "2-digit" })}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
