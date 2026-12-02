import { processarFaturacao } from "@/lib/faturacao-programa.functions";

// Depois de registar ou anular um pagamento numa clínica: emite já, no programa de faturação
// ligado, o que tiver ficado em fila (fatura-recibo ou nota de crédito). Sem programa ligado
// não há nada em fila e não faz nada. Se falhar, o processo horário tenta outra vez.
export async function emitirFaturasEmFila(
  espaco: { espaco_id: string; espaco: { tipo: string } } | null,
) {
  if (!espaco || espaco.espaco.tipo !== "clinica") return;
  await processarFaturacao({ data: { espacoId: espaco.espaco_id } }).catch(() => null);
}
