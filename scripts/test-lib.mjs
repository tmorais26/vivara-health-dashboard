// Testes dos módulos que produzem números de saúde: leitura de análises e
// idade biológica. Correr com `npm run test:lib`.
//
// Todos os valores aqui são inventados, na estrutura dos documentos reais.
import { build } from "esbuild";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "vivara-test-"));
const bundle = async (entry, name) => {
  const out = join(dir, name);
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", external: ["pdfjs-dist"], outfile: out, logLevel: "silent" });
  return import(out);
};
const { parseLine, parseValues, reconvert, setLinePages, linhaDeDatas, valoresAnteriores, detectarTitular, mesmoTitular } = await bundle("src/lib/lab-parse.ts", "lab-parse.mjs");
const { toCanonical, convertRef, MARKER_UNITS } = await bundle("src/lib/lab-units.ts", "lab-units.mjs");
const { phenoAge } = await bundle("src/lib/bioage.ts", "bioage.mjs");
const { answer } = await bundle("src/lib/assistant-rules.ts", "assistant.mjs");
const { searchConditions, CONDITION_LIST } = await bundle("src/lib/conditions.ts", "conditions.mjs");
const { monthGrid, dayKey, shiftMonth } = await bundle("src/lib/calendar.ts", "calendar.mjs");
const { validateSignup } = await bundle("src/lib/consent.validate.ts", "consent-validate.mjs");
const { normalizeCode, isCodeFormat, referralParams, doctorSignupLink, asReferralResult } = await bundle("src/lib/referral.ts", "referral.mjs");
const nutri = await bundle("src/lib/nutrition.rules.ts", "nutrition.mjs");
const { DEMO_GUIDANCE } = await bundle("src/lib/nutrition.demo.ts", "nutrition-demo.mjs");
const { validateGenInput } = await bundle("src/lib/nutrition.input.ts", "nutrition-input.mjs");
const { SIGNUP_CHECKBOXES, DOC_VERSIONS } = await bundle("src/lib/consent.config.ts", "consent-config.mjs");
const clinic = await bundle("src/lib/clinic.ts", "clinic.mjs");
const clinicPdf = await bundle("src/lib/clinic.pdf.ts", "clinic-pdf.mjs");
const cons = await bundle("src/lib/consultas.ts", "consultas.mjs");
const pag = await bundle("src/lib/pagamentos.ts", "pagamentos.mjs");
const sub = await bundle("src/lib/subscricao.ts", "subscricao.mjs");
const levar = await bundle("src/lib/levar-consulta.ts", "levar.mjs");
const store = await bundle("src/lib/patient.store.ts", "patient-store.mjs");
const ciclo = await bundle("src/lib/ciclo.ts", "ciclo.mjs");
const lock = await bundle("src/lib/bloqueio.ts", "bloqueio.mjs");
const wd = await bundle("src/lib/whoop.dados.ts", "whoop-dados.mjs");
const med = await bundle("src/lib/medidas.ts", "medidas.mjs");
const sc = await bundle("src/lib/score.ts", "score.mjs");
const rep = await bundle("src/lib/repetida.ts", "repetida.mjs");
const info = await bundle("src/lib/marcadores.info.ts", "marcadores-info.mjs");
const aviso = await bundle("src/lib/whoop.aviso.ts", "whoop-aviso.mjs");
const plano = await bundle("src/lib/plano.ts", "plano.mjs");

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { console.log(`  ✗ ${name}\n      ${e.message.split("\n")[0]}`); process.exitCode = 1; }
};
const one = (line) => parseLine(line);

console.log("Leitura de análises");
test("nome e valor na mesma linha", () => {
  const r = one("Glicose em jejum 98 mg/dL 70 - 99");
  assert.equal(r.marker, "Glicose"); assert.equal(r.value, "98"); assert.equal(r.ref, "70 – 99");
});
test("vírgula decimal", () => assert.equal(one("Hemoglobina 13,4 g/dL 12.0 - 15.5").value, "13.4"));
test("código de exame antes do nome não é lido como outro marcador", () => {
  const r = one("B12.4 Glicose 98 mg/dL 70 - 99");
  assert.equal(r.marker, "Glicose"); assert.equal(r.value, "98");
});
test("'Rácio Colesterol / HDL' não é lido como colesterol", () => assert.equal(one("Racio Colesterol total / HDL 3.5"), null));
test("a unidade desmente o nome: HbA1c não vira Hemoglobina", () => {
  const r = one("Hemoglobina A1c 5,7 % < 5.7");
  assert.equal(r.marker, "HbA1c"); assert.equal(r.value, "5.7");
});
test("'Hemoglobina Alc' com unidade de hemoglobina não é reconhecida", () => assert.equal(one("Hemoglobina Alc 5,7 g/dL"), null));
test("mU/L não é confundido com U/L", () => {
  const r = one("TSH 2,10 mU/L 0.55 - 4.78");
  assert.equal(r.marker, "TSH"); assert.equal(r.value, "2.10");
});
test("valor sem separador decimal fica marcado para confirmar", () => assert.equal(one("Hemoglobina Alc 57 % <57").suspect, true));
test("sinónimo com acento (Proteína C Reativa), convertido para mg/L com o original guardado", () => {
  const r = one("Proteína C Reativa 0,12 mg/dL < 0,50");
  assert.equal(r.marker, "PCR-us");
  assert.equal(r.unit, "mg/L"); assert.equal(r.value, "1.2");
  assert.equal(r.origValue, "0.12"); assert.equal(r.origUnit, "mg/dL");
  assert.equal(r.ref, "< 5"); assert.equal(r.origRef, "< 0.50");
});

console.log("Unidades de laboratórios diferentes");
const conv = (line, marker, unit, value, origUnit) => {
  const r = one(line);
  assert.ok(r, `não leu: ${line}`);
  assert.equal(r.marker, marker); assert.equal(r.unit, unit); assert.equal(r.value, value);
  assert.equal(r.origUnit, origUnit);
};
test("Vitamina D em nmol/L passa a ng/mL", () => conv("25-OH Vitamina D 62,4 nmol/L 75 - 250", "Vitamina D", "ng/mL", "25", "nmol/L"));
test("Glicose em mmol/L passa a mg/dL", () => conv("Glicose 5,2 mmol/L 3,9 - 5,6", "Glicose", "mg/dL", "93.7", "mmol/L"));
test("Colesterol total em mmol/L passa a mg/dL", () => conv("Colesterol total 5,0 mmol/L < 5,2", "Colesterol total", "mg/dL", "193", "mmol/L"));
test("HbA1c em mmol/mol (IFCC) passa a %", () => conv("Hemoglobina A1c 39 mmol/mol", "HbA1c", "%", "5.72", "mmol/mol"));
test("Creatinina em µmol/L passa a mg/dL", () => conv("Creatinina 70 µmol/L 45 - 84", "Creatinina", "mg/dL", "0.792", "µmol/L"));
test("Estradiol em pmol/L passa a pg/mL", () => conv("Estradiol 140 pmol/L", "Estradiol", "pg/mL", "38.1", "pmol/L"));
test("T4 livre em pmol/L passa a ng/dL", () => conv("T4 livre 15 pmol/L 12 - 22", "T4 livre", "ng/dL", "1.17", "pmol/L"));
test("na unidade de referência não há conversão nem «original»", () => {
  const r = one("25-OH Vitamina D 31 ng/mL 30 - 100");
  assert.equal(r.value, "31"); assert.equal(r.unit, "ng/mL"); assert.equal(r.origUnit, undefined);
});
test("Lp(a) em nmol/L não se converte (depende do método): fica para revisão", () => assert.equal(one("Lipoproteína (a) 75 nmol/L"), null));
test("sem unidade no documento: assume a de referência e pede confirmação", () => {
  const r = one("Vitamina D 30");
  assert.equal(r.unit, "ng/mL"); assert.equal(r.unitAssumed, true);
});
test("a referência é convertida com o valor; se não der, fica vazia", () => {
  assert.equal(convertRef("3,9 - 5,6", 18.016), "70.3 - 101");
  assert.equal(convertRef("< 5", 38.67), "< 193");
  assert.equal(convertRef("ver relatório 1 2 3", 2), "");
});
test("corrigir o valor original recalcula o convertido", () => {
  const r = one("Glicose 5,2 mmol/L");
  const fixed = reconvert(r, "6,1");
  assert.equal(fixed.origValue, "6,1"); assert.equal(fixed.value, "110");
});
test("todos os marcadores reconhecidos têm unidade de referência", () => {
  const markers = new Set(parseValues([
    "Estradiol 40 pg/mL", "FSH 7 mUI/mL", "TSH 2 mUI/L", "Ferritina 80 ng/mL", "Glicose 90 mg/dL",
  ]).map((v) => v.marker));
  for (const m of markers) assert.ok(MARKER_UNITS[m], m);
  assert.equal(toCanonical("Marcador inventado", 1, "mg/dL").status, "no-rule");
});

console.log("Formato de duas linhas (Joaquim Chaves)");
const jc = parseValues([
  "Hemoglobina", "15,1 / 15,4", "15,3 g/dL 13,0-16,5",
  "Eritrócitos", "5,11 / 5,02", "5,20 x10^12/L 4,30-6,40",
  "Linfócitos", "3,1 [46,5] / 3,0 [44,7]", "3,0 [43,1] x10^9/L [%] 0,8-4,0",
  "Albumina", "66,6 [4,7] % [g/dL] 47,8-65,0 [3,4-4,8]",
  "Alfa-1-Globulina", "2,8 [0,2] % [g/dL] 2,7-6,3 [0,2-0,4]",
  "Imunoglobulina G - IgG", "1105 mg/dL 600-1600",
]);
const by = Object.fromEntries(jc.map((v) => [v.marker, v]));
test("salta os resultados anteriores e apanha o desta colheita", () => assert.equal(by["Hemoglobina"].value, "15.3"));
test("unidades x10^12/L", () => assert.equal(by["Eritrócitos"].unit, "x10^12/L"));
test("linfócitos absolutos, não a percentagem entre parênteses", () => assert.equal(by["Linfócitos"].value, "3.0"));
test("albumina em g/dL a partir do valor entre parênteses retos", () => {
  assert.equal(by["Albumina"].value, "4.7"); assert.equal(by["Albumina"].unit, "g/dL"); assert.equal(by["Albumina"].ref, "3.4 – 4.8");
});
test("as fracções da electroforese ficam em %", () => assert.equal(by["Alfa-1-Globulina"].unit, "%"));

console.log("Idade biológica (PhenoAge)");
// Referência independente pelo caminho longo do artigo, via mortality score.
const ref = (alb, creat, gluc, crp, lym, mcv, rdw, alp, wbc, age) => {
  const xb = -19.9067 - 0.0336 * alb + 0.0095 * creat + 0.1953 * gluc + 0.0954 * Math.log(crp) - 0.012 * lym + 0.0268 * mcv + 0.3306 * rdw + 0.00188 * alp + 0.0554 * wbc + 0.0804 * age;
  const M = 1 - Math.exp((-1.51714 * Math.exp(xb)) / 0.0076927);
  return 141.50225 + Math.log(-0.00553 * Math.log(1 - M)) / 0.090165;
};
const V = (rows) => rows.map(([name, value, unit]) => ({ name, value, unit }));
const panel = V([["Albumina", 4.4, "g/dL"], ["Creatinina", 0.82, "mg/dL"], ["Glicose", 98, "mg/dL"], ["PCR-us", 1.2, "mg/L"], ["Linfócitos", 2.0, "x10^9/L"], ["VGM", 88, "fL"], ["RDW", 13.1, "%"], ["Fosfatase alcalina", 68, "U/L"], ["Leucócitos", 6.2, "x10^9/L"]]);
test("coincide com a fórmula pelo caminho longo", () => {
  const r = phenoAge(panel, 47);
  assert.equal(r.status, "ok");
  assert.ok(Math.abs(r.age - ref(44, 0.82 * 88.4, 98 / 18.016, 0.12, (2.0 / 6.2) * 100, 88, 13.1, 68, 6.2, 47)) < 0.06);
});
test("perfil de risco dá idade biológica superior à real", () => {
  const r = phenoAge(V([["Albumina", 3.8, "g/dL"], ["Creatinina", 1.25, "mg/dL"], ["Glicose", 122, "mg/dL"], ["PCR-us", 9, "mg/L"], ["Linfócitos", 1.7, "x10^9/L"], ["VGM", 96, "fL"], ["RDW", 15.5, "%"], ["Fosfatase alcalina", 110, "U/L"], ["Leucócitos", 9.5, "x10^9/L"]]), 60);
  assert.ok(r.age > 60);
});
test("com marcadores em falta não calcula e diz quais faltam", () => {
  const r = phenoAge(V([["Albumina", 4.4, "g/dL"], ["Leucócitos", 6.2, "x10^9/L"]]), 40);
  assert.equal(r.status, "missing"); assert.ok(r.missing.includes("Creatinina") && !r.missing.includes("Albumina"));
});
test("unidade impossível não é calculada", () => {
  const bad = panel.map((v) => (v.name === "Creatinina" ? { ...v, value: 82 } : v)); // 82 mg/dL = 7249 µmol/L
  const r = phenoAge(bad, 47);
  assert.equal(r.status, "missing"); assert.deepEqual(r.invalid, ["Creatinina"]);
});
test("aceita as unidades do SI sem converter", () => {
  const si = V([["Albumina", 44, "g/L"], ["Creatinina", 72.5, "µmol/L"], ["Glicose", 5.44, "mmol/L"], ["PCR-us", 0.12, "mg/dL"], ["Linfócitos", 2.0, "x10^9/L"], ["VGM", 88, "fL"], ["RDW", 13.1, "%"], ["Fosfatase alcalina", 68, "U/L"], ["Leucócitos", 6.2, "x10^9/L"]]);
  assert.ok(Math.abs(phenoAge(si, 47).age - phenoAge(panel, 47).age) < 0.15);
});
test("idade fora do intervalo do modelo", () => assert.equal(phenoAge(panel, 17).status, "age"));

console.log("Assistente (sem modelo de linguagem)");
const facts = {
  today: "2026-04-27",
  appts: [
    { id: "c1", iso: "2026-05-12T14:30:00", titlePt: "Discussão sobre TRH", titleEn: "HRT discussion" },
    { id: "c2", iso: "2026-05-20T10:00:00", titlePt: "Colheita de sangue", titleEn: "Blood draw" },
    { id: "c0", iso: "2026-04-22T10:00:00", titlePt: "Revisão trimestral", titleEn: "Quarterly review" },
  ],
  reminders: [{ day: "2026-05-12", time: null, text: "levar a lista de medicação" }],
  docs: [
    { id: "d1", iso: "2026-04-22", lab: "Synlab", titlePt: "Painel completo", titleEn: "Full panel", markers: ["Estradiol", "ApoB"] },
    { id: "d2", iso: "2025-12-06", lab: "CUF", titlePt: "Painel completo", titleEn: "Full panel", markers: ["Estradiol"] },
  ],
  unread: [{ titlePt: "Análise nova", titleEn: "New lab result" }],
  supplements: [{ namePt: "Berberina 500 mg", nameEn: "Berberine 500 mg", whenPt: "19:00", whenEn: "7 pm" }],
  conditions: ["Hipotiroidismo"],
};
const ask = (q, lang = "pt") => answer(q, facts, lang);
test("próxima consulta diz quem marcou", () => {
  const r = ask("Quando é a minha próxima consulta?");
  assert.match(r.text, /12 mai 2026 às 14:30/); assert.match(r.text, /marcada pelo médico/); assert.doesNotMatch(r.text, /administrativ/);
});
test("última consulta", () => assert.match(ask("qual foi a última consulta").text, /22 abr 2026/));
test("exame de um ano sem documentos diz que não há e mostra os que há", () => {
  const r = ask("Mostra-me o meu exame de 2020");
  assert.match(r.text, /Não encontro nenhum exame de 2020/); assert.equal(r.actions.length, 2);
});
test("exame de um ano com documento abre o documento", () => {
  const r = ask("mostra o exame de 2025");
  assert.deepEqual(r.actions[0].to, { route: "documento", docId: "d2" });
});
test("marcador devolve o documento e não o valor", () => {
  const r = ask("Em que exames tenho o ApoB?");
  assert.match(r.text, /ApoB aparece/); assert.doesNotMatch(r.text, /\d+ mg/);
});
test("lembretes aparecem como do utente", () => assert.match(ask("os meus lembretes").text, /a clínica não os vê/));
test("novidades listam o que está por ler", () => assert.match(ask("o que há de novo?").text, /Análise nova/));
test("plano de hoje", () => assert.match(ask("que suplementos tomo hoje").text, /Berberina/));
test("condições registadas", () => assert.match(ask("que condições tenho").text, /Hipotiroidismo/));
for (const q of ["Como estão as minhas análises?", "O meu estradiol está baixo?", "Devo tomar mais magnésio?", "Isto é grave?", "o que significa HbA1c", "Está tudo normal?", "Is my result good?", "Should I worry?", "how are my results"]) {
  test(`recusa interpretação: «${q}»`, () => {
    const r = ask(q, /[a-z]/.test(q) && /should|good|how/.test(q) ? "en" : "pt");
    assert.match(r.text, /médico|doctor/); assert.equal(r.actions.length, 0);
  });
}
test("pergunta de consulta não é confundida com interpretação", () => assert.match(ask("when is my next appointment", "en").text, /12 May 2026/));
test("pergunta desconhecida devolve a ajuda", () => assert.match(ask("qual é a capital da França").text, /Posso ajudar/));

console.log("Condições e calendário");
test("pesquisa sem acentos e por prefixo", () => assert.equal(searchConditions("hipotir")[0].pt, "Hipotiroidismo"));
test("pesquisa em inglês", () => assert.ok(searchConditions("asthma").some((c) => c.pt === "Asma")));
test("sem resultados devolve vazio", () => assert.equal(searchConditions("zzzzqq").length, 0));
test("lista sem duplicados", () => assert.equal(new Set(CONDITION_LIST.map((c) => c[0])).size, CONDITION_LIST.length));
test("grelha do mês tem 42 dias e começa à segunda", () => {
  const g = monthGrid(2026, 4); // maio de 2026 começa a uma sexta
  assert.equal(g.length, 42); assert.equal(g[0].key, "2026-04-27"); assert.equal(g[4].key, "2026-05-01"); assert.equal(g[4].inMonth, true); assert.equal(g[0].inMonth, false);
});
test("chave do dia não depende do fuso", () => assert.equal(dayKey(new Date(2026, 4, 12, 23, 59)), "2026-05-12"));
test("mudar de mês passa o ano", () => assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, month: 0 }));

// ── Criar conta e consentimentos ──
const okSignup = {
  name: "Ana Teste", email: "Ana@Example.com ", password: "palavra-passe", invite: "",
  checks: { "signup-age": true, "signup-legal": true, "signup-health": true, "signup-marketing": false }, lang: "pt",
};
test("registo válido passa e normaliza o email", () => {
  const { input, errors } = validateSignup(okSignup);
  assert.deepEqual(errors, {});
  assert.equal(input.email, "ana@example.com");
});
test("as três caixas obrigatórias são exigidas, a de novidades não", () => {
  for (const id of ["signup-age", "signup-legal", "signup-health"]) {
    const { errors } = validateSignup({ ...okSignup, checks: { ...okSignup.checks, [id]: false } });
    assert.equal(errors[id], "required", id);
  }
  assert.deepEqual(validateSignup({ ...okSignup, checks: { ...okSignup.checks, "signup-marketing": true } }).errors, {});
});
test("caixas só contam se forem exatamente true", () => {
  const { errors } = validateSignup({ ...okSignup, checks: { "signup-age": "true", "signup-legal": 1, "signup-health": true } });
  assert.equal(errors["signup-age"], "required");
  assert.equal(errors["signup-legal"], "required");
});
test("email inválido, palavra-passe curta e nome vazio dão erro no campo", () => {
  const { errors } = validateSignup({ ...okSignup, name: "  ", email: "nao-e-email", password: "1234567" });
  assert.deepEqual(errors, { name: "required", email: "invalid", password: "too_short" });
});
test("código e convite nunca bloqueiam o registo: formato errado é ignorado, certo fica normalizado", () => {
  for (const bad of ["<script>", "VIVARA-2026", "VIV-K7M2-9QX0"]) {
    const r = validateSignup({ ...okSignup, invite: bad });
    assert.deepEqual(r.errors, {}, bad);
    assert.equal(r.input.invite, "", bad);
  }
  const ok = validateSignup({ ...okSignup, invite: " viv k7m2 9qxa ", convite: "0F8FAD5B-D9CB-469F-A165-70867728950E" });
  assert.deepEqual(ok.errors, {});
  assert.equal(ok.input.invite, "VIV-K7M2-9QXA");
  assert.equal(ok.input.convite, "0f8fad5b-d9cb-469f-a165-70867728950e");
  assert.equal(validateSignup({ ...okSignup, convite: "nao-e-uuid" }).input.convite, "");
});
test("texto das caixas é o aprovado (PT)", () => {
  const pt = Object.fromEntries(SIGNUP_CHECKBOXES.map((c) => [c.id, c.text.pt]));
  assert.equal(pt["signup-age"], "Tenho 18 anos ou mais.");
  assert.equal(pt["signup-legal"], "Li e aceito os Termos de Serviço e tomei conhecimento da Política de Privacidade.");
  assert.equal(pt["signup-health"], "Dou o meu consentimento explícito para a Vivara tratar os meus dados de saúde (análises, exames e registos que carregar) para me prestar o serviço. Posso retirar o consentimento a qualquer momento.");
  assert.equal(pt["signup-marketing"], "Quero receber novidades da Vivara por email.");
  assert.deepEqual(SIGNUP_CHECKBOXES.map((c) => c.required), [true, true, true, false]);
  assert.deepEqual(DOC_VERSIONS, { terms: "termos-v1", privacy: "privacidade-v1" });
});

// ── Programa de recomendação (partes puras) ──
test("normalizeCode aceita minúsculas, espaços e sem hífenes; recusa 0/O/1/I", () => {
  assert.equal(normalizeCode("viv-k7m2-9qxa"), "VIV-K7M2-9QXA");
  assert.equal(normalizeCode("VIVK7M29QXA"), "VIV-K7M2-9QXA");
  assert.equal(normalizeCode("VIV-K7L2-9QXA"), "VIV-K7L2-9QXA"); // L é permitido
  for (const bad of ["", "VIV-K7M2-9QXO", "VIV-K7M2-9QX1", "VIV-K7M2-9QXI", "VIV-K7M2-9QX0", "VIV-K7M2-9QX", "VIV-K7M2-9QXAA", "ABC-K7M2-9QXA"]) assert.equal(normalizeCode(bad), "", bad);
  assert.ok(isCodeFormat("VIV-K7M2-9QXA")); assert.ok(!isCodeFormat("viv-k7m2-9qxa"));
});
test("?codigo= e ?convite= do endereço, já validados", () => {
  assert.deepEqual(referralParams("?codigo=viv-k7m2-9qxa&convite=0f8fad5b-d9cb-469f-a165-70867728950e"),
    { codigo: "VIV-K7M2-9QXA", convite: "0f8fad5b-d9cb-469f-a165-70867728950e" });
  assert.deepEqual(referralParams("?codigo=lixo&convite=123"), { codigo: "", convite: "" });
  assert.deepEqual(referralParams(""), { codigo: "", convite: "" });
});
test("ligação para o registo de médicos leva o código", () => {
  assert.equal(doctorSignupLink("VIV-K7M2-9QXA", "https://portal.vivara.pt"), "https://portal.vivara.pt/auth?codigo=VIV-K7M2-9QXA");
});
test("só os resultados conhecidos das funções do portal são aceites", () => {
  for (const r of ["ok", "codigo_invalido", "convite_invalido", "proprio_codigo", "nao_aplicavel", "ja_usado", "fora_do_registo"]) assert.equal(asReferralResult(r), r);
  assert.equal(asReferralResult("outra coisa"), null);
  assert.equal(asReferralResult(null), null);
});

// ── Orientação nutricional: regras de segurança ──
const R = (name, value, unit, date = "2026-04-22") => ({ name, value, unit, date });
const okMarkers = [R("LDL-C", 118, "mg/dL"), R("HbA1c", 5.7, "%"), R("Vitamina D", 48, "ng/mL"), R("TFG estimada", 92, "mL/min")];
const baseGate = { markers: okMarkers, conditions: [], pregnantOrBreastfeeding: false, age: 47 };
test("barreira: dados sem nada crítico deixam gerar", () => assert.deepEqual(nutri.gate(baseGate), []));
test("barreira: marcador em zona crítica bloqueia (HbA1c 6,8 %, TFG 45)", () => {
  const r = nutri.gate({ ...baseGate, markers: [...okMarkers, R("HbA1c", 6.8, "%", "2026-05-01"), R("TFG estimada", 45, "mL/min", "2026-05-01")] });
  assert.deepEqual(r.map((x) => x.marker).sort(), ["HbA1c", "TFG estimada"]);
});
test("barreira: conta o valor MAIS RECENTE de cada marcador", () => {
  const r = nutri.gate({ ...baseGate, markers: [R("HbA1c", 7.1, "%", "2025-01-01"), R("HbA1c", 5.6, "%", "2026-04-01")] });
  assert.equal(r.filter((x) => x.kind === "critical").length, 0);
});
test("barreira: condições sensíveis, gravidez e menores bloqueiam", () => {
  for (const c of ["Diabetes tipo 2", "Doença renal crónica", "Anorexia nervosa", "Doença celíaca", "Gravidez"]) {
    assert.ok(nutri.gate({ ...baseGate, conditions: [c] }).some((x) => x.kind === "condition"), c);
  }
  assert.deepEqual(nutri.gate({ ...baseGate, conditions: ["Rinite alérgica", "Enxaqueca"] }), []);
  assert.ok(nutri.gate({ ...baseGate, pregnantOrBreastfeeding: true }).some((x) => x.kind === "pregnancy"));
  assert.ok(nutri.gate({ ...baseGate, age: 16 }).some((x) => x.kind === "minor"));
});
test("barreira: sem marcadores ligados à alimentação não gera", () => {
  assert.ok(nutri.gate({ ...baseGate, markers: [R("TSH", 2, "mUI/L")] }).some((x) => x.kind === "no-markers"));
});
test("o que vai para a IA: só marcadores nutricionais, faixa etária, sem condições nem identificação", () => {
  const input = nutri.selectAiInput([...okMarkers, R("TSH", 2, "mUI/L")], { age: 47, sex: "F", bmi: 25.24, waistCm: 82 }, "pt");
  assert.deepEqual(input.markers.map((m) => m.name), ["HbA1c", "LDL-C", "Vitamina D"]);
  assert.equal(input.ageBand, "40-49"); assert.equal(input.bmi, 25.2);
  const txt = JSON.stringify(input);
  for (const no of ["47", "TSH", "TFG", "Maria", "email", "conditions", "medica"]) assert.ok(!txt.includes(`"${no}`) && !txt.includes(no === "47" ? ":47" : no), no);
});
test("a mesma entrada dá sempre o mesmo hash (ordem dos marcadores não importa)", async () => {
  const a = nutri.selectAiInput(okMarkers, { age: 47, sex: "F", bmi: 25.2, waistCm: 82 }, "pt");
  const b = nutri.selectAiInput([...okMarkers].reverse(), { age: 47, sex: "F", bmi: 25.2, waistCm: 82 }, "pt");
  assert.equal(await nutri.inputHash(a), await nutri.inputHash(b));
  const c = nutri.selectAiInput([...okMarkers, R("Ferritina", 70, "ng/mL")], { age: 47, sex: "F", bmi: 25.2, waistCm: 82 }, "pt");
  assert.notEqual(await nutri.inputHash(a), await nutri.inputHash(c));
});
const item = (over = {}) => ({ tipo: "privilegiar", alimento: "Leguminosas", marcador: "LDL-C", porque: "Fibra solúvel.", ...over });
test("resposta: rejeita doses, suplementos, medicação e diagnósticos", () => {
  const bad = [
    { porque: "Tome 1000 UI por dia." }, { alimento: "Ómega-3 em cápsulas" }, { porque: "Um suplemento de ferro ajuda." },
    { porque: "Fale sobre a metformina." }, { porque: "Pode deixar de tomar a estatina." }, { porque: "Isto indica pré-diabetes." },
    { porque: "O diagnóstico provável é..." }, { porque: "Ajuste a dose." }, { alimento: "Magnésio 400 mg" },
  ];
  for (const b of bad) assert.ok(nutri.checkOutput({ itens: [item(b)], nota: "" }, ["LDL-C"]).some((p) => p.kind === "banned"), JSON.stringify(b));
});
test("resposta: rejeita marcadores que não foram enviados, vazia ou longa demais", () => {
  assert.ok(nutri.checkOutput({ itens: [item({ marcador: "TSH" })], nota: "" }, ["LDL-C"]).some((p) => p.kind === "unknown-marker"));
  assert.deepEqual(nutri.checkOutput({ itens: [], nota: "" }, ["LDL-C"]), [{ kind: "empty" }]);
  assert.ok(nutri.checkOutput({ itens: Array.from({ length: 13 }, () => item()), nota: "" }, ["LDL-C"]).some((p) => p.kind === "too-many"));
  assert.ok(nutri.checkOutput({ itens: [item({ porque: "x".repeat(300) })], nota: "" }, ["LDL-C"]).some((p) => p.kind === "too-long"));
});
test("resposta: texto normal passa (inclui «insulina» como marcador e porções do dia a dia)", () => {
  assert.deepEqual(nutri.checkOutput({ itens: [item({ marcador: "Insulina", porque: "Ajuda a estabilizar a glicose e a insulina." }), item({ alimento: "Peixe gordo duas a três vezes por semana" })], nota: "Não substitui o seu médico." }, ["LDL-C", "Insulina"]), []);
});
test("a orientação de demonstração passa nas mesmas verificações (PT e EN)", () => {
  const sent = ["LDL-C", "ApoB", "PCR-us", "Insulina", "HbA1c", "Colesterol total"];
  assert.deepEqual(nutri.checkOutput(DEMO_GUIDANCE.pt, sent), []);
  assert.deepEqual(nutri.checkOutput(DEMO_GUIDANCE.en, sent), []);
});
test("pedido vindo do telemóvel: descarta lixo e limita tamanhos", () => {
  const v = validateGenInput({
    markers: [{ name: "LDL-C", value: 118, unit: "mg/dL", date: "2026-04-22" }, { name: "", value: 1, date: "2026-01-01" }, { name: "X", value: "a", date: "2026-01-01" }, { name: "Y", value: 1, date: "ontem" }],
    conditions: ["Rinite", 3], pregnantOrBreastfeeding: "sim", profile: { age: 500, sex: "X", bmi: 25 }, lang: "fr",
  });
  assert.equal(v.markers.length, 1); assert.deepEqual(v.conditions, ["Rinite"]);
  assert.equal(v.pregnantOrBreastfeeding, false); assert.equal(v.profile.age, null); assert.equal(v.profile.sex, null); assert.equal(v.lang, "pt");
});

console.log("A minha clínica");
test("NIF: dígito de controlo", () => {
  assert.equal(clinic.isValidNif("123456789"), true);
  assert.equal(clinic.isValidNif("123 456 789"), true);
  assert.equal(clinic.isValidNif("123456780"), false);
  assert.equal(clinic.isValidNif("12345678"), false);
  assert.equal(clinic.isValidNif("504426290"), true);
});
test("dados: campos vazios aceites, NIF e SNS inválidos recusados, normaliza espaços", () => {
  const ok = clinic.validateMeusDados({ nif: " 123 456 789 ", numeroSns: "", seguro: "  Médis  ", numeroBeneficiario: "" });
  assert.equal(ok.ok, true); assert.equal(ok.dados.nif, "123456789"); assert.equal(ok.dados.seguro, "Médis");
  const bad = clinic.validateMeusDados({ nif: "111111111", numeroSns: "12345", seguro: "x".repeat(121) });
  assert.equal(bad.ok, false); assert.equal(bad.erros.nif, "nif"); assert.equal(bad.erros.numeroSns, "sns"); assert.equal(bad.erros.seguro, "longo");
  assert.equal(clinic.validateMeusDados(null).ok, true);
});
test("demonstração (documentos): tipos permitidos e texto para o PDF", () => {
  const d = clinic.demoClinica(new Date("2026-12-01T09:02:00Z"));
  assert.ok(d.documentos.every((x) => clinic.DOC_TIPOS_UTENTE.includes(x.tipo)));
  assert.ok(d.documentos.every((x) => clinic.DEMO_DOC_BODY[x.id]));
});
test("PDF: troca caracteres que a fonte não tem", () => {
  assert.equal(clinicPdf.winAnsiSafe("Ação → ok ✓ “sim” 5 €"), "Ação -> ok ? “sim” 5 €");
});

console.log("Consultas e marcação");
test("datas em Lisboa: dia certo à volta da meia-noite e na mudança de hora", () => {
  assert.equal(cons.lisbonDayKey("2026-07-01T23:30:00Z"), "2026-07-02"); // verão: UTC+1
  assert.equal(cons.lisbonDayKey("2026-01-01T23:30:00Z"), "2026-01-01"); // inverno: UTC+0
  assert.equal(cons.lisbonToIso("2026-07-02", "09:00"), "2026-07-02T08:00:00.000Z");
  assert.equal(cons.lisbonToIso("2026-01-15", "09:00"), "2026-01-15T09:00:00.000Z");
  assert.equal(cons.lisbonToIso("2026-03-29", "12:00"), "2026-03-29T11:00:00.000Z"); // dia em que a hora muda
  assert.equal(cons.addDaysKey("2026-03-28", 2), "2026-03-30");
  assert.equal(cons.addDaysKey("2026-12-31", 1), "2027-01-01");
  assert.equal(cons.diffDaysKey("2026-03-01", "2026-04-01"), 31);
});
test("janela de vagas: 14 dias, no máximo 31 por pedido e nunca além do limite", () => {
  assert.deepEqual(cons.windowRange("2026-12-01", 14), { de: "2026-12-01", ate: "2026-12-14" });
  assert.equal(cons.windowRange("2026-12-01", 99).ate, "2026-12-31");
  assert.equal(cons.windowRange("2026-12-01", 14, "2026-12-10").ate, "2026-12-10");
});
test("faixa de dias: dias sem vagas ficam vazios, horas agrupadas pelo dia de Lisboa", () => {
  const slots = [cons.lisbonToIso("2026-12-03", "09:30"), cons.lisbonToIso("2026-12-03", "09:00"), cons.lisbonToIso("2026-12-05", "15:00")];
  const strip = cons.dayStrip("2026-12-01", "2026-12-07", slots);
  assert.equal(strip.length, 7);
  assert.deepEqual(strip.filter((d) => d.slots.length).map((d) => d.key), ["2026-12-03", "2026-12-05"]);
  assert.equal(strip.find((d) => d.key === "2026-12-03").slots[0], cons.lisbonToIso("2026-12-03", "09:00"));
});
test("erros do servidor viram o texto certo", () => {
  assert.equal(cons.classifyError("Esta vaga já não está disponível. Escolha outra."), "vaga");
  assert.equal(cons.classifyError("Demasiados pedidos. Contacte diretamente a clínica."), "demasiados");
  assert.equal(cons.classifyError("A sua conta não está ligada a esta clínica"), "sem_ligacao");
  assert.equal(cons.classifyError("Esta consulta já não pode ser alterada por aqui. Contacte o consultório."), "nao_alteravel");
  assert.equal(cons.classifyError("Ligação inválida"), "ligacao");
  assert.equal(cons.classifyError("boom"), "outro");
  assert.equal(cons.classifyError(null), "outro");
  for (const k of ["vaga", "demasiados", "sem_ligacao", "outro"]) assert.ok(cons.ERRO_TEXT[k].pt && cons.ERRO_TEXT[k].en);
});
test("minhas_consultas_app: lê as linhas, ignora lixo, «nao_vem» é desmarcada e link http é descartado", () => {
  const row = (o) => ({ consulta_id: "c1", espaco_nome: "Clínica", espaco_slug: "clinica", profissional: "Dra. A", inicio: "2026-12-10T10:00:00Z", duracao_min: 30, tipo: "video", estado: "agendada", confirmacao: "pendente", video_link: "https://meet.example.com/x", token: "t1", pode_alterar: true, pode_cancelar: true, ...o });
  const r = cons.asConsultas([row({}), row({ consulta_id: "c2", token: "t2", confirmacao: "nao_vem", video_link: "http://x.com" }), row({ inicio: "ontem" }), null, { x: 1 }, row({ token: undefined })]);
  assert.equal(r.length, 2);
  assert.equal(r[0].videoLink, "https://meet.example.com/x"); assert.equal(r[0].tipo, "video"); assert.equal(r[0].podeAlterar, true);
  assert.equal(r[1].confirmacao, "desmarcada"); assert.equal(r[1].videoLink, null);
  assert.deepEqual(cons.asConsultas("x"), []);
  assert.equal(cons.asConsultas([row({ espaco_slug: null })])[0].clinicaSlug, null);
});
test("próximas e anteriores: a que está a decorrer conta como próxima; canceladas vão para anteriores", () => {
  const c = (id, inicio, estado = "agendada") => ({ id, inicio, duracaoMin: 30, estado });
  const now = new Date("2026-12-01T14:40:00Z");
  const { upcoming, past } = cons.splitConsultasApp([c("futura", "2026-12-10T10:00:00Z"), c("agora", "2026-12-01T14:30:00Z"), c("acabou", "2026-12-01T14:00:00Z"),
    c("velha", "2026-11-01T10:00:00Z", "realizada"), c("cancelada", "2026-12-05T10:00:00Z", "cancelada")], now);
  assert.deepEqual(upcoming.map((x) => x.id), ["agora", "futura"]);
  assert.deepEqual(past.map((x) => x.id), ["cancelada", "acabou", "velha"]);
});
test("pedidos, clínicas e página de marcação: leitura defensiva", () => {
  const p = cons.asPedidos([{ pedido_id: "p1", espaco_nome: "C", profissional: "P", servico: "S", inicio: "2026-12-10T10:00:00Z", estado: "pendente" }, { pedido_id: "p2", estado: "outro", inicio: "2026-12-10T10:00:00Z" }]);
  assert.equal(p.length, 1); assert.equal(p[0].estado, "pendente");
  const k = cons.asClinicas([{ espaco_id: "e1", nome: "A", slug: "a", marcacao_online: true, marcacao_auto: false }, { espaco_id: "e2", nome: "B", slug: "b", marcacao_online: false, marcacao_auto: false }, { nome: "sem id" }]);
  assert.deepEqual(k.map((x) => x.marcacaoOnline), [true, false]);
  const pg = cons.asPaginaMarcacao({ espaco: "A", mensagem: " ", auto: true, dias: 9999, servicos: [{ id: "s", nome: "Consulta", duracao: 45, preco: 60 }, { id: "x" }], profissionais: [{ id: "m", nome: "Dra. A", profissao: "Médica" }] });
  assert.equal(pg.dias, 365); assert.equal(pg.mensagem, null); assert.equal(pg.servicos.length, 1); assert.equal(pg.servicos[0].preco, 60); assert.equal(pg.profissionais.length, 1);
  assert.equal(cons.asPaginaMarcacao(null), null);
  assert.equal(pg.regra, "qualquer"); assert.equal(pg.bloqueio, null);
  const reg = cons.asPaginaMarcacao({ regra: "meu_medico", bloqueio: "sem_medico", servicos: [], profissionais: [] });
  assert.equal(reg.regra, "meu_medico"); assert.equal(reg.bloqueio, "sem_medico");
  assert.equal(cons.asPaginaMarcacao({ regra: "outra", bloqueio: "x", servicos: [], profissionais: [] }).regra, "qualquer");
  assert.equal(cons.asPaginaMarcacao({ servicos: [{ id: "s", nome: "Sem preço", duracao: 30, preco: null }], profissionais: [] }).servicos[0].preco, null);
});
test("marcar_app: só 'marcada' e 'pendente' são respostas válidas", () => {
  assert.deepEqual(cons.asMarcar({ estado: "marcada", token: "t" }), { estado: "marcada", token: "t" });
  assert.deepEqual(cons.asMarcar({ estado: "pendente", token: null }), { estado: "pendente", token: null });
  assert.equal(cons.asMarcar({ estado: "xpto" }), null);
  assert.equal(cons.asMarcar(null), null);
});
test("link da videoconsulta: só https sem espaços", () => {
  assert.equal(cons.safeVideoLink("https://meet.example.com/abc"), "https://meet.example.com/abc");
  assert.equal(cons.safeVideoLink("http://meet.example.com/abc"), null);
  assert.equal(cons.safeVideoLink("javascript:alert(1)"), null);
  assert.equal(cons.safeVideoLink("https://a b"), null);
  assert.equal(cons.safeVideoLink(null), null);
});

console.log("Pagamentos");
test("meus_pagamentos_app: valores em texto ou número, token só nos pendentes válidos, lixo fora", () => {
  const T = "11111111-1111-4111-8111-111111111111";
  const r = pag.asPagamentos([
    { espaco_nome: "C", descricao: "Consulta", valor: "60.50", estado: "pendente", token: T, criado_em: "2026-11-20T10:00:00Z", expira_em: "2026-12-05T23:59:00Z" },
    { espaco_nome: "C", descricao: "Antiga", valor: 80, estado: "pago", token: T, criado_em: "2026-10-01T10:00:00Z", expira_em: null },
    { espaco_nome: "C", descricao: "Sem token", valor: 10, estado: "pendente", token: "abc", criado_em: "2026-11-21T10:00:00Z" },
    { estado: "pago", valor: "x", criado_em: "2026-11-21T10:00:00Z" }, { estado: "cancelado", valor: 1, criado_em: "2026-11-21T10:00:00Z" }, null,
  ]);
  assert.equal(r.length, 3);
  assert.equal(r[0].valor, 60.5); assert.equal(r[0].token, T);
  assert.equal(r[1].token, null);
  const { porPagar, historico } = pag.splitPagamentos(r);
  assert.deepEqual(porPagar.map((x) => x.descricao), ["Consulta"]);
  assert.deepEqual(historico.map((x) => x.descricao), ["Sem token", "Antiga"]);
});
test("link de pagamento: PORTAL_URL + /pagar/ + token; recusa tokens inválidos", () => {
  assert.equal(pag.payUrl("11111111-1111-4111-8111-111111111111", "https://portal.example.com"), "https://portal.example.com/pagar/11111111-1111-4111-8111-111111111111");
  assert.equal(pag.payUrl("../admin", "https://portal.example.com"), null);
  assert.ok(pag.payUrl("11111111-1111-4111-8111-111111111111").startsWith("https://vivara-plataforma-medico.vercel.app/pagar/"));
});
test("detalhe: referência Multibanco e modo de teste", () => {
  const d = pag.asDetalhePagamento({ espaco: "C", valor: "45.5", descricao: "x", estado: "pendente", metodo: "multibanco", mb_entidade: "12345", mb_referencia: "123 456 789", mb_expira: "2026-12-05T23:59:00Z", expira_em: null, teste: true });
  assert.equal(d.mbReferencia, "123456789"); assert.equal(d.valor, 45.5); assert.equal(d.teste, true);
  assert.equal(pag.fmtMbRef("123456789"), "123 456 789");
  assert.equal(pag.asDetalhePagamento({ mb_referencia: null }).mbReferencia, null);
  assert.equal(pag.asDetalhePagamento(null), null);
  assert.equal(pag.fmtEuro(45.5).replace(/\s/g, " "), "45,50 €");
});

test("erros de marcação por regra do médico", () => {
  assert.equal(cons.classifyError("Só pode marcar com o seu médico"), "so_medico");
  assert.equal(cons.classifyError("Para a primeira consulta, contacte a clínica."), "sem_medico");
  assert.equal(cons.classifyError("Esta vaga já não está disponível. Escolha outra."), "vaga");
});

test("cada valor guarda a página de onde foi lido", () => {
  const lines = ["Glicose em jejum 98 mg/dL 70 - 99", "Hemoglobina 13,4 g/dL 12.0 - 15.5", "TSH 2,10 mU/L 0.55 - 4.78"];
  setLinePages(lines, [1, 1, 2]);
  const v = parseValues(lines);
  assert.equal(v.find((x) => x.marker === "Glicose").page, 1);
  assert.equal(v.find((x) => x.marker === "TSH").page, 2);
  assert.equal(parseValues(["TSH 2,10 mU/L 0.55 - 4.78"])[0].page, undefined);
});

console.log("Diário e sintomas");
test("diário: lê só entradas válidas, mais recentes primeiro, valores nos limites", () => {
  const l = store.parseDiary([
    { id: "a", at: "2026-12-01T10:00:00Z", mood: 3, energy: 9, sleep: "good", symptoms: ["x", 5], note: "n" },
    { id: "b", at: "2026-12-05T10:00:00Z", mood: 1, energy: 2, sleep: "xx", symptoms: "no", note: 7 },
    { id: "c", at: "lixo" }, 5, null, { at: "2026-12-06T00:00:00Z" },
  ]);
  assert.deepEqual(l.map((e) => e.id), ["b", "a"]);
  assert.equal(l[1].energy, 0); assert.deepEqual(l[1].symptoms, ["x"]);
  assert.equal(l[0].sleep, "so-so"); assert.deepEqual(l[0].symptoms, []); assert.equal(l[0].note, "");
  assert.deepEqual(store.parseDiary("não é lista"), []);
});
test("sintomas: intensidade 1 a 5, data válida, ordem por data", () => {
  const base = { id: "cefaleia", namePt: "Cefaleia", nameEn: "Headache" };
  const l = store.parseSymptoms([
    { ...base, intensity: 3, at: "2026-12-01T10:00:00Z" },
    { ...base, intensity: 0, at: "2026-12-02T10:00:00Z" },
    { ...base, intensity: 5.4, at: "2026-12-03T10:00:00Z", note: "forte" },
    { ...base, intensity: 2, at: "nada" },
  ]);
  assert.deepEqual(l.map((x) => x.intensity), [5, 3]); assert.equal(l[0].note, "forte");
});

console.log("Ciclo menstrual");
{
  const D = (f, s = []) => ({ fluxo: f, sintomas: s });
  const dias = {
    "2026-09-01": D("medio"), "2026-09-02": D("abundante"), "2026-09-04": D("leve"),   // dia 3 esquecido: mesmo período
    "2026-09-15": D("spotting"),                                                        // spotting sozinho não é período
    "2026-09-29": D("medio"), "2026-09-30": D("leve"),
    "2026-10-28": D("leve"), "2026-10-29": D("medio"), "2026-10-30": D("leve"),
    "2026-11-10": { sintomas: ["colicas", "inventado"] },
  };
  test("períodos: dias seguidos com fluxo; um dia esquecido não parte; spotting não conta", () => {
    const ps = ciclo.periodos(ciclo.parseDias(dias));
    assert.deepEqual(ps.map((p) => [p.inicio, p.dias]), [["2026-09-01", 4], ["2026-09-29", 2], ["2026-10-28", 3]]);
  });
  test("ciclos, médias e variação", () => {
    const ps = ciclo.periodos(ciclo.parseDias(dias));
    const cs = ciclo.ciclos(ps);
    assert.deepEqual(cs.map((c) => c.dias), [28, 29]);
    const r = ciclo.resumo(cs, ps);
    assert.equal(r.media, 29); assert.equal(r.min, 28); assert.equal(r.max, 29); assert.equal(r.periodoMedio, 3);
  });
  test("dia do ciclo numa data e próximo período provável", () => {
    const ps = ciclo.periodos(ciclo.parseDias(dias));
    assert.equal(ciclo.diaDoCiclo(ps, "2026-11-10"), 14);
    assert.equal(ciclo.diaDoCiclo(ps, "2026-08-01"), null);
    const prox = ciclo.proximoProvavel(ps, ciclo.resumo(ciclo.ciclos(ps), ps));
    assert.equal(prox.inicio, "2026-11-26");
    assert.equal(ciclo.proximoProvavel(ps.slice(0, 2), ciclo.resumo(ciclo.ciclos(ps.slice(0, 2)), ps.slice(0, 2))), null);
  });
  test("leitura defensiva: sintomas desconhecidos e dias vazios saem; gravar dia vazio apaga", () => {
    const d = ciclo.parseDias({ "2026-11-10": { sintomas: ["colicas", "inventado"] }, "lixo": { fluxo: "medio" }, "2026-11-11": { fluxo: "x", sintomas: [] } });
    assert.deepEqual(Object.keys(d), ["2026-11-10"]); assert.deepEqual(d["2026-11-10"].sintomas, ["colicas"]);
    assert.deepEqual(Object.keys(ciclo.comDia(d, "2026-11-10", { sintomas: [] })), []);
    assert.equal(ciclo.comDia(d, "2026-11-12", { fluxo: "leve", sintomas: [] })["2026-11-12"].fluxo, "leve");
  });
  test("intervalos impossíveis não entram na média", () => {
    const ps = [{ inicio: "2026-01-01", fim: "2026-01-04", dias: 4 }, { inicio: "2026-06-01", fim: "2026-06-03", dias: 3 }];
    assert.deepEqual(ciclo.ciclos(ps), []);
  });
}

console.log("Whoop: dados guardados");
test("registos da Whoop ficam só com os números precisos", () => {
  const rec = wd.compactar("recovery", { cycle_id: 93845, sleep_id: "a", created_at: "2026-12-10T07:12:00Z", score_state: "SCORED", user_calibrating: false,
    score: { recovery_score: 61.4, resting_heart_rate: 54.6, hrv_rmssd_milli: 41.27, spo2_percentage: 95.64, skin_temp_celsius: 33.71 } });
  assert.deepEqual(rec, { id: "93845", sid: "a", t: "2026-12-10T07:12:00.000Z", recovery: 61, hrv: 41, rhr: 55, spo2: 95.6, skinTemp: 33.7 });
  const sono = wd.compactar("sleep", { id: "s1", start: "2026-12-09T23:10:00Z", end: "2026-12-10T07:00:00Z", nap: false, user_id: 9,
    score: { stage_summary: { total_in_bed_time_milli: 28200000, total_awake_time_milli: 1800000, total_light_sleep_time_milli: 13200000, total_slow_wave_sleep_time_milli: 6000000, total_rem_sleep_time_milli: 7200000, disturbance_count: 7 },
      sleep_needed: { baseline_milli: 27000000, need_from_sleep_debt_milli: 1200000, need_from_recent_strain_milli: 300000, need_from_recent_nap_milli: 0 },
      respiratory_rate: 15.62, sleep_performance_percentage: 88, sleep_consistency_percentage: 71, sleep_efficiency_percentage: 93.6 } });
  assert.equal(sono.light, 220); assert.equal(sono.deep, 100); assert.equal(sono.rem, 120); assert.equal(sono.need, 475); assert.equal(sono.respRate, 15.6);
  assert.equal(wd.sonoTotal(sono), 440); assert.equal("user_id" in sono, false);
  const w = wd.compactar("workout", { id: "w1", start: "2026-12-10T18:00:00Z", end: "2026-12-10T18:45:00Z", sport_name: "running",
    score: { strain: 11.26, average_heart_rate: 151, max_heart_rate: 178, kilojoule: 2100.4, distance_meter: 7012.3, zone_durations: { zone_zero_milli: 0, zone_one_milli: 300000, zone_two_milli: 900000, zone_three_milli: 1200000, zone_four_milli: 300000, zone_five_milli: 0 } } });
  assert.deepEqual(w.zones, [0, 5, 15, 20, 5, 0]); assert.equal(w.strain, 11.3);
  assert.equal(wd.compactar("cycle", { id: 1, start: "2026-12-10T07:00:00Z", end: null, score_state: "PENDING_SCORE" }).strain, null);
  assert.equal(wd.compactar("sleep", { id: "x" }), null);
});
test("cada registo conta no dia certo (fuso de Lisboa)", () => {
  assert.equal(wd.diaLisboa("2026-07-14T23:30:00Z"), "2026-07-15"); // verão: UTC+1
  assert.equal(wd.diaLisboa("2026-12-14T23:30:00Z"), "2026-12-14");
  const s = { id: "s", start: "2026-12-09T23:10:00Z", end: "2026-12-10T07:00:00Z", nap: false };
  assert.equal(wd.diaDe(s), "2026-12-10");
});
test("séries por dia, médias e resumo de 30 dias", () => {
  const recs = [
    { id: "1", t: "2026-12-14T07:00:00Z", recovery: 60, hrv: 40, rhr: 55, spo2: 96, skinTemp: 33.5 },
    { id: "2", t: "2026-12-12T07:00:00Z", recovery: 80, hrv: 50, rhr: 51, spo2: null, skinTemp: 33.9 },
    { id: "0", t: "2026-10-01T07:00:00Z", recovery: 10, hrv: 10, rhr: 90, spo2: 90, skinTemp: 30 },
  ];
  const serie = wd.seriePorDia(recs, (x) => x.hrv, 3, "2026-12-14");
  assert.deepEqual(serie, [{ dia: "2026-12-12", v: 50 }, { dia: "2026-12-13", v: null }, { dia: "2026-12-14", v: 40 }]);
  assert.equal(wd.media([1, null, 2]), 2); assert.equal(wd.media([null]), null);
  const r = wd.resumo({ recovery: recs, sleep: [], cycle: [], workout: [{ id: "w", start: "2026-12-13T18:00:00Z", end: "2026-12-13T19:00:00Z", sport: "running", strain: 10, avgHr: 1, maxHr: 1, kj: 1, distM: null, zones: [] }] }, "2026-12-14");
  assert.equal(r.hrv, 45); assert.equal(r.rhr, 53); assert.equal(r.spo2, 96); assert.equal(r.treinos, 1); assert.equal(r.sonoMin, null);
  assert.deepEqual(wd.doDia({ recovery: recs, sleep: [], cycle: [], workout: [] }, "2026-12-12"), { hrv: 50, rhr: 51, skinTemp: 33.9, sonoMin: null });
});
test("recuperação de hoje é a do ciclo atual, não a primeira da lista", () => {
  const d = { recovery: [
      { id: "100", t: "2026-12-17T07:00:00Z", recovery: 59, hrv: 59, rhr: 58, spo2: null, skinTemp: null },
      { id: "101", t: "2026-12-18T07:10:00Z", recovery: 41, hrv: 48, rhr: 60, spo2: null, skinTemp: null },
    ], sleep: [], workout: [],
    cycle: [{ id: "100", start: "2026-12-17T06:50:00Z", end: "2026-12-18T07:00:00Z", strain: 9, kj: null, avgHr: null, maxHr: null },
            { id: "101", start: "2026-12-18T07:00:00Z", end: null, strain: 4.1, kj: null, avgHr: null, maxHr: null }] };
  assert.equal(wd.recuperacaoAtual(d).rec.recovery, 41);
  assert.equal(wd.recuperacaoAtual(d).doCicloAtual, true);
  const semHoje = { ...d, recovery: [d.recovery[0]] };
  assert.equal(wd.recuperacaoAtual(semHoje).doCicloAtual, false, "a de ontem fica marcada, não passa por hoje");
});

test("períodos longos: semanas a começar à segunda e meses, com média", () => {
  const serie = [
    { dia: "2026-12-13", v: 40 }, // domingo
    { dia: "2026-12-14", v: 50 }, // segunda
    { dia: "2026-12-15", v: null },
    { dia: "2026-12-16", v: 70 },
  ];
  assert.deepEqual(wd.agrupar(serie, "semana"), [
    { dia: "2026-12-07", ate: "2026-12-13", v: 40 },
    { dia: "2026-12-14", ate: "2026-12-16", v: 60 },
  ]);
  assert.deepEqual(wd.agrupar([{ dia: "2026-11-30", v: 10 }, { dia: "2026-12-01", v: 20 }, { dia: "2026-12-02", v: 30 }], "mes").map((x) => [x.dia, x.v]), [["2026-11-01", 10], ["2026-12-01", 25]]);
  assert.equal(wd.agrupamentoPara(30), "dia"); assert.equal(wd.agrupamentoPara(365), "semana"); assert.equal(wd.agrupamentoPara(2000), "mes");
});

test("sinal de hoje: hoje face à mediana dos dias anteriores", () => {
  assert.deepEqual(wd.faceAMediana([40, 50, 60, 66]), { hoje: 66, mediana: 50, dif: 16, difPct: 32 });
  assert.deepEqual(wd.faceAMediana([58, 56, 60, 57, 58]), { hoje: 58, mediana: 57.5, dif: 0.5, difPct: 1 });
  assert.equal(wd.faceAMediana([50, 60, 70]), null, "poucos dias: não se compara");
});

test("nomes de desporto e durações", () => {
  assert.equal(wd.nomeDesporto("running"), "Corrida"); assert.equal(wd.nomeDesporto("ice-hockey"), "Ice hockey"); assert.equal(wd.nomeDesporto("running", "en"), "Running");
  assert.equal(wd.fmtMin(445), "7 h 25 min"); assert.equal(wd.fmtMin(65, "en"), "1h 5m"); assert.equal(wd.fmtMin(null), "—");
});

test("partilha da Whoop: o texto aprovado está tal e qual", () => {
  const src = readFileSync("src/lib/whoop-partilha.ts", "utf8");
  assert.ok(src.includes("Autoriza ${quem} a ver os dados da sua Whoop (recuperação, HRV, FC em repouso, SpO2, temperatura, sono, strain e treinos)? Pode deixar de partilhar a qualquer momento."));
});

console.log("Resultados anteriores no documento");
test("cabeçalho de datas e valores à direita da referência", () => {
  assert.deepEqual(linhaDeDatas("17/07/2026 15/01/2026"), ["2026-07-17", "2026-01-15"]);
  assert.equal(linhaDeDatas("Colheita: 11/12/2026 09H34"), null);
  assert.deepEqual(valoresAnteriores("Eritrócitos 4,90 x10^12/L 4,30-6,40 5,01 5,12", 2), ["5.01", "5.12"]);
  assert.deepEqual(valoresAnteriores("Neutrófilos 3,9 [54,9] x10^9/L [%] 1,5-8,0 3,4 [50,0] 3,0 [48,1]", 2), ["3.4", "3.0"]);
  assert.equal(valoresAnteriores("Leucócitos 7,1 x10^9/L 4,0-10,0 6,8", 2), null, "contagem diferente: não se adivinha a data");
  assert.equal(valoresAnteriores("Glicose 92 mg/dL 70-110", 2), null);
});
test("cada bloco usa as suas datas; sem a coluna, nada", () => {
  const linhas = ["Resultado Unidades Valores de Referência Resultados Anteriores", "17/07/2026 15/01/2026",
    "Plaquetas 251 x10^9/L 140-440 240 260", "15/01/2026 14/04/2025", "Ferro Sérico 98 µg/dL 60-170 101 120"];
  const r = parseValues(linhas);
  assert.deepEqual(r.find((v) => v.marker === "Plaquetas").anteriores, [{ iso: "2026-07-17", value: "240" }, { iso: "2026-01-15", value: "260" }]);
  assert.deepEqual(r.find((v) => v.marker === "Ferro sérico").anteriores.map((a) => a.iso), ["2026-01-15", "2025-04-14"]);
  const sem = parseValues(["17/07/2026 15/01/2026", "Plaquetas 251 x10^9/L 140-440 240 260"]);
  assert.equal(sem[0].anteriores, undefined);
});

console.log("De quem é a análise");
test("lê o nome do titular quando o documento o traz", () => {
  assert.equal(detectarTitular(["Laboratório X", "Exmº. Senhor", "Rui Almeida da Costa", "Rua Y 12"]), "Rui Almeida da Costa");
  assert.equal(detectarTitular(["Nome: Ana Sofia Lopes  Idade: 34 A"]), "Ana Sofia Lopes");
  assert.equal(detectarTitular(["Utente – JOANA PEREIRA"]), "JOANA PEREIRA");
  assert.equal(detectarTitular(["Hemoglobina 14,9 g/dL 13,0-16,5", "Colheita: 11/12/2026"]), null);
  assert.equal(detectarTitular(["Nome: Glicose em jejum 92"]), null);
});
test("compara com o nome da conta", () => {
  assert.equal(mesmoTitular("Rui Almeida da Costa", "Rui Costa"), "sim");
  assert.equal(mesmoTitular("JOANA PEREIRA", "Joana Sofia Pereira"), "sim");
  assert.equal(mesmoTitular("Rui Almeida da Costa", "Maria Antunes"), "nao");
  assert.equal(mesmoTitular("Rui Almeida", "Rui"), "incerto");
  assert.equal(mesmoTitular("Rui Almeida", "Rui Tavares"), "incerto");
});

console.log("Altura e peso");
test("o que a pessoa introduz tem prioridade; senão, a Whoop; o IMC vem dos dois", () => {
  const w = { heightCm: 165, weightKg: 67 };
  const r = med.escolherMedidas({ altura_cm: null, peso_kg: 65.5, atualizada_em: "2026-12-19T10:00:00Z" }, w);
  assert.deepEqual([r.altura.v, r.altura.origem, r.peso.v, r.peso.origem], [165, "whoop", 65.5, "utente"]);
  assert.equal(r.imc, 24.1);
  assert.equal(med.escolherMedidas(null, null).imc, null);
  assert.equal(med.escolherMedidas(null, { heightCm: null, weightKg: null }, { heightCm: 168, weightKg: 71.2 }).altura.origem, "demo");
});
test("lê o que a pessoa escreve, com vírgula, e recusa o impossível", () => {
  assert.equal(med.lerMedida("67,4", "peso"), 67.4);
  assert.equal(med.lerMedida(" 172 ", "altura"), 172);
  assert.equal(med.lerMedida("", "peso"), null);
  assert.equal(med.lerMedida("1,72", "altura"), "erro", "em metros, não em cm");
  assert.equal(med.lerMedida("abc", "peso"), "erro");
});

console.log("Score de longevidade");
test("pilares de 0 a 100 e total só com dois ou mais", () => {
  assert.equal(sc.pontosImc(22), 100); assert.equal(sc.pontosImc(26.9), 80); assert.equal(sc.pontosImc(17.5), 90); assert.equal(sc.pontosImc(40), 0);
  const r = sc.calcularScore({ cardio: { dentro: 6, total: 8 }, imc: 24.6, recuperacao30: 58.4 });
  assert.deepEqual(r.pilares.map((p) => p.valor), [75, 100, 58]); assert.equal(r.total, 78);
  const so1 = sc.calcularScore({ cardio: { dentro: 2, total: 2 }, imc: 23, recuperacao30: null });
  assert.equal(so1.pilares[0].valor, null, "menos de 3 marcadores: o pilar não conta"); assert.equal(so1.total, null);
  assert.equal(sc.calcularScore({ cardio: null, imc: 23, recuperacao30: 60 }).total, 80);
});

console.log("Consulta cancelada pelo consultório");
test("lê os campos novos e mostra o aviso só nos 30 dias seguintes", () => {
  const base = { consulta_id: "c1", inicio: "2026-12-23T09:30:00Z", token: "t", estado: "cancelada", espaco_nome: "Clínica X", profissional: "Dr. Y" };
  const [c] = cons.asConsultas([{ ...base, cancelada_pela_clinica_em: "2026-12-20T10:00:00Z", pode_remarcar: true }]);
  assert.equal(c.canceladaPelaClinicaEm, "2026-12-20T10:00:00Z"); assert.equal(c.podeRemarcar, true);
  assert.equal(cons.canceladaPelaClinica(c, new Date("2026-12-21T10:00:00Z")), true);
  assert.equal(cons.canceladaPelaClinica(c, new Date("2027-01-25T10:00:00Z")), false, "mais de 30 dias");
  const [pelo] = cons.asConsultas([{ ...base, cancelada_pela_clinica_em: null }]);
  assert.equal(cons.canceladaPelaClinica(pelo, new Date("2026-12-21T10:00:00Z")), false, "desmarcada pelo utente");
  assert.equal(pelo.podeRemarcar, false);
});

console.log("Análise repetida");
test("reconhece a mesma colheita (dia e laboratório) já guardada", () => {
  const ex = [
    { id: "a", lab: "Joaquim Chaves", collectedISO: "2026-12-11", uploadedISO: "2026-12-18T10:00:00Z", values: [{ marker: "Glicose", value: "92" }, { marker: "Ferritina", value: "140" }] },
    { id: "b", lab: "Synlab", collectedISO: "2026-12-11", uploadedISO: "2026-12-18T10:00:00Z", values: [] },
  ];
  const r = rep.analiseRepetida(ex, { lab: "joaquim chaves ", collectedISO: "2026-12-11", values: [{ marker: "Glicose", value: "92" }, { marker: "Ferritina", value: "141" }] });
  assert.equal(r.anterior.id, "a"); assert.equal(r.iguais, 1); assert.equal(r.total, 2);
  assert.equal(rep.analiseRepetida(ex, { lab: "Joaquim Chaves", collectedISO: "2026-12-12", values: [] }), null, "outro dia");
  assert.equal(rep.analiseRepetida(ex, { lab: "Unilabs", collectedISO: "2026-12-11", values: [] }), null, "outro laboratório");
  assert.equal(rep.analiseRepetida(ex, { lab: "Joaquim Chaves", collectedISO: null, values: [] }), null, "sem data");
});

console.log("O que é cada marcador");
test("todos os marcadores conhecidos têm uma definição simples", () => {
  const fonte = readFileSync("src/lib/lab-parse.ts", "utf8");
  const ini = fonte.indexOf("const MARKER_ALIASES"), fim = fonte.indexOf("\n];", ini);
  const lidos = [...fonte.slice(ini, fim).matchAll(/marker: "([^"]+)"/g)].map((m) => m[1]);
  const app = readFileSync("src/routes/app-v2.tsx", "utf8");
  const t0 = app.indexOf("const BIO_TABLE"), t1 = app.indexOf("];", t0);
  const demo = [...app.slice(t0, t1).matchAll(/^\s*\["([^"]+)"/gm)].map((m) => m[1]);
  const faltam = [...new Set([...lidos, ...demo])].filter((n) => !info.infoMarcador(n));
  assert.deepEqual(faltam, []);
  assert.ok(lidos.length > 50 && demo.length > 50);
  assert.equal(info.infoMarcador("glicose").pt.startsWith("O açúcar"), true, "sem acentos nem maiúsculas também encontra");
});

console.log("Avisos da Whoop");
test("só aceita avisos assinados pela Whoop e recentes", () => {
  const seg = "segredo-de-teste", corpo = '{"user_id":10129,"id":"ecfc6a15","type":"sleep.updated","trace_id":"x"}';
  const ts = String(Date.parse("2026-12-22T10:00:00Z")), agora = Date.parse("2026-12-22T10:01:00Z");
  const sig = aviso.assinaturaWhoop(seg, ts, corpo);
  assert.equal(aviso.avisoValido(seg, ts, corpo, sig, agora), true);
  assert.equal(aviso.avisoValido(seg, ts, corpo + " ", sig, agora), false, "corpo mexido");
  assert.equal(aviso.avisoValido("outro", ts, corpo, sig, agora), false, "outro segredo");
  assert.equal(aviso.avisoValido(seg, ts, corpo, sig, agora + 60 * 60_000), false, "aviso antigo");
  assert.equal(aviso.avisoValido(seg, null, corpo, sig, agora), false);
  assert.deepEqual(aviso.lerAviso(corpo), { userId: "10129", id: "ecfc6a15", tipo: "sleep", apagado: false });
  assert.equal(aviso.lerAviso('{"user_id":1,"id":"a","type":"workout.deleted"}').apagado, true);
  assert.equal(aviso.lerAviso('{"user_id":1,"id":"a","type":"cycle.updated"}'), null);
  assert.equal(aviso.lerAviso("lixo"), null);
});

console.log("Plano do médico");
test("lê o plano do portal e organiza por secção", () => {
  const raw = [
    { id: "a", espaco_id: "e", espaco_nome: "Consultório X", profissional: "Dr. Y", tipo: "habito", texto: "Caminhar 30 min", frequencia: "1 vez por dia", data_alvo: null, estado: "ativo", criado_em: "2026-12-01T10:00:00Z", feito_hoje: false, dias_feitos_7: 5 },
    { id: "b", espaco_id: "e", espaco_nome: "Consultório X", profissional: "Dr. Y", tipo: "medicacao", texto: "Vitamina D", frequencia: null, data_alvo: "2027-01-31", estado: "ativo", criado_em: "2026-12-02T10:00:00Z", feito_hoje: true, dias_feitos_7: 9 },
    { id: "c", tipo: "consulta", texto: "Revisão", data_alvo: "2027-01-10", estado: "ativo", criado_em: "2026-12-01T10:00:00Z" },
    { id: "d", tipo: "analise", texto: "Ferritina", data_alvo: "2026-12-20", estado: "ativo", criado_em: "2026-12-01T10:00:00Z" },
    { id: "e", tipo: "outro", texto: "Trazer exames antigos", data_alvo: null, estado: "ativo", criado_em: "2026-12-01T10:00:00Z" },
    { id: "f", tipo: "analise", texto: "Hemograma", data_alvo: "2026-12-01", estado: "concluido", criado_em: "2026-11-01T10:00:00Z" },
    { id: "", texto: "sem id" }, { id: "g", texto: "   " }, { id: "h", tipo: "estranho", texto: "Algo", estado: "ativo", criado_em: "" },
  ];
  const ps = plano.asPassos(raw);
  assert.equal(ps.length, 7);
  assert.equal(ps.find((p) => p.id === "b").diasFeitos7, 7, "nunca mais de 7");
  assert.equal(ps.find((p) => p.id === "h").tipo, "outro");
  const o = plano.organizarPlano(ps, "2026-12-23");
  assert.deepEqual(o.hoje.map((p) => p.id), ["b", "a"], "medicação primeiro");
  assert.deepEqual(o.aFazer.map((p) => [p.id, p.atrasado]), [["d", true], ["c", false], ["h", false], ["e", false]]);
  assert.deepEqual(o.concluidos.map((p) => p.id), ["f"]);
  const a = ps.find((p) => p.id === "a");
  assert.deepEqual([plano.comFeito(a, true).feitoHoje, plano.comFeito(a, true).diasFeitos7], [true, 6]);
  assert.equal(plano.comFeito(a, false), a, "sem mudança");
  assert.deepEqual(plano.asPassos(null), []);
});

console.log("Bloqueio da app");
test("código: 6 dígitos, nem repetidos nem sequências", () => {
  assert.equal(lock.pinFraco("12345"), "formato"); assert.equal(lock.pinFraco("12a456"), "formato");
  assert.equal(lock.pinFraco("000000"), "fraco"); assert.equal(lock.pinFraco("123456"), "fraco"); assert.equal(lock.pinFraco("654321"), "fraco");
  assert.equal(lock.pinFraco("901234"), "fraco"); assert.equal(lock.pinFraco("482915"), null);
});
test("bloqueia ao voltar só depois do tempo escolhido", () => {
  const t0 = Date.parse("2026-12-14T10:00:00Z");
  assert.equal(lock.deveBloquear(null, t0, 5), false);
  assert.equal(lock.deveBloquear(t0, t0 + 4 * 60_000, 5), false);
  assert.equal(lock.deveBloquear(t0, t0 + 5 * 60_000, 5), true);
  assert.equal(lock.deveBloquear(t0, t0 + 1000, 0), true);
});
test("ids das credenciais em base64url ida e volta", () => {
  const u = new Uint8Array([0, 250, 251, 252, 253, 254, 255, 62, 63]);
  assert.deepEqual([...lock.unb64url(lock.b64url(u))], [...u]);
});

console.log("Para levar à consulta");
test("resumo: série por ordem de data, unidade e período", () => {
  const r = levar.resumir("Ferritina", [
    { iso: "2026-03-01", value: 23, unit: "ng/mL", lab: "C" },
    { iso: "2022-03-01", value: 62, unit: "ng/mL", lab: "A" },
    { iso: "2024-03-01", value: 41.5, unit: "ng/mL", lab: "B" },
  ], "30 - 400", "pt");
  assert.equal(r.seq, "62 → 41,5 → 23 ng/mL"); assert.equal(r.n, 3); assert.equal(r.from, "2022-03-01"); assert.equal(r.to, "2026-03-01");
  assert.equal(r.linhas[0].lab, "A"); assert.equal(r.ref, "30 - 400");
  assert.equal(levar.resumir("X", [{ iso: "2026-01-01", value: 5.5, unit: "g/dL", lab: null }], "—", "en").seq, "5.5 g/dL");
  assert.equal(levar.resumir("X", [{ iso: "2026-01-01", value: 5.5, unit: "g/dL", lab: null }], "—", "en").ref, null);
  assert.equal(levar.resumir("X", [], null, "pt"), null);
  assert.equal(levar.resumir("X", [{ iso: "lixo", value: 1, unit: "", lab: null }], null, "pt"), null);
});
test("lista: juntar, não duplicar, retirar, nota limitada, lixo ignorado", () => {
  const now = new Date("2026-12-11T10:00:00Z");
  let l = levar.addItem([], "Ferritina", now);
  l = levar.addItem(l, "Ferritina", now);
  assert.equal(l.length, 1);
  l = levar.setNota(l, "Ferritina", "x".repeat(999)); assert.equal(l[0].nota.length, levar.NOTA_MAX);
  assert.equal(levar.hasItem(l, "Ferritina"), true);
  assert.equal(levar.removeItem(l, "Ferritina").length, 0);
  assert.deepEqual(levar.parseItems("não é json"), []);
  assert.deepEqual(levar.parseItems(JSON.stringify([{ marker: "A", nota: 5 }, { marker: "A" }, 7, { nope: 1 }])).map((i) => i.marker), ["A"]);
  let big = []; for (let i = 0; i < 40; i++) big = levar.addItem(big, "M" + i, now);
  assert.equal(big.length, levar.MAX_ITEMS);
});

console.log("Subscrição");
{
  const now = new Date("2026-12-03T12:00:00Z");
  const base = { plano: "mensal", metodo: "cc", ultimos4: "0000", valor: 9.9, inicioCobranca: null, proximaCobranca: null, emFaltaDesde: null, acessoAte: null, canceladaEm: null };
  test("sem planos ativos e sem subscrição: a app não pede pagamento", () => assert.equal(sub.acessoDe(0, null, now), "livre"));
  test("com planos ativos e sem subscrição: pede plano", () => assert.equal(sub.acessoDe(2, null, now), "pedir"));
  test("checkout por concluir conta como sem subscrição", () => assert.equal(sub.acessoDe(2, { ...base, estado: "pendente" }, now), "pedir"));
  test("em teste e ativa: entra", () => {
    assert.equal(sub.acessoDe(2, { ...base, estado: "teste" }, now), "ok");
    assert.equal(sub.acessoDe(0, { ...base, estado: "ativa" }, now), "ok");
  });
  test("cobrança falhada: aviso durante 7 dias, depois bloqueia", () => {
    assert.equal(sub.acessoDe(2, { ...base, estado: "em_falta", emFaltaDesde: "2026-11-30T12:00:00Z" }, now), "aviso");
    assert.equal(sub.acessoDe(2, { ...base, estado: "em_falta", emFaltaDesde: "2026-11-20T12:00:00Z" }, now), "bloqueado");
  });
  test("cancelada: mantém o acesso até ao fim do período, depois pede plano", () => {
    assert.equal(sub.acessoDe(2, { ...base, estado: "cancelada", acessoAte: "2026-12-10T00:00:00Z" }, now), "ok");
    assert.equal(sub.acessoDe(2, { ...base, estado: "cancelada", acessoAte: "2026-12-01T00:00:00Z" }, now), "pedir");
  });
  test("início das cobranças: N dias depois, em UTC, no formato da Easypay", () => {
    assert.equal(sub.inicioCobranca(14, now), "2026-12-17 12:00");
    assert.equal(sub.inicioCobranca(0, now), "2026-12-03 12:00");
  });
  test("datas da Easypay com e sem fuso", () => {
    assert.equal(sub.epData("2026-12-17T15:20:00Z"), "2026-12-17T15:20:00.000Z");
    assert.equal(sub.epData("2026-12-03 15:21:32"), "2026-12-03T15:21:32.000Z");
    assert.equal(sub.epData(""), null);
  });
  test("ciclos: próximo pendente, pagos e última falhada", () => {
    const c = sub.lerCiclos({ data: [
      { status: "paid", capture_at: "2026-11-03T10:00:00Z" },
      { status: "failed", capture_at: "2026-12-03T10:00:00Z" },
      { status: "pending", capture_at: "2027-01-03T10:00:00Z" },
    ] }, now);
    assert.equal(c.pagos, 1); assert.equal(c.ultimoFalhou, true); assert.equal(c.proxima, "2027-01-03T10:00:00.000Z");
  });
  test("ciclos: tal como o sandbox devolve um teste grátis (só pendente)", () => {
    const c = sub.lerCiclos({ data: [{ id: "x", type: "RENEWABLE", status: "pending", value: 9.9, capture_at: "2026-12-17T15:20:00Z" }], metadata: {} }, now);
    assert.equal(c.pagos, 0); assert.equal(c.ultimoFalhou, false); assert.equal(c.proxima, "2026-12-17T15:20:00.000Z");
  });
  test("ciclos: estado desconhecido não conta como pago nem falhado", () => {
    const c = sub.lerCiclos({ data: [{ status: "weird", capture_at: "2026-11-03T10:00:00Z" }] }, now);
    assert.equal(c.pagos, 0); assert.equal(c.ultimoFalhou, false); assert.deepEqual(c.desconhecidos, ["weird"]);
  });
  test("subscrição da Easypay: método, últimos 4 e início", () => {
    const s = sub.lerSubscricaoEp({ id: "a", key: "u1", start_time: "2026-12-17T15:20:00Z", value: 9.9, method: { type: "CC", status: "active", last_four: "0000" } });
    assert.equal(s.metodo, "cc"); assert.equal(s.metodoEstado, "active"); assert.equal(s.ultimos4, "0000"); assert.equal(s.inicio, "2026-12-17T15:20:00.000Z");
    assert.equal(sub.lerSubscricaoEp({ nope: 1 }), null);
  });
}

await (async () => {
  const cfg = await lock.novaConfig("482915", 1);
  const okCerto = await lock.confere("482915", cfg), okErrado = await lock.confere("482916", cfg);
  test("o código guarda-se como resumo e confere-se", () => {
    assert.equal(okCerto, true); assert.equal(okErrado, false);
    assert.ok(!JSON.stringify(cfg).includes("482915"));
    assert.equal(lock.parseCfg(JSON.parse(JSON.stringify(cfg))).minutos, 1);
    assert.equal(lock.parseCfg({ v: 2 }), null);
    assert.equal(lock.parseCfg({ ...cfg, minutos: 7, falhas: 99 }).minutos, 5);
    assert.equal(lock.parseCfg({ ...cfg, falhas: 99 }).falhas, lock.MAX_FALHAS);
  });
})();
console.log(`\n${passed} testes passaram${process.exitCode ? " — HÁ FALHAS" : ""}`);
