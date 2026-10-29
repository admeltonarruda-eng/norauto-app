# Acelerar a importação da medição completa

## Objetivo
Reduzir o tempo de leitura e gravação da planilha fechada, mantendo as validações atuais e uma indicação de progresso responsiva.

## Alterações
- Carregar o leitor de Excel e o arquivo em paralelo, ignorando elementos visuais da planilha que não participam da importação.
- Evitar processamento e renderizações repetidos durante a leitura; consolidar QQP e rateios em uma única passagem.
- Substituir exclusões e inserções em vários pedidos por uma operação única e atômica no Lovable Cloud.
- Atualizar os totais somente ao final e preservar a medição anterior caso qualquer etapa falhe.
- Atualizar apenas os dados em tela relacionados à medição concluída, evitando recargas desnecessárias.

## Segurança e regras preservadas
- A operação continuará limitada a usuários internos autorizados e à medição acessível ao usuário.
- Todas as quantidades e valores continuarão com arredondamento linha a linha em 3 casas.
- Toda linha QQP poderá usar qualquer Centro de Custo.
- Despesas reembolsáveis continuarão fora da base de glosa de SLA.

## Validação
- Conferir compilação e logs da aplicação.
- Testar leitura com a planilha completa anexada sem gravar novamente dados reais.
- Confirmar progresso, fechamento automático e funcionamento em celular e computador.
