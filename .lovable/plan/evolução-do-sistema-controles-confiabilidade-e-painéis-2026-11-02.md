# Evolução do sistema: controles, confiabilidade e painéis

## O que a planilha CONTROLE_CONTRATOS mostra

Ela tem 3 abas e 62 linhas de faturamento, contra os 40 contratos cadastrados hoje. São dois controles em um:

1. **Cadastro do contrato:** valor do contrato (R$ 3,9 milhões no total), empresa Norauto (NRT, LOG, NRT-Manaus), índice de reajuste (IPCA, IPA, dissídio, combustível), se o reajuste foi aplicado (Não, Em negociação, Em renovação), término do aditivo vigente, repactuação de combustível e tipo de locação (só veículo ou com mão de obra).
2. **Ciclo mensal de faturamento:** período de corte (16 a 15, 01 a 30, 21 a 20), data de envio do BMM, data limite da NF, NF enviada em, número da NF/FAT/CTE, prazo de vencimento (5 a 90 dias), impostos e retenções, forma de pagamento, se precisa de pedido, quantidade de notas, responsável (Vilson 15, Átila 9, Gisele 3) e o status ("No prazo — 5 dias", "Emitir amanhã", "Concluído após o prazo", "Atraso por conta do cliente").

Hoje o sistema não tem nada do item 2.

**Problemas encontrados na planilha:**
- 15 linhas têm CNPJ que não está no sistema. São frentes como Artemyn 1 a 6, CF filial, NOA Macapá, Hidrovias 0005, Dow Recursos Naturais e FG Construção.
- O CNPJ da Stihl (87.235… contra 83.235…) e o da GMIN (00.781.322 contra 00.781.332) estão diferentes entre as duas planilhas.
- A Dow está com término em **1930** na Planilha2.
- Hidrovias aparece com "PRECISA AJUSTAR" no código do contrato.

## O que encontrei no sistema

- **Aprovações não são travadas de verdade.** Pelo Kanban, um fiscal consegue mover uma medição direto para "Aprovado", pulando etapas, e o banco aceita. Também não fica registrado quem mudou o status, quando e por quê.
- **Cada painel calcula diferente.** O Dashboard soma o bruto de todas as medições, mas o líquido só das aprovadas. O painel do contrato calcula o saldo de outro jeito, sem despesas nem SLA. Os números não fecham entre telas.
- **Painéis pesados.** O Dashboard baixa todas as medições e itens para somar no navegador, então fica lento conforme cresce.
- **Erros escondidos.** Várias telas mostram "vazio" ou "carregando" para sempre quando algo falha. A troca de perfil de usuário pode deixar a pessoa sem perfil se der erro no meio.
- **Notificações limitadas.** Só carregam ao abrir o sininho e mostram no máximo 10 itens.
- **O que já funciona bem:** o recálculo automático dos totais da medição (itens, despesas, SLA) está protegido no banco.

## Plano proposto, em 5 etapas

### Etapa 1: Cadastro completo a partir da planilha
- Novos campos no contrato: valor contratual, índice de reajuste, situação do reajuste, término do aditivo vigente, repactuação de combustível, tipo de locação e responsável pelo faturamento.
- **Frentes de faturamento:** cada contrato pode ter várias frentes (por exemplo Artemyn 1 a 6, Alcoa Hilux, Mão de obra e Veículos). Cada uma tem seu código no sistema, CNPJ, empresa Norauto, período de corte, prazo de vencimento, impostos, forma de pagamento, se precisa de pedido e quantidade e tipo de notas.
- Importar as 62 linhas, ligando cada uma ao contrato certo pelo CNPJ e pelo número, e criando as frentes que faltam.
- Uma lista de **divergências de cadastro** para você corrigir: CNPJs diferentes, datas impossíveis e códigos a ajustar.

### Etapa 2: Controle mensal de faturamento
- Para cada frente e mês, o sistema gera o ciclo sozinho, com estas datas: corte, envio do BMM, NF deve ser emitida em e vencimento (calculado pelo prazo).
- Registro de BMM enviado, NF/FAT/CTE emitida (número, valor, data), envio ao cliente e pagamento recebido.
- O status é calculado automaticamente, igual ao da planilha: No prazo (X dias), Emitir amanhã, Atrasado, Concluído no prazo, Concluído após o prazo e Atraso do cliente.
- Ao aprovar uma medição, o valor vai direto para o faturamento do mês.

### Etapa 3: Confiabilidade
- **Aprovações travadas no banco:** cada etapa só avança para a próxima e só quem tem o perfil certo pode avançar. Reabrir ou rejeitar exige um motivo. O Kanban e os painéis passam a obedecer essa regra.
- **Histórico de status:** registra quem mudou, de qual para qual status, quando e o motivo. Aparece na linha do tempo da medição.
- **Uma regra única** de bruto, glosa, SLA, líquido e saldo, usada por todas as telas, com testes.
- Totais calculados no banco, em vez de baixar tudo para o navegador.
- Mensagens claras quando algo falha ("sem permissão", "erro ao carregar, tentar de novo"), em vez de tela vazia.
- Troca de perfil de usuário feita de uma vez só, sem risco de deixar a pessoa sem perfil.

### Etapa 4: Painéis e gráficos
- **Dashboard executivo novo**, com o caminho completo do dinheiro: contratado, medido, aprovado, faturado e recebido.
- Evolução mensal com bruto, glosa, SLA e líquido, e linha de meta.
- Carteira por empresa (NRT, LOG, Manaus), por estado e por cliente, mostrando quanto depende dos maiores clientes.
- Reajustes pendentes com o **impacto estimado em R$**.
- **Painel de faturamento:** calendário de emissões, atrasos, contas a receber por faixa de dias (a vencer, até 30, até 60, mais de 90) e desempenho por responsável (no prazo ou com atraso).
- Filtros que valem para todos os painéis (período, estado, empresa, responsável e cliente), clicar no gráfico para abrir os detalhes, e exportar para Excel e PDF.

### Etapa 5: Alertas
- Sininho com a contagem real de pendências: NF a emitir hoje ou amanhã, BMM atrasado, contrato vencendo, reajuste atrasado e pagamento vencido.
- Resumo diário por responsável, aproveitando a integração com o n8n que já existe.

## Pontos para você decidir
- **Frentes:** proponho que fiquem como "frentes" dentro de um mesmo contrato, em vez de 62 contratos separados. Assim, a Artemyn continua sendo 1 contrato com 6 frentes.
- **Ordem:** sugiro fazer na ordem 1, 2, 3, 4 e 5. As etapas 1 e 2 trazem a planilha para dentro do sistema. A etapa 3 garante que os números sejam confiáveis antes de redesenhar os painéis na etapa 4.

## Detalhes técnicos
- Novas tabelas: `billing_fronts` (contrato, código no sistema, CNPJ, empresa Norauto, corte, prazo de vencimento, impostos, pagamento, pedido, documentos, responsável), `billing_cycles` (frente, competência, datas previstas e realizadas, documentos, valores, status derivado) e `measurement_status_history`. Todas com GRANT e RLS ligados ao acesso ao contrato.
- Novas colunas em `contracts`: `valor_contratual`, `indice_reajuste`, `aplicacao_reajuste`, `termino_aditivo_vigente`, `repactuacao_combustivel`, `tipo_locacao` e `responsavel_faturamento_id`.
- A RPC `advance_measurement_status(id, to, motivo)` valida a transição e o perfil, registra o histórico e atualiza os timestamps. A política de UPDATE em `measurements` passa a bloquear a troca direta de status.
- Módulos que rodam no navegador e têm testes: `measurement-finance` (definições de bruto, glosa, líquido e saldo) e `billing-status` (datas e status do ciclo). O `contract-health` continua como está.
- Views ou RPCs de agregação no banco: carteira, evolução mensal, funil financeiro e aging. Os painéis passam a usar `ensureQueryData` e `useSuspenseQuery`, com tratamento de erro.
- A importação da planilha roda uma vez pela ferramenta de dados. A lista de divergências fica salva para revisão.
