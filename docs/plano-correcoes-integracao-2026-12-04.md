# Norauto Gestão — plano incremental de correções

Data: 04/12/2026. Base: relatório de 03/12/2026 fornecido pelo usuário e conferência estática dirigida no código atual da pasta selecionada. Entrega de planejamento, sem implementação funcional, execução de testes, banco ou produção.

## Situação encontrada e decisão de escopo

O relatório anterior não deve ser convertido diretamente em uma lista de alterações: A2 e o núcleo de A3 já possuem implementação no código atual. Não há evidência nesta sessão de que essas mudanças estejam publicadas ou tenham passado nos testes. A1, A4, A5, A6, A7 e R1 continuam exigindo trabalho nos trechos examinados. A amostra não constitui uma nova auditoria integral.

A2 passa a ser validação de regressão: `dupQ` participa do carregamento, erro e refetch, e o hook não disponibiliza lançamentos sem decisões de duplicidade válidas. A3 também passa a validação de regressão quanto a dependências, exportação e completude: a tela combina estados financeiros e das NFs, verifica disponibilidade nos handlers e usa uma consulta paginada com desempate por ID. A paginação visual da carteira é melhoria adicional, não prova de que A3 permaneça sem correção.

R1 exige confirmação do contrato de banco antes de fechar uma migration. Nesta inspeção não foram localizadas as definições integrais de `frota_pneus` e `frota_pneu_movimentos` nas migrations/schema examinados. Regras documentadas sobre triggers, número de fogo e histórico append-only não substituem DDL, grants, índices e policies confirmados.

## Sequência proposta

Começar pela validação restrita das correções financeiras existentes, seguida do isolamento de sessão/filial. Depois, corrigir completude da manutenção e acesso direto ao chamado; completar as filas de tarefas. Alinhar QR e SQL após registrar a decisão de negócio. A preparação de R1 pode ocorrer em paralelo ao planejamento das mudanças locais, mas sua implementação SQL fica bloqueada até confirmar o esquema. Encerrar com autorização transversal e integração em ambiente descartável.

Cada entrega deve ser pequena e verificável, sem misturar refatoração estética, migração de plataforma, conciliação automática ou alterações de regras financeiras. As referências de linhas são da inspeção atual e podem mudar.

## Entrega financeira — validar A2/A3 antes de ampliar

Arquivos principais: [dados.tsx](../src/components/financeiro/dados.tsx), linhas 63–81; [receber.tsx](../src/routes/_app/financeiro/receber.tsx), linhas 40–47 e 140–161; [notas-emitidas.ts](../src/components/financeiro/notas-emitidas.ts); [confiabilidade.test.tsx](../src/components/financeiro/confiabilidade.test.tsx); [configuração isolada](../tests/vitest-financeiro.config.ts).

Executar primeiro a suíte financeira já escrita em ambiente local sem serviços externos. Há testes de hook com consultas simuladas, renderização estática do componente de estado, contratos da tela verificados por texto e paginação de NFs. Isso não equivale a teste de interação: complementar com atraso, erro após cache, retry e tentativa de exportação durante indisponibilidade, observando o comportamento do componente e não apenas strings do fonte.

Aceite: duplicidades lentas ou indisponíveis não disponibilizam totais operacionais válidos; falha das NFs não aparece como carteira vazia; retry inclui todas as dependências; erro em página posterior rejeita o conjunto, sem total parcial; exportações e prévias permanecem bloqueadas até sucesso completo. A ausência real de registros deve continuar sendo sucesso vazio.

Como melhoria separada, aplicar a paginação visual padrão à carteira e avaliar o diálogo de NFs sem valor. KPIs e relatório estruturado continuam usando a carteira completa. Exportação tabular deve respeitar as regras locais de recorte; relatório estruturado não deve ser silenciosamente convertido em exportação da página visível. Não modificar `FIN_KEYS` apenas por conveniência sem conferir seus consumidores.

## Isolamento de sessão e escopo — A1

Arquivos principais: [__root.tsx](../src/routes/__root.tsx), linhas 75–86; [router.tsx](../src/router.tsx), linhas 8–20; [use-auth.tsx](../src/hooks/use-auth.tsx), especialmente `loadRoles`; [use-filial.tsx](../src/hooks/use-filial.tsx), linhas 13–20 e 46–50. Hoje há invalidação, mas não descarte explícito do cache nesses fluxos; a carga de papéis também não vincula o resultado à identidade ainda vigente.

Centralizar a transição de contexto protegido, distinguindo mudança real de UID, saída, atualização da mesma identidade e troca de filial. Bloquear a renderização protegida durante a transição, cancelar consultas anteriores e descartar caches protegidos antes de liberar o novo contexto. Avaliar também dados retidos pelo router, loaders e estados derivados, não apenas o QueryClient. Não disparar reconsultas protegidas após saída.

Adotar um contrato único de chave/contexto para identidade e escopo nas consultas protegidas. Usar geração de contexto e verificação de identidade para rejeitar respostas antigas, inclusive em `loadRoles`; propagar cancelamento às consultas que o suportem. Cancelar sozinho não é garantia suficiente. Auditar `placeholderData` e retenção de dados entre chaves para impedir reaproveitamento entre contextos distintos.

Na troca de filial, o novo contexto só pode ser liberado após sucesso da RPC `definir_filial_ativa`. Serializar trocas ou impedir reenvio enquanto pendentes. Se a RPC falhar, preservar o contexto anterior com erro explícito, sem apresentar a filial solicitada como efetiva. Empresa NRT/LOG/Consolidado continua filtro de apresentação, nunca autorização.

Aceite: A→saída→B e X→Y sob latência não exibem dados anteriores nem permitem resposta antiga repovoar o novo contexto. Cobrir falha, retorno tardio de papéis, saída durante consulta, mesma identidade com atualização de sessão e duas trocas consecutivas. RLS permanece obrigatória; isolamento de interface não a substitui. Esforço relativo M, com inventário de consumidores antes de estimar prazo.

## Completude de manutenção — A4

Arquivos principais: [shared.tsx](../src/components/manutencao/shared.tsx), linhas 95–125 e 453–457; [manutencao.ts](../src/lib/manutencao.ts), linhas 148–165; [buscar-todas.ts](../src/lib/buscar-todas.ts).

Aplicar busca completa às O.S. que alimentam a previsão e aos veículos usados no relacionamento com filial, com ordenação funcional preservada e desempate único por ID. Não aumentar apenas `.limit` nem usar a página visual como base da previsão. Conferir os consumidores para que erro de qualquer página não vire histórico vazio e previsão válida. Preservar a matemática compartilhada, RLS e filtro de empresa.

Aceite: última preventiva fora da primeira página participa do cálculo; empates não perdem registros em um conjunto estável; falha intermediária bloqueia a previsão consolidada; veículo/filial/empresa não se misturam. Paginação por offset não fornece snapshot consistente sob escrita concorrente: se essa garantia for necessária para o cálculo, planejar resumo transacional ou estratégia de cursor adequada no servidor como evolução própria. Esforço M.

## Atendimento e tarefas — A7 e A6

A7 envolve [dados de chamados](../src/components/chamados/dados.ts) e [rota de detalhe](../src/routes/_app/chamados/$id.tsx). Consultar o chamado diretamente pelo ID sob a mesma RLS, sem depender da presença na lista global. Distinguir carregamento, erro com retry e sucesso sem registro visível; não revelar se registro inacessível existe. Completar listas, conversa e histórico com ordem estável, mantendo paginação visual separada. Incluir a chave individual no contrato de invalidação após comentário ou mudança de status, que continua exclusivamente pela RPC existente.

Aceite de A7: URL correta funciona para chamado autorizado fora da primeira página; erro não aparece como inexistência; ausência/inacessibilidade tem resposta apropriada; conversas e histórico não são silenciosamente truncados. Testar retry, invalidação e volume superior à primeira resposta. Esforço M.

A6 envolve [consulta compartilhada de tarefas](../src/lib/minhas-tarefas/consulta.ts), linhas 27–42 e 55–68, e [regras existentes](../src/lib/minhas-tarefas/regras.test.ts). Para a correção mínima, substituir os recortes das fontes por `buscarTodas` e buscar decisões humanas em lotes paginados. Preservar papéis, RLS, a janela RP de 90 dias e a regra única de pendência. Não carregar todos os dados para depois filtrar autorização no browser.

Aceite de A6: exceder cada limite anterior sem ocultar backlog; incluir RP pendente depois dos primeiros 1.000 candidatos; respeitar decisões humanas multipágina; erro tardio não retorna grupo parcial; início e Minhas tarefas continuam reutilizando a mesma consulta. Medir carga em ambiente seguro antes de aceitar a solução de busca integral. Se não for adequada ao volume, migrar o contrato para contagem exata no servidor e itens paginados, preservando a mesma regra de pendência; não assumir que contar candidatos antes das exclusões equivale a contar pendências. Esforço M.

## Paridade de km no QR — A5

Arquivos principais: [qr-frota.ts](../src/lib/qr-frota.ts), linhas 22–31; [teste atual](../src/lib/qr-frota.test.js); [rota QR](../src/routes/qr.abastecer.$placa.tsx); [0090_km_protegido.sql](../drizzle/migrations/0090_km_protegido.sql), linhas 174–222. A última definição local encontrada da RPC prevê revisão em condições que a validação browser rejeita antecipadamente; isso não confirma qual versão está implantada.

Registrar a decisão de negócio de preservar a exceção já prevista no SQL. A abordagem mínima proposta é retirar a rejeição local incondicional por km inferior e deixar a RPC avaliar o contexto completo, mantendo validações locais básicas e orientação de possível revisão, sem prometer aceitação. Não abrir leitura irrestrita de histórico ou parâmetros ao motorista para copiar toda a decisão no browser. Se contexto prévio for indispensável, desenhar consulta autorizada mínima separadamente.

Aceite: o caso coerente chega à RPC, é marcado para revisão quando aceito e não reduz hodômetro. Cobrir ausência de último válido, km abaixo dele, fronteira do limite, salto suspeito, fotos, data, duplicidade e negação por papel/filial. Alterar o teste que cristaliza a recusa incondicional junto com a regra documentada em AGENTS.md. Nenhum update direto de hodômetro. Testes SQL dependem de banco descartável autorizado. Esforço M.

## Integridade de pneus — R1

Arquivo principal: [Montagem.tsx](../src/components/pneus/Montagem.tsx), linhas 53–81 e 130–158. As chamadas de atualização e movimento são independentes, erros de movimento não são conferidos e o km usado na montagem pode divergir do evento.

Antes de desenhar a migration definitiva, obter DDL/policies/grants/triggers e índices por artefato fornecido ou inspeção somente leitura expressamente autorizada. Confirmar unicidade de posição, auditoria automática, permissões de edição e política de movimentação entre filiais. Decidir se origem e destino exigem acesso próprio e como registrar transferência. Não deduzir autorização de movimentação a partir da visibilidade do estoque.

Como contenção temporária, conferir cada erro, impedir múltiplos envios e nunca anunciar sucesso após falha do histórico. Se estado parcial já tiver sido gravado, informar a situação sem retry cego. Essa contenção não resolve atomicidade; não simular rollback com chamadas compensatórias no browser.

A solução definitiva é uma operação SQL única para montagem/rodízio: identidade obtida no servidor, autorização em todos os objetos, bloqueio de veículo/pneus em ordem consistente, releitura do estado e destino dentro da transação, verificação de seleção obsoleta e gravação do estado e eventos na mesma transação. Escolher SECURITY INVOKER ou DEFINER somente após confirmar o modelo de RLS/grants; caso DEFINER seja necessário, usar search_path controlado, privilégios mínimos e verificações explícitas. Restringir EXECUTE e impedir acesso anônimo.

Usar o mesmo km validado na montagem e no evento; preservar base de montagem e acumulado no simples rodízio, número de fogo e histórico append-only. A troca deve ser compatível com a unicidade efetiva de posição e com triggers já existentes, sem eventos duplicados. Adotar identificador idempotente por operação ou rejeição inequívoca de estado já alterado para retries; o cliente faz uma chamada e só invalida caches e anuncia sucesso após confirmação.

Aceite: falha no segundo update ou em qualquer insert reverte tudo; duas sessões disputando destino não deixam posição duplicada; repetição não duplica evento; papel/filial indevidos e tentativa de forjar autoria são recusados; montagem, movimento para vazio e troca geram os eventos esperados. Execução desses testes somente em banco descartável com dados sintéticos. Esforço G, condicionado ao contrato SQL.

## Autorização, observabilidade e fechamento

Após as correções, ampliar os estados explícitos de erro em [use-permissoes.ts](../src/hooks/use-permissoes.ts) e testar cobertura NAV × rota × guarda × ação × filial. Falha de consulta não deve virar permissão carregada com listas vazias. Manter a decisão no servidor e não tratar ausência de mapeamento visual como prova automática de vulnerabilidade. Verificar separadamente jobs com respostas 202, sucesso parcial, leases e idempotência usando serviços simulados; não acionar robôs ou destinatários reais.

Cada entrega precisa de testes de comportamento, revisão das chaves/invalidações, erro e retry, conjunto vazio real, resposta tardia e dependências completas. Suítes SQL são uma etapa própria: os testes puros de permissão não validam RLS implantada. Os testes existentes em Vitest e bun:test devem continuar com entradas separadas, sem conversão indiscriminada ou instalação de dependências implícita.

Para a suíte financeira existente, o comando proposto, não executado nesta sessão, é `node node_modules/vitest/vitest.mjs run --config tests/vitest-financeiro.config.ts --exclude '**/.claude/**' --maxWorkers=1 --no-file-parallelism --reporter=verbose`. Confirmar antes os includes e a ausência de rede/imports de serviço. Novas suítes precisam de configuração igualmente restrita ao projeto principal. Não usar descoberta global de testes, build pesado ou cache de clone como evidência.

A liberação requer evidência por entrega e inventário próprio da versão a publicar e das migrations aplicáveis. Nenhum commit, push, deploy, restauração de banco ou retomada da migração de plataforma faz parte deste plano. Não há estimativa de dias: P/M/G indicam apenas esforço relativo, dependente dos testes e do esquema que ainda precisa ser confirmado.

## Verificação desta entrega e fontes

Foram lidas instruções locais e trechos de código para conferir o plano. Não foram executados os testes propostos, aplicativo, build, lint, RPCs, robôs ou integrações. Os 12 testes e o experimento React Query citados no relatório recebido são evidência relatada pelo usuário, não resultados repetidos nesta sessão. O único novo arquivo produzido é este plano; as referências locais acima identificam as fontes usadas. A verificação documental confere os links locais e a cobertura dos achados, sem certificar produção.
