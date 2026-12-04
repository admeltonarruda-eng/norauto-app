# Diagnóstico dos robôs e plano de confiabilidade — 03/12/2026

## Atualização — primeiro incremento local aprovado

Após aprovação das correções locais, foi implementado um primeiro recorte em Monday, resultado do cupom IA, manutenção e persistência SharePoint. Monday mantém lease durante anexos e não chama a etapa quando ignorado/erro; importação manual de anexos usa o mesmo lease. HTTP/GraphQL inválidos e itens ausentes não viram zero falhas; lote incompleto sinaliza parcial. Cupons verificam falhas DB e finalização, sem ok após fatal; histórico de leituras é paginado. Manutenção agrega falhas retornadas pelos três serviços. Persistência final SharePoint exige linha afetada; mensagem da planilha distingue parcial e não avisa sucesso para ignorado. Retentativa não libera lease pela idade de uma execução antiga.

Testes:23Vitest focados +45Node +120Vitest clientes passaram (**188**). Sintaxe8arquivos passou; tsc isolado da regra Monday passou. Checagem semântica dos8arquivos por programa focado NÃO passou:7diagnósticos referentes a contexto Node, route registration não incluído e tipos do gateway IA não gerados. Nova tentativa semântica incluindo contexto Node/routeTree excedeu120s e foi interrompida sem conclusão. Revisão independente não trouxe novos achados verificáveis neste recorte; não substitui baseline nem teste real. Não houve instalação/geração de gateway, build integral ou preview (nenhuma UI alterada). Nenhum fornecedor/banco/e-mail/job real, migration, deploy, commit ou push.

**Não concluído:** deadline global da rodada inteira, fila durável/retry dos cupons, cursor/completude BF, lease versus backoff PF, fencing de forçar/finalização, watchdog exclusivo, catálogo dos3jobs e correções aniversário/RP/referências. Os achados históricos abaixo devem ser lidos junto desta atualização; não declarar todos resolvidos.

## Escopo e limites

Auditoria somente de leitura do código local, com testes isolados/mocks. Esta pasta não contém `.git` e compartilha alterações de outras tarefas. Não houve consulta a credenciais, banco, fornecedores ou agendador real; não houve disparo de jobs, importação, e-mail, alteração de infraestrutura, migration, deploy, commit ou push. Nenhuma correção funcional foi aplicada nesta análise. O screenshot foi fornecido pelo usuário; suas datas/erros não são medições independentes de produção. Alterações anteriores em BF/PF continuam locais, sem publicação comprovada.

## Como interpretar a imagem

`avaliarRobo` usa o último sucesso e o dobro do intervalo do catálogo, não a existência da agenda: `src/lib/saude-robos.ts:37–48`. Assim, “atrasado” pode significar agendador sem chamada, erro de autenticação cron, timeout, credencial de fornecedor recusada, execução interrompida ou falta de persistência. A imagem não distingue essas causas. Não é correto atribuir todos os atrasos a um único problema nem prometer operação contínua sem confirmar infraestrutura.

## Inventário do catálogo local

Os intervalos abaixo são expectativas do código, NÃO prova de agendas ativas. Fonte: `src/lib/saude-robos.ts:4–19`. Há 14 robôs monitorados e 17 rotas de jobs encontradas.

| Robô/lock | Intervalo esperado | Imagem fornecida e diagnóstico possível |
|---|---:|---|
| abastecimento_planilha_sharepoint | 60 min | Última 29/11 12h; erro acesso. Mensagem corresponde a HTTP401/403 no gateway SharePoint (`sharepoint-grafo.server.ts:26–31`), mas não distingue conexão expirada de permissão ausente. Reautorização/escopo do arquivo precisa ser conferido pelo responsável; repetir não resolve recusa. |
| abastecimento_manutencao | 60 min | Última 02/12 18:40, sem erro visível. Não prova falha da regra de placas/preços; verificar chamadas/registro. Serviço tem lease10min e quatro subetapas independentes (`abastecimento-sharepoint.server.ts:306–333`). |
| fluxo_caixa_sharepoint | 60 min | Última 30/11 08:20, sem erro visível. Leitura de empresas paralela e lease10min; rota responde202 em segundo plano. Orçamento SharePoint pode exceder janela de execução. |
| medicoes-automaticas | 1440 min | Imagem OK03/12 05:23; isso não comprova cada envio, liberação ou continuidade. Preservar regras de BM e auditoria. |
| consistencia-diaria | 1440 min | Última01/12 06:30; falta de chamadas/falhas reais não consultadas. RPC não deve alterar dados de origem. |
| monday-sync | 1440 min | Última25/11 14:36, nota duplicidade. Duplicata é ignorada deliberadamente; aviso vira parcial (`monday-sync.server.ts:130–147,180–181`), não prova indisponibilidade do Monday. Há defeitos na etapa de cupons, abaixo. |
| avisos-manutencao | 1440 min | Imagem OK03/12 08:17; confirmar agenda/histórico real, sem reenvio para testar. |
| lembretes-satisfacao | 1440 min | Imagem OK03/12 09:41; mesma restrição. |
| robo-avaliador | 1440 min | Fora do recorte; examinar agenda, orçamento de regras e cursor. |
| cupom-ia | 15 min | Última23/11 00:31; conferir cron, créditos/configuração e fila. A imagem não prova falta de créditos. |
| vigia-robos | 60 min | Fora do recorte. O vigia fecha execuções SharePoint antigas, alerta e tenta novamente alguns robôs. Não é monitor externo da própria plataforma. |
| powerfleet-monitor | 30 min | Última03/12 09:07, login não respondeu. Timeout não prova credencial inválida. Diagnóstico local foi reforçado em tarefa anterior, ainda sem publicação comprovada. |
| bluefleet-sync | 1440 min | Última01/12 00:02, HTTP403 em recursos, sem sucesso. Conferir ambiente/escopo de acesso com fornecedor;403 não permite concluir senha errada. Completude local também é frágil, abaixo. |
| regua-documentos | 1440 min | Fora do recorte; conferir agenda, envio e filas reais. |

`powerfleet-importacao` NÃO está no catálogo periódico. É usado por consultas e importação manual, com lease1/2min (`src/lib/telemetria-importacao.functions.ts:15,33`). Consultar catálogo pode criar apenas a linha de lock sem datas finais, explicando uma linha sem histórico; não cadastrar um cron de importação para “corrigir” isso. A tela local distingue locks extras como “Não monitorada” (`src/routes/_app/manutencao/robos.tsx:108–113,232–236`).

## Defeitos e riscos verificados

### P0 — Monday permite efeitos mesmo sem adquirir lease

`conferirEtapaCupons` chama `importar()` antes de verificar status `ignorado` (`src/lib/monday-cupons-resultado.ts:10–17`). A rota encadeia essa etapa ao resultado de `sincronizarMonday` (`src/routes/api/public/jobs/monday-sync.ts:21–32`). Quando o lock está ocupado, o sync retorna ignorado, mas o importador ainda lê fornecedor e escreve storage/vínculos (`src/lib/monday-anexos.server.ts:25–40`). Reproduzido em memória: status ignorado ainda invoca o callback1vez. Além disso, a sincronização principal libera o lease em `monday-sync.server.ts:181` ANTES da etapa de anexos. Deve haver um único dono e uma única finalização para a rodada inteira.

### P0 — Anexos Monday podem retornar zero falhas com HTTP403/erro GraphQL

`src/lib/monday-anexos.server.ts:25–28` não verifica `r.ok`, erros GraphQL nem formato/itens faltantes. Se a resposta contém `errors` sem `data`, itera lista vazia e devolve `falhas=0`. Reproduzido chamando o importador real com DB e fetch sintéticos: item pendente + HTTP403 => verificados0/falhas0. Não houve rede ou gravação real. As chamadas também não têm deadline; até300pendentes podem consumir a janela inteira. Precisa validação HTTP/envelope, orçamento e cursor que não deixe itens antigos famintos.

### P0 — Blue Fleet reinicia paginação e pode anunciar completude falsa

`src/lib/bluefleet-sync.server.ts:10,34–43`: máximo20páginas×100 por recurso; não persiste cursor e reinicia cada fonte em Offset0 na rodada seguinte. Ao atingir2000itens com páginas cheias, pode finalizar ok sem verificar esgotamento. Ao estourar25s, diz “restante na próxima rodada”, mas a próxima repete desde o começo, podendo nunca chegar às últimas fontes. O prazo é checado somente antes de cada chamada; OAuth/GET/retry401 podem ultrapassá-lo. `bluefleet-api.server.ts:24–26,40–45` tem timeouts por chamada, não um sinal global do sync. Precisa cursor por fonte, janela estável, completude explícita e último sucesso integral separado de progresso. Não alterar dados/escopos do fornecedor para mascarar403.

### P1 — Backoff PF é confundido com execução

`powerfleet-monitor.ts:11–12` pede65min após429; `powerfleet-monitor.server.ts:61–66` grava isso em `locked_until` após finalizar diagnóstico. `saude-robos.ts:39` retorna “rodando” para qualquer lease futuro antes de avaliar o erro. Reproduzido com dados sintéticos: última rodada erro429 aparece rodando durante65min. Separar `next_attempt_at`/backoff de lease e apresentar “aguardando nova tentativa” sem ocultar erro.

### P1 — Auditoria SharePoint pode falhar e lock anunciar sucesso

`abastecimento-sharepoint.server.ts:285–296` e `fluxo-caixa-sharepoint.server.ts:70–73` apenas registram no console falhas na gravação do snapshot/resultado por execução e continuam para sucesso do lock. Finalização de execução deve verificar erro e linha afetada, sem declarar registro completo quando falhou. Não trocar automaticamente versões/snapshots de uma rodada incompleta.

### P1 — Orçamento de chamadas excede execução em background

`sharepoint-grafo.server.ts:5,17,37–44`: até25s por tentativa +1,5s de espera +25s novamente, além das leituras de versão e gravações. Fluxo caixa e Monday respondem202 via `emSegundoPlano` (`fluxo-caixa-planilha.ts:13–19`; `monday-sync.ts:33`). Isso não prova que cada atraso observado foi um corte, mas o limite local de~30s é incompatível com esse pior caso. Abastecimento-planilha local já espera em-request (`abastecimento-planilha.ts:37–62`); não assumir que a versão publicada é igual ou que requests não tenham limite próprio.

### P1 — E-mail de abastecimento anuncia sucesso para parcial/ignorado

`src/routes/api/public/jobs/abastecimento-planilha.ts:61–62` trata tudo que não for `erro` como sucesso, inclusive parcial e lease ocupado. Não é conclusão comprovada. Modo retentativa também ignora erros de várias consultas/escritas (`:18–27`), podendo não alertar nem marcar execução presa. Usar resultado único com estados explícitos e checagem de persistência.

### P1 — Vigia não tem reserva própria e não substitui monitor externo

`src/routes/api/public/jobs/vigia-robos.ts:19–40,74–109` lê/muda estado e faz efeitos sem adquirir lease exclusivo do próprio vigia. Duas chamadas simultâneas podem perder metadados de retry e ultrapassar a deduplicação de chamados por consulta+insert (`:89–94`). E-mails têm chave diária; isso não torna as demais ações atômicas. Consultas de leituras de cupons carregam todo histórico (`:47–55`) e notificações/tentativas percorrem loops, ampliando duração. Adicionar reserva/fencing e idempotência DB por incidente, sem liberar lease de outro job. O watchdog para após janela estável180min e não inicia nunca-executados deliberadamente (`saude-robos.ts:103–154`); reativação requer decisão humana.

### Semântica existente que deve ser preservada até decisão explícita

`finalizarRobo` atualiza `last_ok_at` também em parcial (`src/lib/robo-execucao.server.ts:12`). A UI não chama parcial de ok, mas o campo “último sucesso” não significa sucesso integral. Não modificar de surpresa essa regra compartilhada: propor campos distintos de último progresso e último sucesso integral, compatibilidade e migration revisada. Falhas de finalização genérica já verificam erro e linha afetada (`:14–15`); preservar.

## Complemento do rastreio de todos os jobs

### Cupom IA — prioridade P0 de resultado/fila

Verificação direta de `src/lib/cupom-robo.server.ts`: erros de aquisição do lock são tratados como ocupado (:24–25); leitura de feitos sem paginação/checagem (:28–32) pode reprocessar itens e exclui falhas transitórias das próximas tentativas. Candidatos só dos5000mais recentes podem deixar itens antigos sem atendimento. Escritas de leitura/RPC/alertas ignoram erros (:41,84,88–99), exceções dos workers só aparecem no console (:108). No `finally`, gravação da rodada é ignorada e `finalizarRobo` abafado; tudo que não for pausado termina status ok (:120–122), inclusive erro fatal na seleção de candidatos. O orçamento10s só impede iniciar novos itens, não cancela chamadas em voo (:54–63,106). Precisa propagação de fatal/parcial e fila retomável com tentativas/backoff por item; não retirar regras auditadas de ajuste/duplicidade.

### Manutenção do abastecimento — prioridade P1 de propagação

Os serviços de preços, produto e duplicidade podem retornar arrays de falhas; o pai extrai apenas os contadores e só marca parcial se houve exceção (`abastecimento-sharepoint.server.ts:320–331`; retornos em `abastecimento-precos.server.ts:38–47`, `produto-sugerido.server.ts:52–59`, `duplicidade-abastecimento.server.ts:37–44`). Consolidar falhas retornadas, sem alterar regras de correção existentes. Não é possível afirmar que este foi o motivo do atraso da imagem.

### Forçar e jobs sem exclusão — prioridade P0/P1 de concorrência

`src/lib/forcar-robo.functions.ts:30–37` libera qualquer lease pelo nome, inclusive uma execução ainda viva, e inicia outra sem cancelamento. `finalizarRobo` finaliza somente por nome (:10–14), permitindo execução antiga sobrescrever/liberar a nova. A regra documentada atual permite destravar; a correção exige alterar esse contrato de forma planejada, com token/fencing e distinção entre ocupado vivo e lease abandonado, não simplesmente remover funcionalidade. Avisos/satisfação/documentos/avaliador/consistência apenas criam linha, sem adquirir lease (`src/routes/api/public/jobs/avisos-manutencao.ts:23`, `lembretes-satisfacao.ts:21`, `regua-documentos.ts:18`, `robo-avaliador.ts:20`, `consistencia-diaria.ts:13`). Chaves de e-mail não excluem concorrência dos históricos e chamados.

### Três rotas fora do catálogo e problemas específicos

- **aniversariantes**: rotina declarada horária (`src/components/rh-academy/AGENTS.md:5`), mas não está nos14monitorados. `src/lib/aniversariantes/lembretes.server.ts:57–61` insere reserva e trata qualquer erro como duplicata; se entrega falha, reserva permanece e próximas rodadas pulam, perdendo retry. Updates de enviado/falha não verificam erro (:36–40); supressão não diferencia entrega (:23). Reaproveitar identidade existente com estados pendente/enviado/falha e retentativa segura, não gerar segunda rotina de aniversário.
- **rp-autorizador**: rotina horária declarada em `src/components/revisao-preco/AGENTS.md:9`. Falhas de avaliação são contadas em `src/lib/revisao-preco/fila-dados.server.ts:73–78`, mas handler pode responder ok:true (`src/routes/api/public/jobs/rp-autorizador.ts:14–16`). Não há resultado individual no catálogo; orçamento da fila não cobre calibração inteira. Tratar resultado parcial e registro, sem ativar proposta/alterar preços como teste.
- **recalcular-referencias**: rotina diária declarada em AGENTS do módulo e comentário da rota. `src/lib/revisao-preco/referencia-dados.server.ts:85–89` apaga referência do dia e insere lotes sem transação/lease; falha deixa estado vazio/parcial. Consulta é limitada50000 (:13–21), sem completude explícita. Precisa substituição atômica e paginação; aplicação de RPC/migration não autorizada nesta análise.

### Outros riscos específicos a incluir na segunda etapa

Auditoria estática dos handlers/serviços identificou: medições com SELECTs não paginados para histórico/liberação/dispatch (`src/lib/auto-measurement.server.ts:111–115,147–165`), aviso/satisfação/régua com limites altos sem paginação; avaliador inicia lotes8RPCs aos quais o relógio não impõe cancelamento (`src/routes/api/public/jobs/robo-avaliador.ts:29–30`, timeout SQL30s em `drizzle/migrations/0112_robo_avaliador_fase2_integridade.sql:72–73`). Não houve evidência de truncamento/estouro real em produção. Medições preservam autorização/liberação e mesma chave manual/robô; não alterar isso para ganhar velocidade. Revisar também coerência de dispatch falhou com resultado global ok em `auto-measurement.server.ts:298–317`.

### Infraestrutura declarada, não verificada em produção

O inventário encontrou17rotas e14itens com mapa nominal completo; não encontrou manifesto de managed schedules com cron/timezone/enable nas configurações de implantação examinadas. `wrangler.jsonc:1–7` não declara triggers cron. Isso NÃO prova ausência de agenda externa gerenciada. Modo retentativa da planilha existe, mas sua cadência real não foi comprovada. A assinatura de `try_automation_lock` existe; corpo CREATE FUNCTION e criação original de `automation_locks` não foram encontrados no snapshot; migration0076só adiciona campos e0006restringe EXECUTE. Portanto atomicidade/RLS reais precisam de leitura autorizada do banco, sem presumir SQL inexistente.

A autenticação cron local exige segredo atual, aceita anterior e compara hashes com timingSafeEqual (`src/integrations/supabase/cron-auth.ts:5–34`); nenhum valor foi consultado. `src/server.ts:70–75` preserva contexto para `waitUntil` de `segundo-plano.server.ts:3–15`. Não há prova de que a implantação atual execute exatamente essas versões.

## Verificações executadas nesta análise

- `node --experimental-strip-types --test tests/robos-regressoes.node.test.mjs tests/robos-notificacoes-isolados.test.mjs`: **38/38 passaram**.
- `node node_modules/vitest/vitest.mjs run --config tests/vitest-frota-clientes.config.ts`: **120/120 passaram,10arquivos**; configuração sem dotenv/plugins da aplicação e excluindo `.claude`.
- **3 reproduções sintéticas adicionais**, todas confirmadas: backoff PF apresentado como rodando; callback Monday executado sem lease; HTTP403/GraphQL de anexos Monday omitido de falhas.
- Total158testes existentes; as3reproduções são verificações adicionais ad-hoc, não novos testes permanentes.
- Sem build/typecheck integral, preview (nenhuma UI alterada), banco/RLS real, fornecedores reais ou conferência de agendas publicadas. Testes passando não demonstram saúde de produção.

## Plano proposto — aprovação antes de implementar

1. **Verdade operacional e efeitos protegidos (P0):** corrigir Monday para envolver toda rodada no mesmo lease, não executar cupons quando ignorado, validar HTTP/GraphQL e persistência; incluir regressões. Corrigir classificação de retorno/e-mail da planilha. Preservar regras de negócio, importações e deduplicação existentes.
2. **Progresso durável e limite de execução (P0/P1):** cursor BF por fonte/página, status de completude e frescor; deadline global propagado e checkpoint antes do limite. Definir o mesmo contrato para filas pesadas existentes (Monday/anexos, cupom, avaliador) sem criar uma segunda cópia dos jobs. Não ampliar teto de itens silenciosamente. Qualquer nova persistência/migration é preparada localmente e aplicada só com aprovação própria.
3. **Coordenação e observabilidade (P1):** separar lease/backoff, token de execução/fencing nas finalizações e retry, reserva exclusiva do vigia, identidade DB para chamado por incidente; não destravar trabalho vivo. Resultado final, erro e etapa sempre verificados; falha do registro não vira sucesso. Preservar regras de autorização e idempotência dos e-mails.
4. **Catálogo e agendador (P1):** reconciliar expectativas do catálogo com configurações declaradas e rotas fora do catálogo; distinguir trabalhos manuais/legados/inativos. Preparar matriz única nome/rota/cadência/timezone/payload/timeout. Só depois de obter acesso de leitura autorizado comparar com agendas realmente instaladas. Não criar agendas locais do aplicativo desktop como substituto do agendador de produção.
5. **Aceite controlado (P1):** rodar mocks de auth negada,401/403/429/5xx/HTML200, timeout, retomada, concorrência, DB-write-failure e envio suprimido; build isolado sem acessar credenciais quando viável. Após autorização separada: publicar, conferir versão, aplicar migrations necessárias, validar agenda e executar uma rodada controlada por integração com efeitos explicitamente aprovados; nunca “Forçar agora” em massa.

### Critérios mensuráveis propostos

- Nenhum job pode ser marcado integralmente ok com páginas/itens/etapas não concluídos ou gravações recusadas.
- Duas chamadas concorrentes: só uma dona da execução; finalização antiga não sobrescreve a nova; espera429 não é “rodando”.
- Testes de falha/retomada não duplicam lançamentos, chamados ou e-mails com a mesma identidade.
- Cada job mantém início, progresso, fim, resultado, erro sanitizado, próxima tentativa e versão da implantação; estágio interrompido é visível.
- Observação em produção por pelo menos7dias e2ciclos completos de cada rotina diária, com métricas de chamadas recebidas/conclusões/atrasos e alertas de falta de heartbeat. O objetivo inicial é detectar perda de2intervalos, conforme regra atual; um SLO de disponibilidade exige medir a plataforma primeiro.
- Monitor externo ao runtime deve alertar se o próprio vigia não roda. É uma lacuna concreta de infraestrutura a ser avaliada, não autorização para criar serviço/conta/agendamento agora.

## Autorizações ainda necessárias

Aprovar o recorte de alterações locais antes da implementação. Consulta autenticada a produção/agendador depende de ferramenta existente autorizada; acesso ou reautorização de fornecedores, secrets, execução com efeitos, banco/migration, deploy e commit/push são decisões separadas. Não enviar credenciais pelo chat. A migração de plataforma foi expressamente excluída e não faz parte deste plano.
