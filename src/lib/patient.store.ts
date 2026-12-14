// Dados do próprio utente guardados no dispositivo: lembretes, condições,
// diário, sintomas e o que já leu nas notificações. Ficam em localStorage,
// como as análises carregadas — nada daqui é enviado para a rede.
// Cada conta real tem o seu espaço (chave com o id da conta); a demonstração
// usa o espaço sem id. Assim nunca se misturam dados entre contas.
//
// Os lembretes são PRIVADOS e nunca chegam à clínica: não são consultas,
// são notas do utente para si.

export interface Reminder {
  id: string;
  day: string;          // "2026-05-12"
  time: string | null;  // "14:30" ou null
  text: string;
  createdISO: string;
}

export type ConditionStatus = "active" | "resolved";

export interface PatientCondition {
  id: string;
  name: string;         // como foi escolhido ou escrito (no idioma em que foi registado)
  custom: boolean;      // true = texto livre ("Outra")
  sinceYear: number | null;
  status: ConditionStatus;
  note: string;
  createdISO: string;
}

import { uploadsOwner } from "./uploads.store";
import { comDia, parseDias, type DiaCiclo, type DiasCiclo } from "./ciclo";

const B_REMINDERS = "rv-reminders-v1";
const B_CONDITIONS = "rv-conditions-v1";
const B_NOTIF_READ = "rv-notif-read-v1";
const B_DIARY = "rv-diary-v1";
const B_SYMPTOMS = "rv-symptoms-v1";
const B_CICLO = "rv-ciclo-v1";
const B_CICLO_ON = "rv-ciclo-on-v1";
const B_CICLO_NAO = "rv-ciclo-nao-v1";
const scoped = (base: string) => { const o = uploadsOwner(); return o ? `${base}:${o}` : base; };
const K_REMINDERS = { toString: () => scoped(B_REMINDERS) };
const K_CONDITIONS = { toString: () => scoped(B_CONDITIONS) };
const K_NOTIF_READ = { toString: () => scoped(B_NOTIF_READ) };
const K_DIARY = { toString: () => scoped(B_DIARY) };
const K_SYMPTOMS = { toString: () => scoped(B_SYMPTOMS) };
const K_CICLO = { toString: () => scoped(B_CICLO) };
const K_CICLO_ON = { toString: () => scoped(B_CICLO_ON) };
const K_CICLO_NAO = { toString: () => scoped(B_CICLO_NAO) };

export const PATIENT_EVENT = "rv-patient-changed";

function read<T>(key: { toString(): string }, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(String(key));
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: { toString(): string }, value: unknown) {
  try { window.localStorage.setItem(String(key), JSON.stringify(value)); } catch { /* modo privado */ }
  try { window.dispatchEvent(new Event(PATIENT_EVENT)); } catch { /* sem janela */ }
}

const newId = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ── Lembretes ──
export const loadReminders = (): Reminder[] => {
  const v = read<Reminder[]>(K_REMINDERS, []);
  return Array.isArray(v) ? v : [];
};

export function addReminder(r: { day: string; time: string | null; text: string }): Reminder[] {
  const list = [...loadReminders(), { id: newId("r"), createdISO: new Date().toISOString(), ...r, text: r.text.trim() }];
  write(K_REMINDERS, list);
  return list;
}

export function removeReminder(id: string): Reminder[] {
  const list = loadReminders().filter((r) => r.id !== id);
  write(K_REMINDERS, list);
  return list;
}

// ── Condições ──
export const loadConditions = (): PatientCondition[] => {
  const v = read<PatientCondition[]>(K_CONDITIONS, []);
  return Array.isArray(v) ? v : [];
};

export function saveCondition(c: Omit<PatientCondition, "id" | "createdISO"> & { id?: string }): PatientCondition[] {
  const all = loadConditions();
  const existing = c.id ? all.find((x) => x.id === c.id) : undefined;
  const next: PatientCondition = existing
    ? { ...existing, ...c, id: existing.id, note: c.note.trim() }
    : { ...c, id: newId("c"), createdISO: new Date().toISOString(), note: c.note.trim() };
  const list = existing ? all.map((x) => (x.id === next.id ? next : x)) : [...all, next];
  write(K_CONDITIONS, list);
  return list;
}

export function removeCondition(id: string): PatientCondition[] {
  const list = loadConditions().filter((c) => c.id !== id);
  write(K_CONDITIONS, list);
  return list;
}

// ── Notificações lidas ──
export const loadRead = (): string[] => {
  const v = read<string[]>(K_NOTIF_READ, []);
  return Array.isArray(v) ? v : [];
};

export function markRead(ids: string[]): string[] {
  const set = new Set([...loadRead(), ...ids]);
  const list = [...set];
  write(K_NOTIF_READ, list);
  return list;
}

// ── Diário ──
export interface DiaryEntry {
  id: string;
  at: string;            // ISO
  mood: number;          // 0..4
  energy: number;        // 0..4
  sleep: string;         // bad | so-so | good | great
  symptoms: string[];    // ids dos sintomas escolhidos
  note: string;
}

const DIARY_MAX = 400;
const SLEEP_OK = new Set(["bad", "so-so", "good", "great"]);
const int04 = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 4 ? v : 0);

export function parseDiary(v: unknown): DiaryEntry[] {
  if (!Array.isArray(v)) return [];
  const out: DiaryEntry[] = [];
  for (const r of v) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.at !== "string" || Number.isNaN(new Date(o.at).getTime())) continue;
    out.push({
      id: o.id, at: o.at, mood: int04(o.mood), energy: int04(o.energy),
      sleep: typeof o.sleep === "string" && SLEEP_OK.has(o.sleep) ? o.sleep : "so-so",
      symptoms: Array.isArray(o.symptoms) ? o.symptoms.filter((x): x is string => typeof x === "string").slice(0, 20) : [],
      note: typeof o.note === "string" ? o.note.slice(0, 1000) : "",
    });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, DIARY_MAX);
}

export const loadDiary = (): DiaryEntry[] => parseDiary(read<unknown>(K_DIARY, []));

export function addDiary(e: Omit<DiaryEntry, "id">): DiaryEntry[] {
  const list = parseDiary([{ ...e, id: newId("d") }, ...loadDiary()]);
  write(K_DIARY, list);
  return list;
}

// ── Sintomas ──
export interface SymptomRecord {
  id: string;            // id do sintoma (afrontamentos, insonia…)
  namePt: string;
  nameEn: string;
  intensity: number;     // 1..5
  at: string;            // ISO
  note?: string;
}

const SYMPTOMS_MAX = 1000;

export function parseSymptoms(v: unknown): SymptomRecord[] {
  if (!Array.isArray(v)) return [];
  const out: SymptomRecord[] = [];
  for (const r of v) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.namePt !== "string" || typeof o.nameEn !== "string" || typeof o.at !== "string") continue;
    if (Number.isNaN(new Date(o.at).getTime())) continue;
    const intensity = typeof o.intensity === "number" ? Math.round(o.intensity) : NaN;
    if (!(intensity >= 1 && intensity <= 5)) continue;
    out.push({ id: o.id, namePt: o.namePt, nameEn: o.nameEn, intensity, at: o.at, note: typeof o.note === "string" && o.note ? o.note.slice(0, 500) : undefined });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, SYMPTOMS_MAX);
}

export const loadSymptoms = (): SymptomRecord[] => parseSymptoms(read<unknown>(K_SYMPTOMS, []));

export function addSymptom(s: SymptomRecord): SymptomRecord[] {
  const list = parseSymptoms([s, ...loadSymptoms()]);
  write(K_SYMPTOMS, list);
  return list;
}

// ── Ciclo menstrual ──
// Fica SÓ neste telemóvel (não entra na cópia na conta nem vai para a clínica).
export const loadCicloOn = (): boolean => read<unknown>(K_CICLO_ON, false) === true;
export const setCicloOn = (on: boolean) => write(K_CICLO_ON, on);
/** A pessoa disse que o ciclo não se aplica: o Início deixa de o sugerir. */
export const loadCicloNao = (): boolean => read<unknown>(K_CICLO_NAO, false) === true;
export const setCicloNao = (v: boolean) => write(K_CICLO_NAO, v);
export const loadCiclo = (): DiasCiclo => parseDias(read<unknown>(K_CICLO, {}));
export function saveCicloDia(k: string, d: DiaCiclo): DiasCiclo {
  const next = comDia(loadCiclo(), k, d);
  write(K_CICLO, next);
  return next;
}
export function apagarCiclo() {
  try { window.localStorage.removeItem(String(K_CICLO)); } catch { /* modo privado */ }
  write(K_CICLO_ON, false);
}
