// Estado agregado do sino (browser-safe): "Tudo em dia" só quando todas as consultas habilitadas
// terminaram com sucesso e nada foi encontrado; falhas parciais são listadas sem esconder o que já carregou.
export type ConsultaSino = { chave: string; rotulo: string; habilitada: boolean; pendente: boolean; erro: boolean };

export function estadoSino(consultas: ConsultaSino[], total: number) {
  const ativas = consultas.filter((c) => c.habilitada);
  const falhas = ativas.filter((c) => c.erro);
  const carregando = ativas.some((c) => c.pendente && !c.erro);
  return { carregando, falhas, tudoEmDia: !carregando && falhas.length === 0 && total === 0 };
}
