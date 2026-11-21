# RH integrado — mapa, lacunas e proposta de acesso

**Data:** 21/11/2026 (UTC). **Escopo:** incremento 1 do plano aprovado.

**Atualização posterior:** as seções 1–11 preservam o levantamento inicial; a correção de sigilo posteriormente autorizada está na seção 12.

Este documento é um levantamento e uma proposta, não uma implantação de RH. Nenhuma tabela, função, política, permissão, conta, cálculo, tela ou registro de negócio foi alterado. A aprovação do plano autorizou somente este mapa; os incrementos funcionais continuam sujeitos a aprovação específica.

## 1. Método e limites

- Leitura integral do escopo anexado, regras do projeto, cadastro SGG, importadores, folha, navegação, autenticação, filiais e módulos de apoio.
- Consultas somente de leitura ao catálogo real do banco: colunas, constraints, políticas, funções, triggers e permissões por perfil. Não foram consultados salários individuais, documentos pessoais ou listas de contas para esta análise.
- Evidências de código e catálogo são identificadas abaixo. Não houve testes com contas por perfil, marcação de ponto, cálculo de férias/folha ou testes de tela: esses fluxos novos ainda não existem.
- O modelo atual é multi-CNPJ por filial, não o tenant genérico proposto no anexo. O levantamento distingue regras desejadas das efetivamente encontradas.

## 2. Navegação e integrações existentes

| Área | Rotas atuais | Papel na integração |
|---|---|---|
| Colaboradores | `/sgg/colaboradores` | Cadastro mestre operacional, ficha, importação e vínculos de nomes |
| Segurança e saúde | `/sgg/documentos`, `/sgg/aso`, `/sgg/treinamentos`, `/sgg/cracha/$id` | Documentos ocupacionais, treinamentos, ASO, foto e crachá |
| Folha | `/folha`, `/folha/importar`, `/folha/conferencia`, `/folha/colaboradores`, `/folha/extratos`, `/folha/tomadores`, `/folha/rubricas` | Folha importada, conferência, rateio e evidências de pagamento |
| Escalas | `/escalas/{montar,mensal,anual,diaria,dimensionar,simular,acordo,importar}` | Jornada planejada por contrato; não representa ponto realizado |
| EPI/uniformes | `/epi/{itens,fichas,estoque,uniformes,liberacao,custos,historico}` | Entregas e devoluções, assinatura e histórico ligados ao colaborador |
| Administração | `/admin`, `/filiais`, `/definir-senha` | Contas existentes, convites, perfis, permissões e filiais |
| Motorista | `/motorista`, `/qr/abastecer/$placa`, `/qr/manutencao/$placa` | Experiência específica existente; não substituir pelo novo portal automaticamente |

`src/components/navegacao.ts` é a fonte de menu, breadcrumbs e busca. Folha, SGG, EPI e escalas estão em **Pessoas e segurança**. Um futuro agrupamento de RH deve ser aditivo, sem remover links atuais ou criar rotas vazias. `AppShell.tsx` mantém as guardas e a experiência do motorista.

## 3. Mapa do banco e das responsabilidades

| Requisito do anexo | Estrutura existente | Reuso / lacuna |
|---|---|---|
| Usuários, papéis e permissões | `profiles`, `user_roles`, `permissoes_perfil`, `permissoes_usuario`, `permissoes_log` | Reusar; não criar `users`, `roles`, `permissions` paralelos |
| Empresa/tenant/unidade | `filiais`, `filial_acessos`, `profiles.filial_ativa`; contratos com filial principal e filiais extras | Reusar como escopo; `organization_id` é legado, não autoridade nova de RH |
| Centros de custo | `cost_centers`; `folha_tomadores.centro_custo` textual | Reusar catálogo; propor vínculo explícito, sem converter texto histórico em chave silenciosamente |
| Colaboradores | `sgg_colaboradores` | Base mestre; extensões não duplicam a pessoa |
| Departamentos e cargos | `sgg_colaboradores.funcao` textual | Catálogos formais e vínculos ainda necessários; manter texto existente |
| Endereços e dependentes | Não localizados nos cadastros consultados | Extensões privadas, com dados mínimos e regras próprias |
| Dados bancários | Agência/conta em `folha_comprovantes` | Evidência histórica, não cadastro bancário vigente; extensão privada separada |
| Remuneração | `folha_funcionarios.salario_contratual`, bases, rendimentos, descontos e líquido por competência | Snapshot importado; cadastro de remuneração vigente e histórico ainda necessários |
| Histórico do colaborador | Atividades operacionais, `folha_auditoria`, auditoria EPI | Não equivalem a histórico completo de cargo/salário/admissão/desligamento |
| Documentos | `sgg_documentos`, arquivos SGG; `folha_importacoes` e comprovantes | Reusar referências ocupacionais; documentos pessoais e holerites precisam acesso individual próprio |
| Jornada/escala | `escalas`, `escala_modelos`, `escala_ajustes` | Planejamento existente; ponto, geolocalização, ajustes de ponto, banco e fechamento são novos |
| Férias/ausências | Ajustes de escala com férias/afastamento | Não existe gestão aquisitiva/concessiva ou motor de solicitações nos objetos inventariados |
| Folha/períodos | `folha_competencias`, `folha_importacoes`, `folha_funcionarios`, `folha_lancamentos`, `folha_rubricas` | Preservar; folha interna calculada e versionada é outra responsabilidade |
| Rateio/contabilidade | `folha_tomadores`, `folha_rateios` | Reusar resultados e vínculos; não confundir tomador cliente com empregador |
| Conferência de pagamento | `folha_comprovantes`, `folha_ocorrencias`, `folha_empresa_correcoes` | Reusar evidências, conciliação e aprendizado de identificação da empresa |
| Benefícios | Rubricas classificadas como benefícios na folha | Não há catálogo de planos/operadoras/adesões/faturas identificado; não inferir adesão pela rubrica |
| Admissão/desligamento | Admissão, fim de experiência, situação e ativo no cadastro | Checklists, aprovações, término efetivo, rescisão e revogação são novos |
| Aprovações/notificações | Fluxos específicos de outros módulos | Não usar notificações da Controladoria para RH; aprovação genérica deverá preservar os fluxos já existentes |
| Templates/assinaturas | Assinatura EPI e O.S. com evidências próprias | Reusar convenções de segurança, não misturar documentos ou alterar evidências assinadas |

### 3.1 Campos da ficha: reaproveitamento concreto

| Campo pedido | Correspondência atual | Tratamento futuro proposto |
|---|---|---|
| Matrícula/nome/CPF | `matricula`, `nome`, `cpf` | Preservar IDs e valores; não autorizar por esses textos |
| Nascimento/telefone | `data_nascimento`, `telefone` | Reusar; proteção adicional antes de exposição pessoal |
| Cargo | `funcao` | Manter origem; vínculo opcional a catálogo, revisado |
| Departamento | Ausente | Extensão organizacional |
| Centro de custo | Tomador/centro textual na folha | Vínculo explícito a catálogo, sem presumir equivalência |
| Gestor | `responsavel` é texto | Não equivale a `gestor_id`; vínculo formal e validado, sem ciclos |
| Tipo de contrato | Ausente como enum estruturado | Extensão; não deduzir CLT/PJ pelo cargo |
| Admissão | `admissao` | Reusar data, conservar fonte |
| Desligamento | `situacao`/`ativo` não incluem término efetivo estruturado | Data/motivo/fluxo auditado separado |
| Status | `ativo` + `situacao` textual | Preservar valores; nova situação RH não reescreve legado |
| Jornada | `escalas.colaborador_id` e horários por contrato | Referenciar planejamento; não copiar como ponto realizado |
| Conta do colaborador | Não há `user_id` no cadastro SGG | Vínculo novo, explícito e auditado a `profiles.id` |
| Filial/empresa/contrato | `filial_id`, `empresa`, `contract_id`, `tomador` | Filial/CNPJ é autoridade de escopo; textos não concedem acesso |
| CNH, EAR, foto e experiência | Campos existentes + `sgg_documentos` | Reusar; manter integrações ocupacionais |

**CPF:** o banco possui `UNIQUE(cpf)` global em `sgg_colaboradores`, não único por tenant. Não remover nem mudar essa constraint neste trabalho. A mesma pessoa em vínculos empregatícios diferentes requer modelagem de vínculo, não duplicação imediata do cadastro. Matrícula não deve ser presumida única globalmente.

## 4. Contratos entre módulos que não podem mudar

1. `sgg_colaboradores.id` continua referenciado por folha, EPI, treinamentos, escalas, abastecimento e manutenção. `ColaboradorNome`/`nomeRh` continuam responsáveis pela apresentação do nome.
2. `gravarFolha` associa linhas importadas ao cadastro pelo nome normalizado **somente quando há candidato único**; isso não comprova identidade de login. O novo vínculo conta/pessoa não reaproveita esse critério para autorizar acesso.
3. `folha_funcionarios` é snapshot da competência, com matrícula e valores daquele período. Remuneração nova não altera snapshots antigos.
4. O fechamento atual usa `folha_mudar_etapa`: `preparacao → importacao → validacao → fechamento → comprovantes → distribuicao → encerrada`. Há validações de pendências críticas, tomadores e soma do rateio, e motivo para reabertura. Não trocar por `aberta → calculada → conferida → fechada → paga` no mesmo campo.
5. Triggers ativos bloqueiam alterações em funcionários, lançamentos e importações nas etapas `comprovantes`, `distribuicao` e `encerrada`. Isso não prova bloqueio de todo objeto da folha nem fechamento de ponto futuro.
6. `folha_auditoria` registra operações de competências e objetos específicos; catálogo confirmou trigger de competência, mas não de salário em `folha_funcionarios`. Não declarar auditoria salarial completa existente.
7. `escala.ts` contém regimes, intervalos e acordo coletivo; status FE/AF é planejamento/ajuste, não saldo legal de férias nem desconto automático.
8. EPI não liberado continua apenas alerta; futuras pendências de admissão não podem bloquear entrega automaticamente.

## 5. Acesso atual: constatado, não presumido

### 5.1 Identidade e módulos
- Login próprio existente em `use-auth.tsx`; papéis vêm de `user_roles`, separados do perfil editável.
- `podeFazer` espelha `tem_permissao`: admin sempre permitido; override não nulo do usuário prevalece; senão qualquer perfil que libere a ação. Combinações de perfis não são exclusivas.
- Perfil **gestor** atual não significa vínculo de chefia com cada colaborador. **Analista/fiscal** atuais não significam automaticamente analista de RH. **TI** não deve receber salário por mera capacidade técnica.
- Nas linhas padrão consultadas de `permissoes_perfil`, `folha` estava cadastrada para `gerente_geral`; admin tem bypass pela função. Overrides individuais não foram inventariados, logo não foi concluído quem, nominalmente, acessa a folha.

### 5.2 Escopo e lacunas de sigilo
| Constatação do catálogo | Implicação para RH futuro |
|---|---|
| RLS habilitada em colaboradores, funcionários, competências e auditoria da folha | RLS ligada não garante o escopo fino pedido |
| `sgg_colaboradores`/`sgg_documentos`: política ALL com `sgg_pode` e filial efetiva; escrita por filiais permitidas | Proteção por filial existe, mas não define próprio/equipe/RH nem sigilo por coluna; papéis internos SGG são amplos |
| Folha: políticas consultadas usam `tem_permissao(...,'folha',ação)` sem predicado de filial/contrato | Seleção NRT/LOG na interface não é fronteira de segurança; não afirmar isolamento de filial da folha |
| `folha_funcionarios` inclui salário/bases/líquido na mesma linha | Não liberar leitura dessa tabela ao gestor para oferecer apenas resumo; ocultar coluna na tela não resolve |
| `folha_comprovantes` contém conta/agência e valores | Não tratar como cadastro público ou fonte direta do portal |
| Arquivos SGG: leitura por bucket + `sgg_pode`; folha: bucket + permissão de módulo | Bucket privado e URL assinada não substituem verificação de pessoa/equipe/filial/documento |
| `sgg_colaboradores.cpf` tem unicidade global e não tem vínculo à conta/gestor | Não há base segura para liberar acesso próprio ou de equipe só por nome/matrícula |
| Admin tem acesso irrestrito pela regra geral | Segregação “admin TI sem salário” não pode ser atendida atribuindo o papel global `admin` a TI |

Esses pontos foram **apenas registrados**. Correções em políticas atuais, grants, armazenamento ou helpers não estão autorizadas pelo incremento 1 e constam em `backlog.md`. A integração futura não deve expor dados sensíveis antes de validação explícita dessas fronteiras.

## 6. Matriz de acesso proposta — ainda não aplicada

**Escopos:** P = próprio, E = equipe com vínculo formal, F = filiais/CNPJs autorizados, C = consolidado sem dado individual sensível, — = nenhum. “Total RH” continua limitado a F; não significa todas as filiais do sistema.

| Área | Colaborador | Gestor RH | RH analista | RH aprovador | Financeiro/diretoria | TI técnico |
|---|---|---|---|---|---|---|
| Cadastro básico | P ler | E ler | F editar | F editar/aprovar | C ler | Técnico mínimo |
| Dependentes/endereço/banco | P ler e propor correção | — | F ler/editar autorizado | F aprovar | Só dado necessário ao pagamento autorizado | — |
| Salário individual | P holerite liberado | — | F processar | F aprovar | F ler/aprovar por permissão expressa | — |
| Documentos pessoais | P enviar/ler/assinar | E apenas documentos liberados por tipo | F gerir | F aprovar | Somente tipos expressamente liberados | Metadados técnicos sem conteúdo |
| Jornada/ponto | P registrar/justificar | E aprovar ajuste | F processar | F fechar | C ler | — |
| Férias/ausências | P solicitar | E aprovar | F gerir | F aprovar exceções | C ler | — |
| Benefícios | P solicitar adesão/cancelamento | E ler sem custos individuais sensíveis | F gerir | F aprovar | F custos autorizados | — |
| Admissão/desligamento | P checklist próprio | E acompanhar | F preparar | F aprovar desligamento | F financeiro autorizado | Tarefas de acesso explicitamente atribuídas |
| Relatórios | P documentos pessoais | E resumo sem salário individual | F completos autorizados | F completos autorizados | F financeiro/C | Técnico sem dados sensíveis |
| Configuração RH | — | — | Ler regras autorizadas | F gerir | — | Só configuração técnica |

### Requisitos para resolver a matriz
- Mapear responsabilidades RH a permissões aditivas administradas, nunca a metadata editável do usuário. Não recriar papéis globais nem assumir equivalência com perfis atuais.
- Filial permitida **e** permissão de módulo **e** relação próprio/equipe devem ser verificadas no servidor/banco. Toda escrita sensível deve confirmar estado/versão/alçada.
- Uma pessoa pode ter mais de um vínculo empregatício; decidir cardinalidade conta ↔ pessoa ↔ vínculo, mantendo identidade estável. Transferência de filial não apaga histórico nem concede acesso ao empregador anterior.
- Salários/remuneração, banco, dependentes e documentos pessoais em extensões segregadas. A visão consolidada deve ser produzida sem transportar linhas salariais ao navegador do gestor.
- Não usar `profiles.empresa`, e-mail, nome ou `matricula` como concessão de acesso. `profiles` tem atualização própria; campos de autoridade devem ficar em relações protegidas.
- Exportação deve usar a mesma lista autorizada, guardar recorte/ator/horário em auditoria apropriada e não incluir campos ocultos sensíveis sem permissão.
- RH aprovador não herda criação de logins de filial. O fluxo atual `convidarUsuarioFilial` é admin-only e aceita gestor/fiscal/analista/motorista; novo portal necessita habilitação específica aprovada.

## 7. Divergências do anexo e decisões pendentes

| Tema | Documento | Integração segura proposta / condição |
|---|---|---|
| Framework | React + Vite genérico | Manter TanStack Start e React 19 atuais |
| Tenant | `tenant_id` em todas as tabelas | Mapear explicitamente ao modelo filial/CNPJ; não trocar estruturas existentes |
| FK de usuário | `employees.user_id → auth.users` | Usar conta existente via `profiles`/UUID em extensão protegida |
| Governança | Criar roles/permissions/user_roles | Reusar estruturas atuais, acrescentar apenas permissões necessárias |
| CPF | Único por tenant | Constraint existente é global; manter e estudar vínculos empregatícios |
| Salário | Separado do cadastro público | Já separado do SGG, mas está em snapshot acessível pela permissão de folha; segregação por público ainda precisa desenho |
| Férias concessivas | 11 meses seguintes | Diverge do prazo geral de 12 meses subsequentes da CLT art. 134; validar enquadramento antes da implementação. Alerta interno antecipado não reduz o direito |
| Dias de férias | Saldo automático | Confirmar faltas, afastamentos, período aquisitivo e coletivas; não presumir 30 dias para todos |
| Fracionamento | Até 3, um ≥14 e outros ≥5 | Testar consentimento e datas permitidas, além dos limites; não aplicar isoladamente |
| Folha | INSS/IRRF progressivos e rescisão | Tabelas por vigência, regimes, deduções e aprovação dos casos; nenhuma taxa nova escolhida neste mapa |
| Encargo atual | Dashboard existente | INSS patronal estimado em 20% em `folha-tomador.ts`; não usar essa estimativa como cálculo tributário oficial da nova folha |
| Ausência | Reflexo automático na folha | Gerar evento calculável/revisável na folha interna; nunca alterar importação histórica automaticamente |
| Ponto | Web/mobile com IP/geolocalização | Controle interno; geolocalização opcional e finalidade/retenção definidas; não anunciar REP-P certificado |
| Assinatura | Simples, hash/IP/e-mail | Não anunciar ICP-Brasil; documento versionado e identidade do signatário verificada |
| PWA | Padrão sugerido | Verificar requisitos antes de prometer instalação/offline; responsividade não equivale a PWA pronta |
| Legislação | CLT | Configurar contrato/vigência; PJ/estágio/aprendiz não recebem regras CLT indiscriminadamente |

Referência normativa de férias: CLT, art. 134, a ser conferida na fonte oficial e com a regra coletiva aplicável na etapa de férias. Não foram verificadas tabelas tributárias vigentes nem prestado cálculo jurídico/tributário neste incremento.

## 8. Indicadores propostos e fontes

| Indicador | Fonte necessária | Cuidados |
|---|---|---|
| Headcount ativo | Pessoa/vínculo vigente na data + filial | Não contar linhas da folha como pessoas nem somar pessoas duplicadas entre CNPJs sem definir recorte |
| Admissões/desligamentos | Datas efetivas e histórico | Texto “desligado” não substitui data efetiva |
| Turnover | Movimentações + base média do período | Definir fórmula e escopo antes; sem base = “Sem base” |
| Absenteísmo | Jornada prevista × ausência realizada aprovada | Escala planejada não prova ausência real; não misturar férias e falta automaticamente |
| Custo de folha | Resultado interno validado ou importado identificado | Não somar dois resultados da mesma competência; estimativas explícitas |
| Custo de benefícios | Fatura/adesão/copat. vigente | Evitar contar rubrica e fatura duas vezes |
| Férias a vencer | Períodos concessivos válidos | Alertas 30/60/90 com data/fonte e sem recalcular história silenciosamente |

Manter `KpiCard`/`FaixaKpis`, no máximo cinco principais por usuário, comparação válida ou meta, período/fonte e detalhes da regra. Gráficos e relatórios seguem `src/components/dados`, paginação completa, tokens e exportador existentes.

## 9. Primeiro incremento funcional recomendado (2A) — não iniciado

**Entrega:** ficha complementar administrativa integrada ao colaborador existente, começando somente por organização e contrato não salarial. Sem portal, salário, banco, dependentes, férias, ponto ou cálculo neste incremento.

**Proposta:** catálogos aditivos de departamento/cargo e uma extensão referenciada por `sgg_colaboradores.id`, com escopo por filial, tipo de contrato e vigência; manter `funcao`, `situacao`, `ativo`, datas e IDs legados sem sincronização automática. Toda mudança na extensão com ator/horário/antes/depois. Mostrar “Não informado” para vínculo ausente, sem converter texto antigo em catálogo por adivinhação.

**Arquivos candidatos exatos para apresentar no próximo plano:**
- Nova migration via ferramenta de banco para as extensões/catálogos, grants, RLS e auditoria; nome final gerado pela ferramenta.
- `src/lib/rh/cadastro.ts`, `src/lib/rh/cadastro.test.ts`: validações e contratos novos, sem mudar assinaturas existentes.
- `src/lib/rh/cadastro.functions.ts`: leituras/escritas autenticadas e autorizadas.
- `src/components/rh/FichaOrganizacional.tsx`: formulário complementar e estados.
- `src/routes/_app/rh_.pessoas.tsx`: página administrativa com conteúdo real e metadados próprios.
- `src/components/navegacao.ts`, `src/lib/permissoes.ts`: entrada e permissão RH aditivas, sem mudar itens existentes.
- `tests/rh-cadastro-acesso.integration.test.js`: leitura/escrita por perfil/filial e auditoria.
- `AGENTS.md`, `README.md`, `roadmap.md`: registrar decisões aprovadas e resultado.

A lista é previsão, não autorização de edição. **Antes de 2A:** aprovar quem pode consultar/editar esses novos campos; verificar se a extensão pode coexistir sem ampliações indevidas das políticas SGG atuais. Vínculo conta/gestor permanece etapa separada, com aprovação e teste próprio. Antes do portal/sigilo de folha será indispensável validar acesso aos arquivos e às linhas históricas.

## 10. Critérios de verificação futuros

- Colaborador não acessa outro colaborador nem documentos alheios; gestor só equipe formal e sem salário individual.
- Usuário restrito não consulta outra filial por UI, chamada direta, CSV ou URL de arquivo; override de negação é respeitado.
- Estado fechado bloqueia ação no banco, não só botão; mudanças sensíveis ficam auditadas e não adulteráveis por usuários do app.
- Reimportação não altera identidade; folha interna/importada não duplica valores; histórico permanece legível após mudança de vínculo.
- Testes concretos por vigência e regra aprovada de férias, horas, descontos e rescisão; regras oficiais e internas identificadas separadamente.
- Fluxo real com conta adequada, dados autorizados e leitura posterior; vazio/loading/erro, mobile 375px e desktop 1440px; arquivos baixados e conferidos.

## 11. Evidências e resultado deste incremento

**Fontes de código:** `src/routes/_app/sgg/colaboradores.tsx`, `src/components/sgg/{shared,AtividadesColaborador}.tsx`, `src/lib/sgg-import.ts`, `src/lib/nome-rh.ts`, `src/components/folha/{dados,shared}.tsx`, `src/components/folha/importar.ts`, `src/lib/folha-tomador.ts`, `src/lib/escala.ts`, `src/lib/permissoes.ts`, `src/hooks/{use-auth,use-filial}.tsx`, `src/lib/filial-usuarios.functions.ts`, navegação e regras de SGG/folha.

**Fontes de banco:** `information_schema.columns`, `pg_constraint`, `pg_class`, `pg_policies`, `pg_proc`, `pg_trigger`; defaults de `permissoes_perfil`. Triggers foram confirmados por `pg_trigger`, pois a consulta inicial a `information_schema.triggers` não os retornou; ausência nessa primeira visão não foi tratada como prova de inexistência.

**Mudou:** apenas este mapa, referência no README, tarefa do roadmap e registro de pendências no backlog; arquivamento do plano aprovado.

**Não mudou:** código de aplicação, schema, RLS/grants, roles, dados pessoais/salariais, vínculos, convites, fluxos, valores, cálculos, arquivos originais e evidências históricas. Não há implantação funcional nova nem certificação de conformidade legal concluída.

## 12. Correção aprovada de sigilo — 21/11/2026

Pedido posterior: corrigir as diferenças de sigilo da folha e dos documentos, preservando os perfis e o modelo de filial existentes. Não implanta a matriz futura da seção 6 nem o incremento 2A.

### 12.1 Proteções aplicadas

- Políticas **restritivas adicionais**, sem remover as políticas existentes: folha individual usa permissão de folha + filial do cadastro ligado por `colaborador_id`; leitura respeita filial ativa, escrita usa filiais permitidas. Nenhum vínculo é deduzido por nome, empresa, matrícula ou CNPJ textual.
- As **13 linhas sem vínculo** entre os 127 funcionários da folha permanecem acessíveis somente com permissão e acesso completo (`ve_tudo`); nenhum registro foi vinculado ou corrigido automaticamente.
- Comprovantes individuais exigem vínculo com a mesma competência; todas as pessoas adicionais devem ser autorizadas. Comprovantes sem vínculo ou com pessoas de outra filial não aparecem para usuário restrito.
- Lançamentos e rateios verificam funcionário autorizado; rateios/tomadores também verificam o contrato autorizado. Catálogo de rubricas não ganhou dados salariais.
- Competências têm uma **visão de cabeçalhos autorizados**: `rh_folha_competencias`. Usuários restritos recebem identificação/situação dos meses em que há funcionários autorizados, mas não recebem as observações consolidadas. A consulta comum em `dados.tsx` usa essa visão; a tabela original permanece protegida.
- Importações, PDFs originais, ocorrências e snapshots de auditoria podem conter várias filiais ou páginas não representadas por um vínculo seguro: exigem **acesso completo sem filial ativa e a permissão de folha**. O mesmo vale para criar competências, importar documentos e alterar estruturas compartilhadas. A RPC `folha_mudar_etapa` recebeu somente uma verificação de escopo antes da leitura; assinatura, etapas, cálculos e validações originais permanecem iguais.
- Documentos SGG verificam a ação `ver/editar/excluir`, a filial já presente no registro **e** o cadastro de pessoa/veículo relacionado; informar manualmente uma filial autorizada não libera uma pessoa de outra filial. Documentos de empresa não podem carregar vínculos pessoais/de veículo inconsistentes.
- Leitura de arquivos verifica **todos** os registros que apontam ao endereço: documentos, fotos, treinamentos, evidências, auditorias e fichas EPI. Referência duplicada visível não libera conteúdo também ligado a outra filial. Arquivos sem referência não ficam disponíveis por mera posse do endereço.
- Novos uploads exigem `owner_id` do usuário e vínculo autorizado no endereço. Documentos de empresa passam a usar `empresa/<filial>/…` em `shared.tsx`; nenhuma referência antiga foi renomeada. Auditorias provisórias ficam privadas até o cadastro do vínculo.
- As fichas EPI mantêm o acesso por colaborador e os bloqueios de alteração/exclusão; fotos do catálogo mantêm o acesso anterior. Outros buckets/módulos não foram modificados.
- Nenhum helper novo tem execução anônima. Helpers de autorização retornam somente booleanos para o usuário atual; não retornam salário, banco ou conteúdo protegido.

### 12.2 Arquivos e verificação

- Migrações aplicadas: `0135_rh_folha_sigilo_filiais.sql`, `0136_rh_documentos_sigilo_filiais.sql`, `0137_rh_documentos_vinculo_autorizado.sql`, `0138_rh_arquivo_todos_vinculos.sql`; tipos e histórico de migração regenerados pela ferramenta.
- Aplicação: `src/components/folha/dados.tsx` (consulta dos cabeçalhos) e `src/components/sgg/shared.tsx` (filial nos novos endereços de documentos da empresa).
- Testes: 34 verificações SQL de folha, 22 de documentos/vínculo/arquivo duplicado e 3 de matriz/filial ativa/negação expressa; todas com rollback. Incluem analista/gestor/fiscal e preservação de admin/gerente geral, além de overrides de folha em perfis sem concessão padrão.
- API real: 8 testes passaram com analista temporário de Belém; exatamente **5 linhas salariais autorizadas**, cabeçalhos sem observações, nenhuma importação/auditoria consolidada, PDF próprio aberto, documento externo oculto, download/link externo negados, atualização/exclusão recusadas e anônimo sem acesso.
- Tela real em celular de **384 × 681**: folha autorizada consultada; documento de empresa cadastrado pela tela, relido após recarregar e PDF baixado/aberto. Nenhum erro de execução. Não houve medição de desempenho nem nova conferência visual de todas as telas em computador.
- 51 testes existentes de folha/importação/SGG/ASO passaram; build do preview sem erros.
- Limpeza: dois PDFs temporários e suas referências removidos; permissões, acessos, papéis e logs de permissão relativos à conta descartável removidos. Fixtures SQL revertidas; checksum dos funcionários da folha antes/depois permaneceu igual.

### 12.3 Limites preservados

Não mudaram: nomes de tabelas/colunas/campos/tipos existentes, assinatura das funções, permissões padrão dos perfis, usuários reais, salários, contas bancárias, colaboradores/vínculos, originais, deduplicação, importadores, fórmulas, etapas de fechamento, prazos/resultado de ASO, escalas, EPI ou regras de outros módulos.

O papel global `admin`, gerente geral e acesso matriz continuam sujeitos à regra global preexistente; não foi inventado um papel RH/TI nem removido o bypass administrativo. Acesso próprio/equipe e segregação por tipo documental exigem o vínculo formal futuro da seção 6. URLs já assinadas não são revogadas retroativamente: expiram no prazo anteriormente concedido. Não há promessa de sigilo contra quem já tinha baixado um arquivo.

Roteiros e indicadores globais existentes podem interpretar listas consolidadas ocultas como vazias para um usuário restrito; esse estado **não certifica** ausência de pendências da empresa. A diferenciação visual de conferência local/global fica registrada no backlog, sem alterar cálculos nesta correção de acesso.