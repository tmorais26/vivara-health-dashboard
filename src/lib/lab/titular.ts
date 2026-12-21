// ─── De quem é a análise ─────────────────────────────
// O nome do titular, quando o documento o traz ("Nome: …", "Utente: …",
// "Exmº. Senhor" seguido do nome). Lido só no telemóvel e nunca guardado:
// serve apenas para confirmar que a análise é da pessoa da conta.
const PARTICULAS = new Set(["de", "da", "do", "das", "dos", "e", "d"]);
const semAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const tokensNome = (s: string) =>
  semAcentos(s)
    .toLowerCase()
    .split(/[^a-z']+/)
    .filter((t) => t.length > 1 && !PARTICULAS.has(t));

function pareceNome(s: string): string | null {
  const limpo = s
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+(nif|nº|n\.º|idade|sexo|data|processo|cc|bi|tel|telefone)\b.*$/i, "")
    .trim();
  if (limpo.length < 5 || limpo.length > 60 || /\d/.test(limpo)) return null;
  const palavras = limpo.split(" ");
  if (palavras.length < 2 || palavras.length > 7) return null;
  const ok = palavras.every(
    (p) => /^[A-ZÀ-Ý][A-Za-zÀ-ÿ'’-]*$/.test(p) || PARTICULAS.has(p.toLowerCase()),
  );
  return ok && tokensNome(limpo).length >= 2 ? limpo : null;
}

/** Nome do titular no documento, se houver (nas primeiras linhas). */
export function detectarTitular(lines: string[]): string | null {
  const topo = lines.slice(0, 60);
  for (let i = 0; i < topo.length; i++) {
    const l = topo[i].trim();
    const rot = l.match(
      /^(?:nome(?:\s+do\s+(?:utente|paciente|doente))?|utente|paciente|doente)\s*[:\-–]\s*(.+)$/i,
    );
    if (rot) {
      const n = pareceNome(rot[1]);
      if (n) return n;
    }
    const ex = l.match(
      /^ex(?:m|celent)[a-zºª.]*\s*(?:\(?[ao]\)?\s*)?(?:senhor|senhora|sr|sra)\.?[aª]?\s*(.*)$/i,
    );
    if (ex) {
      const n = pareceNome(ex[1]) ?? (topo[i + 1] ? pareceNome(topo[i + 1]) : null);
      if (n) return n;
    }
  }
  return null;
}

/** O nome do documento é o da conta? "sim" (primeiro nome e mais um), "nao", ou "incerto". */
export function mesmoTitular(nomeDoc: string, nomeConta: string): "sim" | "nao" | "incerto" {
  const d = tokensNome(nomeDoc),
    c = tokensNome(nomeConta);
  if (!d.length || !c.length) return "incerto";
  const comuns = c.filter((t) => d.includes(t)).length;
  if (d[0] === c[0] && comuns >= 2) return "sim";
  if (c.length === 1 && d[0] === c[0]) return "incerto";
  if (comuns >= 2) return "sim";
  return comuns === 0 ? "nao" : "incerto";
}
