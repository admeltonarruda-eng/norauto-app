# Avaliação — dupla conferência da folha no Norauto

## Objetivo e limites

Selecionar funções úteis do anexo «Landing page: Double Check IA da Apdata» para o RH existente. O anexo é uma proposta comercial de página, não documentação técnica nem prova de uma integração disponível. Esta avaliação não atesta as capacidades reais do produto Apdata e não solicita conexão com ele.

Não copiar a marca, a página comercial, o formulário de leads ou as promessas de «precisão absoluta», «eliminação de erros» e «total conformidade». Leitura integral não significa validação de toda obrigação legal. IA não substitui cálculo determinístico, documentação ou decisão do RH.

## O que já existe

| Função | Evidência | Reuso recomendado |
|---|---|---|
| Leitura integral de linhas autorizadas | `src/components/folha/dados.tsx`: `todas` pagina em blocos de 1.000 até terminar | Preservar; cobertura sempre referida ao recorte autorizado, nunca à empresa inteira por suposição |
| Conferência aritmética e de pagamentos | `validarCompetencia` em `folha-tomador`; usada em `folha/conferencia.tsx` | Mesma regra, sem duplicar o motor |
| Alertas de líquido, FGTS, pagamentos repetidos, vínculos e tomadores | `src/lib/folha-auditoria.ts`: `auditoriasFolha` | Exibir evidência e limites; alerta não é comprovação de erro |
| Comparação com mês anterior | `folha/conferencia.tsx` fornece `anteriores` à auditoria | Expor base ausente e ambiguidade; não inferir vínculo por nome |
| Tratamento de ocorrências | `folha/conferencia.tsx`: registrar, justificar e resolver | Preservar inicialmente; tratamento não recalcula salário |
| Sugestões por criticidade | `sugestoesAuditor` em `folha-auditoria.ts` | Reusar sem anunciar IA onde há regras fixas |
| Sigilo por perfil e filial | Correções documentadas em `rh-integracao.md`, seção 12 | Nenhum relatório, explicação ou novo indicador pode ampliar o recorte |

A sugestão atual de amostragem é complementar à conferência automática de todos os registros recebidos; não prova que a conferência automática usa amostragem. Não removê-la sem decidir como revisar evidências que o sistema ainda não possui.

**Limite do sigilo atual:** para usuários restritos, ocorrências persistidas, importações consolidadas e PDFs originais podem ficar invisíveis mesmo quando existem linhas autorizadas da competência. O novo painel deve distinguir cálculo local e histórico consolidado indisponível, sem ampliar acesso. Nora ainda não possui ferramenta de conferência da folha; seu reaproveitamento é uma etapa futura, não uma função pronta. Esta avaliação é de código/documentação, sem nova verificação do banco publicado.

## Melhores funções a incorporar, em ordem

### 1. Painel de cobertura e evidências — primeiro incremento

Acrescentar à tela de Conferência, sem novo cadastro, importação, permissão ou cálculo salarial:
- Competência, empresa e filial/recorte claramente identificados.
- Quantidade de linhas autorizadas recebidas pelo motor; contar linhas, não tratar automaticamente como pessoas únicas.
- Regras executadas, verificações sem base e apontamentos por criticidade.
- Para cada grupo de regras: condição de aplicação, dados necessários, comparação/esperado/apurado já existentes e limites.
- Falha em qualquer leitura necessária impede apresentar conferência concluída; vazio não significa folha sem pendências.
- Nada de selo «100% validado» ou percentuais sobre um total global invisível.

**Valor:** torna a conferência verificável antes de ampliar sua automação. **Risco:** baixo, desde que a primeira entrega seja de consulta e preserve as regras existentes.

### 2. Comparativo mensal contextualizado

Explicar variações por rendimentos, descontos e rubricas com bases realmente disponíveis, sem alterar o limite atual. Separar férias, rescisão e ausência quando a origem fornecer evidência. Sem competência anterior ou vínculo inequívoco: «Sem base», não zero. Aprovar a identidade do comparativo antes de modificá-la.

### 3. Pré-fechamento com checklist de qualidade

Resumo de pendências críticas, justificadas, resolvidas e documentos não verificáveis, com responsáveis e datas reais quando existentes. Manter etapas e bloqueios atuais. Uma eventual nova exigência para fechar é uma mudança de negócio e exige aprovação separada.

### 4. Nora como explicadora dos achados

Nora recebe somente evidências autorizadas e explica possíveis causas e próximos passos. Números e achados objetivos continuam vindo do motor testado. Não modifica salário, ocorrência, vínculo, regra, permissão ou fechamento; não lê arquivos de outra filial. Não colocar folha completa no contexto por conveniência. Exibir origem e deixar explícita a hipótese da IA. Avaliações/correções continuam seguindo revisão administrativa existente.

### 5. Painéis por público

Cobertura, pendências, variação de custo e evolução do fechamento; até cinco KPIs principais, comparação ou meta válida, fonte/período. Sem custo de benefícios, absenteísmo ou provisões se as bases ainda não existem. Gestor sem autorização salarial não recebe detalhe individual por gráfico, exportação ou conversa.

### 6. Histórico de execuções da conferência

Snapshot de regras/versão/recorte, execução e evidências, separado do histórico financeiro, somente após aprovação específica de armazenamento e retenção. Evitar copiar salário em logs de acesso amplo. Hoje não presumir que toda execução de conferência foi registrada apenas porque há ocorrências.

## O que não implantar agora

- «Previsão de erro antes de acontecer» sem modelo, histórico rotulado e validação de desempenho; por enquanto, alertas antes do fechamento.
- Recálculo automático de INSS, IRRF, FGTS, férias e rescisão sem tabelas legais versionadas e exceções aprovadas. O alerta atual de FGTS de 8% não valida todas as categorias; o próprio motor menciona aprendiz como exceção.
- Nova estrutura de usuários, empresas, cargos de acesso ou folha paralela por copiar os nomes do anexo.
- Liberação automática de dados individuais ao gestor, correção automática ou fechamento pela IA.
- Dados ilustrativos dos gráficos comerciais misturados aos indicadores reais.

## Verificação proposta

- Casos concretos com recorte vazio, linhas completas, dados faltantes, competência anterior ausente e falha de consulta.
- Mais de 1.000 linhas autorizadas para não truncar cobertura.
- Isolamento por filial/negação expressa, ausência de mutações e preservação dos resultados de `validarCompetencia` e `auditoriasFolha`.
- Conferir a tela com conta autorizada, 375px e 1440px; exportação e IA somente nos incrementos próprios.

## Resultado desta avaliação

Recomendação: começar pelo **painel de cobertura e evidências** na Conferência da folha; depois comparar meses, organizar pré-fechamento e acrescentar explicação da Nora. Este documento e o plano não implantam funções novas nem alteram dados, salários, regras, permissões ou cálculos. A ficha organizacional do RH continua pendente de sua definição de edição e não faz parte deste incremento.

## Primeiro incremento aprovado e implantado — 21/11/2026

- Painel de cobertura/evidências em Conferência, helper `folha-cobertura` e critérios de 15 grupos de regras; contagens do recorte, bases ausentes e detalhe lateral, sem recálculo ou chamadas de escrita.
- Leitura com erro/carregamento atual ou histórico não apresenta resultado concluído. Tratamento, reconciliação, justificativas e motores originais não foram reescritos.
- 40 testes locais passaram, incluindo recorte vazio, 1.205 linhas, bases ausentes e preservação dos resultados originais; 3 testes de API real confirmaram as 5 linhas de Belém, cabeçalhos seguros e histórico/importações ocultos.
- Sessão administrativa real e analista de consulta conferidas em 375px/1440px; critérios abertos, releitura após recarga, nenhuma gravação da folha. Falhas atual e histórica foram interceptadas só no navegador, sem criar mês no banco; painel substituído por erro.
- Acesso/papel/permissão/log da conta temporária removidos: contagens zero; os 127 registros da folha permanecem. Não criados salários, documentos, competências ou ocorrências de teste.
- Não alterados: tabelas, campos, tipos, assinaturas, regras, cálculos, deduplicação, origem importada, permissões padrão, arquivos, bloqueios de fechamento ou alçadas. IA, exportação e histórico persistente não incluídos. Comparação histórica real sem base no mês disponível; falha histórica foi conferida por interceptação, não por competência real existente.