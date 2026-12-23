import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { utente, type Categoria, type Marcador, type TipoTarefa } from "@/data/mock-utente";
import { PortalShell, MobileNavTabs } from "@/components/portal/PortalShell";
import { useT } from "@/lib/i18n";
import { PatientHeader } from "@/components/dashboard/PatientHeader";
import { PatientMobileView } from "@/components/portal/PatientMobileView";
import { MarkerList } from "@/components/dashboard/MarkerList";
import { MarkerDetailPanel } from "@/components/dashboard/MarkerDetailPanel";
import { GenomicaPanel } from "@/components/dashboard/GenomicaPanel";
import { PlanoPanel } from "@/components/dashboard/PlanoPanel";
import { AnamnesePanel } from "@/components/dashboard/AnamnesePanel";
import { ConsultasPanel } from "@/components/dashboard/ConsultasPanel";
import { CompararPanel } from "@/components/dashboard/CompararPanel";
import { DocumentosPanel } from "@/components/dashboard/DocumentosPanel";
import { FichaUtente } from "@/components/ficha/FichaUtente";

export const Route = createFileRoute("/utentes/$utenteId")({
  head: ({ params }) => ({
    meta: [
      {
        title: `${params.utenteId === "maria-antunes" ? "Maria Antunes (exemplo)" : "Utente"} — Vivara Health`,
      },
      {
        name: "description",
        content:
          "Vista longitudinal de marcadores clínicos, composição corporal e dados de wearable. Vivara Health, plataforma de medicina de longevidade.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { separador?: string } =>
    typeof s.separador === "string" ? { separador: s.separador } : {},
  component: RotaUtente,
  notFoundComponent: NaoEncontrado,
});

function NaoEncontrado() {
  const t = useT();
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="text-center">
        <h1 className="font-serif text-3xl text-foreground">{t.utente.naoEncontrado}</h1>
        <Link
          to="/"
          className="mt-4 inline-block text-sm text-muted-foreground hover:text-foreground"
        >
          {t.utente.voltarLista}
        </Link>
      </div>
    </div>
  );
}

type MainTab = "clinico" | "genomica" | "plano" | "consultas-docs";
type ClinicoSub = "analises" | "composicao" | "wearable" | "comparar";
type CDSub = "consultas" | "documentos";

const mainTabIds: MainTab[] = ["clinico", "genomica", "plano", "consultas-docs"];
const clinicoSubIds: ClinicoSub[] = ["analises", "composicao", "wearable", "comparar"];
const cdSubIds: CDSub[] = ["consultas", "documentos"];

function useTabLabels() {
  const t = useT();
  const main: Record<MainTab, string> = {
    clinico: t.utente.tabClinico,
    genomica: t.utente.tabGenomica,
    plano: t.utente.tabPlano,
    "consultas-docs": t.utente.tabConsultasDocs,
  };
  const clinico: Record<ClinicoSub, string> = {
    analises: t.utente.subAnalises,
    composicao: t.utente.subComposicao,
    wearable: t.utente.subWearable,
    comparar: t.utente.subComparar,
  };
  const cd: Record<CDSub, string> = {
    consultas: t.utente.subConsultas,
    documentos: t.utente.subDocumentos,
  };
  return { main, clinico, cd };
}

const ID_EXEMPLO = "maria-antunes";

function RotaUtente() {
  const { utenteId } = Route.useParams();
  const { separador } = Route.useSearch();
  return utenteId === ID_EXEMPLO ? (
    <DashboardUtente />
  ) : (
    <FichaUtente utenteId={utenteId} separadorInicial={separador} />
  );
}

function DashboardUtente() {
  const t = useT();
  const labels = useTabLabels();
  const [mainTab, setMainTab] = useState<MainTab>("clinico");
  const [clinicoSub, setClinicoSub] = useState<ClinicoSub>("analises");
  const [cdSub, setCdSub] = useState<CDSub>("consultas");
  const [anamneseOpen, setAnamneseOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>("ldl");
  const [novosDadosFiltro, setNovosDadosFiltro] = useState(false);
  const [planoPrefill, setPlanoPrefill] = useState<{
    tipo: TipoTarefa;
    marcador?: Marcador;
  } | null>(null);

  const marcadoresFiltrados = useMemo(() => {
    const showMarkers =
      mainTab === "clinico" &&
      (clinicoSub === "analises" || clinicoSub === "composicao" || clinicoSub === "wearable");
    const base = !showMarkers
      ? []
      : utente.marcadores.filter((m) => m.categoria === (clinicoSub as Categoria));
    if (!novosDadosFiltro) return base;
    // Considera "novo" se a última medição é nos últimos 14 dias
    const cutoff = Date.now() - 14 * 24 * 3600 * 1000;
    return base.filter((m) => {
      const last = m.serie[m.serie.length - 1];
      return last && new Date(last.data).getTime() >= cutoff;
    });
  }, [mainTab, clinicoSub, novosDadosFiltro]);

  const selecionado = utente.marcadores.find((m) => m.id === selectedId) ?? marcadoresFiltrados[0];

  function handleClinicoSub(id: ClinicoSub) {
    setClinicoSub(id);
    if (id === "comparar") return;
    const lista = utente.marcadores.filter((m) => m.categoria === (id as Categoria));
    if (!lista.find((m) => m.id === selectedId) && lista[0]) {
      setSelectedId(lista[0].id);
    }
  }

  function handlePrescrever(tipo: TipoTarefa, marcador: Marcador) {
    setPlanoPrefill({ tipo, marcador });
    setMainTab("plano");
  }

  return (
    <PortalShell hideSidebarChrome>
      <div
        role="note"
        className="border-b border-state-warn/30 bg-state-warn-soft px-4 py-2 text-center text-xs text-state-warn sm:px-8"
      >
        {t.ficha.exemplo}
      </div>
      {/* Vista mobile focada — apenas <lg */}
      <div className="lg:hidden">
        <PatientMobileView
          utente={utente}
          onAlertClick={(a) => {
            const m = utente.marcadores.find((mm) => mm.id === a.marcadorId);
            if (m) {
              if (
                m.categoria === "analises" ||
                m.categoria === "composicao" ||
                m.categoria === "wearable"
              ) {
                setMainTab("clinico");
                setClinicoSub(m.categoria);
              } else if (m.categoria === "genomica") {
                setMainTab("genomica");
              }
              setSelectedId(m.id);
            }
          }}
        />
      </div>

      {/* Vista desktop completa — apenas lg+ */}
      <div className="hidden lg:block">
        <PatientHeader
          utente={utente}
          novosDadosAtivo={novosDadosFiltro}
          onShowNovosDados={() => {
            setMainTab("clinico");
            setClinicoSub("analises");
            setNovosDadosFiltro((v) => !v);
          }}
          onAlertClick={(a) => {
            const m = utente.marcadores.find((mm) => mm.id === a.marcadorId);
            if (m) {
              if (
                m.categoria === "analises" ||
                m.categoria === "composicao" ||
                m.categoria === "wearable"
              ) {
                setMainTab("clinico");
                setClinicoSub(m.categoria);
              } else if (m.categoria === "genomica") {
                setMainTab("genomica");
              }
              setSelectedId(m.id);
            }
          }}
        />

        {/* Anamnese — accordion sempre visível abaixo do header */}
        <section className="border-b border-border bg-surface-raised">
          <button
            type="button"
            onClick={() => setAnamneseOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-3 px-8 py-3 text-left transition-colors hover:bg-accent/40"
            aria-expanded={anamneseOpen}
          >
            <div className="flex items-center gap-3">
              <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {t.utente.anamnese}
              </span>
              <span className="text-sm text-foreground">{t.utente.anamneseDesc}</span>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-muted-foreground transition-transform ${anamneseOpen ? "rotate-180" : ""}`}
            />
          </button>
          {anamneseOpen && (
            <div className="border-t border-border px-8 py-6">
              <AnamnesePanel utente={utente} />
            </div>
          )}
        </section>

        {/* Tabs */}
        <nav className="sticky top-0 z-10 border-b border-border bg-surface/90 backdrop-blur">
          <div className="flex items-center gap-1 px-8">
            {mainTabIds.map((id) => {
              const isActive = mainTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMainTab(id)}
                  className={`relative px-4 py-3.5 text-sm transition-colors ${
                    isActive
                      ? "font-medium text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {labels.main[id]}
                  {isActive && (
                    <span className="absolute inset-x-3 -bottom-px h-px bg-foreground" />
                  )}
                </button>
              );
            })}
          </div>
          {(mainTab === "clinico" || mainTab === "consultas-docs") && (
            <div className="flex items-center gap-1 border-t border-border bg-background/60 px-8 py-2">
              {(mainTab === "clinico" ? clinicoSubIds : cdSubIds).map((id) => {
                const isActive = mainTab === "clinico" ? clinicoSub === id : cdSub === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() =>
                      mainTab === "clinico"
                        ? handleClinicoSub(id as ClinicoSub)
                        : setCdSub(id as CDSub)
                    }
                    className={`rounded-full px-3 py-1 text-[11.5px] transition-colors ${
                      isActive
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    }`}
                  >
                    {mainTab === "clinico"
                      ? labels.clinico[id as ClinicoSub]
                      : labels.cd[id as CDSub]}
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        {/* Body */}
        <main className="mx-auto max-w-[1440px] px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-8 lg:pb-8">
          {mainTab === "consultas-docs" ? (
            cdSub === "consultas" ? (
              <ConsultasPanel utente={utente} />
            ) : (
              <DocumentosPanel utente={utente} />
            )
          ) : mainTab === "clinico" && clinicoSub === "comparar" ? (
            <CompararPanel utente={utente} />
          ) : mainTab === "plano" ? (
            <PlanoPanel
              utente={utente}
              initialPrefill={planoPrefill}
              onConsumePrefill={() => setPlanoPrefill(null)}
            />
          ) : mainTab === "genomica" ? (
            <GenomicaPanel utente={utente} />
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[420px_1fr]">
              {/* Marker list */}
              <aside className="rounded-2xl border border-border bg-surface-raised">
                <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {marcadoresFiltrados.length} {t.utente.marcadores}
                  </div>
                  <div className="text-[11px] text-muted-foreground">{t.utente.meses18}</div>
                </div>
                <MarkerList
                  marcadores={marcadoresFiltrados}
                  selectedId={selecionado?.id ?? ""}
                  onSelect={setSelectedId}
                />
              </aside>

              {/* Detail */}
              <section>
                {selecionado && (
                  <MarkerDetailPanel
                    marcador={selecionado}
                    onPrescrever={(tipo) => handlePrescrever(tipo, selecionado)}
                  />
                )}
              </section>
            </div>
          )}
        </main>
      </div>
      <MobileNavTabs />
    </PortalShell>
  );
}
