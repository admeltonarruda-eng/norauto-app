/** Prioriza cupons pendentes: motivo, tempo na fila e próxima ação. Divergência valida antes (afeta valores), depois falha, ilegível e fila; mais antigo primeiro. */
export type Pendente = { id: string; placa: string | null; data: string | null; status: string; desde: string | null; divergencias?: number | null };
const REGRA: Record<string, { peso: number; motivo: string; acao: string }> = {
  divergente: { peso: 4, motivo: "Cupom não bate com o lançamento", acao: "Validar nos alertas e corrigir" },
  erro: { peso: 3, motivo: "Falha na leitura", acao: "O robô tenta de novo; se repetir, conferir a foto" },
  ilegivel: { peso: 2, motivo: "Foto ilegível", acao: "Pedir nova foto ao motorista ou conferir à mão" },
  sem_leitura: { peso: 2, motivo: "Formato sem leitura (HEIC)", acao: "Conferir o cupom à mão" },
  fila: { peso: 1, motivo: "Aguardando o robô", acao: "Nada a fazer — lido na próxima rodada" },
};
export function priorizarPendentes(itens: Pendente[], agora = Date.now()) {
  return itens
    .filter((i) => REGRA[i.status])
    .map((i) => {
      const r = REGRA[i.status]!;
      const horas = i.desde ? Math.max(0, (agora - Date.parse(i.desde)) / 36e5) : 0;
      return { ...i, ...r, horas, pontos: r.peso * 1000 + Math.min(horas, 999) + (i.divergencias ?? 0) * 10 };
    })
    .sort((a, b) => b.pontos - a.pontos);
}
export const tempoFila = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} dias`);
