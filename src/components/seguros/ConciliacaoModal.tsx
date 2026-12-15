import { useEffect, useMemo, useState } from "react";
import { FileUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Field,
  ModalActions,
  PrimaryButton,
  SecondaryButton,
  SimpleModal,
  inputClass,
} from "@/components/portal/SimpleModal";
import { lerNumero } from "@/lib/marcadores";
import { euros } from "@/lib/faturacao";
import { soData } from "@/lib/dados";
import { useIdioma, useT } from "@/lib/i18n";
import { lerNotaPagamento, type LinhaNota } from "@/lib/notas-pagamento.functions";
import { useErrosCampo } from "@/lib/validacao";

type Candidata = {
  id: string;
  inicio: string;
  valor: number | null;
  copagamento: number | null;
  autorizacao: string | null;
  utentes: { nome: string; numero_beneficiario: string | null } | null;
  emFalta: number;
};

const txt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const norm = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const soDigitos = (s: string | null | undefined) =>
  (s ?? "").replace(/[^0-9a-z]/gi, "").toLowerCase();

// Pontuação de uma linha da nota contra uma consulta em aberto.
function pontuar(l: LinhaNota, c: Candidata): number {
  let p = 0;
  if (l.autorizacao && c.autorizacao && soDigitos(l.autorizacao) === soDigitos(c.autorizacao))
    p += 5;
  const ben = c.utentes?.numero_beneficiario;
  if (l.beneficiario && ben && soDigitos(l.beneficiario) === soDigitos(ben)) p += 3;
  if (l.data && l.data === c.inicio.slice(0, 10)) p += 2;
  const a = norm(l.nome)
    .split(" ")
    .filter((x) => x.length > 2);
  const b = new Set(
    norm(c.utentes?.nome)
      .split(" ")
      .filter((x) => x.length > 2),
  );
  const comuns = a.filter((x) => b.has(x)).length;
  if (a.length && comuns >= Math.min(2, a.length)) p += 2;
  if (Math.abs(l.valor - c.emFalta) < 0.01) p += 1;
  return p;
}

function associar(linhas: LinhaNota[], cands: Candidata[]) {
  const usadas = new Set<string>();
  const ok: { id: string; valor: number }[] = [];
  const sem: LinhaNota[] = [];
  for (const l of linhas) {
    let melhor: Candidata | null = null;
    let pm = 0;
    for (const c of cands) {
      if (usadas.has(c.id)) continue;
      const p = pontuar(l, c);
      if (p > pm) {
        pm = p;
        melhor = c;
      }
    }
    if (melhor && pm >= 3) {
      usadas.add(melhor.id);
      ok.push({ id: melhor.id, valor: l.valor });
    } else sem.push(l);
  }
  return { ok, sem };
}

const paraBase64 = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });

// Registar um pagamento de uma entidade e repartir o valor pelas consultas enviadas.
export function ConciliacaoModal({
  espacoId,
  entidade,
  onClose,
  onRegistado,
}: {
  espacoId: string;
  entidade: { id: string; nome: string } | null;
  onClose: () => void;
  onRegistado: (mensagem: string) => void;
}) {
  const tr = useT().rcm;
  const tv = useT().validacao;
  const ec = useErrosCampo();
  const idioma = useIdioma();
  const [cands, setCands] = useState<Candidata[] | null>(null);
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [referencia, setReferencia] = useState("");
  const [total, setTotal] = useState("");
  const [sel, setSel] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [semPar, setSemPar] = useState<LinhaNota[]>([]);
  const [aLer, setALer] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  useEffect(() => {
    if (!entidade) return;
    setCands(null);
    setSel({});
    setAviso(null);
    setSemPar([]);
    setErro(null);
    setReferencia("");
    setTotal("");
    void (async () => {
      const { data: cs } = await supabase
        .from("consultas")
        .select("id, inicio, valor, copagamento, autorizacao, utentes(nome, numero_beneficiario)")
        .eq("espaco_id", espacoId)
        .eq("entidade_id", entidade.id)
        .eq("regime", "acordo")
        .eq("estado", "realizada")
        .eq("estado_entidade", "enviada")
        .order("inicio");
      const lista = (cs ?? []) as unknown as Omit<Candidata, "emFalta">[];
      const ids = lista.map((c) => c.id);
      const { data: rec } = ids.length
        ? await supabase
            .from("recebimentos_entidade_linhas")
            .select("consulta_id, valor")
            .in("consulta_id", ids)
        : { data: [] as { consulta_id: string; valor: number }[] };
      const soma = new Map<string, number>();
      for (const r of rec ?? [])
        soma.set(r.consulta_id, (soma.get(r.consulta_id) ?? 0) + Number(r.valor));
      setCands(
        lista.map((c) => ({
          ...c,
          emFalta: Math.max(
            Number(c.valor ?? 0) - Number(c.copagamento ?? 0) - (soma.get(c.id) ?? 0),
            0,
          ),
        })),
      );
    })();
  }, [entidade, espacoId]);

  const somaLinhas = useMemo(
    () => Object.values(sel).reduce((s, v) => s + (lerNumero(v) ?? 0), 0),
    [sel],
  );
  const vTotal = lerNumero(total);
  const excede = vTotal !== null && somaLinhas > vTotal + 0.005;

  if (!entidade) return null;

  async function carregarNota(f: File | undefined) {
    if (!f || !cands) return;
    setAviso(null);
    setSemPar([]);
    if (f.size > 8 * 1024 * 1024) return setAviso(tr.ficheiroGrande);
    setALer(true);
    try {
      const r = await lerNotaPagamento({
        data: { espacoId, tipo: f.type, base64: await paraBase64(f) },
      });
      if (r.estado === "nao_configurado") return setAviso(tr.iaNaoConfigurada);
      if (r.estado !== "ok") return setAviso(tr.iaErro);
      const n = r.nota;
      if (n.referencia) setReferencia(n.referencia.slice(0, 80));
      if (/^\d{4}-\d{2}-\d{2}$/.test(n.data)) setData(n.data);
      if (n.valorTotal > 0) setTotal(txt(n.valorTotal));
      const { ok, sem } = associar(n.linhas, cands);
      setSel(Object.fromEntries(ok.map((x) => [x.id, txt(x.valor)])));
      setSemPar(sem);
      setAviso(tr.lida(n.linhas.length, ok.length));
    } catch {
      setAviso(tr.iaErro);
    } finally {
      setALer(false);
    }
  }

  async function registar() {
    if (!entidade) return;
    setErro(null);
    if (
      ec.mostrar({
        valor: vTotal === null || vTotal < 0 ? tv.valorInvalido : excede ? tr.excede : undefined,
      }) ||
      vTotal === null
    )
      return;
    const linhas = Object.entries(sel).map(([consulta_id, v]) => ({
      consulta_id,
      valor: lerNumero(v) ?? 0,
    }));
    if (!linhas.length) return setErro(tr.erro);
    setAGuardar(true);
    const { data: r, error } = await supabase.rpc("registar_recebimento_entidade", {
      p_entidade: entidade.id,
      p_data: data,
      p_referencia: referencia.trim() || null,
      p_valor_total: vTotal,
      p_linhas: linhas,
    });
    setAGuardar(false);
    if (error) return setErro(tr.erro);
    const res = r as { pagas: number; parciais: number };
    onRegistado(tr.registado(res.pagas, res.parciais));
  }

  const alternar = (c: Candidata) =>
    setSel((s) => {
      const n = { ...s };
      if (c.id in n) delete n[c.id];
      else n[c.id] = txt(c.emFalta);
      return n;
    });

  return (
    <SimpleModal
      open
      onClose={onClose}
      title={tr.tituloPagamento(entidade.nome)}
      description={tr.subPagamento}
      width="lg"
    >
      <div className="space-y-3">
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-dashed border-border px-4 py-3 text-sm hover:bg-accent">
          <FileUp className="mt-0.5 h-4 w-4 text-muted-foreground" />
          <span>
            <span className="block text-foreground">{aLer ? tr.aLer : tr.lerNota}</span>
            <span className="block text-[11px] text-muted-foreground">{tr.lerNotaSub}</span>
          </span>
          <input
            type="file"
            className="sr-only"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            disabled={aLer || !cands}
            onChange={(e) => {
              void carregarNota(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {aviso && <p className="text-xs text-muted-foreground">{aviso}</p>}
        {semPar.length > 0 && (
          <div className="rounded-xl border border-border px-3 py-2 text-[11px] text-muted-foreground">
            <p className="text-state-alert">{tr.naoAssociadas(semPar.length)}</p>
            <ul className="mt-1 space-y-0.5">
              {semPar.map((l, i) => (
                <li key={i}>
                  {[l.data, l.nome, l.beneficiario, l.autorizacao, l.descricao]
                    .filter(Boolean)
                    .join(" · ")}{" "}
                  — {euros(l.valor)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={tr.data}>
            <input
              type="date"
              className={inputClass}
              value={data}
              onChange={(e) => setData(e.target.value)}
            />
          </Field>
          <Field label={tr.referencia}>
            <input
              className={inputClass}
              maxLength={80}
              value={referencia}
              onChange={(e) => setReferencia(e.target.value)}
            />
          </Field>
          <Field label={tr.valorRecebido} {...ec.campo("valor")}>
            <input
              className={inputClass}
              inputMode="decimal"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
            />
          </Field>
        </div>

        <div>
          <p className="mb-1 text-[11px] uppercase tracking-wider text-muted-foreground">
            {tr.consultasEmAberto}
          </p>
          {!cands ? (
            <div className="h-16 animate-pulse rounded-xl bg-accent" />
          ) : cands.length === 0 ? (
            <p className="text-xs text-muted-foreground">{tr.semEmAberto}</p>
          ) : (
            <div className="max-h-72 overflow-auto rounded-xl border border-border">
              <table className="w-full text-xs">
                <tbody className="divide-y divide-border">
                  {cands.map((c) => {
                    const marcada = c.id in sel;
                    return (
                      <tr key={c.id}>
                        <td className="w-8 px-3 py-1.5">
                          <input
                            type="checkbox"
                            aria-label={c.utentes?.nome ?? c.id}
                            className="h-4 w-4 accent-foreground"
                            checked={marcada}
                            onChange={() => alternar(c)}
                          />
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5">
                          {soData(c.inicio, idioma)}
                        </td>
                        <td className="px-2 py-1.5">
                          {c.utentes?.nome ?? "—"}
                          <span className="block text-[10px] text-muted-foreground">
                            {[c.utentes?.numero_beneficiario, c.autorizacao]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </td>
                        <td className="tabular whitespace-nowrap px-2 py-1.5 text-right text-muted-foreground">
                          {tr.emFalta} {euros(c.emFalta)}
                        </td>
                        <td className="w-28 px-3 py-1.5">
                          <input
                            aria-label={`${c.utentes?.nome ?? ""} · ${tr.aReceber}`}
                            className={`${inputClass} py-1`}
                            inputMode="decimal"
                            disabled={!marcada}
                            value={sel[c.id] ?? ""}
                            onChange={(e) => setSel((s) => ({ ...s, [c.id]: e.target.value }))}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className={`mt-2 text-xs ${excede ? "text-state-alert" : "text-muted-foreground"}`}>
            {tr.somaLinhas(euros(somaLinhas))}
            {vTotal !== null && ` · ${tr.naoAtribuido(euros(vTotal - somaLinhas))}`}
            {excede && ` · ${tr.excede}`}
          </p>
        </div>
        {erro && <p className="text-sm text-state-alert">{erro}</p>}
      </div>
      <ModalActions>
        <SecondaryButton onClick={onClose}>{tr.cancelar}</SecondaryButton>
        <PrimaryButton
          disabled={aGuardar || !Object.keys(sel).length || vTotal === null || excede}
          onClick={() => void registar()}
        >
          {tr.registar}
        </PrimaryButton>
      </ModalActions>
    </SimpleModal>
  );
}
