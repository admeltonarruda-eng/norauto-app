# Novo padrão de BM da Norauto (com controle de versão)

## Objetivo
- BMs **anexados** (PDF do cliente/fornecedor) continuam no formato original e ficam guardados no histórico da medição, como hoje.
- BMs **gerados pelo sistema** (medições automáticas) passam a usar um **padrão único Norauto**, igual para todos os clientes, com versões.
- Uma nova versão do padrão só é usada depois de **validada** (aprovada).

## O que o padrão novo traz
- Cabeçalho com dois blocos separados e com nome: **Emitente (Norauto)**, com a razão social e o CNPJ da filial do contrato, e **Cliente (Tomador)**, com a razão social e o CNPJ do contrato. Isso acaba com a confusão de CNPJ.
- Contrato, código SAP, OC/pedido, nº do BM, competência e período (dia de corte da frente de faturamento).
- Itens: descrição, placa, quantidade, valor unitário e total, com glosa/SLA quando houver.
- Valor do contrato, BMs anteriores, medição atual, total realizado e saldo.
- Rodapé com o **código da versão do padrão** (ex.: BM-NRT v1.0), data de geração e hash do conteúdo, para conferência.
- Logos da Norauto e do cliente, como os demais relatórios.

## Controle de versão
- Cadastro de versões do padrão: número, descrição das mudanças, situação (rascunho → em validação → validado → substituído), quem validou e quando.
- Só **admin/gerente geral** validam uma versão. Uma versão validada não pode mais ser editada; para mudar, cria-se uma nova versão.
- Só uma versão fica "vigente" por vez. Cada BM gerado grava a versão usada e uma cópia do conteúdo, então a reemissão sai igual ao original.
- Prévia em PDF com uma medição real antes de validar.

## Onde aparece
- Medições → "Padrão de BM": versões, prévia e validação.
- Na medição, o dossiê mostra a origem do BM: "Anexado (formato original)" ou "Gerado – padrão vX".
- O robô de medições automáticas usa a versão vigente. Sem versão validada, ele **não gera** e avisa.

## Fora deste passo
- Nenhuma medição ou BM já existente muda.
- As regras de aprovação e envio continuam as mesmas.

## Detalhes técnicos
- Tabela `bm_padroes` (versão, layout em JSON, status, validado_por/em, imutável depois de validado por trigger) e colunas novas, todas opcionais, nos registros de BM gerado (`padrao_id`, `conteudo` em JSON, `hash`), seguindo a mesma RLS do contrato.
- Geração do PDF num módulo browser-safe `bm-padrao` (jsPDF + `client-logo`), com testes do cabeçalho Emitente/Tomador.
- O leitor do BMM reconhece o rodapé de versão, para reimportar BMs gerados pelo sistema.
