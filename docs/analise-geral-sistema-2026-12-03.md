# Norauto Gestão — análise geral e integração entre módulos

> **Registro histórico — 03/12/2026.** Esta análise preserva os achados, resultados e referências do contexto examinado, incluindo Lovable; não descreve a implantação atual. Para o deploy atual na Hostinger, consulte [DEPLOY-HOSTINGER.md](DEPLOY-HOSTINGER.md). Este registro não comprova o estado atual de produção.

**Data:** 03/12/2026. **Objeto:** código local desta pasta. **Método:** análise estática amostral orientada a fluxos, com testes locais restritos descritos na seção 7. **Não é certificação de segurança, de contabilidade ou de produção.**

## 1. Resumo executivo

O sistema tem uma base de integração consistente: contrato, veículo, colaborador e filial conectam os módulos; regras determinísticas são separadas de componentes; operações críticas usam RPCs; tarefas agregam filas existentes; classificações e decisões humanas são preservadas separadamente das fontes importadas. Os maiores ganhos imediatos não exigem reescrever módulos: estão em tornar explícitas as dependências das consultas, eliminar leituras truncadas e tornar operações compostas atômicas.

Foram identificados **sete defeitos demonstráveis por leitura do código**, alguns dependentes de falha de rede ou volume, e uma **operação de pneus com risco de persistência parcial**. Não foram reproduzidos incidentes com dados reais. A prioridade sugerida é:

1. Isolar o cache por identidade e escopo, evitando exibição de dados de uma sessão anterior durante reconsulta.
2. Impedir que falhas em exclusões financeiras ou notas fiscais apareçam como totais válidos.
3. Paginar históricos usados pela programação preventiva e filas que apresentam contagens totais.
4. Resolver a divergência QR/SQL de km em revisão e transacionar montagem/rodízio de pneus.
5. Consolidar testes de integração de permissões, escopo, consultas compostas e falhas parciais.

**Resultado realmente testado:** 12 testes existentes de permissões/empresa passaram; um experimento em memória confirmou retenção dos dados anteriores pelo React Query enquanto uma invalidação refaz a consulta. Isso não valida RLS, RPCs implantadas ou comportamento ponta a ponta.

### Estado local não equivale a produção

Segundo o contexto fornecido pela sessão de origem, a publicação anterior usou o commit `0f686c11b2e794846eb22b78505827cd9de03f4a`, com alterações de `vite.config.ts`; há mudanças locais posteriores ainda não publicadas. Essa informação é **fornecida, não confirmada nesta análise**. A pasta analisada não tem `.git`; o clone isolado não foi objeto da revisão. Não se pode concluir que qualquer achado esteja em produção ou que uma correção local já esteja publicada.

A migração de Lovable Cloud para Supabase dedicado **não foi retomada**. Não houve conexão ou restauração de banco, envio de e-mails, execução de robôs, instalação de dependências, commit, push ou deploy.

## 2. Escopo, evidências e limites

- Foram lidas as regras gerais e as instruções específicas das áreas examinadas, incluindo biblioteca, rotas, contratos, medições, financeiro, frota/manutenção, RH/escalas, chamados e robôs, por esta revisão ou pelas revisões auxiliares.
- O mapa funcional parte de `NAV`, não de relatórios antigos: [navegacao.ts:20–163](../src/components/navegacao.ts:20). As rotas internas estão em `src/routes/_app`; há também rotas autenticadas de motorista, assinaturas por token, área de cliente e endpoints públicos protegidos por credenciais próprias.
- Migrações SQL estão em **`drizzle/migrations`**. `supabase/migrations` não é a fonte SQL desta cópia. Foram lidas migrações relevantes e pesquisadas redefinições posteriores para os achados; o esquema histórico integral e a lista de migrações efetivamente aplicadas não foram recuperados.
- Não foram consultados segredos, arquivos de backup/extrações ou relatórios históricos como prova de problemas atuais.
- Sem navegador autenticado, sem execução do aplicativo, sem acesso ao banco ou a fornecedores. Não houve build pesado nem análise exaustiva de todas as rotas.
- “Defeito comprovado” significa contradição ou tratamento incorreto verificável no código local sob o cenário descrito; não significa incidente operacional observado. “Risco” depende de proteções ou condições ainda não demonstradas. “Sugestão” é melhoria arquitetural, não acusação de erro.

## 3. Mapa de módulos e interações

| Núcleo / rotas representativas | Entradas e saídas compartilhadas | Controle importante / observação |
|---|---|---|
| Visão geral: `/dashboard`, `/executivo`, `/receita`, `/por-filial`, `/relatorios` | Contratos, medições, custos, recebíveis e metas | Totais precisam das mesmas definições financeiras e de coleções completas; painel não é uma nova fonte de verdade. |
| Contratos: `/contratos`, `/contratos/painel`, `/contratos/faturamento-mensal`, QQP e repactuação | Cliente, filial principal/compartilhadas, frentes, aditivos, QQP e vigência alimentam medição, faturamento, escalas e O.S. | `contract-revenue`, `contract-balance` e `faturamento-mensal` separam contratado, aprovado, faturado e estimado. |
| Medições/BM: `/medicoes`, `/medicoes/processo`, importações, BMM, nada consta | QQP/contrato → rascunho → validações → aprovação → BM/dossiê → liberação de envio | Regras em `measurement-finance`, `measurement-flow`, `auto-measurement`; a liberação de envio é distinta da aprovação financeira. Não basta um botão oculto para proteger uma transição. |
| Faturamento: `/faturamento` | `billing_fronts` definem calendário; `billing_cycles` representam competência da NF, emissão, vencimento e pagamento | Status derivado em `billing-status`; contas a receber cruza NF com entradas do caixa, sem ser conciliação contábil automática. |
| Financeiro/financiamento/controladoria | Espelho de planilhas, classificações, decisões de duplicidade, saldos, financiamento e vínculos de frota | `useFinanceiro` centraliza consumo do caixa. Financiamento, BP e controladoria não devem transformar previsão em receita realizada. |
| Frota/manutenção: `/gestao-frota`, `/manutencao`, `/oficina`, `/frota` | Veículo + manual + ajustes + histórico de O.S. → previsão; O.S. concluída → próxima preventiva; contrato → responsabilidade/custo | Histórico, TAG e evidências precisam sobreviver a mudanças cadastrais. `invalidarVeiculos` é ponto compartilhado de cache, não substitui invalidações de dependentes. |
| Pneus: `/pneus` | Veículo/filial/km → posição, rodagem, inspeção, CPK e movimentos | Log por número de fogo é evidência operacional; montagem/rodízio precisam preservar estado e evento em uma única transação. |
| Abastecimento: `/abastecimento`, `/revisao-preco/*`, `/qr/abastecer/$placa` | QR, planilha, notas e Monday → abastecimento → revisão de km/preço → consumo/custos/medição de posto | Duplicidade e km devem ser coerentes em todas as origens; formato ambíguo não pode entrar como consumo válido. |
| Operações: telemetria, frota disponível | Frota/contratos/ocorrências → disponibilidade e tratativas | Avisos e consistência devem gerar revisão, não alterar automaticamente a fonte. |
| Pessoas: `/folha`, ponto, `/escalas`, `/epi`, `/rh-academy`, `/sgg` | Cadastro RH e contratos → alocação/escala, folha, documentos, EPI, treinamentos e tarefas | Nome para exibição não muda identificadores; modelos de escala copiam configuração, não pessoas/datas nem escalas já revisadas. |
| Atendimento: `/chamados`, `/melhorias` | Solicitante, atendente, SLA, mensagens e decisões → filas e tarefas | Mudanças de status/execução precisam da autorização de servidor, independentemente do menu. |
| Tarefas: `/minhas-tarefas` e início | Filas existentes de medição, ponto, chamados, EPI, abastecimento e telemetria | Reutiliza `minhasTarefasQuery`; lê pendências, não as executa. Contagens limitadas podem esconder backlog (A6). |
| Robôs: `/manutencao/robos`, `/automacoes` | Jobs, leases em `automation_locks`, sincronizações e registros de execução | `202` significa início, não conclusão; execução parcial não deve aparecer como sucesso integral. |
| Integrações: Blue Fleet, Power Fleet, Graph/SharePoint, Monday, Nora | Funções de servidor guardam credenciais; browser recebe dados autorizados | Espelhos/importações não são publicação de alterações ao fornecedor. Nora propõe ações e confirmação passa pela RPC, não pelo texto do chat. |

### Dois percursos críticos

**Contrato → receita → caixa:** cadastro/filial → QQP/aditivo → medição e aprovação → liberação BM → ciclo/NF → vencimento → registro de pagamento/entrada no caixa → DFC/alertas. Uma medição aprovada não é, por si, NF emitida nem dinheiro recebido. Em [receber.tsx:48–60](../src/routes/_app/financeiro/receber.tsx:48), o cruzamento usa número de NF citado na descrição e empresa; a própria tela explica que uma entrada correspondente já caracteriza recebimento ([linhas 161–163](../src/routes/_app/financeiro/receber.tsx:161)). Pagamento parcial, números repetidos e conciliação de múltiplas entradas precisam de validação de negócio antes de transformar essa aproximação em baixa automática.

**Veículo → uso → manutenção → custo:** filial/contrato/km → abastecimento/telemetria/QR → revisão de inconsistências → histórico de O.S./plano → próxima preventiva → peças/pneus/notas → custo e disponibilidade. Leituras incompletas e cache antigo afetam vários painéis ao mesmo tempo, mesmo que cada cálculo puro esteja correto.

## 4. Achados verificáveis e prioridades

Esforço relativo: **P** = mudança localizada com regressão; **M** = ajuste de fluxo e testes; **G** = envolve transação SQL/contrato de dados. Não são estimativas de prazo.

### A1 — Cache não é descartado na troca de identidade

**Prioridade alta · confidencialidade de interface · defeito local · esforço M.**

**Evidência:** [__root.tsx:75–83](../src/routes/__root.tsx:75) invalida o router em saída/entrada e apenas invalida queries ativas na entrada; não limpa o cache. [router.tsx:14–15](../src/router.tsx:14) mantém dados por 30 minutos. Há chaves sem usuário, por exemplo [financeiro/dados.tsx:40–42](../src/components/financeiro/dados.tsx:40) e [use-filial.tsx:13–20](../src/hooks/use-filial.tsx:13). Busca direcionada nos fontes não encontrou limpeza alternativa do QueryClient em saída.

**Cenário:** a pessoa A consulta dados, sai, e B entra na mesma aplicação/aba. Enquanto as consultas refazem a leitura com a sessão B, React Query conserva os dados anteriores como `success` + `fetching`; componentes que usam `data` podem exibir informação de A. Isso não permite novas leituras não autorizadas do banco, mas compromete a separação visual de sessão. O mesmo padrão exige atenção na troca de filial, que apenas invalida todas as queries ([use-filial.tsx:46–50](../src/hooks/use-filial.tsx:46)).

**Verificação:** experimento local em memória com a biblioteca instalada mostrou exatamente `status: success`, `fetchStatus: fetching` e o dado anterior até a resolução da reconsulta. Não foi reproduzido login real A→B.

**Melhoria:** cancelar consultas pendentes, descartar caches protegidos na mudança de identidade e usar chaves com identidade/escopo para dados sensíveis. Resetar também cadastros globais derivados e impedir que resposta iniciada sob A seja publicada sob B. Testar saída, reentrada e filial ativa com latência e erros. Invalidação sozinha não é isolamento.

### A2 — Falha na lista de duplicidades reinclui valores nos totais financeiros

**Prioridade alta · decisão financeira incorreta · defeito local · esforço P.**

**Evidência:** [financeiro/dados.tsx:63–79](../src/components/financeiro/dados.tsx:63) cria `dupQ`, aplica `dupQ.data ?? new Set()` ao filtro de lançamentos, mas exclui `dupQ` do conjunto que determina carregamento, erro e refetch. A tabela de decisões não é um filtro automático do espelho: [0199_fin_lancamento_duplicidades.sql:1–22](../drizzle/migrations/0199_fin_lancamento_duplicidades.sql:1).

**Cenário:** há lançamentos excluídos por decisão humana; a consulta dessas decisões falha, enquanto o caixa carrega. O painel considera conjunto vazio de exclusões e mostra totais que reincorporam duplicados, sem mensagem de erro. Há também janela de valor incorreto durante carregamento lento.

**Melhoria:** tornar a decisão de duplicidade dependência obrigatória de cálculo/estado/refetch; não exportar nem apresentar consolidação válida sem todas as dependências. Regressão com erro e atraso em `dupQ`, além do caso feliz de filtro puro.

### A3 — Contas a receber confunde falha de billing com ausência de NFs

**Prioridade alta · cobrança/caixa · defeito local · esforço P.**

**Evidência:** [receber.tsx:39–54](../src/routes/_app/financeiro/receber.tsx:39) carrega `nfs` separadamente e usa `nfs.data ?? []`; [receber.tsx:157–167](../src/routes/_app/financeiro/receber.tsx:157) passa ao componente de estado apenas erro/carregamento do caixa, mantendo exportações disponíveis.

**Cenário:** caixa disponível, mas `billing_cycles` falha. A tela calcula zero NFs/aberto/vencido como se fosse uma carteira vazia, em vez de indisponibilidade. Isso pode orientar cobrança e exportação incorretas.

**Melhoria:** agregar todos os estados de dependência; permitir agenda do caixa independentemente, se desejado, mas bloquear o bloco de comparação/exportação até NFs estarem válidas. A própria consulta de NFs não pagina: corrigir também a completude, sem pressupor o limite concreto do servidor.

### A4 — Programação preventiva depende de histórico global sem paginação

**Prioridade alta · operação/manutenção · defeito condicionado a volume · esforço M.**

**Evidência:** [manutencao/shared.tsx:100–124](../src/components/manutencao/shared.tsx:100) consulta veículos e O.S. em uma chamada por coleção; O.S. vêm em ordem global de número decrescente. [manutencao/index.tsx:39–47](../src/routes/_app/manutencao/index.tsx:39) usa esse histórico na previsão; [lib/manutencao.ts:148–165](../src/lib/manutencao.ts:148) depende dele para determinar a última execução.

**Cenário:** o histórico ultrapassa o limite de resposta configurado na API. A última execução de veículo menos movimentado fica fora da primeira página global, e a previsão calcula como se não a conhecesse. **O limite efetivo e o volume atual não foram consultados.**

**Melhoria:** `buscarTodas` com ordem estável ou consulta de resumo por veículo/plano calculada no servidor; paginar a UI separadamente do conjunto usado no cálculo. Regressão com várias páginas e preventiva importante fora da primeira. Não basta aumentar `.limit`.

### A5 — QR rejeita km que a SQL aceita como caso de revisão

**Prioridade média · bloqueio de lançamento operacional · divergência local comprovada · esforço M.**

**Evidência:** [qr-frota.ts:22–31](../src/lib/qr-frota.ts:22) recusa qualquer km inferior ao cadastro. A rota usa a lista de erros antes de enviar ([qr.abastecer.$placa.tsx:101–109](../src/routes/qr.abastecer.$placa.tsx:101)). Já [0090_km_protegido.sql:202–208](../drizzle/migrations/0090_km_protegido.sql:202) permite km inferior ao cadastro quando coerente com o último abastecimento válido e dentro do limite, marcando revisão. A pesquisa de redefinições dessa RPC nas migrações locais encontrou a última versão em `0090`.

**Cenário:** cadastro em 50.000 km; último abastecimento válido em 45.000; lançamento de 45.100 dentro do limite configurado. O SQL prevê registrar para revisão, mas o telefone impede chegar à RPC. Exemplo sintético, não dado real.

**Melhoria:** decidir explicitamente a exceção de revisão e espelhar o contrato nas duas camadas, mantendo servidor como autoridade. Nunca contornar proteção de km por update direto. O teste atual que exige rejeição incondicional deve ser revisado junto com a decisão de negócio.

### A6 — Minhas tarefas apresenta contagens limitadas como totais

**Prioridade média · backlog oculto · defeito condicionado a volume · esforço M.**

**Evidência:** [minhas-tarefas/consulta.ts:25–34](../src/lib/minhas-tarefas/consulta.ts:25) limita medições, ponto, chamados e EPI a 200, devoluções/respostas a 50 e revisões de preço a 1.000. [linhas 55–68](../src/lib/minhas-tarefas/consulta.ts:55) define `total` pelo comprimento retornado, sem metadado de truncamento. As filas de exclusão e telemetria já usam `buscarTodas` ([linhas 49–50](../src/lib/minhas-tarefas/consulta.ts:49)), evidenciando tratamento desigual.

**Cenário:** com 201 pendências visíveis de uma categoria, o grupo mostra 200 como total; o início reutiliza a consulta. Na revisão de preço, buscar decisões depois de limitar avaliações também pode deixar itens realmente pendentes fora do recorte.

**Melhoria:** contar a fila completa no servidor e paginar os itens, ou carregar tudo quando apropriado; se o recorte for proposital, exibir “200+”/“primeiros 200” e acesso claro ao restante. Não criar uma segunda regra de pendência.

### A7 — Chamados recentes podem desaparecer inclusive da página de detalhe

**Prioridade alta · atendimento/SLA · defeito condicionado a volume · esforço M.**

**Evidência:** [chamados/dados.ts:19–29](../src/components/chamados/dados.ts:19) faz uma consulta global sem paginação, ordenada por criação ascendente. [chamados/$id.tsx:32–48](../src/routes/_app/chamados/$id.tsx:32) carrega interações e histórico por ID, mas procura o próprio chamado somente na lista global; se não o encontra, apresenta “Chamado não encontrado ou sem acesso”.

**Cenário:** ultrapassado o limite de resposta configurado na API, os chamados mais novos ficam fora da lista dos mais antigos. Mesmo uma URL correta não recupera o chamado, embora ele exista e esteja autorizado. O limite concreto e a ocorrência em produção não foram verificados.

**Melhoria:** detalhe deve consultar o chamado diretamente pelo ID sob RLS; listas precisam de paginação e contagens próprias. Testar abertura do último chamado com volume superior à primeira página, além de erro, inexistência real e ausência de autorização. Não confundir truncamento com falta de acesso.

### R1 — Montagem e rodízio têm etapas independentes e ignoram erros do movimento

**Prioridade alta · integridade/auditoria · falha de tratamento comprovada, efeito final condicionado ao banco · esforço G.**

**Evidência:** [pneus/Montagem.tsx:53–81](../src/components/pneus/Montagem.tsx:53) faz update A, insert movimento A, eventualmente update B e insert movimento B. O retorno de `registrar` não é conferido. [linhas 130–135](../src/components/pneus/Montagem.tsx:130) repete o padrão na montagem e anuncia sucesso.

**Cenário:** update aceito e insert do evento rejeitado; a UI ainda pode anunciar sucesso. Falha em B ocorre depois que A já foi alterado. O cliente não oferece atomicidade nem rollback. Não foi demonstrado o comportamento de triggers/constraints da tabela de pneus no esquema implantado; portanto não se afirma que produção permite posições duplicadas ou que falta proteção compensatória.

**Melhoria:** RPC única de montagem/rodízio com permissão/filial, bloqueio concorrente, posição, km e eventos na mesma transação; falha aborta tudo. Como contenção, conferir todos os erros e nunca anunciar sucesso antes da auditoria; isso sozinho não resolve atomicidade. Testar duas sessões concorrentes e falha injetada em cada etapa.

## 5. Riscos e oportunidades transversais

### Permissões por papel, filial e módulo

O sistema combina `useAuth`, permissões configuráveis, navegação e RLS. A sessão protege a entrada de `_app` ([route:13–23](../src/routes/_app.tsx:13)); `GuardaModulo` bloqueia por módulo, mas libera filhos enquanto a permissão não está pronta ou o caminho não está mapeado ([AppShell.tsx:397–407](../src/components/AppShell.tsx:397)). **Isso não prova acesso indevido ao banco**: RLS/RPCs precisam permanecer a barreira real.

- `MODULOS` não cobre todas as famílias de `NAV` ([permissoes.ts:10–53](../src/lib/permissoes.ts:10)), por exemplo chamados, Academy, telemetria, revisão de preço, integrações e saúde das automações não têm entradas próprias nesse mapa. Algumas usam guardas específicos; falta um teste de cobertura que exija permissão, guarda própria ou declaração explícita de rota aberta. Não generalizar essa lacuna para vulnerabilidade sem verificar cada endpoint/RLS.
- [use-permissoes.ts:13–20](../src/hooks/use-permissoes.ts:13) ignora erros das duas consultas, tornando falha equivalente a listas vazias e consulta bem-sucedida. Isso tende a negar acesso visual indevidamente e dificulta diagnóstico; não é prova de elevação de privilégio. Usar estados de erro explícitos e testar perfil carregando, recusado e indisponível.
- [use-auth.tsx:69–76](../src/hooks/use-auth.tsx:69) também ignora erro ao carregar papéis. Associar resultado ao UID solicitado e não deixar resposta antiga sobrescrever papéis após mudança de sessão.
- O controle visual de aprovar reconhece texto do botão ([AppShell.tsx:375–377,410–419](../src/components/AppShell.tsx:375)). Útil como UX, frágil como contrato de ação: padronizar componentes/atributos explícitos e continuar validando no servidor.
- A troca de filial altera escopo de leitura no banco e invalida tudo; a empresa NRT/LOG/Consolidado é filtro de apresentação ([use-empresa-escopo.tsx:7–20](../src/hooks/use-empresa-escopo.tsx:7)). Não tratá-la como autorização. Testar contrato compartilhado, matriz, filial ativa, gravação em filial permitida e registro sem filial.

### Fronteira browser/server e automações

A separação declarada é adequada: regras browser-safe para cálculos; funções autenticadas para operações; clientes de integração exclusivamente no servidor; cron/leases para jobs; propostas da Nora separadas da execução. Esta revisão não encontrou fundamento para afirmar vazamento de credenciais, mas **não foi uma auditoria exaustiva do bundle ou de todos os endpoints**.

Validar em ambiente de teste: cron sem token, chamada manual com papel errado, token expirado de fornecedor, idempotência por destinatário, dois jobs simultâneos, timeout após resposta `202` e persistência de resultado parcial. Não disparar esses cenários contra produção nem destinatários reais. Para RPCs históricas não definidas integralmente nesta cópia, conferir versão efetiva e privilégios de `anon`/`authenticated`/`service_role` por consulta somente leitura autorizada.

### Cache e erros

- `invalidarVeiculos` centraliza famílias de veículo, mas dependências de pneus/QR e outras leituras precisam de testes de navegação imediata; o refetch periódico pode apenas mascarar lacunas.
- [use-ao-vivo.ts:15–20](../src/hooks/use-ao-vivo.ts:15) recarrega queries ativas e vencidas, não é uma garantia transacional de atualização entre módulos.
- `AreaSegura`/`QueryErrorCard` e registro em `app_erros` oferecem contenção e diagnóstico ([AreaSegura.tsx:8–25](../src/components/AreaSegura.tsx:8), [registro-erro.ts:4–14](../src/lib/registro-erro.ts:4)). Error boundary não captura automaticamente todo erro de query/evento assíncrono; as consultas precisam lançar e seus consumidores precisam mostrar erro.
- Busca global descarta erros em consultas de contratos/medições/veículos ([CommandPalette.tsx:63–100](../src/components/CommandPalette.tsx:63)), podendo informar ausência quando a fonte falha. Melhorar por fonte, sem transformar busca rápida em carga completa de dados.

### Totais, escalabilidade e fontes

Além de A4/A6, há limites globais em outros consumidores: faturamento usa `.limit(5000)` em ciclos ([faturamento.tsx:93](../src/routes/_app/faturamento.tsx:93)); contas a receber não pagina A3. Exigir completude nos dados de totais e mostrar recorte explícito apenas em listas de consulta. O padrão `buscarTodas` deve usar ordenação estável e não pode converter erro em lista vazia.

Integrações de planilhas, billing e financeiro podem divergir legitimamente por competência/data e estágio. Tornar visíveis fonte, horário da atualização e critério do valor evita que estimativa seja interpretada como faturado/recebido. Não sincronizar baixas nem alterar planilhas automaticamente como resposta a uma divergência visual.

## 6. Lacunas de testes e plano incremental

| Etapa | Entrega sugerida | Critério de aceite | Esforço |
|---|---|---|---|
| 1 — Contenção | A2/A3: dependências financeiras e erro por bloco | Falha/latência em qualquer dependência não produz zero válido nem exportação operacional incorreta; recuperação refaz todas as fontes necessárias | P |
| 2 — Sessão e escopo | A1: cancelamento/descarte de cache; proteção de respostas antigas | Login A→B e filial X→Y sob latência não exibem dados do escopo anterior; nenhuma resposta antiga repovoa o cache novo | M |
| 3 — Completude | A4/A6/A7 e demais coleções de total | Testes com várias páginas, empates de ordem, >200 tarefas e última preventiva fora da primeira página; totais integrais ou recorte rotulado | M |
| 4 — Operação atômica | R1: contrato de RPC de pneus + A5: paridade QR/km | Falha em qualquer etapa não deixa alteração parcial; concorrência não duplica posição; exceção de km chega à revisão sem baixar odômetro | G |
| 5 — Autorização sistemática | Matriz rota × módulo × ação × filial | Cada rota NAV tem mapeamento ou guarda explicitamente testada; RPCs recusam papel/filial incorretos, mesmo sem UI | M/G |
| 6 — Observabilidade e manutenção | Testes de jobs/contratos de integração e comandos de teste documentados | Parcial não vira sucesso; retry não duplica envio; todos os testes críticos rodam isolados sem rede real | M |

### Suítes prioritárias

1. **Hooks/componentes com consultas compostas:** erro isolado, atraso, retry, ausência real, dados parciais e exportação desabilitada. Teste puro do cálculo não cobre isso.
2. **Autorização SQL em banco descartável:** matriz/filial, contratos compartilhados, direitos de módulo, RPCs SECURITY DEFINER, transições/auditoria e permissões de execução. Não basta buscar nomes de policies nos SQLs.
3. **Fluxos completos:** contrato → QQP → medição → aprovação → liberação → envio simulado → NF → recebimento; motorista → abastecimento suspeito → revisão → km; O.S. → próxima preventiva; pneu → montagem → transferência → movimento.
4. **Robôs com serviços simulados:** lease concorrente, timeout, credencial rejeitada, erro de escrita, recuperação e idempotência. E-mail sempre mockado.
5. **RH/escalas/chamados:** modelo não altera escalas existentes; conflito de alocação; sigilo de documentos; transição por papel; SLA/pausas; tarefas refletem fila e escopo sem executar ações.

O repositório possui testes puros, testes de handlers e scripts SQL de integração em `tests/`; a existência deles não prova que tenham sido executados ou que cubram o esquema implantado. `package.json:6–12` não oferece script de teste único. Há mistura de `vitest` e `bun:test` (ex.: [buscar-todas.test.js:1](../src/lib/buscar-todas.test.js:1)); documentar entradas separadas e impedir descoberta de cópias de projeto, sem fazer uma conversão indiscriminada.

## 7. O que foi realmente executado

### Testes válidos e restritos ao projeto principal

```text
node node_modules/vitest/vitest.mjs run --config tests/vitest-server.config.ts src/lib/permissoes.test.js src/lib/empresa-filial.test.ts --exclude '**/.claude/**' --maxWorkers=1 --no-file-parallelism --reporter=verbose
```

**Resultado:** 2 arquivos, **12 testes passaram**, duração informada 711 ms. Foram testes puros de decisão de permissão, mapeamento de caminhos e empresa por filial. Sem chamadas ao banco ou integrações nesses dois arquivos.

**Experimento React Query:** `QueryClient` e `QueryObserver`, uma chave sintética e uma promessa controlada, sem Supabase/rede. Após `invalidateQueries`, o dado antigo permaneceu com `status=success` e `fetchStatus=fetching`; após resolver a promessa, foi substituído por lista vazia. Confirma o mecanismo de cache de A1, não a exploração ponta a ponta.

**Limitação operacional importante:** o primeiro comando de Vitest não excluiu `.claude` e reportou 4 arquivos/24 testes, compatível com descoberta adicional da cópia isolada. A execução foi refeita com exclusão explícita, e **somente os 2 arquivos/12 testes da segunda execução contam como evidência deste relatório**. A execução inicial foi um desvio do isolamento pretendido; não foi usada para avaliar ou comparar o clone. Não houve inspeção manual de backups ou segredos. A ferramenta de testes pode manter seu próprio cache; isso não é alteração funcional, mas o trabalho não foi exclusivamente leitura em nível de sistema de arquivos.

`node --version` retornou v24.16.0; `bun` não estava disponível no shell. Nenhuma dependência foi instalada. Não foram executados suite completa, build, lint global, teste SQL, robô, e-mail ou teste de navegador. Não há demonstração visual porque o pedido é análise e relatório, não mudança de interface.

## 8. Conclusão

A melhor evolução é preservar as regras compartilhadas existentes e fortalecer os contratos entre elas: **dados completos, dependências explícitas, escopo de cache e operações auditáveis atômicas**. O relatório não recomenda migração, troca de plataforma nem automatização adicional antes dessas verificações. A confirmação de produção deve ser uma etapa própria, autorizada, com inventário de versões e testes em ambiente seguro — não uma inferência a partir desta pasta.
