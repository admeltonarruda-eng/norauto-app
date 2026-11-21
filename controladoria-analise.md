# Controladoria — análise das três planilhas

Análise de todas as abas e células em 21/11/2026. Nenhuma fórmula da origem foi recalculada, corrigida ou executada; referências externas não foram seguidas. Valores abaixo são resultados já salvos pelo Excel, não certificação contábil.

## Inventário integral
| Arquivo | Abas | Células com conteúdo | Fórmulas | Erros salvos |
|---|---:|---:|---:|---:|
| DRE_2026_-_CONTRATO_SX_PORTOS_1.xlsx | 9 | 1.844 | 1.125 | 7 |
| CUSTO_MENSAL_DRE_S_POR_CONTRATO_-_NRT_E_LOG_2.xlsx | 1 | 233 | 90 | 0 |
| CUSTO_DE_MOBILIZAÇÃO_CONTRATUAL_-_NRT_E_LOG_1.xlsx | 1 | 320 | 102 | 0 |

Total: 11 abas, 2.397 células, 1.317 fórmulas. Inclui células com espaços da origem e abas vazias. O arquivo DRE contém dois vínculos externos; os demais não têm vínculos externos registrados. Todas as fórmulas possuem resultado salvo, inclusive os sete resultados de erro.

## Vínculo confirmado
Os três arquivos estão vinculados ao contrato existente SX PORTOS LTDA, CNPJ 58.259.874/0001-48, filial São Luís. O administrador confirmou que os faturamentos de janeiro a abril e o título ARTEMYN na Mobilização pertencem à SX PORTOS. Essa confirmação não altera o texto original nem concilia os valores. Acesso inicial: mesmos perfis do Financeiro, administrador e gerente geral, com permissões próprias por módulo.

## 1. DRE por contrato
### Abas
- PERFIL: 65 linhas × 12 colunas, 206 células, sem fórmulas.
- RESUMO MENSAL - PREV X REAL: 101 × 13, 402 células, 300 fórmulas.
- GERAL: 49 × 30, 480 células, 378 fórmulas.
- 01. FATURAMENTO: 36 × 32, 266 células, 160 fórmulas.
- 02. RECEBIMENTO: 55 × 30, 469 células, 281 fórmulas.
- 03. CUSTO COM PESSOAL, 04. CUSTO COM VEÍCULO, 05. FINANCIAMENTO: sem conteúdo preenchido.
- 06. DEPRECIAÇÃO: 7 × 8, 21 células, 6 fórmulas.

### Perfil de origem
Contrato 008/2026; locação sem motorista; um BYD Dolphin Mini; prazo 48 meses; início 02/06/2026; término 02/06/2030; R$ 3.685,00 mensais e R$ 176.880,00 globais. Franquia 1.000 km/mês, excedente R$ 2,85/km. Preventiva: 20.000 km ou 12 meses. Vida de pneus citada: 36.000 km. Reajuste IPCA anual, mas o texto apresenta data-base 02/05/2027, diferente do dia/mês de início: revisar sem alterar contrato ou agenda.

### Resumo anual salvo (jan–dez/2026)
| Indicador | Previsto | Realizado |
|---|---:|---:|
| Faturamento | R$ 22.110,00 | R$ 22.529,05 |
| Recebimento | R$ 22.110,00 | R$ 18.844,05 |
| Custo | R$ 3.354,665 | R$ 3.339,037 |
| Retenções | R$ 0,00 | R$ 0,00 |
| Créditos | R$ 1.573,996 | R$ 1.246,105 |
| Financiamento | R$ 21.674,59 | R$ 15.481,85 |

O resumo possui três cenários: Previsto, Realizado e Previsto ajustado. O faturamento e o recebimento previstos ajustados repetem os previstos; não tratar como terceira receita. Novembro/dezembro realizados têm zero salvo em várias células, enquanto o saldo não está preenchido: distinguir zero explícito de ausência.

Sete #DIV/0! em RESUMO MENSAL - PREV X REAL: M8, M43, M44, M45, M47, M48, M49. Os seis últimos dividem por M42 = C47+E47+F47 = 0 (maio); são participações auxiliares, não valores financeiros mensais. Apresentar indisponível e manter fórmula e erro nos detalhes.

GERAL: saldo = recebimento + retenções − impostos − pessoal − financiamento − custos dos veículos + crédito de impostos. Importar o saldo salvo, sem reclassificar como lucro/EBITDA. Financiamento é fluxo de caixa e não despesa integral de DRE contábil; não criar margem contábil sem classificação aprovada. Créditos tributários requerem validação fiscal.

Faturamento julho R$ 8.723,80, agosto R$ 5.420,65, setembro R$ 4.699,60, outubro R$ 3.685,00. Recebimento setembro zero e outubro R$ 4.699,60: diferença de competência, não prova automática de inadimplência. Divergência faturamento–recebimento anual R$ 3.685,00; não registrar cobrança automaticamente.

## 2. Custo mensal — NRT e LOG
Aba 11. SX PORTOS, 51 × 25. Cabeçalho anual janeiro–dezembro com pares NORAUTO/LOGÍSTICA. Blocos: faturamento, recebimento, retenções, pessoal, manutenção, operação, financiamento e responsáveis.

Totais mesclados abrangem NRT + LOG: não atribuir o valor consolidado apenas à NRT, não somar subtotais novamente com linhas analíticas. Células vazias permanecem ausentes.

Faturamentos consolidados de janeiro R$ 315.264,44, fevereiro R$ 620.905,61, março R$ 1.502.027,65, abril R$ 920.608,89: magnitude incompatível com a referência mensal de R$ 3.685,00 da DRE. Vínculo confirmado pela administração; conciliação documental continua pendente. Não usar os dois arquivos como receitas adicionais do Financeiro.

Documentação junho: IPVA R$ 910,77 + despachante R$ 200,00 = R$ 1.110,77. Seguro julho R$ 37,02, agosto R$ 36,42, setembro R$ 37,77, outubro R$ 33,12. Financiamento junho–outubro R$ 3.096,37/mês. As linhas de pessoal/manutenção estão principalmente vazias; subtotal de fórmula igual a zero não comprova ausência de custo.

## 3. Mobilização contratual
Aba 11. SX PORTOS, 109 × 34. Blocos: manutenção (linhas 1–7), operação (13–19), documentação (24–29), duas memórias de rescisão (42–88), patrimônio/depreciação (95–100), financiamento (103–106).

Placa UJR5D45, Dolphin Mini elétrico; estimativa 2.000 km/mês, diferente da franquia de 1.000 km: conceitos diferentes, não corrigir um pelo outro. Combustível não informado: não inferir diesel por título de coluna.

Pneu unitário R$ 400,00 × 4 / 36.000 km = R$ 0,044444/km; vida 18 meses. Manutenção R$ 500,00 / 20.000 km = R$ 0,025/km; vida 10 meses. Cronograma salvo: maio/2027 R$ 500,00, dezembro/2027 R$ 1.600,00; janeiro–junho/2026 ausentes, não zero. São projeções, não ordens de serviço nem agendamentos.

Aquisição 01/04/2026, R$ 104.711,20; depreciação E97/60 = R$ 1.745,187/mês; crédito 9,25% = R$ 161,430/mês. DRE registra depreciação junho de três meses (R$ 5.235,56), diferente da mensal regular; preservar ambos.

Simulações de rescisão usam salário R$ 2.000,00, FGTS 8%, multa 40%, períodos 48/36/24/12 meses. Totais simulados R$ 5.232,00 / R$ 4.464,00 / R$ 3.696,00 / R$ 2.928,00. Média rotulada “ponderada” usa divisão simples por 2 em S57; W62 também divide soma de três parcelas por 2 (uma vazia): manter e sinalizar para revisão, não aplicar regra de folha.

A103 cita ARTEMYN apesar do arquivo SX PORTOS. Administração confirmou SX PORTOS. Bloco de financiamento sem banco, empresa, contrato, parcelas ou datas; apenas placa UJR5D45 em D106. Não criar financiamento fictício.

## Padronização aplicada
- Uma importação imutável por SHA-256 + contrato + módulo, incluindo bytes originais, todas as abas/células, fórmulas, resultado salvo, formatos e mesclagens.
- Importações seguintes passam por arquivo → aba/cabeçalho/colunas → prévia de dados e alertas → confirmação; leitura refeita no servidor e gravação com RLS.
- Contrato e ano explícitos. NRT/LOG não inferidos de células sem empresa. Mesclados consolidados permanecem consolidados.
- Tabelas com busca, filtros, ordenação, paginação de 50, visão salva, detalhe de origem e exportação do recorte.
- Indicadores com período/fonte; DRE compara com previsto no mesmo recorte; sem referência mostra “Sem base”.
- Gráficos com unidade, legenda, rolagem interna no celular e ausentes não convertidos em zero.
- Sem alterações em contratos, notas, recebimentos, folha, financiamento, frota, planos, permissões de outros módulos ou robôs.

## Limitações e revisão
A DRE é gerencial da planilha, não demonstração contábil certificada. Vínculos externos não são sincronizados; validar atualização na fonte antes de uma próxima importação. Nenhuma integração com módulos operacionais é automática. Ano 2026 dos dois arquivos sem ano no título foi assumido pelo contexto da DRE e cabeçalhos 2027 da Mobilização; revisável na próxima importação.

## Verificação realizada
- Três arquivos importados pela interface com conta administrativa conectada; consulta posterior confirmou 9/1/1 abas e 1.844/233/320 células. Repetição das três importações mantém uma por arquivo/módulo.
- 23 testes automatizados aprovados, incluindo resultados zero de fórmulas, cenários, totais reais, subtotais consolidados, projeções e mapa de permissões.
- Telas verificadas em 1280×1800, 384×740, 320×740 e 686×498: sem deslocamento da página; gráficos e tabelas com rolagem interna e dados visíveis.
- Filtro julho/2026 retorna faturamento R$ 8.723,80; download original confere SHA-256; CSV do recorte de erros contém as sete ocorrências.
- Não foram executados nesta entrega testes com contas de outros perfis. Políticas de acesso e concessões iniciais foram inspecionadas no banco; nenhuma permissão existente foi ampliada.
