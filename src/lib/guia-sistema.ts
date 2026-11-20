/** Guia institucional: como usar cada área do sistema (browser-safe, só conteúdo).
 *  Ao mudar o conteúdo de um guia de forma relevante, aumente `versao` — o colaborador precisa refazer. */
export interface Guia {
  chave: string; titulo: string; setor: string; rota: string; versao: number;
  objetivo: string; passos: string[]; dicas?: string[];
}

export const GUIAS: Guia[] = [
  { chave: "primeiros-passos", titulo: "Primeiros passos no sistema", setor: "Geral", rota: "/dashboard", versao: 1,
    objetivo: "Entrar, se localizar e encontrar qualquer tela.",
    passos: [
      "Entre com seu e-mail e senha. Se esqueceu a senha, peça ao administrador um novo convite.",
      "No topo, escolha a filial que quer ver. As telas mostram só os dados dessa filial.",
      "Use o menu à esquerda, organizado por setor. No celular, ele abre pelo botão de menu.",
      "Aperte Ctrl+K para buscar qualquer tela, contrato ou placa de veículo.",
      "O sino mostra avisos (prazos, pendências). O botão ao lado troca entre tema claro e escuro.",
      "Botões apagados ou ausentes indicam que seu perfil não tem aquela permissão — peça ao administrador.",
    ], dicas: ["Campos com borda vermelha mostram o motivo do erro logo abaixo.", "Exclusões sempre pedem confirmação."] },
  { chave: "contratos", titulo: "Contratos", setor: "Contratos e faturamento", rota: "/contratos", versao: 1,
    objetivo: "Cadastrar e acompanhar contratos de clientes.",
    passos: [
      "Abra Contratos e use a busca ou o filtro de estado para achar o contrato.",
      "Para criar, clique em “Novo Contrato”, preencha empresa, CNPJ, vigência e salve.",
      "Abra o contrato para ver saldo, tabela QQP, centros de custo, medições e linha do tempo.",
      "O Painel de contratos mostra prazos, reajustes e aditivos de toda a carteira.",
    ] },
  { chave: "medicoes", titulo: "Medições (BMs)", setor: "Contratos e faturamento", rota: "/medicoes", versao: 1,
    objetivo: "Gerar, conferir, aprovar e enviar a medição mensal.",
    passos: [
      "No contrato, clique em “+ Nova Medição” (ou aguarde o robô diário gerar).",
      "Importe o BM (Excel ou PDF) ou lance os itens. A conferência aponta divergências.",
      "Cada papel avança a medição uma etapa. Reabrir ou reprovar exige motivo.",
      "Após aprovada, o gerente geral libera o envio; o e-mail de fechamento sai sozinho.",
      "Acompanhe em “Medições em andamento” e em “E-mails enviados”.",
    ], dicas: ["Rascunhos são valores provisionados, não pendências de aprovação."] },
  { chave: "faturamento", titulo: "Faturamento", setor: "Contratos e faturamento", rota: "/faturamento", versao: 1,
    objetivo: "Controlar emissão de NF por contrato e mês.",
    passos: [
      "Cada contrato tem frentes de faturamento com dia de corte, dia da NF e vencimento.",
      "No mês, registre a NF emitida no ciclo correspondente.",
      "A situação (no prazo, atrasado, emitido) é calculada automaticamente.",
    ] },
  { chave: "financeiro", titulo: "Financeiro (fluxo de caixa)", setor: "Financeiro", rota: "/financeiro", versao: 1,
    objetivo: "Acompanhar entradas, saídas e saldo das empresas.",
    passos: [
      "Os lançamentos vêm das planilhas de fluxo de caixa (atualização a cada hora).",
      "No painel, indicadores vermelhos mostram o motivo e abrem os lançamentos que causaram.",
      "Use Diário, DFC, Pagar, Receber e Conciliação para o detalhe.",
      "Em Classificação, confirme a finalidade de lançamentos novos.",
    ] },
  { chave: "frota", titulo: "Gestão da frota", setor: "Frota", rota: "/gestao-frota", versao: 1,
    objetivo: "Cadastrar veículos, documentos e acompanhar o km.",
    passos: [
      "Em Gestão da frota, a aba Cadastro lista os veículos; clique para abrir a ficha.",
      "Placas são sempre gravadas sem hífen.",
      "O km só sobe pelos lançamentos; correções para menos são feitas pelo gerente geral/admin com motivo.",
      "Transferências entre filiais pedem motivo e ficam registradas.",
    ] },
  { chave: "abastecimento", titulo: "Abastecimento", setor: "Frota", rota: "/abastecimento", versao: 1,
    objetivo: "Lançar e conferir abastecimentos e faturas de posto.",
    passos: [
      "Lançamentos chegam pela planilha, Monday, fatura do posto ou pelo motorista via QR.",
      "Postos internos: abra e feche o turno do dia; fechamento fora da tolerância pede justificativa.",
      "Em Inconsistências, revise km suspeito, placas e preços.",
    ], dicas: ["O sistema bloqueia abastecimento duplicado automaticamente."] },
  { chave: "manutencao", titulo: "Manutenção e O.S.", setor: "Frota", rota: "/manutencao", versao: 1,
    objetivo: "Da solicitação à O.S. concluída.",
    passos: [
      "Solicitações entram na Esteira; arraste entre etapas (cancelar exige motivo).",
      "Abra a O.S., registre pelo menos 3 orçamentos e aprove; as ordens de compra saem por fornecedor.",
      "Anexe fotos de antes/depois e envie os links de assinatura.",
      "Lance a NF; ao concluir, a próxima preventiva é agendada.",
    ] },
  { chave: "pneus", titulo: "Pneus", setor: "Frota", rota: "/pneus", versao: 1,
    objetivo: "Controlar cada pneu pelo número de fogo.",
    passos: [
      "Cadastre o pneu (o número de fogo é gerado se deixar em branco).",
      "Registre montagem, rodízio, recapagem e descarte — tudo fica no histórico.",
      "Valores exigem NF e OC.",
    ] },
  { chave: "sgg", titulo: "SGG (pessoas, documentos, auditorias)", setor: "RH e SGG", rota: "/sgg", versao: 1,
    objetivo: "Manter colaboradores, treinamentos e auditorias em dia.",
    passos: [
      "Cadastre colaboradores e veículos por filial.",
      "Lance treinamentos e documentos com validade; vencimentos aparecem nos avisos.",
      "Importe auditorias e trate cada ação com evidência.",
    ] },
  { chave: "epi", titulo: "EPI e uniformes", setor: "RH e SGG", rota: "/epi", versao: 1,
    objetivo: "Entregar EPI com ficha NR-6 assinada.",
    passos: [
      "Cadastre itens com CA e foto; o painel de liberação mostra pendências.",
      "Na ficha do colaborador, registre a entrega e envie o link de assinatura por WhatsApp.",
      "O estoque da filial baixa automaticamente.",
    ], dicas: ["EPI não liberado gera alerta, mas não impede a entrega."] },
  { chave: "folha", titulo: "Folha por tomador", setor: "RH e SGG", rota: "/folha", versao: 2,
    objetivo: "Enviar a documentação da folha em um único padrão e conferir os pagamentos.",
    passos: [
      "Em Importar, arraste juntos a folha e os comprovantes (NRT e LOG): o sistema identifica tipo, empresa e competência; confira e salve.",
      "Na Conferência, use “Reconciliar comprovantes” — a soma das linhas precisa bater com o pago.",
      "Revise as ocorrências por tomador.",
    ] },
  { chave: "escalas", titulo: "Escalas de motoristas", setor: "RH e SGG", rota: "/escalas", versao: 1,
    objetivo: "Montar escalas dentro do acordo coletivo.",
    passos: [
      "Em Montar, escolha um modelo (5x2, 6x1, 12x36…) e os motoristas.",
      "Confira as visões diária, mensal e anual.",
      "Use Simular para testar cenários sem gravar.",
    ] },
  { chave: "chamados", titulo: "Chamados", setor: "Atendimento", rota: "/chamados", versao: 1,
    objetivo: "Abrir e acompanhar chamados.",
    passos: ["Clique em Novo chamado, descreva e envie.", "A equipe atende pela Fila respeitando o prazo (SLA).", "Acompanhe as respostas no próprio chamado."] },
  { chave: "administracao", titulo: "Usuários, filiais e permissões", setor: "Administração", rota: "/admin", versao: 1,
    objetivo: "Dar acesso às pessoas certas.",
    passos: [
      "Em Matriz e filiais, convide logins de filial (o convite chega por e-mail).",
      "Em Usuários e permissões, defina o perfil e, se preciso, exceções por pessoa.",
      "Toda mudança de permissão fica registrada no histórico.",
    ] },
];

export const guiaPorChave = (k: string) => GUIAS.find((g) => g.chave === k);
/** Concluído só vale para a versão atual do guia. */
export const guiaConcluido = (g: Guia, registros: { guia: string; versao: number }[]) =>
  registros.some((r) => r.guia === g.chave && r.versao >= g.versao);

/** Situação dos guias do colaborador: nunca feitos vs. feitos numa versão antiga (precisa refazer). */
export function situacaoGuias(registros: { guia: string; versao: number }[]) {
  const refazer: Guia[] = [];
  const pendentes: Guia[] = [];
  for (const g of GUIAS) {
    if (guiaConcluido(g, registros)) continue;
    if (registros.some((r) => r.guia === g.chave)) refazer.push(g);
    else pendentes.push(g);
  }
  return { refazer, pendentes };
}

declare global {
  interface Window {
    __lovableEvents?: {
      track?: (event: string, properties?: Record<string, unknown>) => string | null;
    };
  }
}
