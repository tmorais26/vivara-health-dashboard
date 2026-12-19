// Barra do utente: quem é o doente, sempre à vista no topo da ficha e da consulta.
// Idade, sexo, n.º SNS e subsistema; alergias ativas (a vermelho) e medicação ativa.
// Os dados clínicos só se carregam para quem segue o utente (as regras da base já o exigem).
import { useEffect, useState } from "react";
import { AlertTriangle, Pill } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { idade, type UtenteDb } from "@/lib/dados";
import { useT } from "@/lib/i18n";

type Alergia = { id: string; substancia: string; gravidade: string | null };
type Med = { id: string; dci: string; dosagem: string | null; cronica: boolean };

export function useClinicoUtente(utenteId: string, ativo: boolean) {
  const [alergias, setAlergias] = useState<Alergia[] | null>(null);
  const [meds, setMeds] = useState<Med[] | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    void Promise.all([
      supabase
        .from("alergias")
        .select("id, substancia, gravidade")
        .eq("utente_id", utenteId)
        .eq("ativa", true)
        .order("criado_em"),
      supabase
        .from("medicacoes")
        .select("id, dci, dosagem, cronica")
        .eq("utente_id", utenteId)
        .eq("estado", "ativa")
        .order("cronica", { ascending: false })
        .order("criado_em"),
    ]).then(([a, m]) => {
      if (!vivo) return;
      setAlergias((a.data as Alergia[] | null) ?? []);
      setMeds((m.data as Med[] | null) ?? []);
    });
    return () => {
      vivo = false;
    };
  }, [utenteId, ativo]);
  return { alergias, meds };
}

export function BarraUtente({
  utente,
  clinico,
  identificacao = true,
}: {
  utente: UtenteDb;
  clinico: boolean;
  /** false: a idade e o sexo já estão noutro sítio (cabeçalho da ficha). */
  identificacao?: boolean;
}) {
  const t = useT();
  const tb = t.barraUtente;
  const { alergias, meds } = useClinicoUtente(utente.id, clinico);
  const anos = idade(utente.data_nascimento);
  const dados = [
    identificacao && anos !== null ? tb.anos(anos) : null,
    identificacao
      ? utente.sexo === "F"
        ? tb.feminino
        : utente.sexo === "M"
          ? tb.masculino
          : null
      : null,
    utente.numero_sns ? `${tb.sns} ${utente.numero_sns}` : null,
    utente.subsistema
      ? `${utente.subsistema}${utente.numero_beneficiario ? ` ${utente.numero_beneficiario}` : ""}`
      : null,
  ].filter(Boolean) as string[];

  return (
    <div className="mt-2 space-y-2">
      {(dados.length > 0 || identificacao) && (
        <p className="text-sm text-muted-foreground">
          {dados.length ? dados.join(" · ") : tb.semDados}
        </p>
      )}
      {clinico && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {alergias === null ? null : alergias.length === 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-muted-foreground">
              {tb.semAlergias}
            </span>
          ) : (
            alergias.map((a) => (
              <span
                key={a.id}
                className="inline-flex items-center gap-1 rounded-full bg-state-alert/10 px-2.5 py-1 font-medium text-state-alert"
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                {tb.alergia(a.substancia)}
                {a.gravidade === "grave" ? ` · ${tb.grave}` : ""}
              </span>
            ))
          )}
          {meds && meds.length > 0 && (
            <span className="inline-flex flex-wrap items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-foreground">
              <Pill className="h-3.5 w-3.5" aria-hidden />
              <span className="sr-only">{tb.medicacao}: </span>
              {meds
                .slice(0, 4)
                .map((m) => [m.dci, m.dosagem].filter(Boolean).join(" "))
                .join(" · ")}
              {meds.length > 4 ? ` · ${tb.mais(meds.length - 4)}` : ""}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
