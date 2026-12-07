# Análise de telemetria Power Fleet e integração Blue Fleet

> **Registro histórico — 03/12/2026.** Os diagnósticos, resultados e caminhos de evidência abaixo, inclusive a cópia de testes Vercel descartada, pertencem à análise daquela data; não certificam a produção atual. Para o deploy atual na Hostinger, consulte [DEPLOY-HOSTINGER.md](DEPLOY-HOSTINGER.md). Nenhum procedimento deste registro autoriza publicação ou configuração de produção.

Data: 03/12/2026. Escopo: código local da cópia principal; não comprova publicação nem configuração de produção.

## Atualização após implementação local da primeira etapa

A primeira etapa foi implementada localmente após aprovação do plano: proxy/cliente Blue Fleet somente GET com allowlist e query estrita; OAuth validado/cacheado com erros sanitizados; diagnóstico Power Fleet sem os falsos positivos HTTP500/HTML200; importador com retry401 único preservando int64; monitor com pausa429 por status estruturado. Migration 0257 preparada e registrada no journal, restringindo tratativas à RPC com papel×filial/autoria/estado inicial. **Migration não aplicada e SQL de integração não executado.**

Verificação final repetida: 120 testes Vitest em 10 arquivos e 42 testes Node passaram; typecheck isolado de helpers/clientes/testes passou. A revisão independente do SQL foi estática e não identificou defeito concreto. Não houve build/typecheck integral, preview, chamada real a fornecedor, acesso a credenciais, importação, e-mail ou publicação. Testes anteriores citados abaixo pertencem à fase de diagnóstico e não devem ser somados novamente. As constatações abaixo documentam a situação encontrada antes da correção; riscos de cursor/completude/frescor/tela/fila durável permanecem fora da primeira etapa.

## Resultado executivo (análise inicial)

Os três fluxos são distintos:

1. **Power Fleet — diagnóstico/monitor:** autentica e consulta organizações; não importa eventos. O diagnóstico manual não grava. O monitor grava saúde em `automation_locks` e pode enviar e-mails.
2. **Power Fleet — importação manual:** consulta um dia UTC, classifica eventos e grava ocorrências locais sob RLS. Não é um job periódico e não aplica penalidades automaticamente.
3. **Blue Fleet — espelho:** job e atualização manual consultam cinco recursos por GET e gravam `bluefleet_registros`. Não conciliam o financeiro nem alteram a frota local de negócio. Contudo, o proxy genérico da integração aceita verbos de escrita: o caráter somente leitura vale para o espelho, não para toda a superfície da API.

Não foi possível verificar credenciais, conectividade real, organizações, registros, contrato efetivo dos endpoints, implantação das migrations ou agendamentos ativos. Nenhuma chamada externa autenticada foi executada. Não havia preview registrado; não iniciei servidor nem reutilizei a falha SSR anterior como evidência de falha dos fornecedores. Não consultei `.env`, backups ou Downloads, não executei importações/jobs/e-mails reais e não fiz alterações funcionais, commit, push, deploy, migração ou instalação.

## 1. Power Fleet: configuração, autenticação e diagnóstico

### Configuração e cliente

- Variáveis esperadas: `POWERFLEET_CLIENT_ID`, `POWERFLEET_CLIENT_SECRET`, `POWERFLEET_USUARIO`, `POWERFLEET_SENHA`, `POWERFLEET_REGIAO`; são nomes de configuração, não valores verificados.
- Regiões permitidas no código: us/uk/za/au/ent/om/alg. Endereços fixos por região: identity para OAuth e integrate para dados.
- OAuth usa password grant, Basic client id/secret e escopo `offline_access MiX.Integrate`. Token em memória por região, margem de cinco minutos, timeout de 15 segundos.
- `chamarApi` rejeita caminhos absolutos/perigosos e repete uma vez em 401. O importador não usa esse cliente de consulta: usa `lerPowerFleet`, com outro caminho de fetch sem a retentativa 401.

Evidências: `src/lib/powerfleet-api.server.ts:8-59`; `src/lib/telemetria-importacao.server.ts:5-17`.

### Diagnóstico manual e monitor

- `diagnosticarPowerFleet` exige sessão e admin/gerente geral e chama o diagnóstico compartilhado. O teste legado `testarPowerFleet` tem a mesma restrição, mas usa o cliente de produção e JSON.parse comum (IDs int64 de grupos podem perder precisão nesse caminho legado).
- Seis etapas: presença de credenciais, região, discovery OpenID, client id/secret, usuário/senha e GET `/api/organisationgroups`.
- Monitor: POST `/api/public/jobs/powerfleet-monitor`, autenticação cron atual/anterior com comparação de hashes; service role, lease de 120 segundos e intervalo declarado de 30 minutos, com bloqueio de nova execução por aproximadamente 25 minutos.
- O diagnóstico do monitor tem deadline global de 20 segundos e timeout individual de até 12 segundos. Isso não limita o tempo total gasto depois com banco/e-mails.
- Pode responder 202 quando continua via waitUntil: significa iniciado, não concluído.
- Falhas alertam admin/TI/gerente geral em lotes de seis. Chave estável por etapa/dia UTC/destinatário; 429 identificado no detalhe adia a próxima execução 65 minutos. Não importa eventos. O vigia não retenta esse monitor automaticamente.
- Não localizei evidência local da instalação/estado do agendamento gerenciado: catálogo e rota não comprovam que esteja ativo em produção.

Evidências: `src/lib/powerfleet-diagnostico.functions.ts:7-16`; `src/lib/powerfleet-api.functions.ts:5-20`; `src/lib/powerfleet-diagnostico.server.ts:13-60`; `src/lib/powerfleet-monitor.server.ts:10-75`; `src/lib/powerfleet-monitor.ts:1-12`; `src/routes/api/public/jobs/powerfleet-monitor.ts:7-16`; `src/integrations/supabase/cron-auth.ts:5-34`; `src/lib/saude-robos.ts:16,106`.

### Problemas confirmados no diagnóstico

**Alta prioridade — falsos positivos.**

1. HTTP 500 no token, sem `invalid_client`/`unauthorized_client`, marca a etapa 4 como “Aceitos pela Power Fleet”, embora não haja evidência de aceitação. Etapa 5 falha depois, mas a localização do problema está errada.
2. HTTP 200 com HTML ou JSON incompatível em `/api/organisationgroups` marca acesso à frota como OK com zero organizações. O monitor pode registrar saúde verde sem dados válidos.
3. O diagnóstico remove espaços de todas as credenciais; `obterToken` remove espaços apenas da região. Com valores contendo espaços extras, o diagnóstico pode funcionar e a importação falhar.
4. 429 no token não é preservado em todas as ramificações. Por exemplo, resposta OAuth com `error=invalid_client` é resumida sem o status HTTP; `esperaPowerFleet` depende de encontrar o texto 429, portanto a pausa pode não ser aplicada nesse caso.

Os dois primeiros casos foram reproduzidos com fetch inteiramente simulado. Evidências: `src/lib/powerfleet-diagnostico.server.ts:11,39-59`; `src/lib/powerfleet-api.server.ts:25-32`; `src/lib/powerfleet-monitor.ts:11-12`.

**Sanitização divergente:** o diagnóstico compartilhado não devolve corpos do fornecedor, mas o cliente legado registra e lança `error_description` ou trecho bruto do token. `testarPowerFleet` retorna a mensagem ao browser; a importação também propaga e grava mensagens de erro. É um canal de exposição potencial; não houve observação de vazamento real. Evidências: `src/lib/powerfleet-api.server.ts:34-39`; `src/lib/powerfleet-api.functions.ts:19-20`; `src/lib/telemetria-importacao.functions.ts:92-95`.

## 2. Power Fleet: importação de eventos e persistência

### Fluxo existente

- `catalogoPowerFleet` e `importarEventosPowerFleet` exigem sessão e `telemetria_pode_configurar` (admin/gestor/gerente geral). Usam service role somente para lock/resultado; leituras de veículos/histórico e gravações de ocorrências usam a sessão do usuário.
- Catálogo: GET organizações e `/api/libraryevents/organisation/{grupo}`. Lock compartilhado de um minuto.
- Importação: dia dos últimos sete dias, grupo conferido na resposta do fornecedor, até 200 veículos, GET assets/drivers e POST de **consulta** `/api/events/assets/from/{UTC}/to/{UTC}` com até 100 EntityIds por lote. Esse POST é usado como leitura, não como alteração no fornecedor.
- IDs int64 preservados via lossless-json; classificação por EventTypeId explícita; placa deve ter vínculo único e filial visível; motorista deve estar identificado.
- Eventos desconhecidos/não vinculados são contados como pendentes, sem inserção de ocorrência. A contagem/motivos ficam no último resultado; não há fila individual durável desses eventos pendentes. Reprocessar exige consultar novamente o dia e respeitar a janela de sete dias.
- Gravação por `externo_id=powerfleet:{EventId}`, UNIQUE e upsert `ignoreDuplicates:true`; eventos existentes, inclusive encerrados, não são sobrescritos. Histórico e veículos são paginados com buscarTodas.
- Reincidência e medida sugerida usam o módulo browser-safe; não aplicam sanção. Tratativa normal usa RPC transacional com lock da ocorrência e histórico append-only. A fila Minhas tarefas lê ocorrências abertas/em tratativa, não o conjunto de eventos descartados por falta de classificação/vínculo.

Evidências: `src/lib/telemetria-importacao.functions.ts:8-95`; `src/lib/telemetria-importacao.server.ts:5-17`; `src/lib/telemetria-api-dados.ts:5-21`; `src/lib/telemetria.ts:12-23`; `drizzle/migrations/0173_telemetria_gestao_consequencia.sql:56-98`; `drizzle/migrations/0248_telemetria_api_e_tratativa.sql:5-19`; `src/lib/minhas-tarefas/consulta.ts:50-52`.

### Riscos de autorização e auditoria

**Alta prioridade — o banco ainda permite contornar a tratativa.** A RPC oferece atomicidade e recusa ocorrência encerrada, mas a policy UPDATE de `telemetria_ocorrencias` permite qualquer alteração pelo usuário com filial permitida. Não há restrição de colunas nem trigger obrigando a RPC nas migrations encontradas. Um cliente autenticado pode tentar atualizar status diretamente, sem histórico, ou reabrir uma ocorrência encerrada; INSERT direto em tratativas também continua permitido. Além disso, INSERT/UPDATE de ocorrências exigem filial, mas não papel operacional nem `tem_permissao`. A restrição de leitura da migration 0174 afeta apenas catálogo/config/plano, não ocorrências/tratativas.

É uma constatação da política SQL local, não um teste de exploração contra o banco implantado. Corrigir com regras banco-side de papel × filial × ação e proteção de transições, mantendo a RPC funcional (ela é SECURITY INVOKER, portanto não basta revogar UPDATE sem redesenhar o caminho autorizado).

Evidências: `drizzle/migrations/0173_telemetria_gestao_consequencia.sql:76-98`; `drizzle/migrations/0174_telemetria_restringir_leitura.sql:1-11`; `drizzle/migrations/0248_telemetria_api_e_tratativa.sql:5-19`.

### Limites e falhas

- Não há retentativa 401 em `lerPowerFleet`, diferente do cliente genérico. Pode falhar com token revogado ainda cacheado.
- Limites de 200 veículos/100 IDs são explícitos, mas não há paginação/cursor ou prova de completude das respostas Power Fleet. Sem contrato externo verificado, não afirmo truncamento real; o código não detecta esse caso.
- Lock de dois minutos não é renovado e não há deadline global da importação. O loop de inserts é sequencial; uma rodada longa pode sobreviver ao lease e concorrer com outra.
- Eventos já gravados permanecem se uma gravação posterior falhar: não existe transação da rodada. A mensagem final pode ser erro embora parte tenha sido importada; a reexecução protege duplicatas.
- Catch da importação ignora erro ao persistir a falha em automation_locks; o monitor usa confere, mas não confirma linha afetada no fechamento, diferente de finalizarRobo.
- `catalogoPowerFleet` não aplica pausa de 65 minutos em 429. A pausa existe no catch da importação e no monitor, mas usam locks separados; testes manuais também não passam por esse cooldown. Portanto não há limitador global de consultas ao fornecedor.
- Reincidência histórica é sensível ao recorte RLS atual; importar dia antigo depois de dia recente não recalcula sugestões posteriores. É necessário decidir a regra de retroatividade antes de alterar cálculos.

Evidências: `src/lib/telemetria-importacao.server.ts:6-17`; `src/lib/telemetria-importacao.functions.ts:15-22,33-48,63-95`; `src/lib/powerfleet-monitor.server.ts:61-74`; `src/lib/saude-robos.ts:26-28`.

## 3. Blue Fleet: autenticação e escopo

- O endereço informado pelo usuário, `https://app.bluefleet.com.br/`, é o portal. O código chama hosts de API/auth distintos, não automatiza a tela do portal.
- Variáveis esperadas: `BLUEFLEET_ENV` (sandbox/production), `BLUEFLEET_CLIENT_ID`, `BLUEFLEET_CLIENT_SECRET`; valores e ambiente efetivo não verificados.
- OAuth client_credentials, Basic no token; cache por ambiente em memória, margem de cinco minutos; timeout de dez segundos; retry único em 401. Caminho relativo e origem fixa mitigam SSRF.
- Testar, proxy e sincronizar exigem sessão validada e admin/gerente geral. `testarBlueFleet` apenas obtém token: não comprova acesso aos cinco recursos.
- Banco do espelho: SELECT somente admin/gerente geral e gravação service role. Não existe filial_id; é visão global de gestão, não um espelho segregado por filial. Abrir acesso a perfis locais exigiria modelagem/RLS adicional, não apenas menu.
- O job tem autenticação cron e usa o mesmo sincronizador; a execução manual usa o mesmo fluxo com cooldown distinto. Catálogo declara diário, sem comprovação do agendamento ativo.

Evidências: `src/lib/bluefleet-api.server.ts:2-77`; `src/lib/bluefleet-api.functions.ts:5-52`; `drizzle/migrations/0250_bluefleet_espelho.sql:1-24`; `drizzle/migrations/0251_bluefleet_rls_initplan.sql:1-3`; `src/routes/api/public/jobs/bluefleet-sync.ts:8-15`; `src/lib/saude-robos.ts:17`.

## 4. Blue Fleet: espelho, paginação e idempotência

Fontes codificadas (compatibilidade real não verificada):

| Tipo | Caminho GET | Janela/filtro local |
|---|---|---|
| Títulos | /financial-entry | −120 a +120 dias |
| Faturas | /financial-invoice | Sem janela explícita |
| Veículos | /vehicle | Sem janela explícita |
| Itens de contrato | /contract-item/search | Sem janela explícita |
| Solicitações | /contract-item-request/search | −90 a +1 dias |

- Offset/Count de 100; até 20 páginas por fonte; orçamento cooperativo de 25 segundos.
- Lease normal de 120 segundos, aquisição condicional com confirmação de linha; automático exige última execução há mais de uma hora; manual remove esse cooldown, não o lease.
- Upsert por tipo+externo_id, preserva dados JSON originais e atualiza snapshot/atualizado_em. É idempotência de identidade, não histórico de versões. Não escreve em caixa, contratos ou frota de negócio.
- Erro HTTP por recurso permite continuar; falha lançada interrompe o resto. Há persistência parcial, sem transação global. Finalização compartilhada confere erros e linha afetada.

Evidências: `src/lib/bluefleet-sync.server.ts:9-52`; `src/lib/bluefleet-espelho.ts:14-47`; `src/lib/robo-execucao.server.ts:8-15`.

### Problemas prioritários

1. **Truncamento pode terminar verde:** vinte páginas completas limitam a 2.000 itens por tipo, sem teste de continuação nem marca parcial ao atingir o teto (`bluefleet-sync.server.ts:10,34-45`).
2. **Retomada prometida, mas ausente:** toda rodada reinicia no primeiro tipo/offset zero; não há cursor. Com fontes iniciais lentas, fontes posteriores podem permanecer sem leitura indefinidamente (`bluefleet-sync.server.ts:28-44`).
3. **Payload incompatível pode virar vazio/sucesso:** ausência/null de `data` em 2xx vira []; IDs ausentes são descartados sem contagem de erro (`bluefleet-sync.server.ts:37-45`; `bluefleet-espelho.ts:17-30`).
4. **Falha da consulta parece ausência de registros:** a tela usa q.data ?? [] e não renderiza q.error; pode mostrar zero e “Nada lido ainda” em erro de banco/rede (`src/components/integracoes/EspelhoBlueFleet.tsx:23-29,48-59`).
5. **Totais podem envelhecer sem aviso:** registros que saem da janela continuam no banco e entram nos totais, sem filtro de frescor; remoções não são reconciliadas. Um título baixado após sair da janela pode continuar vencido no espelho (`bluefleet-sync.server.ts:14,38-40`; `EspelhoBlueFleet.tsx:24-28,49-52`). Não apagar automaticamente: definir escopo/frescor/histórico.
6. **Proxy não é somente leitura:** aceita GET/POST/PUT/PATCH/DELETE e body, sem allowlist de recursos ou aprovação/auditoria local específica. Papéis são restritos, mas credencial de integração pode tentar alterações no fornecedor (`bluefleet-api.functions.ts:28-41`). Nenhuma tentativa foi executada.
7. **Corpos de erro podem alcançar browser/log:** token recusado vira mensagem extraída/bruta; função e sync propagam a mensagem. Sanitizar todos os caminhos; não há evidência de vazamento real (`bluefleet-api.server.ts:39-44`; `bluefleet-api.functions.ts:22-24,40-41,51-52`).
8. **Ordenação incompleta da paginação local:** buscarTodas ordena só por data_ref; acrescentar id como desempate para reduzir risco de repetição/omissão em datas iguais (`EspelhoBlueFleet.tsx:23-25`).

## 5. Formulário seguro e validação externa

Não localizei formulário seguro de cadastro/rotação de credenciais nessas integrações no código/docs examinados. A interface Power Fleet aponta “Configurações → Secrets”; isso é uma orientação textual, não prova de um gerenciador implementado ou disponível nesta sessão. A tela Blue Fleet oferece teste e atualização, não entrada de segredos.

Não é possível concluir que credenciais estejam ausentes ou inválidas sem executar diagnóstico autenticado no ambiente correto. Não solicito segredos no chat e não proponho formulário fictício. Para concluir a etapa externa, é necessário acesso autenticado existente à aplicação publicada e ferramenta autorizada de configuração de secrets, se o diagnóstico apontar necessidade de rotação. Não executar Atualizar agora, Forçar agora ou monitor para esse propósito, pois gravam e/ou enviam e-mails.

Evidências: `src/components/telemetria/DiagnosticoPowerFleet.tsx:23,38-40`; `src/routes/_app/integracoes/bluefleet.tsx:25-53`.

## 6. Verificações realmente realizadas

- **13 testes passaram**, três arquivos da cópia principal: telemetria (4), telemetria-api-dados (5), bluefleet-espelho (4). Vitest com config isolada, excluindo explicitamente `**/.claude/**`.
- **38 regressões de robôs passaram**, executadas via Node; adaptadores simulados, sem banco, jobs ou e-mails reais. São cobertura compartilhada, não testes completos dessas APIs.
- **4 verificações adicionais passaram** com transpilação em memória e fetch sintético do diagnóstico: reproduziram HTTP500 marcando cliente aceito e HTML200 marcando diagnóstico verde, além de conferir invalid_client e interrupção por credencial ausente.
- Os testes Power Fleet em bun:test não foram executados como suíte original porque Bun não está disponível. Não instalar dependências.
- Uma execução inicial de Vitest descobriu automaticamente também cópias dos testes em `.claude/vercel-upload-test`, fora do escopo (26 casos). Essa contagem foi descartada e a execução refeita com exclusão explícita. Nenhuma conclusão se apoia no clone.
- Não realizados: validação externa autenticada, testes RLS em banco implantado, teste de contrato real das APIs, build/typecheck geral e verificação de agendamento/produção. O objetivo aqui foi análise, não mudança de interface; não iniciei preview.

## 7. Correções propostas — dependem de aprovação e planejamento

**Prioridade 1 — segurança e evidência confiável:** fechar transições diretas de telemetria e alinhar papel×filial×ação no banco; restringir proxy Blue Fleet a leituras autorizadas ou desenhar fluxo separado auditado para escrita; sanitizar erros; diagnóstico só afirmar aceitação e saúde após payload válido.

**Prioridade 2 — completude:** cursor/continuação persistente no Blue Fleet, limite atingido sempre parcial, validação de payload e contagem de descartes, frescor explícito no espelho, QueryErrorCard, desempate por id; definir retenção de pendentes Power Fleet antes da janela expirar.

**Prioridade 3 — robustez:** unificar normalização/autenticação Power Fleet, retry401 no leitor de eventos, cooldown 429 compartilhado por todos os caminhos, lease renovável/deadline e fechamento com confirmação de linha; ampliar testes de orquestração, auth/RLS, paginação máxima e payloads inválidos.

Antes de aplicar qualquer correção funcional, apresentar plano e obter aprovação. Depois, verificar leituras reais através dos testes manuais existentes, com conta autorizada, sem acionar importação, sync, monitor, e-mails ou conciliação sem autorização específica.
