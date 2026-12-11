// Definições › Assinatura e vinheta: imagens usadas no PDF das declarações.
import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, PenLine, Stamp, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  BUCKET_IDENTIDADE,
  TAMANHO_MAX_IMAGEM,
  identidadeParaPdf,
  imagemDeFicheiro,
  lerIdentidade,
  type IdentidadeProfissional,
  type ImagemPdf,
} from "@/lib/identidade-profissional";
import { gerarDocumentoPdf, guardarPdf } from "@/lib/documentos";
import { useT } from "@/lib/i18n";
import { e_clinico, useSessao } from "@/lib/sessao";

type Tipo = "assinatura" | "vinheta";

const caminho = (tipo: Tipo, path: string | null) =>
  tipo === "assinatura" ? { assinatura_path: path } : { vinheta_path: path };

export function IdentidadeProfissionalCard() {
  const t = useT().identidade;
  const { user, atual, perfil } = useSessao();
  const clinico = e_clinico(atual);
  const [id, setId] = useState<IdentidadeProfissional | null>(null);
  const [imagens, setImagens] = useState<Record<Tipo, ImagemPdf | null>>({
    assinatura: null,
    vinheta: null,
  });
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<Tipo | "preview" | null>(null);

  const carregar = useCallback(async () => {
    if (!user) return;
    const reg = await lerIdentidade(user.id);
    setId(reg);
    const baixar = async (path: string | null) => {
      if (!path) return null;
      const { data } = await supabase.storage.from(BUCKET_IDENTIDADE).download(path);
      return data ? imagemDeFicheiro(data).catch(() => null) : null;
    };
    const [assinatura, vinheta] = await Promise.all([
      baixar(reg?.assinatura_path ?? null),
      baixar(reg?.vinheta_path ?? null),
    ]);
    setImagens({ assinatura, vinheta });
  }, [user]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function enviar(tipo: Tipo, f: File) {
    if (!user) return;
    setMsg(null);
    if (!["image/png", "image/jpeg"].includes(f.type))
      return setMsg({ ok: false, texto: t.formato });
    if (f.size > TAMANHO_MAX_IMAGEM) return setMsg({ ok: false, texto: t.tamanho });
    setOcupado(tipo);
    const ext = f.type === "image/png" ? "png" : "jpg";
    const path = `${user.id}/${tipo}-${Date.now()}.${ext}`;
    const antigo = id?.[`${tipo}_path`] ?? null;
    const up = await supabase.storage
      .from(BUCKET_IDENTIDADE)
      .upload(path, f, { contentType: f.type, upsert: true });
    if (up.error) {
      setOcupado(null);
      return setMsg({ ok: false, texto: t.erro });
    }
    const { error } = await supabase.from("identidade_profissional").upsert({
      user_id: user.id,
      ...caminho(tipo, path),
      atualizado_em: new Date().toISOString(),
    });
    if (antigo && antigo !== path) await supabase.storage.from(BUCKET_IDENTIDADE).remove([antigo]);
    setOcupado(null);
    if (error) return setMsg({ ok: false, texto: t.erro });
    setMsg({ ok: true, texto: t.guardado });
    void carregar();
  }

  async function remover(tipo: Tipo) {
    if (!user || !id) return;
    const path = id[`${tipo}_path`];
    if (path) await supabase.storage.from(BUCKET_IDENTIDADE).remove([path]);
    await supabase
      .from("identidade_profissional")
      .update({ ...caminho(tipo, null), atualizado_em: new Date().toISOString() })
      .eq("user_id", user.id);
    void carregar();
  }

  async function alternar(campo: "usar_assinatura" | "usar_vinheta", v: boolean) {
    if (!user) return;
    // Atualiza já o ecrã; o servidor confirma a seguir.
    setId((x) =>
      x
        ? { ...x, [campo]: v }
        : {
            user_id: user.id,
            assinatura_path: null,
            vinheta_path: null,
            usar_assinatura: true,
            usar_vinheta: true,
            atualizado_em: new Date().toISOString(),
            [campo]: v,
          },
    );
    await supabase.from("identidade_profissional").upsert({
      user_id: user.id,
      ...(campo === "usar_assinatura" ? { usar_assinatura: v } : { usar_vinheta: v }),
      atualizado_em: new Date().toISOString(),
    });
    void carregar();
  }

  async function preVisualizar() {
    if (!user) return;
    setOcupado("preview");
    try {
      const ident = await identidadeParaPdf(user.id);
      const { bytes } = await gerarDocumentoPdf(
        {
          id: "00000000-exemplo",
          titulo: t.exemploTitulo,
          corpo: t.exemploCorpo,
          emitido_em: new Date().toISOString(),
          cabecalho: {
            nome: perfil?.nome || atual?.nome_exibicao || "",
            funcao: perfil?.especialidade || atual?.profissao || "",
            cedula: clinico ? perfil?.cedula_profissional || null : null,
            local: atual?.espaco.nome ?? "",
            espaco: atual?.espaco.nome ?? "",
          },
        },
        { ...ident, verificacao: "exemplo", carimbo: clinico },
      );
      guardarPdf(bytes, "declaracao-exemplo.pdf");
    } finally {
      setOcupado(null);
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-surface-raised px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Stamp className="mt-0.5 h-4 w-4 text-muted-foreground" />
          <div>
            <h2 className="text-sm font-medium text-foreground">{t.titulo}</h2>
            <p className="mt-0.5 max-w-xl text-[11px] text-muted-foreground">{t.sub}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void preVisualizar()}
          disabled={ocupado !== null}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-xs hover:bg-accent disabled:opacity-50"
        >
          <Eye className="h-3.5 w-3.5" />
          {t.preVisualizar}
        </button>
      </div>

      <div className={`mt-4 grid gap-3 ${clinico ? "sm:grid-cols-2" : ""}`}>
        <Caixa
          icone={<PenLine className="h-3.5 w-3.5" />}
          titulo={t.assinatura}
          ajuda={t.assinaturaAjuda}
          imagem={imagens.assinatura}
          usar={id?.usar_assinatura ?? true}
          onUsar={(v) => void alternar("usar_assinatura", v)}
          onFicheiro={(f) => void enviar("assinatura", f)}
          onRemover={() => void remover("assinatura")}
          ocupado={ocupado === "assinatura"}
        />
        {clinico && (
          <Caixa
            icone={<Stamp className="h-3.5 w-3.5" />}
            titulo={t.vinheta}
            ajuda={t.vinhetaAjuda}
            imagem={imagens.vinheta}
            usar={id?.usar_vinheta ?? true}
            onUsar={(v) => void alternar("usar_vinheta", v)}
            onFicheiro={(f) => void enviar("vinheta", f)}
            onRemover={() => void remover("vinheta")}
            ocupado={ocupado === "vinheta"}
            semImagem={perfil?.cedula_profissional ? t.semVinhetaCarimbo : t.semVinhetaSemCedula}
          />
        )}
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground">{t.aviso}</p>
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`mt-2 text-xs ${msg.ok ? "text-state-ok" : "text-state-alert"}`}
        >
          {msg.texto}
        </p>
      )}
    </section>
  );
}

function Caixa({
  icone,
  titulo,
  ajuda,
  imagem,
  usar,
  onUsar,
  onFicheiro,
  onRemover,
  ocupado,
  semImagem,
}: {
  icone: React.ReactNode;
  titulo: string;
  ajuda: string;
  imagem: ImagemPdf | null;
  usar: boolean;
  onUsar: (v: boolean) => void;
  onFicheiro: (f: File) => void;
  onRemover: () => void;
  ocupado: boolean;
  semImagem?: string;
}) {
  const t = useT().identidade;
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="rounded-xl border border-border p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
        {icone}
        {titulo}
      </div>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{ajuda}</p>
      <div className="mt-3 flex h-24 items-center justify-center rounded-lg border border-dashed border-border bg-white">
        {imagem ? (
          <img src={imagem.dataUrl} alt={titulo} className="max-h-20 max-w-[90%] object-contain" />
        ) : (
          <span className="px-3 text-center text-[11px] text-neutral-500">
            {semImagem ?? t.semImagem}
          </span>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          ref={ref}
          type="file"
          accept="image/png,image/jpeg"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onFicheiro(f);
          }}
        />
        <button
          type="button"
          onClick={() => ref.current?.click()}
          disabled={ocupado}
          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] hover:bg-accent disabled:opacity-50"
        >
          <Upload className="h-3 w-3" />
          {ocupado ? t.aEnviar : imagem ? t.substituir : t.carregar}
        </button>
        {imagem && (
          <button
            type="button"
            onClick={onRemover}
            className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] hover:bg-accent"
          >
            <Trash2 className="h-3 w-3" />
            {t.remover}
          </button>
        )}
        <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-foreground">
          <input type="checkbox" checked={usar} onChange={(e) => onUsar(e.target.checked)} />
          {t.usar}
        </label>
      </div>
    </div>
  );
}
