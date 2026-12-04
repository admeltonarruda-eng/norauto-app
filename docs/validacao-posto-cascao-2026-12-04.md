# Validação do modelo real — Posto Cascão

Data: 04/12/2026. Fonte: PDF `POSTO CASCAO - 1.pdf` enviado pelo usuário, uma página. Inspecionados metadados, fontes, camada de texto, imagens embutidas e página rasterizada. Nenhum lançamento foi importado ou alterado no banco.

## Resultado da conferência

O arquivo é um relatório de faturas a receber, não um detalhamento fiscal por produto. Identifica Posto Cascão, CNPJ 22.955.868/0001-88, fatura comercial 35069, emitida em 02/12/2026 e vencendo em 05/12/2026. A fatura comercial não foi tratada como número de nota fiscal.

Foram lidos 19 documentos, com quantidade reportada de 3.316,973 e total de R$ 24.876,01. As somas das linhas, subtotal, total geral e contagem conferem. As datas dos movimentos vão de 17/11/2026 a 30/11/2026. Isso não comprova o período contratual de fechamento, que não é declarado pelo documento e permanece ausente.

Os códigos são `10A` e `PRO`, sem legenda. Quatro documentos agrupam `10A,PRO`, sem preço unitário nem quantidade/valor por produto: NC.320310-0, NC.320695-0, NC.321087-0 e NC.322279-0. Não é seguro transformar toda a quantidade em litros de diesel, presumir o significado de PRO, dividir valores por inferência ou calcular preço de combustível sobre o total misto.

A placa SZV5F48 registra km 679.999 em 18/11 e 68.849 em 23/11. O leitor preserva os números originais e sinaliza regressão, sem corrigir nem atualizar hodômetro. Não foi verificado qual número é correto.

## Adequação local implementada

Foi adicionado leitor determinístico browser-safe específico do relatório. Valida identificação do modelo, cabeçalhos, linhas completas, datas, documentos únicos, aritmética dos valores, quantidade e totais. Retorna ausência de resultado se o modelo não puder ser validado integralmente; não entrega um subconjunto aparentemente completo.

O fluxo de seleção reconhece esse modelo antes do fallback de IA e oferece prévia documental com documentos, datas, placa, km, códigos e valores originais. A importação de abastecimentos fica bloqueada, tanto no estado visual quanto no handler, porque a granularidade e as descrições de produto não são suficientes. Não são executadas consultas de correção de placas, atualização de km ou RPC de importação para essa prévia reconhecida. Relatório de cobrança com cabeçalho reconhecido mas inválido recebe erro explícito, sem fallback silencioso capaz de inventar classificação.

Essa é leitura e conferência documental, não importação concluída. A decisão de não gravar é uma proteção de integridade: para importar abastecimentos é necessário obter do posto um extrato por produto/documento, com descrição, quantidade e valor separados. A legenda oficial dos códigos também deve ser obtida; apenas a legenda não decompõe as quatro linhas mistas.

## Testes executados e limites

Foram aprovados 79 testes offline, zero falhas: 47 do leitor Cascão, três contratos estáticos de integração da tela e 29 regressões do fluxo anterior. Comando: `node --test tests/posto-cascao.node.test.mjs tests/posto-cascao-ui.node.test.mjs src/lib/fatura-posto.regression.test.mjs src/lib/fatura-arquivo.regression.test.mjs src/components/abastecimento/fatura-posto-fluxo.test.mjs`.

O leitor foi conferido contra o texto integral do PDF real e fixtures sanitizadas de layout e simulação das células do browser por posição. A simulação não equivale a execução real de PDF.js no navegador. Os testes incluem recusa de linha ausente/malformada, data inválida, duplicidade e diferença nos totais. Testes estruturais de UI não são interação React.

Não houve navegador autenticado, chamada IA, banco, importação real, migration, instalação, build ou publicação. Vitest/typecheck permanecem pendentes pelos bloqueios de dependências já documentados. O arquivo real confirma a incompatibilidade do leitor genérico com este formato, mas não demonstra a causa exata da mensagem de permissão da captura anterior. O suporte local não é garantia de operação em produção.

## Fontes e arquivos

Fonte primária: PDF enviado pelo usuário, página 1. Código: [leitor Cascão](../src/lib/fatura-posto-cascao.ts) e [fluxo de prévia](../src/components/abastecimento/ImportarFaturaPosto.tsx). Evidências automatizadas: [testes do leitor](../tests/posto-cascao.node.test.mjs) e [contratos da integração](../tests/posto-cascao-ui.node.test.mjs). Histórico desta correção: [relatório anterior](correcoes-fatura-posto-2026-12-04.md).
