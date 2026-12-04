# Orçamento integrado 2027 — diagnóstico e metodologia proposta

Data: 04/12/2026. Base documental: ORÇAMENTO_2027_v24.xlsx fornecido pelo usuário; base técnica: código local do Norauto. Entrega metodológica, sem modificar a planilha original, importar dados, recalcular o arquivo, acessar banco ou publicar mudanças. Não é validação contábil, tributária ou garantia de projeção; premissas fiscais e reconhecimento de receitas/custos precisam de aprovação dos responsáveis financeiros e contábeis.

## Síntese

A planilha já contém o desenho de um orçamento integrado: DRE por empresa e consolidada, orçamento por contrato, fluxo de caixa, contratos e reajustes, despesas rateadas, investimentos, frota/depreciação, tributos, premissas, naturezas e bases históricas. A recomendação é preservar esse trabalho como baseline versionada e ligar cada mês às fontes do sistema, sem substituir silenciosamente o orçamento aprovado pelos dados novos.

O painel deve separar três planos: resultado por competência, faturamento e carteira, e caixa por datas de recebimento/pagamento. Medição aprovada, NF emitida e entrada de caixa representam etapas da mesma cadeia, não três receitas somáveis. A oportunidade de reduzir ociosidade é cenário comercial adicional, não faturamento garantido nem parcela automaticamente incorporada ao orçamento.

## Diagnóstico da planilha recebida

Foram identificadas 23 abas e 48.145 fórmulas no XML. Não foram encontrados erros Excel armazenados nas células do arquivo original. Isso comprova apenas ausência de erros explícitos nos valores salvos, não correção das fórmulas nem atualidade do recálculo. Foram feitas leituras separadas de fórmulas e caches; o arquivo não foi salvo nem recalculado. Não há vínculos externos de workbook no inventário recuperado.

A aba Premissas declara dimensão até a linha 1.048.576, que também aparece como linha física no XML; consumidores devem ignorar linhas vazias e não confiar em max_row para leitura de valores. O cache ausente de fórmulas condicionais da Base Realizado BF coincide com linhas sem entrada, portanto não deve ser classificado automaticamente como erro de fórmula. Há também um cache ausente em Frota e Depreciação cuja causa não foi determinada.

Base Realizado BF!A5:E3004 não tem linhas de entrada preenchidas. As fórmulas de F/G classificam naturezas e produzem vazios/zeros; por isso, o realizado zero nos painéis não comprova que não houve movimento. Na data desta análise, 2027 ainda é futuro. A tela deve exibir “sem carga de realizado” até haver cobertura válida da competência, e não desvio desfavorável de 100% contra um orçamento positivo.

Contratos 2027!A5:Y32 identifica empresa, base out/26, regra/data-base, mês de reajuste, percentual, fim e renovação. As colunas M:X representam ajustes sobre a base, não necessariamente o faturamento total do contrato: por exemplo, M6 é 21.896,704, que corresponde a 427.670 × 5,12%, e não à receita integral. Importar essa região como receita mensal subestimaria a base. O vínculo correto deve rastrear a receita final nas abas de orçamento/mapa, preservando separadamente base e ajuste.

A própria planilha descreve Unitapajós BCN/ITB como divisão de metade do faturamento, logo hipótese de alocação, não confirmação contratual independente. As linhas SP-03 aparecem com renovação alterada entre v23/v24 conforme notas do arquivo; isso é histórico declarado na planilha, não contrato/aditivo verificado por esta análise. O risco armazenado em Contratos 2027!E44 é R$ 3.892.546,50 de receita vinculada à hipótese de renovação segundo a fórmula atual. Não é perda esperada nem valor recalculado nesta sessão.

Fluxo de Caixa Norauto!D9:G9 usa distribuição M a M+3 de 22,71%, 34,88%, 0,24% e 42,17%, somando 100%. É distribuição média da carteira; não substitui prazo individual por contrato/NF. D12:F12 concentra 100% dos custos no mês, enquanto a nota menciona exemplo de prazo de fornecedores: precisa de decisão explícita, não ajuste presumido. D14:F14 estima carteira anterior com base histórica, a substituir pelos títulos reais de abertura. D7 é saldo previsto negativo, não saldo bancário reconciliado.

O cache de Fluxo de Caixa Consolidado!P30 indica saldo final projetado de R$ -5.188.979,89 e D39 informa 12 meses com saldo negativo. São resultados salvos das premissas atuais, não previsão certificada. Antes de decidir captação, validar saldo inicial, carteira, dívida, retenções, despesas e distribuição de caixa. Não tratar necessidade de capital como consequência inevitável de um modelo ainda não conciliado.

Despesas por Contrato usa pesos do faturamento de jul/ago/out de 2026. Orçamento por Contrato!A4 informa receita/depreciação atribuídas diretamente, pessoal pela folha de out/26 e outras rubricas estimadas pelo valor da frota. Essa mistura exige rótulos de custo direto versus rateio e trilha de origem. Nota da Proposta!C7 declara separação por CNPJ e conta-corrente entre empresas, enquanto despesas gerenciais combinam bases: o rateio gerencial não deve virar transferência de despesa contábil entre NRT/LOG.

Premissas!C7 contém crescimento de 10%, C8 PMR de 15 dias, C13 IPCA de 5,12% e C26:C29 cenário de Transfer de R$ 55 mil/mês na NRT, custo direto de 10% e início em janeiro. São valores fornecidos na planilha, não premissas externas verificadas nesta sessão. Não confirmar projeções Focus ou percentuais tributários apenas pelas citações impressas. A receita de Transfer e a oportunidade de ociosidade podem usar a mesma capacidade: precisam de teste de dupla contagem antes de somar cenários.

## Unidade de planejamento e fontes

A chave gerencial proposta é revisão do orçamento × cenário × empresa × contrato × frente/serviço × competência × natureza × centro de custo. O cadastro mestre deve continuar sendo contracts.id; nomes, pasta e códigos SAP são auxiliares de reconciliação. Correspondência automática por nome não basta. A tabela de vínculo deve exigir empresa/CNPJ, número contratual, frente e vigência, admitir revisão humana e guardar fonte e motivo. Ambiguidade fica pendente, não distribuída arbitrariamente.

O cadastro de contratos possui data_inicio, data_vencimento, termino_aditivo_vigente e prazo_indeterminado. O plano precisa manter versões temporais de aditivos e preços. Prazo indeterminado não significa receita garantida até o fim do ano: usar horizonte explícito e informar exposição, sem confundir a data técnica sentinela com término real.

Há estrutura local budgets, budget_lines, budget_actuals e budget_period_closures. Porém o handler de recálculo agrega allocations.subtotal de medições aprovadas por mês/CC/conta. Esse “realizado” não mede custos incorridos nem pagamentos. A view v_budget_vs_actual aparece nos tipos, mas seu SQL não foi recuperado; não presumir composição implantada. budget_lines.contrato_sap é metadado: escolher um contrato no importador não reparte automaticamente uma planilha multicontrato.

Usar measurement-finance para valores de medição; billing_cycles para emissão, valor faturado, vencimento, pago_em e valor_pago; billing_fronts para calendário e regras de cobrança. Medição aprovada e NF têm bases distintas. Pago_em isolado não certifica quitação; saldo deve considerar recebimentos parciais conciliados, estornos e retenções classificadas separadamente.

fin_lancamentos é espelho financeiro por empresa, origem e origem_id; não possui vínculo contratual nos campos examinados. Criar camada de conciliação/classificação auditável sem sobrescrever o espelho. A heurística atual de empresa+número de NF na descrição não suporta, sozinha, baixa automática, pagamentos parciais ou repetição de número por emitente.

Custos de O.S. têm vínculo contratual da abertura e OC emitida; isso é compromisso/documento emitido, não pagamento. Combustível, pneus, alinhamento e folha devem usar vínculo histórico do evento, nunca só o contrato atual do veículo. Controladoria guarda snapshots de planilhas, que são fonte documental e não devem ser somados aos mesmos eventos operacionais novamente.

## Metodologia de receita para os doze meses

Montar calendário diário dos contratos e frentes, de janeiro a dezembro, com interseção entre vigência confirmada, aditivos aprovados e período do mês. Receita prevista por item é quantidade prevista × tarifa vigente × fator de faturabilidade. Para mensalidade, o fator pode ser integral ou proporcional aos dias conforme cláusula; não aplicar automaticamente dias/30 ou dias do calendário sem base contratual. Serviços por km, hora, viagem e medição devem usar seus próprios drivers e limites QQP.

Reajuste entra apenas na data e no índice/aprovação aplicáveis. Se o índice futuro não estiver definido, guardar hipótese e origem. Reajuste negociável sem aceite fica em cenário, não em receita contratada. Acabamento de vigência interrompe receita contratada; renovação presumida deve ser uma camada separada com valor em risco. Probabilidade, se usada, é informada e aprovada, nunca presumida. Mostrar base contratada, renovação, reajuste pendente e novos negócios em colunas separadas.

Apuração de resultado, NF e caixa não deve compartilhar a mesma data por conveniência. A competência de prestação decorre do serviço; o ciclo de faturamento segue emissão; o caixa segue vencimento esperado e recebimento efetivo. A liberação de BM continua separada da aprovação financeira e nenhuma projeção deve acionar envio ou aprovação automaticamente.

## Metodologia de entradas e saídas

Construir títulos projetados por frente a partir de corte, emissão prevista, prazo e calendário contratual. Entradas previstas no mês são parcelas com recebimento esperado naquele mês, líquidas das retenções efetivamente aplicáveis, mais a carteira inicial e outras entradas identificadas. Títulos vencidos precisam de data de recuperação revisável, sem deslocamento automático que esconda atraso. Valores que cruzam dezembro continuam numa cauda de 2028, para conciliar faturamento de 2027 com caixa e saldo a receber.

A carteira de 31/12/2026 deve vir de títulos abertos, abatimentos e recebimentos conciliados, não de múltiplos de outubro. Saldo inicial deve ser saldo reconciliado por empresa/conta. Movimentações entre contas próprias e intercompanhias não são receita operacional; no consolidado, eliminar transferências identificadas sem apagar suas trilhas nas visões individuais.

Saídas seguem obrigações com competência, emissão e vencimento distintos. Separar custos diretos, despesas fixas, folha/encargos, tributos, investimentos, principal de dívida e juros. Depreciação compõe resultado quando aplicável, não saída de caixa; aquisição de ativo não vira despesa integral e parcela do principal não vira custo novamente. Cartões exigem identidade de compra/parcelas: não somar despesa do item, fatura e pagamento como três custos.

Retenções tributárias, créditos e compensações precisam de posição própria; não assumir perda definitiva nem deduzir duas vezes. Validar todas as premissas de tributos com a contabilidade antes de considerar fluxo líquido de impostos aprovado. Não recomendar financiamento apenas a partir de caixa negativo não reconciliado.

## Custos, rateios e memória

Projetar custo direto pelo driver que o causa: pessoal por escala/alocação e encargos aprovados; combustível por km planejado, consumo e preço; manutenção por plano e histórico pertinente; pneus por vida útil/rodagem; seguros/documentos por cronograma; locação de terceiros conforme obrigação. Custos fixos persistem após fim de contrato até desmobilização real, não cessam automaticamente com a receita.

Cada valor precisa declarar se é documento real, compromisso, previsão por driver ou rateio gerencial. Despesas corporativas são mantidas na empresa de origem; a camada por contrato pode usar peso documentado por receita, frota, pessoal ou consumo, com soma de 100%, denominador e versão. Sem driver válido, manter não alocado. Evitar ratear a despesa e somá-la de novo ao consolidado. Custo por patrimônio é hipótese de alocação, não evidência de consumo.

A memória mínima por célula do painel deve conter fonte/registro, fórmula, período, empresa, contrato, natureza, driver, preço, peso de rateio, vigência, revisão, responsável pela premissa e situação de validação. Permitir abrir o evento original e explicar a diferença; não apenas exibir um número agregado.

## Previsto, realizado e previsão revisada

Preservar o orçamento aprovado como baseline imutável. Mostrar forecast separado com data de corte e versão. A projeção anual atualizada é realizado validado dos meses fechados + previsão dos meses restantes; se o mês aberto for parcial, separar realizado até o corte e saldo previsto após o corte sem sobreposição. Meses futuros sem realizado exibem indisponível/não iniciado, não zero.

Desvio absoluto = realizado − previsto. Desvio percentual = desvio / previsto quando previsto for diferente de zero e a base for conhecida. Previsto zero com realizado positivo deve indicar não orçado, não 0% via IFERROR. O sinal favorável depende da natureza: aumento de custo não deve aparecer verde apenas por ser positivo. YTD só inclui meses até a data de corte; FY inclui o ano inteiro. A aderência deve apresentar cobertura, não esconder rubricas sem fonte.

Conciliações de fechamento: itens somam contrato; contratos mais não alocados somam empresa; empresas menos eliminações somam consolidado. Saldo inicial + entradas − saídas = saldo final, que abre o mês seguinte. Receita de competência reconcilia com faturamento por receita a faturar/diferimentos e glosas; faturado reconcilia com caixa por contas a receber/retencões/abatimentos, não por igualdade direta de totais.

Fechamento exige fontes completas, vínculos e revisão de premissas; reabertura requer motivo e auditoria. Idempotência por fonte+ID/arquivo+linha e correções reversíveis evita duplicações. Não converter ausência de classificação em exclusão silenciosa. Importação e recálculo precisam ser transacionais; o handler BP atual tem delete+insert sem atomicidade visível, dependências com erro ignorado e recortes que exigem correção antes da integração.

## Desenho de painel e implementação incremental

Proposta visual: competência/janeiro–dezembro, empresa e contrato no topo; abas Resultado, Faturamento e carteira, Caixa, Custos e Premissas; comparação baseline × realizado × forecast × desvio; faixas separadas para receita contratada, renovação e oportunidade; carteira inicial/final e cauda 2028. Cada total deve ter link à memória e indicador de cobertura. A classificação de status deve distinguir aprovado, simulado e pendente, sem inventar semáforo quando falta base.

Primeiro preservar a v24 como fonte com hash, revisão e mapeamento assistido para contratos/naturezas, sem importar sobre o BP de um único contrato. Depois normalizar as bases e corrigir confiabilidade do BP: transação, paginação, estados de erro, semântica de realizado e proteção de fechamentos. Em seguida implementar receita por vigência e títulos por calendário; integrar custos e conciliação com proveniência. Só então comparar o realizado validado e publicar forecast. Cenários de renovação/ociosidade entram por último, com teste de capacidade e dupla contagem do Transfer.

Aceite exige teste de contrato que inicia/termina no meio do mês, aditivo e reajuste em datas distintas, renovação não confirmada, vencimento em outro ano, recebimento parcial, retenção compensável, reembolso, estorno, custo sem contrato, múltiplas empresas, duplicidade entre fontes, erro em página posterior e reabertura de mês. Não importar nem publicar esta metodologia automaticamente.

## Fontes e limitações

Documento primário: ORÇAMENTO_2027_v24.xlsx, especialmente Contratos 2027!A5:Y47, Base Realizado BF!A4:J3004, Fluxo de Caixa Norauto!D7:I30, Despesas por Contrato!A2:H10, Orçamento por Contrato!A3:I8, Premissas!B6:F29 e Notas da Proposta!B4:C34. Notas e fontes externas contidas no arquivo são declarações fornecidas, não verificação externa desta sessão.

Código: [BP](../src/lib/budget.functions.ts), [detalhe orçamento](../src/routes/_app/orcamento/$id.tsx), [contas a receber](../src/routes/_app/financeiro/receber.tsx), [receita contratual](../src/lib/contract-revenue.ts), [receita por veículo](../src/lib/lucro-veiculo.ts), [ociosidade implementada localmente](ociosidade-frota.md). Leituras amostrais, sem dados reais do banco, sem confirmação de views/grants implantados e sem auditoria integral das fórmulas. Esta entrega não altera a contabilidade e não substitui aprovação da gestão/contabilidade para regras tributárias, rateios e reconhecimento.
