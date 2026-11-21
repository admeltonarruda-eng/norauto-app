# Norauto — Sistema de Gestão de Contratos, Frota e Operação

> README técnico. **Mantido a cada mudança relevante** (nova tela, tabela, robô, variável de ambiente ou regra).
> Regras de engenharia: `AGENTS.md` (raiz) e `src/lib/AGENTS.md`. Identidade visual: `design.md`.
> Auditorias: `audit.md`, `security.md`, `performance.md`. Pendências: `backlog.md`.
> Ampliação do RH: `rh-integracao.md` contém o mapa inicial, lacunas e proposta de acesso; seção 12 registra a correção aprovada de sigilo da folha e documentos. A ficha complementar/portal permanece aguardando aprovação específica.

## 1. Visão geral

### Agent integrations (MCP)
OAuth gerenciado ativo, com consentimento em `/.lovable/oauth/consent` e MCP SDK em `/mcp`. Catálogo inicial somente de leitura: `list_robots` (50 por página, status/inativos, `offset`), verificando `tem_permissao` como o chamador e mantendo a RLS da filial ativa. Não expõe gravações, pagamentos, envios, execução de robôs, arquivos RH ou dados financeiros. SDK exige tokens OAuth com `client_id`; sessões copiadas não são mecanismo de integração. Login/senha, confirmação de cadastro e Google preservam o retorno ao consentimento. Endereços publicados/preview já cobertos pelo allow-list de autenticação.

Na tela de robôs, WebMCP oferece `list_visible_robots` e `filter_visible_robots` com os mesmos filtros/validações da interface; só existem enquanto a tela está aberta e autorizada, sem ações de escrita. O servidor remoto não lê filtros ou cenários guardados no navegador. Telemetria local registra somente nome estático, duração e resultado. Esta revisão precisa ser republicada antes de servir o novo catálogo; extração do manifesto não comprova disponibilidade publicada.

Verificação: 21 testes de retorno/filtros/autorização + 8 regressões de permissões passaram; manifesto com 1 ferramenta, endpoint local anônimo 401. Consentimento e aprovação/recusa/falha/expiração conferidos com respostas isoladas em 384/1440px; sem deslocamento ou erros. Consentimento real no localhost recusado pelo provedor (`unauthorized request origin`), portanto conexão OAuth real, leitura por agente, Google/cadastro e WebMCP real permanecem não verificados. OAuth foi ativado neste incremento; banco, autenticação tradicional e chave assimétrica já existiam; ferramenta de migração de chaves confirmou ausência de mudança. Nenhuma alteração em dados operacionais, RLS, perfis, filiais ou cálculos.

### Área do cliente por QR — verificação de acesso
O painel privado exige código de oito dígitos enviado a um e-mail já cadastrado no contrato do veículo. O código vence em dez minutos, é armazenado somente como hash e consumido uma única vez no servidor; cada sessão fica vinculada à prova, contrato e QR. Sessões antigas sem prova são recusadas sem apagar registros. Telefone/e-mail informado não autoriza acesso; solicitações sem cadastro permanecem disponíveis. O envio usa o serviço de e-mail existente e precisa de domínio configurado; falhas ou supressão não liberam dados. Testes: `src/lib/area-cliente-verificacao.test.ts`, `tests/customer-qr-handlers.test.js` (adaptadores isolados), `tests/customer-qr-access.integration.test.js` (acesso anônimo real) e `tests/customer-qr-verification.integration.sql` (fixtures com rollback). A conferência de envio real depende da configuração de domínio; a interface foi verificada com respostas isoladas, não com códigos reais.

Sistema interno da Norauto que reúne, por filial (CNPJ), a gestão de **contratos e medições (BMs)**, **faturamento e financeiro**, **frota** (veículos, manutenção, pneus, abastecimento, km), **RH/SGG** (colaboradores, EPI, treinamentos, auditorias, folha por tomador, escalas) e **chamados**.

- **Stack:** TanStack Start v1 (React 19, Vite 7) rodando em Cloudflare Workers; Tailwind v4 com tokens em `src/styles.css`; backend Lovable Cloud (Postgres + Auth + Storage); IA via Lovable AI Gateway.
- **Acesso:** login próprio (e-mail/senha, convites por admin). Permissão = **perfil** (`user_roles` + `permissoes_perfil`/`permissoes_usuario`) × **filial** (`filial_acessos`). Todo filtro é feito no banco (RLS); a interface só reflete.
- **Lógica de negócio** fica em módulos puros e testados em `src/lib/*.ts` (ex.: `measurement-finance`, `billing-status`, `abastecimento`, `pneus`, `permissoes`), usados por telas, robôs e testes.
- **Server-side:** `createServerFn` em `src/lib/*.functions.ts`; robôs e integrações em `src/routes/api/public/*` (verificam o chamador).

## 2. Mapa de rotas

Telas internas ficam sob o layout `_app` (menu, barra superior, guarda de módulo, proteção de erro por área).

| Setor | Rotas |
|---|---|
| Painéis | `/dashboard`, `/executivo`, `/receita`, `/por-filial`, `/relatorios` |
| Contratos | `/contratos`, `/contratos/$id`, `/contratos/painel`, `/contratos/faturamento-mensal`, `/contratos/repactuacao` |
| Medições | `/medicoes`, `/medicoes/$id`, `/medicoes/andamento`, `/medicoes/processo`, `/medicoes/automacao`, `/medicoes/conferencia-ia`, `/medicoes/emails`, `/medicoes/importar-lote`, `/regras`, `/sla` |
| Faturamento / Orçamento | `/faturamento`, `/orcamento`, `/orcamento/$id` |
| Financeiro | `/financeiro`, `/financeiro/diario`, `/dfc`, `/pagar`, `/receber`, `/conciliacao`, `/classificacao`, `/endividamento` |
| Controladoria | `/controladoria/mobilizacao`, `/controladoria/mensal`, `/controladoria/dre` |
| Financiamento da frota | `/financiamento`, `/financiamento/contratos`, `/contrato/$id`, `/conciliacao`, `/importar`, `/simulador`, `/configuracoes` |
| Frota | `/gestao-frota`, `/frota`, `/frota/contratos`, `/frota/emissao`, `/pneus`, `/abastecimento`, `/inconsistencias` |
| Manutenção | `/manutencao`, `/manutencao/{veiculos,planos,manuais,agenda,os,esteira,reservas,reuso,qr-codes}`, `/painel-manutencao`, `/custos-manutencao` |
| RH / SGG | `/sgg`, `/sgg/{colaboradores,veiculos,documentos,treinamentos,checklists,acoes,auditorias}`, `/sgg/auditorias/$id` |
| EPI | `/epi`, `/epi/{itens,fichas,estoque,uniformes,liberacao,custos,historico}` |
| Folha por tomador | `/folha`, `/folha/{importar,conferencia,colaboradores,extratos,tomadores,rubricas}` |
| Escalas | `/escalas`, `/escalas/{montar,mensal,anual,diaria,dimensionar,simular,acordo,importar}` |
| Chamados | `/chamados`, `/chamados/novo`, `/chamados/fila`, `/chamados/$id`, `/chamados/config` |
| Administração | `/admin` (usuários e permissões), `/filiais`, `/automacoes`, `/auditoria`, `/assistente`, `/guia` (guia do sistema + registro de treinamento), `/erros-sistema` (só admin) |
| Públicas / por link | `/login`, `/definir-senha`, `/motorista`, `/qr/abastecer/$placa`, `/qr/manutencao/$placa`, `/c/$token` (área do cliente), `/assinar/os/$token`, `/assinar/epi/$token`, `/verificar/$codigo` |
| API | `/api/chat` (assistente, exige login); `/api/public/jobs/*` (robôs agendados); `/api/public/n8n/*` (consultas do n8n, com segredo) |

## 3. Modelo de dados (descritivo)

- **Organização e acesso:** filiais (CNPJs Norauto, uma matriz), acessos por filial, perfis de usuário, permissões por perfil e por usuário (com histórico), filial ativa do cabeçalho.
- **Contratos:** contrato do cliente (empresa, CNPJ, vigência, filial principal + filiais extras), aditivos, reajustes, tabela QQP (itens e preços), centros de custo, logos dos clientes.
- **Medições:** medição mensal (BM) com itens, rateios e corridas; histórico de status (só avança por função controlada); revisões/auditorias de BM; liberação de envio pelo gerente geral; envios por e-mail.
- **Faturamento:** frentes de faturamento por contrato e ciclos mensais (NF); status calculado, nunca gravado.
- **Financeiro:** lançamentos espelhados das planilhas de fluxo de caixa, classificações, limites de alerta; financiamento da frota (contratos, parcelas, partes).
- **Caixa por atividade:** em `/financeiro/dfc`, seleção compartilhada de NRT/LOG/Consolidado + datas inclusivas e realizado/previsto. `fluxo-caixa-atividades` reusa contas/sinais existentes e soma cada lançamento uma vez; quatro atividades principais mais juros segregados, dívida sem composição, transferências e outros para reconciliação. Principal só quando explicitamente separado; não estima amortizações a partir de parcelas. Detalhes mostram origem, conta, fonte de classificação, critério e exclusão intercompanhia. Realizado segue a data existente, não prova de liquidação. Nenhuma gravação ou reclassificação da origem.
- **Cobertura de juros/encargos:** nas visões DRE e Custo mensal da Controladoria, `cobertura-financeira` lê somente EBIT/juros/aluguéis explicitamente identificados. Índices = EBIT/juros e (EBIT+aluguéis)/(juros+aluguéis), mesma importação/empresa/competências/cenário, sem somar razões mensais. Base ausente/ambígua/duplicada, cenário mensal não identificado ou denominador zero → “Sem base”; despesas negativas exigem revisão. As planilhas atuais não têm bases compatíveis completas. Fonte/coordenadas e memória disponíveis; saldo financeiro e parcela de dívida jamais substituem EBIT/juros.
- **Modo Furacão integrado:** `/financeiro/modo-furacao`, `/financeiro/simulador` e `/financeiro/inadimplencia` herdam a proteção do Financeiro. Painel, fluxo diário, pagar, receber, conciliação e as três novas telas alternam explicitamente entre dados reais e demonstração; a fonte volta a real ao recarregar. A demonstração não monta as telas operacionais nem seus controles de escrita. DFC, endividamento, classificação e confirmações permanecem reais, com aviso quando a fonte demonstrativa estiver selecionada.
- **Projeção de crise:** saldo inicial usa `projecao`/`saldoDiario` existentes; motor puro em `financeiro-furacao` calcula 91 dias/13 semanas, baixa percentual de entradas, deslocamento de datas e alta percentual de saídas, em centavos. Transferências NRT×LOG no consolidado mantêm data/valor, sem choques; semanas sem lançamento não são extrapoladas. Cobertura = caixa ÷ média diária das saídas estressáveis no horizonte; sem saída = sem base. Semáforo analítico próprio (ruptura = vermelho; cobertura <30 dias = âmbar), sem alterar `fin_alerta_limites` ou alertas existentes.
- **Simulações locais:** cenários nomeados guardam base futura e premissas em `localStorage`, separados por usuário, empresa, filial ativa/conjunto permitido e origem; reabertura é um snapshot da referência, não uma previsão atualizada. Leitura/gravação local falha com aviso e não sobrescreve um arquivo ilegível. Cenários são privados ao navegador/conta local, não auditoria permanente nem registro oficial.
- **Fluxo fictício guiado:** na fonte Demonstração do Modo Furacão, carteira independente em 01/11/2026 percorre diagnóstico → choque (−30% entradas, +21 dias, +20% saídas) → mitigação (−20% despesas originais + aporte fictício de R$ 200 mil sem dívida) → encerramento. Resultados calculados pelo motor existente, sem substituir a carteira do anexo. Responsáveis fictícios e horários reais de execução compõem histórico temporário; sair da tela, trocar para real ou recarregar descarta o exercício. Não grava registros, aprovações, cobranças ou pagamentos.
- **Demonstração financeira:** os valores literais do anexo reconciliam os títulos (R$ 83.162.414,66 a receber total; R$ 858.258,24 a pagar total) e o histórico consolidado Jan/24–Set/24 (R$ 1.515.833,60 entradas; R$ 69.666,35 saídas). Datas/distribuições são fictícias e não reproduzem os prazos médios não documentados do anexo. Gráfico Jun/24–Jul/25 não inventa vencidos onde a posição em 30/09/2024 não os possui. Conciliação fictícia exige escolha e justificativa, preserva diferenças e permite desfazer com histórico temporário; nenhuma vinculação real, pagamento ou cobrança é disparada.
- **Aging:** usa leitura completa de notas autorizadas de `billing_cycles` e a mesma identificação de recebimento de Contas a receber (pagamento registrado ou entrada realizada citando NF); faixas 1–30, 31–60, 61–90 e >90 dias, ranking e notas detalhadas. Valor/vencimento ausente é sinalizado; não infere inadimplência de datas passadas do fluxo. Descasamento médio fica sem base enquanto não houver emissão/vencimento/liquidação separados, nunca usa prazos fixos como se fossem calculados.
- **Verificação Modo Furacão (21/11):** 54 testes de motor/demo/aging/fluxo/alertas/permissões passaram; oito telas reais e fictícias conferidas com sessão do administrador, filtros combinados e vazio, vinculação igual/divergente/desfazer, cenário 100%/120 dias/100% salvo e restaurado após recarga. Cenário temporário removido. 320/384/1920px sem deslocamento de página; gráfico horizontal verificado, sem erros de execução. Nenhuma mutação financeira observada (somente consultas e telemetria já existente). Não foi repetida a matriz completa de contas por filial; controles existentes não foram alterados. Datas/títulos de suporte dos prazos médios continuam pendentes.
- **Controladoria:** `ctrl_importacoes` preserva arquivos originais e snapshots completos das planilhas, com contrato/filial, SHA-256, mapeamento e responsável; permissões próprias inicialmente iguais ao Financeiro. Importações imutáveis, sem lançamentos automáticos nos módulos operacionais. Análise integral em `controladoria-analise.md`; regras em `src/lib/controladoria/AGENTS.md`.
- **Seleção do relatório da Controladoria:** Empresa e Período ficam acima das abas em Custo mensal e DRE; as competências vêm da importação autorizada. Custo mensal usa NRT/LOG/ambas no mesmo recorte dos indicadores e exportações existentes. A DRE de origem não separa empresas: o campo indica “Contrato · sem divisão por empresa”, sem atribuir seus valores a NRT ou LOG. Trocar de arquivo reinicia o recorte; mudar de aba preserva a seleção.
- **PDF combinado:** “Gerar PDF combinado” prepara o relatório e “Baixar PDF combinado” baixa com clique síncrono; disponível apenas com consulta ao Financeiro e acesso à importação. Reusa `useFinanceiro`, `resumirAtividades` e `calcularCobertura`, filtrando empresa e datas inclusivas (mês selecionado ou ano da importação). Caixa realizado segue a regra existente; cobertura usa o cenário selecionado. Resumo das atividades, reconciliação, índices/“Sem base”, fontes/arquivos/abas/coordenadas, memória numérica e regras, com todas as origens do recorte. O PDF distingue caixa corporativo autorizado de bases contratuais, sem inventar rateio ou EBIT. Download preparado é descartado ao mudar filtros/dados. Exportação usa o observador auditado existente. Verificação: 35 testes passaram; NRT/outubro (605 linhas, 30 páginas) e LOG/outubro (208 linhas, 12 páginas) baixados pela tela em 384/1440px, todas as páginas renderizadas e inspecionadas sem cortes/sobreposição; dois eventos de exportação lidos no banco, acesso temporário removido. Nenhum lançamento, fórmula ou permissão real alterado.
- **Revisão da Controladoria:** cada alerta possui status, responsável, justificativa e histórico imutável em `ctrl_revisoes`; revisão exige editar, decisões finais exigem aprovar, sempre respeitando o contrato/filial. Aprovar não recalcula fórmulas nem altera os valores de origem.
- **Auditoria da Controladoria:** `ctrl_auditoria` registra automaticamente importações, alterações e decisões, com autor/data e metadados antes/depois (sem bytes dos arquivos). Consulta na aba Rastreabilidade, com filtros e exportação; histórico anterior usa apenas registros existentes, sem inventar autores ou alterações. Acesso mantém módulo × contrato/filial; a trilha não concede edição dos snapshots.
- **CSV da auditoria:** em Rastreabilidade → Exportar → CSV; exporta todo o recorte filtrado, não apenas a página, incluindo autor/data, arquivo, apontamento e antes/depois. Filtros combináveis de período (dias completos), responsável pela ação (identificação estável) e tipo de ação; o cabeçalho registra o recorte escolhido.
- **CSV dos avisos:** sino → Controladoria → Exportar CSV; exporta todos os avisos não lidos do recorte autorizado (não só a página), com período/responsável/evento no cabeçalho, identificações, arquivo, apontamento e horário de Brasília + instante ISO original. Não marca como lido nem altera o histórico; botão desabilitado quando o recorte estiver vazio.
- **Avisos da Controladoria:** novas alterações, revisões, aprovações/rejeições e exportações aparecem no sino com autor e horário (Brasília), abrindo a Rastreabilidade do arquivo. Filtros combináveis por período (dias completos de Brasília), responsável (identificador estável) e tipo de evento, com contagem, limpeza e paginação de 50 por página; consulta todos os avisos não lidos autorizados, não só os 50 mais recentes. Leitura individual em `ctrl_notificacao_leituras`; acesso dinâmico pela mesma RLS da auditoria, sem avisos retroativos ou e-mails. Exportações de tabelas registram conclusão reportada pelo navegador, formato, quantidade e recorte; original registra disponibilização pelo servidor. Não comprova gravação no dispositivo; falha de registro após gerar tabela permite tentar registrar novamente, sem duplicar o evento.
- **Integridade da auditoria:** `ctrl_auditoria` e `ctrl_auditoria_selos` bloqueiam alteração, exclusão e esvaziamento, inclusive por operações técnicas comuns. Cada novo evento recebe SHA-256 do conteúdo completo; selos independentes preservam a referência de eventos ausentes. Rastreabilidade confere conteúdo, cobertura das importações/revisões, lacunas de versão e proteções ativas, com ressalva de origem sem autor e erro explícito quando a conferência falha. Registros anteriores foram selados como linha de base atual, sem certificar o passado. Consulta mantém módulo × contrato/filial; nenhuma correção automática. O proprietário técnico do banco ainda pode mudar a estrutura; os selos não substituem cópias externas.
- **Frota:** veículos (km protegido no banco, correções auditadas), transferências entre filiais, documentos, pneus (com movimentos só de inclusão), postos internos/externos, turnos e abastecimentos (sem duplicidade), faturas de posto, pendências de consistência.
- **Manutenção:** planos por modelo/veículo, O.S. com orçamentos, ordens de compra, fotos e assinaturas por link, esteira de solicitações por etapas.
- **RH/SGG:** colaboradores, treinamentos, documentos, checklists, auditorias e planos de ação; EPI (itens, CA, fichas, estoque, assinaturas); folha por tomador (comprovantes, ocorrências); escalas e modelos.
- **Sigilo da folha:** permissão existente × filial do colaborador vinculado, com leitura no filtro ativo e escrita nas filiais permitidas; linhas sem vínculo seguro ficam restritas ao acesso completo. Comprovantes com múltiplas pessoas exigem acesso a todas. `rh_folha_competencias` expõe cabeçalhos autorizados, sem observações compartilhadas para usuários restritos; somente `useCompetencias` usa essa visão. Originais, importações, auditoria/ocorrências e alterações em estruturas consolidadas exigem `rh_folha_global`, inclusive na RPC de etapas. Nenhum cálculo foi alterado.
- **Sigilo dos arquivos RH:** documentos SGG exigem `ver/editar/excluir` e filial tanto do registro quanto do colaborador/veículo relacionado. Novos arquivos de empresa usam `empresa/<filial>/…`; endereços históricos permanecem intactos. Leitura de fotos/documentos/certificados/evidências/auditorias verifica todos os vínculos do arquivo; um vínculo visível não libera outro protegido. Upload exige dono e vínculo autorizado; órfãos não são legíveis. EPI preserva acesso por colaborador, catálogo e imutabilidade de originais. URLs assinadas anteriormente emitidas continuam válidas até sua expiração normal.
- **Chamados:** chamados, filas, SLA e interações.
- **Treinamento:** guias concluídos por colaborador (quem, qual guia, versão, quando).
- **Sistema:** travas de robôs, registro das sincronizações, registro técnico de erros das telas (só admin lê).

Toda tabela tem RLS; funções privilegiadas não são executáveis por anônimos.

**Verificação do sigilo RH:** `tests/rh-folha-sigilo.integration.sql` (34 verificações), `tests/rh-documentos-sigilo.integration.sql` (22) e `tests/rh-matriz-filial-ativa.integration.sql` (3) usam conta descartável `agent-test+…` e revertem todas as fixtures/permissões. Executar pelo serviço de banco com o prefixo `SELECT set_config('rh.teste.usuario', '<UUID da conta descartável>', true);` seguido do arquivo, na mesma chamada. `tests/rh-arquivos-acesso.integration.test.js` verifica a API real com token fornecido em ambiente e dois PDFs temporários já cadastrados (8 testes); não é executado sem fixtures/configuração. Nunca usar contas/arquivos reais como alvo de exclusão no teste. Conferência de 21/11: 59 verificações SQL, 8 testes de API e 51 testes de regressão passaram; tela de folha de Belém e cadastro/releitura/abertura de PDF conferidos em 384px, sem erros. PDFs, referências e permissões de teste removidos.

## 4. Fluxos por setor

- **Contratos → Medições → Faturamento:** contrato cadastrado/importado → medição mensal gerada (robô diário ou manual) → conferência (IA extrai o BM, regras objetivas checam) → aprovações por papel (uma etapa por vez) → liberação do gerente geral → envio do e-mail de fechamento → NF no ciclo de faturamento → saldo e receita do contrato atualizados.
- **Financeiro:** planilhas NRT/LOG no SharePoint → robô horário espelha lançamentos → classificação (regras + confirmação humana) → DFC, projeções, contas a pagar/receber, alertas por limite.
- **Frota:** veículo por filial → abastecimento (planilha SharePoint, Monday, fatura do posto, motorista pelo QR com 3 fotos) → km sobe só pela função protegida → inconsistências/pendências → indicadores de consumo e custos.
- **Manutenção:** solicitação (motorista pelo QR ou equipe) → esteira por etapas → O.S. → orçamentos (≥3) → aprovação e ordens de compra → execução com fotos → assinaturas por link → NF e PDF completo → próxima preventiva agendada.
- **RH/SGG/EPI:** colaboradores por filial → treinamentos e documentos com validade → EPI entregue com ficha NR-6 e assinatura por link (alerta, nunca bloqueio, se não liberado) → auditorias com tratativas e evidências.
- **Folha:** importação de folha e comprovantes → reconciliação (soma de linhas deve bater com o pago) → auditorias e ocorrências por tomador.
- **Cobertura da conferência:** painel de consulta em `/folha/conferencia` informa competência/empresa/recorte, linhas e comprovantes autorizados recebidos, 15 grupos de regras com registros elegíveis/apontamentos e critérios em detalhe. Mostra base histórica ausente; erro ou carregamento das leituras atuais/históricas não apresenta resultados concluídos. Não certifica cobertura global, completude da importação ou conformidade legal; histórico consolidado oculto não é ausência de pendências. Motores, limites, cálculos, tratamentos e acesso existentes preservados. Verificação: 40 testes locais + 3 testes reais de consulta; admin e analista restrita de Belém (5 linhas) em 375/1440px, detalhe/releitura/falha atual e histórica, zero mutações da folha; acessos temporários removidos. IA, exportação e histórico persistente ficam fora deste incremento.
- **Filtros da cobertura:** competências disponíveis vêm dos cabeçalhos autorizados da empresa; o filtro de filial reutiliza `useFilial.trocar` e a mesma RPC do cabeçalho, alterando o recorte compartilhado, nunca permissões. Filtros permanecem acessíveis em vazio/carregamento/erro. Verificação atual: competência indisponível/retorno e Belém (5 linhas) em 384/1440px com conta temporária autorizada; sem alteração da folha.
- **Chamados:** abertura → fila → atendimento com SLA → encerramento.

## 5. Variáveis de ambiente

| Nome | Onde | Uso |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID` | navegador (gerado) | conexão pública com o backend |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | servidor | backend em funções de servidor |
| `SUPABASE_SERVICE_ROLE_KEY` | servidor (gerenciado) | só trabalhos privilegiados (robôs, links públicos) |
| `LOVABLE_API_KEY` | servidor | IA (Lovable AI Gateway) |
| `LOVABLE_SEND_URL` | servidor | envio de e-mails |
| `LOVABLE_CRON_SECRET`, `LOVABLE_CRON_SECRET_PREVIOUS` | servidor | autenticação dos robôs agendados |
| `MICROSOFT_SHAREPOINT_API_KEY` | servidor (conector) | leitura das planilhas no SharePoint |
| `MONDAY_API_TOKEN` | servidor | sincronização com o Monday |
| `N8N_WEBHOOK_SECRET` | servidor | consultas do n8n em `/api/public/n8n/*` |

Valores nunca entram no código nem no README.

## 6. Checklist de deploy

1. Último registro de build sem erros; typecheck limpo.
2. Testes dos módulos afetados passando (`bunx vitest run <arquivo>`).
3. Migrações novas aplicadas, com GRANT + RLS em toda tabela nova; nenhuma função privilegiada exposta a anônimos.
4. Variáveis de ambiente/segredos da seção 5 presentes.
5. Robôs agendados ativos (`/api/public/jobs/*`) e trava (`automation_locks`) livre; conferir "Automações".
6. Conferir telas principais com usuário real (admin e perfil de filial) em celular e desktop.
7. Verificar `/erros-sistema` após publicar.
8. Atualizar este README e `AGENTS.md` se houve mudança relevante; registrar pendências em `backlog.md`.
9. Publicar.
