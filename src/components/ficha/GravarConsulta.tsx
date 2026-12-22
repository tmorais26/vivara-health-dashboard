// Gravar a consulta para a IA preparar um rascunho do diário (S/O/A/P).
// Antes de gravar, o profissional confirma que o utente foi informado e concordou (fica registado).
// A gravação vai para um armazenamento temporário e é apagada logo depois de transcrita.
// O rascunho preenche os campos do diário; o profissional revê, edita e só então guarda.
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  estadoTranscricao,
  iniciarRascunhoIa,
  verificarRascunhoIa,
} from "@/lib/rascunho-ia.functions";
import type { UtenteDb } from "@/lib/dados";
import { useT } from "@/lib/i18n";
import { useSessao } from "@/lib/sessao";

export type Soap = { s: string; o: string; a: string; p: string };

type Fase = "pronto" | "a_gravar" | "a_enviar" | "a_processar" | "erro";

export function GravarConsulta({
  utente,
  consultaId,
  onRascunho,
}: {
  utente: UtenteDb;
  consultaId: string;
  onRascunho: (rascunhoId: string, conteudo: Soap) => void;
}) {
  const t = useT().rascunhoIa;
  const { atual } = useSessao();
  const [fase, setFase] = useState<Fase>("pronto");
  const [consentiu, setConsentiu] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const partes = useRef<Blob[]>([]);
  const relogio = useRef<ReturnType<typeof setInterval> | null>(null);
  const vivo = useRef(true);
  const [configurada, setConfigurada] = useState<boolean | null>(null);
  useEffect(() => {
    estadoTranscricao()
      .then((r) => setConfigurada(r.configurada))
      .catch(() => setConfigurada(false));
  }, []);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
      if (relogio.current) clearInterval(relogio.current);
      rec.current?.stream.getTracks().forEach((x) => x.stop());
    };
  }, []);

  async function comecar() {
    setErro(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tipo = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((x) =>
        MediaRecorder.isTypeSupported(x),
      );
      const r = new MediaRecorder(stream, {
        ...(tipo ? { mimeType: tipo } : {}),
        audioBitsPerSecond: 32000,
      });
      partes.current = [];
      r.ondataavailable = (e) => e.data.size && partes.current.push(e.data);
      r.onstop = () => void enviar(r.mimeType || "audio/webm");
      r.start(5000);
      rec.current = r;
      setSegundos(0);
      relogio.current = setInterval(() => setSegundos((x) => x + 1), 1000);
      setFase("a_gravar");
    } catch {
      setErro(t.semMicrofone);
      setFase("erro");
    }
  }

  function terminar() {
    if (relogio.current) clearInterval(relogio.current);
    rec.current?.stop();
    rec.current?.stream.getTracks().forEach((x) => x.stop());
  }

  async function enviar(mime: string) {
    if (!atual) return;
    setFase("a_enviar");
    const id = crypto.randomUUID();
    const ext = mime.includes("mp4") ? "m4a" : "webm";
    const caminho = `${utente.espaco_id}/${utente.id}/${id}.${ext}`;
    const audio = new Blob(partes.current, { type: mime.split(";")[0] });
    partes.current = [];
    const { error: eR } = await supabase.from("rascunhos_ia").insert({
      id,
      espaco_id: utente.espaco_id,
      utente_id: utente.id,
      consulta_id: consultaId,
      autor_id: atual.id,
      consentimento_texto: t.consentimento,
      audio_path: caminho,
    });
    if (eR) return falhar(t.erroEnviar);
    const { error: eU } = await supabase.storage
      .from("gravacoes")
      .upload(caminho, audio, { contentType: audio.type });
    if (eU) return falhar(t.erroEnviar);
    const r = await iniciarRascunhoIa({ data: { rascunhoId: id } }).catch(() => null);
    if (!r || r.estado !== "a_processar")
      return falhar(r?.estado === "nao_configurado" ? t.naoConfigurado : t.erroTranscrever);
    setFase("a_processar");
    // Pergunta de 5 em 5 segundos, até 10 minutos.
    for (let i = 0; i < 120 && vivo.current; i++) {
      await new Promise((ok) => setTimeout(ok, 5000));
      const v = await verificarRascunhoIa({ data: { rascunhoId: id } }).catch(() => null);
      if (v?.estado === "pendente") {
        setFase("pronto");
        setConsentiu(false);
        return onRascunho(id, v.conteudo);
      }
      if (v && v.estado !== "a_processar") return falhar(t.erroTranscrever);
    }
    if (vivo.current) falhar(t.demorou);
  }

  function falhar(msg: string) {
    if (!vivo.current) return;
    setErro(msg);
    setFase("erro");
  }

  const mmss = `${String(Math.floor(segundos / 60)).padStart(2, "0")}:${String(segundos % 60).padStart(2, "0")}`;

  if (configurada === null) return null;
  if (!configurada)
    return (
      <p className="mb-3 rounded-xl border border-dashed border-border bg-background px-3 py-2.5 text-[11px] text-muted-foreground">
        {t.naoConfigurado}
      </p>
    );

  return (
    <div className="mb-3 rounded-xl border border-dashed border-border bg-background px-3 py-2.5">
      {fase === "pronto" || fase === "erro" ? (
        <div className="space-y-2">
          <label className="flex items-start gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={consentiu}
              onChange={(e) => setConsentiu(e.target.checked)}
              className="mt-0.5 accent-foreground"
            />
            <span>{t.consentimento}</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!consentiu}
              onClick={() => void comecar()}
              className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background disabled:opacity-40"
            >
              <Mic className="h-3.5 w-3.5" />
              {t.gravar}
            </button>
            <span className="text-[11px] text-muted-foreground">{t.ajuda}</span>
          </div>
          {erro && (
            <p role="alert" className="text-xs text-state-alert">
              {erro}
            </p>
          )}
        </div>
      ) : fase === "a_gravar" ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-state-alert">
            <span className="h-2 w-2 animate-pulse rounded-full bg-state-alert" aria-hidden />
            {t.aGravar} {mmss}
          </span>
          <button
            type="button"
            onClick={terminar}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
          >
            <Square className="h-3.5 w-3.5" />
            {t.terminar}
          </button>
        </div>
      ) : (
        <p role="status" className="inline-flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {fase === "a_enviar" ? t.aEnviar : t.aPreparar}
        </p>
      )}
    </div>
  );
}
