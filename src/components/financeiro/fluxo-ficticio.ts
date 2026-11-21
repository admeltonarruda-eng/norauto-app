import { PREMISSAS_NEUTRAS, simularFuracao, type BaseFuracao } from "@/lib/financeiro-furacao";

/** Independent training portfolio; never receives operational data. */
export function fluxoFicticio() {
  const base: BaseFuracao = {
    fonte: "demo", referencia: "2026-11-01", saldo: 180000,
    movimentos: [
      { id: "treino-e1", data: "2026-11-15", tipo: "entrada", valor: 120000, contraparte: "Cliente fictício A", estressavel: true },
      { id: "treino-e2", data: "2026-12-06", tipo: "entrada", valor: 100000, contraparte: "Cliente fictício B", estressavel: true },
      { id: "treino-s1", data: "2026-11-08", tipo: "saida", valor: 140000, contraparte: "Operação fictícia", estressavel: true },
      { id: "treino-s2", data: "2026-11-29", tipo: "saida", valor: 160000, contraparte: "Fornecedores fictícios", estressavel: true },
    ],
  };
  const choque = { queda: 30, atraso: 21, custos: 20 };
  const mitigada: BaseFuracao = {
    ...base,
    movimentos: [
      ...base.movimentos.map((m) => m.tipo === "saida" ? { ...m, valor: m.valor * 0.8 } : { ...m }),
      { id: "treino-credito", data: "2026-11-02", tipo: "entrada", valor: 200000, contraparte: "Aporte fictício sem dívida", estressavel: false },
    ],
  };
  const diagnostico = simularFuracao(base, PREMISSAS_NEUTRAS);
  const crise = simularFuracao(base, choque);
  const mitigacao = simularFuracao(mitigada, choque);
  return [
    { titulo: "Diagnóstico", responsavel: "Analista fictício", premissas: "Caixa inicial de R$ 180.000,00; entradas de R$ 220.000,00 e saídas de R$ 300.000,00 em 13 semanas.", conclusao: "Carteira de treinamento conferida; nenhum compromisso real foi consultado.", resultado: diagnostico },
    { titulo: "Choque de crise", responsavel: "Tesouraria fictícia", premissas: "Recebimentos 30% menores e 21 dias depois; despesas 20% maiores.", conclusao: "Ruptura simulada identificada; nenhuma cobrança ou pagamento foi enviado.", resultado: crise },
    { titulo: "Mitigação", responsavel: "Comitê fictício", premissas: "Redução de 20% nas despesas originais, mantendo o choque, e aporte fictício de R$ 200.000,00 em 02/11/2026. Sem dívida, juros ou obrigação de restituição.", conclusao: "Plano demonstrativo aplicado apenas à carteira de treinamento.", resultado: mitigacao },
    { titulo: "Encerramento", responsavel: "Controladoria fictícia", premissas: "Comparação do choque com o plano mitigado, mantendo as mesmas 13 semanas. Não constitui aprovação financeira.", conclusao: "Exercício encerrado; histórico temporário, sem lançamento, tarefa ou auditoria oficial.", resultado: mitigacao },
  ];
}