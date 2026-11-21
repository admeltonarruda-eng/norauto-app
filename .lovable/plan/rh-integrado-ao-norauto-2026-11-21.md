# RH integrado ao Norauto

## Objetivo
Ampliar o RH existente até cobrir cadastro, portal do colaborador, férias, jornada, benefícios, admissão/desligamento, folha interna e documentos, preservando os módulos atuais. Implementação em incrementos pequenos, com aprovação e verificação de cada etapa.

## O que já existe
- Cadastro em `sgg_colaboradores`, associado a filial/contrato e utilizado por treinamentos, ASO, EPI, escalas, abastecimento e manutenção.
- Folha importada em `folha_competencias`, `folha_funcionarios`, lançamentos, rubricas, rateios e comprovantes. Os funcionários da competência já têm vínculo com o cadastro SGG; não são um segundo cadastro mestre.
- Usuários, perfis, permissões, filiais, centros de custo, documentos privados, exportação e componentes visuais compartilhados.

## Adaptações obrigatórias do documento
- Não criar novamente usuários, empresas, `user_roles`, centros de custo ou uma base paralela de colaboradores. Não renomear estruturas existentes.
- Usar o modelo de acesso atual por perfil × filial/CNPJ; não adotar `organizations`/`branches` legadas nem substituir os filtros existentes por um tenant novo. Toda extensão de RH terá vínculo de escopo verificável e proteção no banco.
- Vínculo do colaborador com a conta existente será explícito e auditado, sem associação automática por nome ou matrícula. Novas tabelas referenciarão `public.profiles` ou um UUID, não diretamente `auth.users`.
- Novas permissões de RH serão aditivas. Sigilo de salário, banco, dependentes e documentos pessoais exige regras próprias; não conceder acesso a esses dados apenas porque alguém já consulta o SGG. Matriz detalhada de colaboradores, gestores, RH e financeiro será apresentada antes de sua aplicação.
- Separar folha calculada internamente da folha importada: preservar valores e evidências históricos, com comparação e versão, nunca sobrescrever a origem.
- O documento indica período concessivo de férias de **11 meses**. Isso diverge do prazo geral de **12 meses subsequentes** da CLT; confirmar a referência aplicável antes de implementar. Um prazo interno antecipado pode ser alerta, não substituição do prazo legal.
- Jornada deve respeitar o acordo coletivo já registrado, não fórmulas genéricas que alterem as escalas. INSS/IRRF e regras rescisórias exigem tabelas legais por vigência e casos de teste aprovados antes do cálculo.
- Sem recriar login, sem transmissão eSocial, sem ponto oficial REP-P, sem assinatura ICP-Brasil e sem app nativo nesta versão.

## Etapas propostas
1. **Primeiro incremento: mapa de integração e permissões.** Inventário detalhado do RH/SGG/folha, campos reaproveitados e lacunas, matriz de acesso proposta e divergências do documento. Entregar `rh-integracao.md`, sem alterar dados, regras ou telas. Apresentar os arquivos e o escopo exatos do próximo incremento.
2. **Cadastro integrado.** Extensões aditivas para departamento, cargo, contatos, dependentes e dados bancários; vínculo auditado com conta/gestor e histórico. Primeiro a ficha administrativa, depois importação CSV com prévia e erros por linha. Desativação, nunca exclusão física.
3. **Portal do colaborador.** Início, meus dados, documentos, solicitações e benefícios; somente informações autorizadas da própria pessoa. Acesso administrativo permanece no menu atual. Vínculos individuais testados antes de disponibilizar o portal.
4. **Férias e ausências.** Períodos, saldos, solicitações, calendário e aprovações, com limites e regras legais verificadas; sem reflexo automático na folha importada.
5. **Jornada.** Controle interno de ponto, espelho, ajustes aprovados, banco de horas e fechamento; regras por contrato/acordo com testes de cálculo e bloqueio após fechamento.
6. **Benefícios e movimentações.** Catálogo, adesão/cancelamento, custos e checklists de admissão/desligamento, com alçadas e auditoria; revogação de acessos somente no fluxo aprovado, não por edição simples do cadastro.
7. **Folha interna.** Cálculo versionado por vigência, conferência, fechamento, rescisão e holerites privados; integração controlada com jornada/benefícios e comparação com importações existentes.
8. **Documentos e relatórios.** Templates, assinatura simples auditada, PDFs, CSV/XLSX e indicadores com base/período/fonte, utilizando os padrões já existentes.

Cada etapa será subdividida quando necessário; aprovação deste plano inicia **somente o incremento 1**, não autoriza mudanças de regra, migrações ou implementação simultânea de todo o RH.

## Verificação de cada incremento funcional
- Testes por perfil: próprio, equipe, filial autorizada e outra filial; tentativas diretas de acesso a salários e documentos.
- Auditoria de operações sensíveis com usuário, horário, antes/depois, sem possibilidade de adulteração por usuários do app.
- Estados vazio/carregando/erro e telas em 375px e 1440px.
- CSV/XLSX/PDF baixados e conferidos; cálculo testado com valores concretos e vigência, sem números inventados.
- Verificar o fluxo real com conta autorizada e dados adequados, registrando limitações quando a prova não for possível.
- Nenhuma alteração involuntária nos vínculos SGG/EPI/escalas/frota, comprovantes ou histórico da folha.

## Detalhes técnicos
Manter TanStack Start, componentes e tokens atuais. Operações internas protegidas por funções servidoras autenticadas e RLS; tabelas novas somente com grants explícitos, escopo e políticas. Mudanças de estrutura exclusivamente aditivas. Arquivos candidatos para etapas futuras: rotas e componentes de RH novos, helpers/testes de RH em `src/lib`, navegação/permissões centrais e documentação; a lista exata será informada antes de cada edição.