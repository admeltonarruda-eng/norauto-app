# Conferência inteligente da planilha de fechamento

## Entrega
- Permitir que fiscais e administradores enviem a planilha de fechamento diretamente na medição, sem alterar os dados já lançados durante a análise.
- Reaproveitar o reconhecimento rápido da aba de Rateio e comparar cada linha com o padrão vigente do contrato: QQP, centro de custo obrigatório, preço, quantidade, subtotal, conta contábil, competência e arredondamento em 3 casas.
- Separar divergências objetivas, calculadas pelo sistema, de observações contextuais produzidas pelo AI Gateway com base nas regras do contrato e no histórico aprovado.
- Exibir antes do lançamento um resumo com totais, quantidade de inconsistências por gravidade, linhas afetadas, motivo e ação recomendada.
- Disponibilizar as ações “Corrigir planilha” e “Confirmar lançamento”; somente a confirmação explícita do fiscal gravará itens e rateios.
- Guardar o resultado da conferência por medição, incluindo arquivo, responsável, data, resumo e divergências, para consulta na aba Validação.

## Segurança e regras
- Autorizar análise e confirmação apenas para fiscal vinculado ao contrato e administradores; manter o isolamento por empresa, filial e contrato.
- Validar novamente no servidor a medição, o contrato, as linhas QQP e a permissão do usuário antes de salvar.
- Manter as regras existentes: qualquer linha QQP pode ser apropriada em qualquer centro de custo, Centro de Custo continua obrigatório e todos os cálculos usam arredondamento linha a linha em 3 casas.
- Não enviar a planilha inteira à IA: enviar somente um resumo estruturado e limitado das divergências, sem dados pessoais desnecessários.
- Exibir no aplicativo a mensagem segura retornada pelo AI Gateway em caso de erro; a indisponibilidade da IA não poderá causar lançamento automático.

## Implementação
- Criar armazenamento protegido para as conferências e suas divergências, com políticas de acesso por medição e permissões específicas para fiscal/admin.
- Criar uma função autenticada para análise prévia que carregue regras e histórico no servidor e use `openai/gpt-6-astra` pela Responses API em modo streaming, com saída estruturada e sem persistência no provedor.
- Atualizar o importador para manter os dados em memória após a leitura, solicitar a análise, apresentar o relatório e chamar a operação atômica de importação somente após confirmação.
- Atualizar o painel de validação para mostrar a conferência mais recente e permitir nova análise quando a planilha mudar.

## Validação
- Testar fiscal autorizado, usuário sem permissão, planilha válida, QQP inexistente, Centro de Custo ausente, preço divergente, quantidade atípica e falha do AI Gateway.
- Confirmar que cancelar ou escolher “Corrigir planilha” não altera a medição.
- Confirmar que “Confirmar lançamento” grava uma única vez, recalcula os totais e mantém 3 casas decimais.
- Validar o fluxo completo e a apresentação em celular e computador.
