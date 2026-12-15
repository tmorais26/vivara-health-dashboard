import { useCallback, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Globe } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { CAMPO_COM_ERRO, ErroCampo, inputClass } from "@/components/portal/SimpleModal";
import { membrosDoEspaco, rotuloMembro, type MembroDb } from "@/lib/dados";
import { euros } from "@/lib/faturacao";
import { useT } from "@/lib/i18n";
import { e_admin, e_clinico, useSessao } from "@/lib/sessao";
import { useErrosCampo } from "@/lib/validacao";

const SLUG = /^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$/;
const sugerir = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

// Configuração da marcação online. A administração configura tudo; cada profissional decide se aparece.
export function MarcacaoOnlineCard() {
  const t = useT();
  const tm = t.marcacaoConfig;
  const tv = t.validacao;
  const ec = useErrosCampo();
  const sessao = useSessao();
  const atual = sessao.atual;
  const admin = e_admin(atual);
  const [f, setF] = useState({
    ligada: false,
    slug: "",
    auto: false,
    antecedencia: "12",
    dias: "60",
    mensagem: "",
    alteracao: "24",
    regra: "qualquer",
  });
  const [servicos, setServicos] = useState<Tables<"servicos">[]>([]);
  const [membros, setMembros] = useState<MembroDb[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [copiado, setCopiado] = useState(false);

  const espacoId = atual?.espaco_id;
  // O formulário só é preenchido ao abrir (ou ao mudar de espaço), para não perder o que se escreve.
  useEffect(() => {
    if (!atual) return;
    const e = atual.espaco;
    setF({
      ligada: e.marcacao_online,
      slug: e.slug ?? sugerir(e.nome),
      auto: e.marcacao_auto,
      antecedencia: String(e.marcacao_antecedencia_h),
      dias: String(e.marcacao_dias),
      mensagem: e.marcacao_mensagem ?? "",
      alteracao: String(e.alteracao_ate_h),
      regra: e.marcacao_regra ?? "qualquer",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [espacoId]);

  const carregar = useCallback(async () => {
    if (!espacoId) return;
    const [{ data: s }, ms] = await Promise.all([
      supabase
        .from("servicos")
        .select("*")
        .eq("espaco_id", espacoId)
        .eq("ativo", true)
        .order("nome"),
      membrosDoEspaco(espacoId),
    ]);
    setServicos(s ?? []);
    setMembros(ms);
  }, [espacoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (!atual) return null;
  // Só clínicas (e cada médico da clínica); médicos individuais não têm agendamento online.
  if (atual.espaco.tipo !== "clinica") {
    if (!admin) return null;
    return (
      <section className="flex items-start gap-3 rounded-2xl border border-border bg-surface-raised px-5 py-4">
        <Globe className="mt-0.5 h-4 w-4 text-muted-foreground" />
        <div>
          <h2 className="text-sm font-medium text-foreground">{tm.titulo}</h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{tm.soClinicas}</p>
        </div>
      </section>
    );
  }
  const profissionais = membros.filter(
    (m) => m.estado === "ativo" && (m.funcao === "medico" || m.funcao === "profissional"),
  );
  const eu = membros.find((m) => m.id === atual.id);
  const link = `${typeof window !== "undefined" ? window.location.origin : ""}/marcar/${atual.espaco.slug ?? f.slug}`;

  async function guardar() {
    if (!atual) return;
    setMsg(null);
    const ant = Number(f.antecedencia);
    const dias = Number(f.dias);
    const alt = Number(f.alteracao);
    if (
      ec.mostrar({
        slug: SLUG.test(f.slug) ? undefined : tm.slugInvalido,
        antecedencia: ant >= 0 && ant <= 168 ? undefined : tv.entre(0, 168),
        dias: dias >= 1 && dias <= 180 ? undefined : tv.entre(1, 180),
        alteracao: alt >= 0 && alt <= 168 ? undefined : tv.entre(0, 168),
      })
    )
      return;
    const { data: gravado, error } = await supabase
      .from("espacos")
      .update({
        marcacao_online: f.ligada,
        slug: f.slug,
        marcacao_auto: f.auto,
        marcacao_antecedencia_h: ant,
        marcacao_dias: dias,
        marcacao_mensagem: f.mensagem.trim() || null,
        alteracao_ate_h: alt,
        marcacao_regra: f.regra,
      })
      .eq("id", atual.espaco_id)
      .select("id");
    if (error)
      return setMsg({
        ok: false,
        texto: /unique|duplicate/i.test(error.message) ? tm.slugOcupado : tm.erro,
      });
    if (!gravado?.length) return setMsg({ ok: false, texto: tm.erro });
    await sessao.recarregar();
    setMsg({ ok: true, texto: tm.guardado });
  }

  async function servicoOnline(s: Tables<"servicos">, v: boolean) {
    setServicos((xs) => xs.map((x) => (x.id === s.id ? { ...x, online: v } : x)));
    const { error } = await supabase.from("servicos").update({ online: v }).eq("id", s.id);
    if (error) void carregar();
  }

  async function membroOnline(m: MembroDb, v: boolean) {
    setMembros((xs) => xs.map((x) => (x.id === m.id ? { ...x, marcacao_online: v } : x)));
    const { error } = await supabase.rpc("definir_marcacao_membro", { p_membro: m.id, p_ligar: v });
    if (error) void carregar();
  }

  // Profissional sem administração: só decide se aparece.
  if (!admin) {
    if (!e_clinico(atual) || !atual.espaco.marcacao_online || !eu) return null;
    return (
      <section className="rounded-2xl border border-border bg-surface-raised px-5 py-4">
        <label className="flex items-center justify-between gap-4">
          <span>
            <span className="flex items-center gap-2 text-sm text-foreground">
              <Globe className="h-4 w-4 text-muted-foreground" />
              {tm.aparecer}
            </span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">
              {tm.aparecerAjuda}
            </span>
          </span>
          <input
            type="checkbox"
            className="h-4 w-4 accent-foreground"
            checked={eu.marcacao_online}
            onChange={(e) => void membroOnline(eu, e.target.checked)}
          />
        </label>
      </section>
    );
  }

  const rot = { medico: t.ficha.medico, administrativo: t.ficha.administrativo };
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface-raised">
      <header className="flex items-start gap-3 border-b border-border px-5 py-4">
        <Globe className="mt-0.5 h-4 w-4 text-muted-foreground" />
        <div>
          <h2 className="text-sm font-medium text-foreground">{tm.titulo}</h2>
          <p className="text-[11px] text-muted-foreground">{tm.sub}</p>
        </div>
      </header>
      <div className="space-y-4 px-5 py-4">
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            className="h-4 w-4 accent-foreground"
            checked={f.ligada}
            onChange={(e) => setF({ ...f, ligada: e.target.checked })}
          />
          {tm.ligar}
        </label>

        <div
          data-erro-campo={ec.erros.slug ? "true" : undefined}
          className={ec.erros.slug ? CAMPO_COM_ERRO : ""}
          onChangeCapture={() => ec.limpar("slug")}
        >
          <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
            {tm.endereco}
          </span>
          <div className="mt-1 flex items-center gap-1 text-sm">
            <span className="shrink-0 text-muted-foreground">/marcar/</span>
            <input
              className={inputClass}
              value={f.slug}
              maxLength={50}
              onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase() })}
            />
          </div>
          <ErroCampo texto={ec.erros.slug} />
        </div>

        <label className="block text-[11px] uppercase tracking-wider text-muted-foreground">
          {tm.regra}
          <select
            className={`${inputClass} mt-1 normal-case tracking-normal`}
            value={f.regra}
            onChange={(e) => setF({ ...f, regra: e.target.value })}
          >
            {(["qualquer", "meu_medico", "primeira_livre"] as const).map((r) => (
              <option key={r} value={r}>
                {tm.regras[r]}
              </option>
            ))}
          </select>
          <span className="mt-1 block normal-case tracking-normal">{tm.regraAjuda}</span>
        </label>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-[11px] uppercase tracking-wider text-muted-foreground">
            {tm.modo}
            <select
              className={`${inputClass} mt-1 normal-case tracking-normal`}
              value={f.auto ? "auto" : "pedido"}
              onChange={(e) => setF({ ...f, auto: e.target.value === "auto" })}
            >
              <option value="pedido">{tm.modoPedido}</option>
              <option value="auto">{tm.modoAuto}</option>
            </select>
          </label>
          <label
            data-erro-campo={ec.erros.antecedencia ? "true" : undefined}
            onChangeCapture={() => ec.limpar("antecedencia")}
            className={`${ec.erros.antecedencia ? CAMPO_COM_ERRO : ""} block text-[11px] uppercase tracking-wider text-muted-foreground`}
          >
            {tm.antecedencia}
            <input
              className={`${inputClass} mt-1`}
              inputMode="numeric"
              value={f.antecedencia}
              onChange={(e) => setF({ ...f, antecedencia: e.target.value })}
            />
            <ErroCampo texto={ec.erros.antecedencia} />
          </label>
          <label
            data-erro-campo={ec.erros.dias ? "true" : undefined}
            onChangeCapture={() => ec.limpar("dias")}
            className={`${ec.erros.dias ? CAMPO_COM_ERRO : ""} block text-[11px] uppercase tracking-wider text-muted-foreground`}
          >
            {tm.janela}
            <input
              className={`${inputClass} mt-1`}
              inputMode="numeric"
              value={f.dias}
              onChange={(e) => setF({ ...f, dias: e.target.value })}
            />
            <ErroCampo texto={ec.erros.dias} />
          </label>
        </div>
        <label
          data-erro-campo={ec.erros.alteracao ? "true" : undefined}
          onChangeCapture={() => ec.limpar("alteracao")}
          className={`${ec.erros.alteracao ? CAMPO_COM_ERRO : ""} block text-[11px] uppercase tracking-wider text-muted-foreground sm:w-1/3`}
        >
          {tm.alteracao}
          <input
            className={`${inputClass} mt-1`}
            inputMode="numeric"
            value={f.alteracao}
            onChange={(e) => setF({ ...f, alteracao: e.target.value })}
          />
          <ErroCampo texto={ec.erros.alteracao} />
        </label>
        <label className="block text-[11px] uppercase tracking-wider text-muted-foreground">
          {tm.mensagem}
          <input
            className={`${inputClass} mt-1 normal-case tracking-normal`}
            maxLength={500}
            placeholder={tm.mensagemExemplo}
            value={f.mensagem}
            onChange={(e) => setF({ ...f, mensagem: e.target.value })}
          />
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void guardar()}
            className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
          >
            {tm.guardar}
          </button>
          {atual.espaco.marcacao_online && atual.espaco.slug && (
            <>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(link).catch(() => undefined);
                  setCopiado(true);
                  setTimeout(() => setCopiado(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-xs hover:bg-accent"
              >
                {copiado ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiado ? tm.copiado : tm.copiar}
              </button>
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-xs hover:bg-accent"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {tm.verPagina}
              </a>
            </>
          )}
          {msg && (
            <span className={`text-xs ${msg.ok ? "text-state-ok" : "text-state-alert"}`}>
              {msg.texto}
            </span>
          )}
        </div>

        <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
          <div>
            <h3 className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {tm.servicos}
            </h3>
            {servicos.length === 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">{tm.semServicos}</p>
            ) : (
              <ul className="mt-1 space-y-1">
                {servicos.map((s) => (
                  <li key={s.id}>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-foreground"
                        checked={s.online}
                        onChange={(e) => void servicoOnline(s, e.target.checked)}
                      />
                      {s.nome}{" "}
                      <span className="text-[11px] text-muted-foreground">
                        · {s.duracao_min} min · {euros(Number(s.preco))}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {tm.profissionais}
            </h3>
            <ul className="mt-1 space-y-1">
              {profissionais.map((m) => (
                <li key={m.id}>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-foreground"
                      checked={m.marcacao_online}
                      onChange={(e) => void membroOnline(m, e.target.checked)}
                    />
                    {rotuloMembro(m, rot)}
                  </label>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[11px] text-muted-foreground">{tm.precisaHorario}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
