# Roadmap

## Métricas de correções automáticas
- [x] Contar ajustes/vínculos automáticos ativos e desfeitos, e lançamentos aguardando revisão de preço/produto sem duplicação; preservar regras e gravações.
- [x] Seis testes passaram; indicadores conferidos com 55 ativas, 1 desfeita e 3 pendentes únicos em 384/1440px; regressão de busca/paginação/desfazer preservada, build OK. Dados isolados, sem gravações reais; números reais em sessão autenticada permanecem não verificados.

## Histórico consolidado de correções automáticas
- [x] Reunir placas e ajustes existentes, motivos, antes/depois, data, confiança, situação e reversão pelas RPCs atuais; sem alterar regras ou dados existentes.
- [x] Três testes passaram; busca, paginação, cancelamento e as duas RPCs de desfazer conferidos com exemplos isolados em 384/1440px, sem erros/overflow ou alterações nos dados reais; build OK.
- [ ] Conferir reversão/releitura real autenticada: sessão solicitante não corresponde a uma conta do aplicativo; nenhuma correção real foi desfeita para teste.

## Demonstrativo de abastecimento por filial — imagem 99 (22/11/2026)
- [x] Consultar novembro e apresentar gastos, participação, litros, rendimento e preços por produto separados pela filial gravada quando todas estiverem selecionadas; manter consolidado, períodos e cálculos existentes.
- [x] 12 testes passaram; comparação/detalhamento abrir e fechar conferidos com dados isolados em 384/687/1440px, sem erros ou deslocamento horizontal; build OK. Sem gravações ou alterações de permissões.
- [ ] Conferir a seleção global de filial e os resultados reais na tela autenticada: conta solicitante não encontrada; aguarda entrada na prévia, sem criar usuário ou conceder permissões para teste.

## Diagnóstico do lote SGQ — imagem 97 (22/11/2026)
- [x] Varredura: lote/individual, lista mestre, leitor/reconhecimento, painel/monitor/ficha/atalhos/IA, funções servidor e sgq_enviar/importar/listar/decidir lidos; nenhuma rotina automática de recebimento SGQ encontrada nos jobs/robôs pesquisados.
- [x] Histórico agora expõe todas as versões retornadas pela consulta autorizada, separado das listas mestre; falha de atualização após lista cadastrada não é apresentada como falha de recebimento. Nenhuma alteração em gravação/regras/permissões/registros existentes.
- [x] 109 testes SGQ passaram; histórico e erro de atualização após recebimento conferidos em 384/687/1440px com respostas isoladas, sem escritas/erros de execução; build OK. Importação autenticada real continua pendente dos arquivos originais.
- [x] Consultar somente leitura: 64 cadastros, 3 versões em 3 documentos, 61 sem arquivo e uma lista mestre importada; a imagem mostra 31 selecionados, 18 reconhecidos e nenhum recebido, sem evidência de falha de gravação.
- [x] Expor indicadores e motivos reais da conferência existente, com filtro por situação; não mudar reconhecimento, envio, revisão, duplicidade ou aprovação.
- [x] 61 testes passaram; indicadores/filtros e confirmação individual conferidos em 384/687/1440px com PDFs isolados, sem erros/overflow ou escritas; build OK. Não equivale a importação real autenticada.
- [ ] Conferir/importar os 31 arquivos reais e os dados pretendidos: usuário confirmou que anexará; aguarda PDFs/planilhas originais, apenas imagem recebida e nenhum documento enviado neste incremento.

## Padrão inicial SGQ — imagem 95 (22/11/2026)
- [x] Separar revisão de recebimento inicial da extração do cabeçalho: padrão 001, inclusive cabeçalho 00; reavaliar pelo destino e preservar revisões posteriores, originais, confirmações e permissões.
- [x] 102 testes SGQ passaram; lote/ficha com PDFs isolados e cabeçalho 00 conferidos em 1440/687/384px: revisão inicial 001, destino histórico não reiniciado, retorno ao destino inicial/reconhecimento preservam 001, confirmações continuam humanas; nenhum upload ou registro de teste. Build OK.
- [ ] Gravação/releitura autenticada real do novo padrão aguarda entrada na prévia; conta solicitante não disponível no teste. PDFs originais não foram reescritos e registros históricos permanecem intactos; IA/monitor já existentes continuam propondo, não aprovando.

## RH/DP — ponto × escala e termos de ajuste (22/11/2026)
- [x] Importação revisável CSV/Excel com fonte preservada, releitura no servidor e cruzamento com escalas/ajustes existentes, sem sobrescrever ponto ou escala.
- [x] Conferência de inconsistências, proposta justificada, termo individual PDF, cancelamento justificado e histórico imutável.
- [x] Portal individual com vínculo explícito ao cadastro existente; assinatura por portal/link pessoal compartilhado manualmente no WhatsApp; solicitação de revisão sem alterar o termo.
- [x] 21 testes passaram; importação → conferência → emissão → assinatura no componente comum conferidas em contexto isolado 384/1440px, sem registros de teste no banco. Permissões consultadas; build OK. Não equivale a gravação ou assinatura real autenticada.
- [ ] Validar arquivo real e gravação/releitura/assinatura com sessão real: marcações ainda não anexadas; conta solicitante não encontrada pelo login de teste. Aguardam arquivo e entrada na prévia. PDF/AFD não aceitos como planilha; WhatsApp manual.

## Divergência de revisão SGQ — imagem 94 (22/11/2026)
- [x] Todos os caminhos SGQ lidos; /conferir mostra avisos existentes de divergência, fonte visual distingue texto de cabeçalho e orientação IA distingue extração de confirmação. 91 regressões e navegador isolado 384/1440px; banco/rotinas consultados só leitura, registros intactos. Cobertura/limitações em `.lovable/reviews/sgq-revisao-imagem94.md`.
- [x] Prévia local da primeira página no lote e envio individual; concordância com texto extraído não é validação do original. 50 testes passaram; prévia/fechar/reabrir conferidos em 384/1440px com PDFs isolados, zero escritas/erros. Build OK. Valores, confirmações, envio e permissões mantidos; sessão real e PDF do usuário ainda não conferidos.
- [ ] Comparar a leitura “Rev. Atual: 00” com o PDF real do Anexo A — Auxiliar de RH e corrigir eventual falha comprovada de extração; usuário confirmou que anexará o PDF, ainda não recebido.

## Evolução financeira a partir das imagens (22/11/2026)
- [x] Comparar serviços e dez índices: tesouraria e cobertura de juros/encargos já existem; balanço, índices societários, precificação, emissão fiscal e atas não equivalem às ferramentas atuais. Lacunas/dependências em backlog.md, sem criar módulos duplicados.
- [x] Primeiro incremento: evolução mensal da cobertura por empresa/competência, diagnóstico de bases ausentes/duplicadas/inválidas/denominador zero, filtro completas/pendentes e detalhe com origens; catálogo dos dez índices com fórmulas e bases exigidas, sem calcular métricas sem fonte. Cálculos anteriores, dados e permissões preservados.
- [x] 33 regressões passaram; formulários reais com contexto/dados isolados conferidos em 384/1440px, seleção de competência/filtros/catálogo, sem erros ou deslocamento da página. Build OK. Não foi feita conferência com novos dados contábeis reais ou gravação: nenhuma fonte adicional foi fornecida e a restrição de não criar usuário/permissões para testar foi mantida.

## Conferência dos caminhos SGQ — complemento (22/11/2026)
- [x] Ler atalhos, monitor, relações, lista mestre, IA, funções servidor/banco e helper legado; reproduzir divergências sem escrita e reexecutar 74 testes. Cobertura em `.lovable/reviews/sgq-cobertura.md`.
- [x] Correção adicional aprovada: `/conferir`/helper legado usam reconhecimento compartilhado; `/comparar`/pendências normalizam revisões preservando rótulos. Incrementos conferidos (33, 19 e 88 testes); build OK, botões reais com respostas isoladas em 384/1440px sem erros/overflow, nenhum registro gravado ou permissão alterada.
- [ ] Conferir este complemento com documentos reais em sessão autenticada — bloqueado pela ausência de conta correspondente à sessão solicitante; aguarda entrada na prévia, sem criar usuário/gravar dados para testar.

## Avaliação aprofundada — reconhecimento SGQ (22/11/2026)
- [x] Revisar reconhecimento, leitura, lote/ficha e modelo de versões; 38 testes iniciais passaram e cinco casos isolados reproduziram falhas.
- [x] Plano aprovado; identidade/cargo, natureza, revisão com fontes, preservação manual e envio individual corrigidos e conferidos em incrementos, sem modificar documentos existentes.
- [x] Usuário confirmou validar sem gravar: não criar documento nem histórico de teste permanente; a gravação/releitura de novo documento não será declarada verificada.
- [x] 74 testes passaram; lote/ficha, cargos, natureza, revisão Excel com fontes e escolhas manuais conferidos em 384/1440px; duplicidade com PDF real já recebido bloqueada; erro/retentativa isolados reutilizam caminho (um upload simulado, duas chamadas simuladas, nenhuma gravação). Acesso temporário removido; 64 documentos, duas versões, decisões/aprovações existentes preservados. Sucesso de gravação/releitura de nova versão não verificado por decisão do usuário.
- [ ] Conferir revisão/cabeçalho reais do Anexo D — Assistente Operacional: aguarda PDF solicitado; imagem não permite determinar a revisão.

## Reconhecimento documental — SGQ
- [x] Sugerir cadastro e revisão por código/título/conteúdo/histórico; distinguir anexos, revisões substituídas, rótulos equivalentes e ambiguidades.
- [x] Mostrar metadados e relações citadas com fontes; armazenar informações conferidas na observação existente, sem aprovar ou substituir documentos.
- [x] 38 testes passaram; política v2.0 real reconhecida e duplicidade bloqueada; exemplos isolados de cargos/anexo/conflito, fontes, referências e reavaliação conferidos em 1440/687/384px, sem overflow ou erros e zero uploads. Acesso temporário removido. Não foi realizado novo envio real neste incremento, para preservar documentação existente; os 23 PDFs do print não foram anexados individualmente para conferência.

## Atalhos de evidência — SGQ e medições
- [x] Integrar /conferir, /comparar e /rastrear às fichas SGQ e aos dossiês, com diferenças, fontes literais/arquivos/histórico e consulta somente leitura.
- [x] 23 testes passaram; SGQ conferir/rastrear e medição CTR007.2025 (mensal/retroativo), BM CTR007.2026 e comparação OUT/NOV reais conferidos em 384/1440px; comando digitado funciona, sem erros e sem deslocamento horizontal da página. Acesso temporário removido; documentos, valores, aprovações e permissões reais intactos. SGQ tem apenas uma versão por documento: comparação textual testada localmente e aviso de segunda versão validado, não conferida com duas versões reais.

## SGQ ISO 9001 — Controladoria
- [x] Envio em massa PDF/Excel com vínculo e revisão confirmados por arquivo; 18 testes passaram, PDF v2 fornecido recebido na POL.QUA-005 e relido na ficha sem aprovação; Excel/PDF duplicados barrados, lote misto e celular/computador conferidos, acesso temporário removido.
- [x] Importar os 63 documentos da lista mestre preservando código, revisão, células e arquivo original; LM-0001 recebido como documento adicional.
- [x] Documentos, anexos privados, revisões, decisões auditadas, comparação de metadados e relações confirmadas disponíveis.
- [x] 28 testes passaram; importação real, envio/revisão/download da lista (SHA-256 idêntico), auditoria, IA com fontes e filtros conferidos; celular sem overflow; anônimo e usuário sem permissão recusados; papel temporário removido.
- [x] IA por versões selecionadas com fontes literais, histórico e sugestões de fluxos interativos; análise real da lista registrada, sem aprovações automáticas.
- [ ] PDFs/planilhas dos 63 processos e conteúdo de objetivos estratégicos: aguardando envio; não inventar documentação ou declarar certificação.

## Análise geral — melhorias de qualidade (21/11/2026)
- [x] Diagnóstico confirmado de estados do sino/QR e completude Financeiro/Frota/RH; 40 testes existentes passaram, entrada em 384×681 sem erros; scan existente resumido sem correções.
- [ ] Aprovação do plano: sino → classificações financeiras → transferências → recuperação QR → leitores RH/Frota; uma melhoria por vez, sem alterações funcionais antes da aprovação.

## Agent integrations — MCP
- [x] Conferir autenticação existente e ativar OAuth gerenciado, preservando permissões e filiais.
- [x] Catálogo remoto `list_robots` somente leitura e ferramentas locais de consulta/filtro dos robôs; manifesto extraído, 29 testes passaram, acesso MCP anônimo retorna 401.
- [x] Consentimento/retorno ao login e estados de aprovação, recusa, falha e expiração conferidos com respostas isoladas em 384/1440px, sem overflow ou erros. OAuth e allow-list ativos; chave assimétrica já existente (nenhuma rotação).
- [ ] Conexão OAuth real e consulta por agente: provedor recusou origem local; verificar após republicar. Google/cadastro e registro WebMCP real não verificados de ponta a ponta (navegador sem a API). Sem ampliação de permissões.

## Relatório financeiro em PDF
- [x] Prévia do mesmo PDF preparado com páginas e zoom; LOG/outubro (12 páginas) conferido em 384/1440px, navegação, download e invalidação por empresa verificados; seis regressões passaram e build OK. Acesso temporário removido; cálculos, permissões e eventos preservados.
- [x] Analytics: quatro eventos de seleção manual/geração/download; catálogo validado com 11 eventos totais (7 anteriores + 4 novos), compatibilidade preservada. Fluxo autenticado com coletor isolado confirmou um evento por etapa, mês/ano e falha/ausência sem bloquear seleção; 6 regressões passaram. Coleta real depende de uso no preview/site; acesso temporário removido.
- [x] Seletores Empresa e Período acima das abas da Controladoria; Custo mensal permite NRT/LOG/ambas e DRE mantém o escopo contratual sem inventar divisão por empresa.
- [x] 24 testes de regressão passaram; consulta real LOG/outubro e NRT/novembro, DRE/outubro e preservação ao trocar abas conferidas em 384/1440px, sem deslocamento ou erros; acesso administrativo temporário removido.
- [x] Relatório combinado: gerar/baixar pelo recorte selecionado, com atividades de caixa, índices/“Sem base”, fontes, memória e escopos distintos; 35 testes passaram. Downloads NRT/outubro (30 páginas) e LOG/outubro (12 páginas), todas renderizadas/inspecionadas sem cortes; descarte ao trocar empresa e dois eventos auditados conferidos. Acesso temporário removido; dados financeiros intactos.

## Consultas financeiras e cobertura — incremento atual
- [x] Filtros de competência disponível e filial autorizada na cobertura da folha, pelo seletor compartilhado; competência vazia/retorno e Belém (5 linhas) conferidos em 384/1440px.
- [x] Visão de caixa operacional, investimentos, captações e amortizações na DFC por empresa/período, com origem e cálculo; 21 testes iniciais e consulta real de outubro (605 linhas NRT). Dívida sem principal separado não é tratada como amortização.
- [x] Cobertura de juros/encargos na Controladoria, com motor testado, bases compatíveis e ausência explícita; DRE/Custo mensal originais em celular/computador exibem “Sem base”, sem inventar EBIT/juros/aluguéis; snapshots e permissões preservados.
- [x] Verificação final: 74 testes passaram; filtros de NRT/LOG/Consolidado, período/previsto, competência indisponível/retorno, filial Belém e LOG/outubro na Controladoria conferidos; 384/1440px sem deslocamento da página ou erros. Papel administrativo temporário removido; 127 linhas da folha, 3 importações e 7.494 lançamentos existentes não foram alterados pelo incremento.

## Backoffice Financeiro — Modo Furacão
- [x] Incremento 3: fluxo fictício independente com diagnóstico, choque, mitigação e encerramento; resultados pelo motor existente e histórico temporário, sem dados reais. 28 testes passaram; quatro etapas/histórico/reinício e descarte ao trocar a fonte conferidos com conta autenticada; 320/384/1920 sem deslocamento horizontal, zero erros de execução e nenhuma gravação financeira (RPC de consulta da filial existente preservada).
- [x] Destino definido pelo administrador: integrar ao Financeiro atual, com demonstração claramente separada; não substituir telas nem misturar dados fictícios com registros reais.
- [x] Incremento 1: Modo Furacão e simulador determinístico de 13 semanas, leitura do Financeiro autorizado, fonte fictícia explícita, premissas visíveis e cenários locais segregados por usuário/empresa/filial/fonte; 37 testes iniciais passaram. Conta do administrador consultou base real; cenário 100%/120 dias/100% salvo, restaurado após recarga e isolado da fonte real; temporário removido. Gráfico rola sem deslocar a página em 384px.
- [x] Incremento 2: demonstração nas telas existentes de painel, fluxo, pagar, receber e conciliação; nova aba de aging com leitura integral de notas autorizadas e mesma identificação existente de recebimento. Oito telas navegadas nas duas fontes, filtros combinados/vazio e vinculação divergente/desfazer/histórico com responsável conferidos; 54 testes finais passaram. 320/384/1920px sem deslocamento da página, sem erros de execução ou mutações financeiras. Importações, regras anteriores, nomes/assinaturas e permissões preservados.
- [ ] Descasamento médio e aging fictício com inadimplência relevante: aguarda dados de emissão/vencimento/liquidação e detalhamento dos vencidos do anexo; não inventar índices ou reclassificar o total informado como a vencer. Conciliação real por lançamento permanece na estrutura existente (saldos por banco); só a demonstração oferece vínculos revisáveis temporários.

## RH integrado
- [x] Avaliar ideias do Double Check IA: `rh-dupla-conferencia.md` seleciona cobertura/evidências, comparativo, pré-fechamento e explicações autorizadas; sem copiar landing page ou promessas comerciais.
- [x] Dupla conferência — painel de cobertura/evidências implantado na Conferência: 15 grupos de regras, contagens do recorte e critérios, bases ausentes e erro/carregamento histórico. 40 testes locais + 3 de consulta real passaram; admin/analista restrita de Belém (5 linhas) em 375/1440px, detalhe/releitura e falhas atual/histórica; zero mutações da folha, acesso temporário removido e 127 registros preservados. IA, comparação ampliada e histórico persistente exigem incrementos próprios.
- [x] Sigilo da folha/documentos corrigido: permissão × filial e vínculo real; cabeçalhos sem observações consolidadas, PDFs originais/estruturas compartilhadas restritos a acesso completo, arquivos verificam todos os vínculos. 59 verificações SQL + 8 testes reais de API + 51 regressões passaram; consulta de Belém e cadastro/releitura/download de PDF conferidos em 384px, sem erros. Dados originais preservados; PDFs/referências/permissões de teste removidos. Limites e pendências de apresentação registrados em `rh-integracao.md`/`backlog.md`.
- [x] Incremento 1 aprovado: `rh-integracao.md` com mapa de cadastro/folha/SGG, campos, constraints, políticas/triggers reais, lacunas e matriz proposta; consultas somente de leitura, sem mudanças funcionais.
- [ ] Incremento 2A: ficha organizacional complementar do colaborador; aguarda aprovação específica de escopo/permissões, sem iniciar migrações ou telas.

## Controladoria
- [x] CSV das notificações com todos os resultados autorizados dos filtros, antes da paginação; 13 testes de notificações e 3 do exportador passaram. Downloads pela tela conferidos em 384px/computador com exemplos isolados: recorte de 1 aviso e completo de 60, 10 colunas, filtros/horários/aspas preservados, vazio desabilitado e sem erros. Consulta real sem avisos; não foi possível conferir exportação com registros reais. Nenhuma escrita no histórico/leitura; acesso temporário removido.
- [x] Filtros combinados de período (Brasília), responsável e evento nas notificações, com limpeza/contagem/paginação; 9 testes passaram. Consulta autenticada real retornou zero avisos sem erro; tela conferida com 60 exemplos isolados (incluindo resultado além dos primeiros 50), sem escrita no histórico, em computador e celular de 384px; acesso temporário removido. Fluxo com avisos reais permanece sem verificação por ausência de registros.
- [x] Auditoria e selos SHA-256 protegidos contra alteração/exclusão/esvaziamento; conferência de conteúdo, cobertura e lacunas, com erro explícito; 38 testes locais, 8 verificações privilegiadas com rollback e 4 testes de acesso passaram; tela conferida em celular/computador e falha/recuperação testadas; 3 eventos originais preservados, sem auditorias temporárias persistidas.
- [x] Notificações de alterações, validações e exportações com responsável/horário e leitura individual; 36 testes locais + 8 no banco, acesso por filial, exportações (CSV/original), link e leitura persistente pela tela verificados em celular/computador; planilhas temporárias removidas.
- [x] CSV da auditoria e filtros combinados de período, responsável e ação; 33 testes aprovados e CSV baixado no celular com 1 registro/10 colunas do recorte real conferido.
- [x] Trilha de auditoria de importações, alterações e validações, com autor/data e consulta protegida; 25 testes locais, 7 verificações no banco e consulta pela tela validados; dados temporários removidos.
- [x] Revisar e aprovar apontamentos com responsável, justificativa, status e histórico; 21 testes locais + 8 no banco, fluxo pela tela e limpeza temporária verificados.
- [x] Analisar integralmente as três planilhas, fórmulas e divergências.
- [x] Criar grupo Controladoria e módulos Mobilização, Custo mensal e DRE por contrato.
- [x] Importar dados com origem preservada, revisão, duplicidade e acesso controlado.
- [x] Padronizar indicadores, gráficos, tabelas e exportações; testar dados e fluxo administrativo.

- [x] Publicar e conferir o PDF de manutenções por contrato (logos e O.S.)
- [x] Painel de manutenção: KPIs de desempenho, tempo parado e tempo por etapa da esteira
- [x] O.S.: link de assinatura para o mecânico executor e o responsável Norauto (WhatsApp/e-mail/copiar), assinatura no PDF

- [x] Contratos: relatório de Repactuação Contratual de Combustível (gastos 12 meses por contrato, preço por quinzena, memória de cálculo, novos valores, retroativo, PDF/Excel)

- [x] Escalas: selecionar modelos existentes e criar modelos reutilizáveis por contrato, sem alterar escalas já cadastradas; validar criação e seleção.

- [x] Cadastrar planos 310, 313–316 e 319; desconsiderar duplicata 309 e validar cadastro.

- [x] Cadastrar planos de manutenção 303–309, conferir divergências e validar a consulta no sistema.

- [x] Etapa 1: cadastro completo (campos de contrato, frentes de faturamento, importação das 62 linhas, divergências)
- [x] Etapa 2: controle mensal de faturamento (ciclos, status automático, ligação com medição aprovada)
- [x] Etapa 3: confiabilidade (aprovações travadas no banco, histórico de status, regra financeira única, erros visíveis, troca de perfil atômica)
- [x] Etapa 4: painéis e gráficos (painel executivo, funil, painel de faturamento, aging, filtros, exportar Excel)
- [x] Etapa 5: alertas (sininho com contagem real, resumo por responsável para o n8n)
- [ ] Confirmar com o usuário: "valor contratual" da planilha é mensal ou total; índice de reajuste padrão (4,5% provisório)
- [x] Medições automáticas: importar BM (PDF/Excel) direto na medição, gerar rascunho repetindo o último aprovado, enviar por e-mail ao cliente (+ cópia interna) na data de fechamento só se aprovada
- [x] Ativar envio de e-mail: aguardando o usuário configurar o domínio de envio (feito; aguardando verificação do domínio pelo provedor)
- [x] Importar BMs em lote (vários PDFs/planilhas de contratos diferentes numa tela)
- [x] Tela de e-mails enviados (data, destinatário, status) para acompanhar o BM chegando em ggom@norautorentacar.com.br
- [x] Módulo de escalas de motoristas por contrato (importar planilha, reconhecer padrão, quadro mensal/anual, montar escala legal)
- [ ] Escalas: confirmar com o usuário se 12x12 do quadro operacional é dias ou horas
- [x] Escalas: aplicar o acordo coletivo (Cláusula 8ª) na checagem e mostrar quem atende e como adequar
- [x] Escalas: acordo coletivo vale para todos os contratos (confirmado)
- [x] Módulo de vida útil de peças por modelo + frota por contrato + anexo formal (Albras CTR47103 primeiro)
- [x] Tela de emissão oficial do anexo por modelo com assinatura eletrônica, número e verificação
- [ ] Vida útil: usuário revisar/aprovar as tabelas da Albras e emitir os 6 anexos oficiais (aguardando o usuário)
- [ ] Monday.com: conectar API (quadro abastecimento 9537741302, manutenção 18402504714) e importar abastecimentos, manutenções e checklists dos veículos
- [x] Frota × faturamento: custo (depreciação) e receita por veículo
- [x] Alerta: contrato com menos veículos alocados que o previsto
- [ ] Monday: conectar (token recebido no chat — colar no cartão de conexão) e importar abastecimentos
- [x] Módulo Gestão da frota: cadastro, transferências e alocação
- [x] Módulo Gestão de pneus (estoque, montagem, rodízio, inspeção de sulco, recapagem, sucata, custo por km)
- [x] Módulo Abastecimento: posto interno por filial (abertura/fechamento diário, apuração mensal de médias) e postos externos (contrato, medição mensal)
- [x] Cadastrar medidas de pneus da frota atual
- [ ] Remix: atualizar o segredo N8N_WEBHOOK_SECRET (aguardando o usuário no formulário seguro)
- [x] Remix: histórico de migrações limpo e conjunto vazio criado
- [x] Abastecimento: vincular planilha SharePoint controle_combustivel_periodo_revisado.xlsx (aba BASE_ABASTECIMENTO) com atualização automática a cada hora (somente leitura)

- [x] Abastecimento: enviar cupom do posto num alerta, IA extrai e compara com o lançamento (divergências destacadas)
- [x] Tela de entrada mostrando todos os módulos da plataforma (Norauto Gestão)
- [x] Abastecimento: status de investigação, notas do analista e histórico de auditoria em cada alerta
- [x] Tornar ggom@norautorentacar.com.br administrador

- [x] QR code por placa para agendar manutenção + acompanhamento em esteira/kanban (etapas cadastráveis)
- [x] QR code por placa para o motorista lançar o abastecimento (3 fotos: bomba, hodômetro, cupom), fluxo simples e didático
- [x] Remix: perfis de permissão por módulo restaurados pela base do sistema antigo
- [ ] Remix: robô diário de medições automáticas sem agendamento nesta cópia — confirmar com o usuário antes de religar (envia e-mails a clientes)
- [x] Frota importada da base do sistema antigo (578 veículos)
- [ ] Criar logins dos motoristas (aguardando o usuário)

- [x] Importação única da base do sistema antigo (filiais, contratos, faturamento, medições, frota, pneus, planos, SGG, escalas, permissões)
- [ ] Reconvidar asmt@ e manutencao@ (analistas, acesso matriz) — contas não existem nesta cópia (aguardando o administrador)
- [x] Auditoria geral: telas, ligações entre módulos, segurança das funções e desempenho do acesso por filial

- [x] Frota: importar relatório "Veículos por contrato de locação" da locadora (primeira carga + tela para as próximas, com vínculo de contrato lembrado)
- [x] Placas: padrão único sem "-" em todo o sistema (cadastro, manutenção, abastecimento, pneus, SGG); limpar as existentes
- [x] Abastecimento: revisar os 22 lançamentos sem veículo da planilha SharePoint (placa com "-" / fora do padrão)
- [x] Abastecimento: conferência completa fatura do posto × sincronização SharePoint × lançamentos dos motoristas, com inconsistências e relatório de aprovação de pagamento assinado pelo gerente geral
- [ ] Frota: 12 veículos do relatório da locadora sem contrato no sistema (Votorantim, Sthil, Albras CTO-1193, Claudia, Pará Pigmentos, Paróquia) — aguardando o usuário escolher/cadastrar o contrato
- [x] Aprovação de pagamento: gerente geral ou admin assinam
- [x] Abastecimento: correção automática de placas por evidência (km + motorista); TVQ8B54→TVQ8B59 e SNJ5J53→SNI5J53 corrigidas sozinhas
- [ ] Abastecimento: 11 placas restantes sem evidência suficiente (TWQ2I35, TVX0C20, SZA0I04 etc.) — aguardando o usuário confirmar
- [x] Robô horário da planilha SharePoint: terminava cortado (24 execuções presas); passa a rodar em segundo plano — vale após publicar
- [x] Publicar e confirmar que o robô horário da planilha atualiza a frota (km) sem intervenção
- [x] Bloquear lançamentos em duplicidade (um único lançamento por abastecimento; avaliar duplicidades sempre)
- [x] Relatório mensal por veículo: km rodados, litros, custo por km e km/l, comparando com o fechamento do posto
- [x] Abastecimento: resumo e preços médios considerando todos os lançamentos do sistema (opção "Só o mês")
- [x] Cabanos: fechamento aprovado salvo na 1ª quinzena de novembro → corrigir para 15/10 a 31/10/2026
- [x] Abastecimento: lista de preços por litro impossíveis (Diesel R$ 0,075, Arla R$ 250) com correção automática/sugerida, desfazer e Excel
- [x] Relatório geral de inconsistências do sistema (padrões aprendidos do histórico, desvios detalhados para tratar e corrigir)
- [x] Filiais: matriz vê todas as filiais, usuário de uma filial vê só a sua; controle de acesso às filiais na tela de Usuários
- [x] Abastecimento: vincular também a aba BASE_ABASTECIMENTO EXPORTAÇÃO sem duplicar lançamentos
- [x] O.S.: data de agendamento e fornecedor entram no histórico de manutenção do veículo
- [x] Contratos: relatório de faturamento por contrato e por mês (menu Contratos e faturamento) para comparar com a repactuação
- [x] Repactuação: anexar ao relatório os PDFs das NF-e de combustível pagas no período (ZIP 17/11/2025–12/11/2026) e analisar/conferir os valores
- [x] Repactuação: mostrar no relatório o aumento em % do preço (NF a NF, acumulado no período) junto das notas
- [x] O.S.: contrato no histórico da O.S. e lista de O.S. por contrato na Repactuação
- [x] Painel de manutenção (Controle de manutenção): O.S. por mês, custo médio por km, litros por km, custo por veículo
- [x] Repactuação: somatório de litros, média do litro e valor total das notas no anexo, no PDF e no Excel
- [x] O.S.: anexar 3 ou mais orçamentos (leitura automática), escolher fornecedor e montar a ordem de compra com peças e serviços, fotos de antes/depois e PDF da O.S. completa
- [x] O.S.: manutenções em andamento agrupadas por contrato com logos + PDF e Excel
- [x] O.S.: editar, incluir e excluir itens do checklist de cada O.S. (enquanto aberta)
- [x] O.S.: orçamento reconhece desconto e frete; ordem de compra com desconto/frete aprovados; indicadores no Painel de manutenção
- [x] O.S.: cadastro de fornecedores, mecânicos, líderes e responsáveis Norauto (incluir/excluir) reaproveitado nas próximas O.S.
- [x] O.S.: aprovar orçamento completo ou parcial (itens), vários fornecedores na mesma O.S. (uma OC por fornecedor), histórico das aprovações e orçamentos originais anexados no PDF final
- [x] O.S. (todas): identificação do ativo e rateio, responsabilidade contratual e matriz do contrato, autorização do locador, alçada, NF/pagamento/garantia por fornecedor, série/lote das peças, resultado + medição por item, aceite técnico, grafia técnica, itens redundantes e mapa de cotação completo
- [ ] O.S.: confirmar com o usuário quem paga cada natureza por contrato (preencher a "Matriz do contrato") e os centros de custo
- [x] O.S.: documentos para impressão — plano de preventiva, atestado de freio/rodas/direção (obrigatório em toda O.S.) e plano de manutenção do veículo (histórico + programadas), com as mesmas assinaturas da O.S.
- [x] Reconectar o Microsoft SharePoint no novo workspace (sincronização da planilha de abastecimento)
- [x] O.S.: ao anexar a NF, lançar os dados sozinho, conferir com a OC, validar o custo final e aprender com cada fornecedor
- [x] O.S. preventiva: só 3 assinaturas (líder da oficina/fornecedor, assistente de manutenção, gestor Norauto)
- [x] O.S.: reaproveitar orçamento, OC, fotos e valores da última O.S. do mesmo modelo + plano em até 30 dias (já aprovado), com regras reusar/confirmar/descartar, histórico de exceções e aprendizado visível
- [x] O.S.: PDF sem páginas de índice/em branco, sem informação repetida (estrutura revisada)
- [x] Preventiva Hilux: plano puxando planos de micro, Iveco etc. — analisar e padronizar os planos por modelo

- [x] Planos por veículo real com base no manual de cada modelo (Hilux, Polo, Saveiro, moto, Iveco, Volare…) e manual disponível para consulta — falta: PDFs/tabelas dos manuais sem plano lido e aprovação dos manuais pela equipe
- [x] Tela de planos com histórico de reuso e aprovação (quais planos reaproveitados e em quais O.S.)
- [x] O.S.: documentos (plano de preventiva, atestado, plano de manutenção) após a O.S., um por página, com as mesmas assinaturas
- [x] Escala de motoristas: simulador da nova 5x2 (melhor opção, quantos contratar, 100% do cliente sem hora extra; só simula; reserva 12%)

- [x] Controle: Ficha de EPI (NR-6) digital — entrega física + assinatura por link no WhatsApp, validade do CA e prazo de troca por item
- [x] Controle: Uniformes — tamanhos por colaborador, entregas, média de consumo e sugestão de reposição
- [x] EPI/uniformes: estoque por filial com baixa automática em cada entrega (descontado na sugestão de reposição)
- [x] Corrigir endereço público dos links (O.S., QR codes e verificação de anexos apontam para site que não abre)

## Financeiro
- [x] Fluxo de caixa NRT e LOG ligado às planilhas do SharePoint (diário, DFC por plano de contas, indicadores, consolidado)
- [x] Contas a pagar programadas
- [x] Endividamento (CDC, leasing, capital de giro, empréstimos)
- [x] Contas a receber
- [x] Conciliação bancária (saldo por banco × extrato)

## Financeiro › Financiamento
- [x] Motor de cálculo testado (SAC/Price, juros pro-rata por credor, saldo, CET, simulação, indicadores, alertas)
- [x] Leitor do extrato Itaú FINAME + leitura assistida por IA (contratos e extratos de outros bancos/escaneados)
- [x] Cadastro: bancos, contratos, ativos (pendência quando faltar NF/chassi/placa), parcelas, pagamentos, garantias, documentos, importações, correções, divergências, alertas
- [x] Importação em 4 etapas (upload → leitura → revisão → confirmação) com controle de duplicidade
- [x] Painel da carteira, lista de contratos, ficha do contrato, mesa de conciliação, simulador, configurações
- [x] Importar os contratos e extratos Itaú enviados (401676671, 401796528, 401851069, 401887274)
- [ ] Revisar e confirmar as leituras dos contratos CNH 2389757/2390212 e da planilha Bradesco 3627263290 — aguardando revisão da equipe
- [x] Financiamento separado por empresa (NRT · LOG · Consolidado) e verificação de duplicidades em toda importação e no painel
- [x] Ler os 9 arquivos da NRT (Toyota repetido barrado como duplicado)
- [x] Revisar e confirmar os 8 contratos da NRT (RCI ×2, Carbank/VW, Toyota ×2, CNH 2356620, BASA 5034-1, Stellantis)
- [x] Painel da carteira: saldo devedor e taxa contratada por empresa, comparado com o Endividamento do Fluxo de caixa
- [ ] Notas fiscais e chassis faltantes dos bens NRT (Stellantis, BASA, CNH; NF de Toyota/RCI) — aguardando documentos
- [ ] Extratos dos bancos da NRT para confirmar as parcelas já vencidas — aguardando documentos
- [x] Ligar chassi dos bens financiados às placas já cadastradas na frota (automático, inclusive veículos cadastrados depois)
- [ ] Completar NF e chassi dos bens dos 4 contratos Itaú (as CCBs não trazem chassi) — aguardando dados da equipe
- [x] Treinamentos no SGG: catálogo, função × treinamento, turmas/plano, presença, certificados, validade automática, dispensa (gerente geral/admin), painel
- [ ] Importar o controle real de treinamentos — aguardando a planilha Excel (os 5 nomes do PDF não estão no cadastro)
- [ ] Definir quais treinamentos cada função exige — aguardando a equipe de segurança
- [x] Decisões de treinamentos: vencido só avisa e cobra gestor; só função principal
- [x] SGG: importar relação de itens (foto, PDF ou Excel) e gerar plano de ação com vencimento e responsável por item
- [x] SGG: importar auditoria em PDF (checklist atendido / não atendido / não se aplica, nota recebida) e gerar plano de ação com prazo e responsável
- [x] SGG: fechar ação só com evidência e registro de tratativa; relatório final em PDF com todas as evidências e nota atualizada
- [x] Lançar a auditoria da Artemyn (30/10/2026, nota 88%, 12 ações de Elton Arruda)
- [x] Auditorias: resultado Regular (70%) e nota pela média das seções (régua Artemyn)
- [ ] Tratar as 12 ações da Artemyn com evidências e gerar o relatório final — aguardando a equipe (prazos 18/12 e 30/12/2026)

## SharePoint (novo workspace)
- [x] Reconectar o Microsoft SharePoint e validar as duas leituras (abastecimento e fluxo de caixa)
- [x] Publicar para o site publicado pegar a conexão nova do SharePoint (a chave antiga devolvia "acesso recusado")
- [x] Corrigir o robô horário da planilha de abastecimento: as duas abas são lidas juntas e cada chamada ao SharePoint tem prazo de 25 s com uma nova tentativa — uma leitura pendurada não prende mais a execução
- [x] Ler o fluxo de caixa com o mesmo prazo e nova tentativa (a leitura automática das 22:20 ficou presa sem dizer o motivo)
- [ ] Conferir a próxima execução automática de cada robô no ar: abastecimento às 23:00 e fluxo de caixa às 23:20

## EPI — fichas antigas
- [x] EPI: anexar ficha antiga (PDF/foto), ler, salvar histórico e gerar a ficha nova no padrão atual com a antiga anexada
- [x] EPI: 9 fichas antigas reais incluídas (Kisley, Rodrigo, Cleidson, Jeferson, Edielson, Deyve, Gabrio, Eldon, João Rodrigo)

## Manutenção — veículo reserva, SLA, glosa e área do cliente (QR)
- [x] Fase 1: regras de prazo/glosa (testadas), tabelas, painel de reservas, configuração de SLA versionada e relatório de glosa
- [x] Fase 2: área do cliente pelo QR (sem login): protocolo, com/sem cadastro (cliente = contrato), acompanhamento, status da reserva — substitui o QR de manutenção do motorista
- [ ] Pendente de decisão: código de confirmação (OTP) — por ora, contato divergente segue sem cadastro
- [ ] Cadastrar o SLA (padrão geral e por contrato) e os telefones/e-mails de cada cliente — aguardando a equipe
- [ ] Imprimir e trocar as etiquetas nos veículos (o QR de manutenção mudou)

## Biblioteca de componentes de dados (src/components/dados)
- [x] Criar KpiCard, StatusPill, DataTable, FilterBar, estados, PageHeader, ChartCard
- [x] Chamados: selos → StatusPill; fila → FilterBar + DataTable
- [ ] Financeiro — KPIs (painel) e tabelas
- [ ] Medições e Contratos — KpiCard (contratos/$id, executivo, faturamento, receita, por-filial)
- [ ] Frota/manutenção — painel-manutencao, pneus, PainelCompras, PainelDesempenho
- [ ] Folha/Orçamento, SGG/EPI/Escalas, Administração

## Template único de página (PaginaModulo)
- [x] Mapa das 114 páginas (tipo + ordem dos blocos)
- [x] Template oficial + ações por perfil
- [x] Cabeçalho oficial em todas as páginas de módulo
- [ ] Indicadores logo abaixo dos filtros (12 páginas)
- [ ] Máximo 5 indicadores, demais em "Ver mais" (20 páginas)
- [ ] Detalhe em painel lateral em vez de janela (16 páginas)
- [x] Unificar status e nomenclatura (divergências corrigidas; demais listas migram por domínio)

- [x] Nora na área do cliente (QR): dúvidas, histórico, agendamento, cópia de O.S., avaliação e autorização com valor por item (qualquer e-mail verificado).
- [ ] Tela interna para a equipe ver/atender pedidos de cópia, avaliações e autorizações do cliente.
- [x] Lavagem pelo QR: e-mail da área técnica do cliente autoriza/recusa por link; aprovação cria O.S. LAV com 14 fotos.

- [ ] Envio automático de holerite/ponto pelo WhatsApp: aguarda conectar o WhatsApp Business e aprovar o modelo "rh_documento_assinatura" na Meta.
- [x] Páginas digitalizadas lidas pela imagem no navegador; dúvida continua manual.

- [x] Lembretes de documentos RH não assinados + lista de quem precisa de novo aviso
- [x] Analytics: documentos enviados, links abertos, assinaturas, links vencidos
- [x] Escaneados: correção de rotação e contraste
- [x] Histórico de quem confirmou/corrigiu o colaborador de cada PDF

- [x] Medição Alcoa: dossiê por medição, outubro/2026 arquivado, leitor AWA e conferências na importação em lote
- [x] Etapa 9: fila de revisão, autorização automática, calibração automática da IA (com desfazer)

## Ficha técnica da frota (plano aprovado 22/11/2026)
- [x] Etapa A: regra de consumo real e cores (verde ≥95%, amarelo 80–95%, vermelho <80%) — `src/lib/frota-ficha-tecnica.ts`, 6 testes
- [x] Etapa B (tela /revisao-preco/fichas; pesquisa IA não testada com login real): colunas de ficha (tanque, consumo Inmetro, fonte, status) por modelo + pesquisa por IA com aprovação admin/gerente geral
- [x] Etapa C (consumo real por modelo com cores na mesma tela): consumo real por placa na tela de veículos com cores
- [x] Etapa D (motor e tela de veículos herdam da ficha aprovada): placa herda ficha do modelo aprovado (Revisão de Preço usa a mesma base)
- [ ] Etapa E: relatório de pendências de cadastro

## Plano "setores e fases" (23/11/2026)
- [x] Item 1 backup: usuário escolheu só o backup diário do Lovable Cloud; nada criado.
- [x] Item 2: linha do tempo única de auditoria (só leitura) em /auditoria/linha-do-tempo.
- [x] Item 3: conferido no banco — 0 placas/chassis/CPFs repetidos e 0 veículos SGG fora da frota; tela dispensada.
- [x] Item 4: catálogo de KPIs no painel executivo (responsáveis "A definir" até a Norauto indicar).
- [ ] Itens 5–12: aguardam aprovação explícita de cada regra.
- [x] Veículo parado (alerta no painel de manutenção)
- [x] Régua 60/30/7 de documentos
- [x] Módulo de multas
- [ ] Vistoria e avarias
