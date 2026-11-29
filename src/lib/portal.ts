// Endereço do portal Vivara (médicos e pagamentos). Único sítio onde está:
// muda aqui (ou com VITE_PORTAL_URL) quando houver domínio próprio.
export const PORTAL_URL: string =
  ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PORTAL_URL) || "https://vivara-plataforma-medico.vercel.app";
