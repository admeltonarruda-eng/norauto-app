# Conferência de BM com IA — análise

**Hoje a tela:** escolhe contrato → envia arquivo → IA lê → regras conferem valor, período, sobreposição e preço da QQP → "Aplicar na medição". Sem histórico por arquivo, sem analytics, sem ligação com as funções novas.

## Lacunas encontradas (o que já existe no sistema e a tela não usa)

| # | Função nova existente | Problema hoje | Proposta |
|---|---|---|---|
| 1 | Leitor BMM Norauto (sem IA) | BMM Norauto vai para a IA mesmo tendo leitor exato | Detectar BMM e usar o leitor exato; IA só para outros formatos |
| 2 | Identificação automática de contrato/mês (lote) | Usuário precisa escolher o contrato | Pré-selecionar contrato e mês pelo arquivo (pode trocar) |
| 3 | CNPJ da Norauto no BM | Não confere CNPJ | Aceitar CNPJ Norauto ou do cliente; alertar outro |
| 4 | Preço pela versão aprovada (aditivo vigente no mês) | Aceita qualquer preço (original **ou** aditivo) em qualquer mês | Esperar o preço vigente na competência e mostrar a base aprovada |
| 5 | Saldo por item QQP | Não avisa excesso | Alertar quando o BM ultrapassa saldo de qtd./valor do item ou do contrato |
| 6 | Bloqueio de BM já lançado | Pode reaplicar o mesmo arquivo | Avisar/bloquear mesmo arquivo ou mesmo nº de BM já lançado |
| 7 | Histórico do lote + tratativas append-only | Tratativa sobrescreve a lista de pendências | Registrar justificativa/tratativa no histórico, sem apagar |
| 8 | Prévia / corrigir campos | Não dá para corrigir leitura | Usar a mesma prévia com correção registrada |
| 9 | Criar medição do mês | Se não existe medição, para | Botão para criar a medição do mês (como na importação) |
| 10 | Painel BMM + analytics | Nada aparece no painel | Registrar envio, conferência, lançamento e falha |
| 11 | Dossiê / Padrão de BM | Sem atalho | Link para o dossiê da medição após aplicar |

**Não muda:** a IA continua só lendo; valor só entra na medição pelo botão confirmado; regras de aprovação, valores existentes e BMs anexados ficam iguais.

**Arquivos:** tela `medicoes/conferencia-ia.tsx`, regras `bm-ai-checks.ts` (itens 3–5), testes dessas regras.
