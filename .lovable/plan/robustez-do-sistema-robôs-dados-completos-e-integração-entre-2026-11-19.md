# Robustez do sistema: robôs, dados completos e integração entre módulos

## Diagnóstico (confirmado no código)
1. **Os robôs podem dar "sucesso" quando algo falhou.** Medições automáticas: o registro do envio e a marcação do ciclo não conferem erro, então um e-mail pode contar como enviado sem ficar gravado no histórico. Uma falha geral grava `falhas: []`. Fluxo de caixa: se a lista de empresas não carrega, a execução sai "ok" e vazia. Saldos iniciais podem ser apagados sem que os novos sejam gravados. Abastecimento: uma aba opcional que falha vira aba vazia. Nos três robôs, o registro da execução pode falhar em silêncio.
2. **Painéis que cortam dados no limite de 1.000 linhas:** gestão de contrato (QQP, medições, ciclos, aditivos), validação de medição, painel de manutenção (pneus e alinhamentos), custos de manutenção (itens/orçamentos) e o próprio robô de medições (ciclos com teto fixo).
3. **Regras duplicadas que divergem:** a normalização de placa tem três versões; km/L e custo/km do novo "Custo por veículo" não seguem a regra do relatório do veículo, que descarta hodômetros implausíveis.
4. **Integração incompleta:** o custo por veículo rateia a manutenção do caixa por km, mesmo havendo custo real por O.S./placa. Veículos sem abastecimento somem do cálculo.
5. **Testes:** a lógica de decisão é testada, mas a execução dos robôs (gravação, falha, resposta) não é.

## Etapas (cada uma deixa o sistema funcionando)
1. **Robôs à prova de falha silenciosa.** Um helper único `gravarOuFalhar` confere todo erro de escrita. Falha parcial passa a ser status `parcial`/`erro` (HTTP 207/500), nunca `ok`. Erros fatais entram em `falhas`. Saldos do fluxo de caixa passam a ser trocados numa RPC atômica (apaga + insere juntos). Falha em segundo plano grava o registro da execução.
   *Confirmação:* testes do runner com banco simulado falhando em cada escrita.
2. **Monitor dos robôs (novo).** Uma tela "Saúde das automações" mostra a última execução de cada robô, a duração, linhas lidas × gravadas, as falhas e um alerta de atraso (sem sucesso há mais de 2× o intervalo). Um robô vigia novo, de hora em hora, marca execuções presas em "rodando" e cria alerta no Painel.
   *Confirmação:* forçar uma falha local e ver o alerta.
3. **Dados completos.** Um helper único de paginação (`buscarTodas`) é aplicado nos 6 pontos listados.
   *Confirmação:* teste com mais de 1.000 linhas simuladas e comparação dos totais antes e depois nas telas.
4. **Regras únicas.** As placas passam todas por `normPlaca`. O custo por veículo passa a usar a km validada do relatório do veículo.
   *Confirmação:* testes existentes mais casos com acento e hodômetro implausível.
5. **Integração custo × manutenção × caixa.** A manutenção por veículo vem das O.S./OCs reais da placa. O caixa rateia só o saldo não atribuído (financiamento por chassi→placa, quando houver ligação). Veículos sem abastecimento também aparecem. Uma conciliação mostra OCs emitidas × saídas de manutenção no caixa, com a diferença destacada.
   *Confirmação:* testes de soma (total por veículo = total da frota).
6. **Novos robôs de consistência (diário).** Um robô cruza os módulos e gera pendências: abastecimento sem veículo/filial, O.S. concluída sem NF, NF de posto sem fatura conciliada, medição aprovada sem ciclo de faturamento, km que caiu, documento do veículo vencendo. Tudo vai para a tela de inconsistências existente, sem nunca alterar valores sozinho.
   *Confirmação:* teste por regra e uma execução real com contagem revisada.

## Fora deste plano
Dividir os arquivos gigantes (diálogos de importação de BM com 1.300 a 2.300 linhas) fica para depois. É uma mudança de organização sem efeito para o usuário, e mexer agora aumenta o risco.
Segurança: rodar a varredura completa na aba Segurança. Esta revisão não substitui essa varredura.
