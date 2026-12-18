// Apaga o que a app guarda neste dispositivo (análises carregadas e os seus
// ficheiros, condições, lembretes, idade, dispositivos, leituras de
// notificações). Mantém só preferências sem dados pessoais (idioma, tema).
const KEEP = new Set(["rv-app-lang", "rv-tema", "rv-dados-vista", "rv-dados-aba"]);
export const DEVICE_DB_NAME = "rv-vivara";

export async function clearDeviceHealthData(): Promise<void> {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("rv-") && !KEEP.has(k)) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch { /* modo privado */ }
  try { sessionStorage.clear(); } catch { /* modo privado */ }
  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(DEVICE_DB_NAME);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    } catch { resolve(); }
  });
}
