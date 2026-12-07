# Validação para publicação — 04/12/2026

> **Registro histórico — 04/12/2026.** Autorizações, tentativas, comandos, resultados e URLs abaixo registram aquela etapa; não constituem autorização atual nem confirmação da produção. As instruções de login, build, preview e publicação na Vercel são **históricas: não executar para Hostinger**. Para o deploy atual na Hostinger, consulte [DEPLOY-HOSTINGER.md](DEPLOY-HOSTINGER.md). As evidências e os bloqueios originais foram preservados.

O usuário autorizou validar e publicar na Vercel em https://norauto-app-alpha.vercel.app/, sem migrations automáticas. As alterações funcionais já estão nos arquivos locais. Não houve publicação nesta etapa: a validação obrigatória da entrega foi bloqueada.

## Resultado executado

Foram executados sete arquivos de regressão offline com Node: `tests/system-version.node.test.mjs`, `tests/system-version-ui.node.test.mjs`, `tests/posto-cascao.node.test.mjs`, `tests/posto-cascao-ui.node.test.mjs`, `src/lib/fatura-posto.regression.test.mjs`, `src/lib/fatura-arquivo.regression.test.mjs` e `src/components/abastecimento/fatura-posto-fluxo.test.mjs`. Resultado: 97 testes passaram, zero falhas. Incluem funções puras, HTTP/PDF simulados e contratos estáticos de UI. Não equivalem a build, typecheck, navegador ou testes de banco.

`npm run build` foi tentado: falhou antes de compilar com `vite: Invalid argument`. O typecheck por `node node_modules/typescript/bin/tsc --noEmit` também foi tentado: falhou com EINVAL ao abrir o entrypoint. `node tooling/versions/system-version.mjs` falhou ao abrir bun.lock com EINVAL. Nenhum hash parcial foi gerado. Os placeholders de versão continuam explicitamente não verificáveis.

A pasta selecionada não contém .git. Não há CLI Vercel disponível no ambiente de execução desta sessão. Não foi inspecionado armazenamento de credenciais nem copiado conteúdo de .env. Não foram instaladas dependências ou feitas consultas diretas por HTTP via shell. A versão publicada não foi verificada.

## Condições históricas para continuar na Vercel — não executar para Hostinger

Na pasta do projeto no Windows, disponibilizar integralmente os arquivos no dispositivo, por exemplo com a opção do OneDrive “Sempre manter neste dispositivo”. Isso pode baixar muitos arquivos e deve ser uma ação consciente do usuário; esta sessão não iniciou download em massa. Se necessário, usar uma cópia local não sincronizada fornecida pelo usuário, preservando a fonte original.

Com arquivos e dependências acessíveis, executar a geração de versão, os testes Vitest específicos de financeiro/chamados/manutenção/tarefas/QR/pneus, o typecheck e o build. Validar o registro da rota /versoes e o fluxo visual em navegador. Corrigir falhas antes de publicar, não ignorá-las ou omitir arquivos da impressão digital para forçar sucesso.

A1 (isolamento geral de sessão/filial) não foi implementado nesta conversa; R1 tem apenas contenção local, não RPC atômica. As demais alterações locais não foram integralmente validadas pelo Vitest. Não apresentar o plano geral como concluído. A prévia Cascão é documental, com importação bloqueada para códigos e documentos mistos sem granularidade.

Para publicar, disponibilizar um meio de deploy autorizado (conector, sessão de ferramenta aprovada ou processo do usuário no projeto Vercel correto), sem transmitir senhas/tokens no chat. Após os testes, usar primeiro preview e verificar a identificação publicada antes de promover para o domínio confirmado. Aplicação de SQL, migração de plataforma e alteração de destinos de QR/e-mails exigem escopo separado.

## Estado da tentativa anterior

Arquivos locais preservados. Sem commit, push, deploy, alterações no banco ou acionamento de robôs/e-mails. Publicação permaneceu pendente. A documentação de [controle de versões](controle-versoes.md) e a [validação Cascão](validacao-posto-cascao-2026-12-04.md) detalham o escopo e limites das mudanças.

## Nova tentativa no Windows — 04/12/2026

A solicitação de publicação foi retomada no host Windows. Os bloqueios EINVAL anteriores não se reproduziram: Node, npm, Vitest e Vite executaram e o plugin gerou uma impressão digital real. Isso não significa aprovação da entrega ou publicação.

### Validações executadas

- Oito arquivos Node (os sete da tentativa anterior mais `tests/build-vercel.node.test.mjs`): **99 passaram e quatro falharam**, total 103. Três falhas foram EPERM ao criar symlinks no Windows; a quarta esperava EACCES após `chmod(0)`, mas o arquivo continuou legível. Não foram alterados testes, permissões do Windows ou exclusões do hash para contornar os resultados.
- `tests/vitest-a4-a6-completude.config.ts`: **19 passaram**.
- `tests/vitest-a7-financeiro-entrega.config.ts`: **26 passaram**.
- `tests/vitest-qr-pneus-contencao.config.ts`: **69 passaram**.
- `tests/vitest-frota-clientes.config.ts`: **120 passaram**.
- `tests/vitest-robos-confiabilidade.config.ts`: **23 passaram**.
- `tests/vitest-abastecimento-ui.config.ts`: **três passaram**.
- `vitest.fatura-posto.config.ts`: **21 passaram e dois falharam**. Em `src/lib/fatura-posto.functions.test.ts`, o primeiro teste não encontrou a chamada esperada do mock de middleware; o segundo recebeu um ZodError síncrono de limite de texto. A causa raiz não foi diagnosticada; esses resultados não comprovam, isoladamente, falha da autorização em produção.
- Total dessas execuções: **380 passaram, seis falharam** (386 testes). São verificações offline; não validam RLS real, segredos, migrations ou fluxos autenticados em produção.
- Typecheck `node node_modules/typescript/bin/tsc --noEmit`: **não concluído**, saída 134 por `JavaScript heap out of memory`, próximo do limite de 2 GB. Log em `.claude/publicacao-typecheck-20261204.log`.
- Build `VERCEL=1 NITRO_PRESET=vercel npm run build`: iniciou a compilação, gerou manifesto e concluiu cliente, mas o log final registra **JavaScript heap out of memory na etapa SSR**, próximo de 2 GB. O processo controlador foi posteriormente interrompido; não há build aprovado. Log em `.claude/publicacao-build-20261204.log`. Artefatos anteriores em `.vercel/output` não são prova de build atual.
- Preview `norauto-local`: iniciado pela ferramenta de navegador; não apresentou conteúdo utilizável. Logs registraram `ECONNRESET`, HTTP 500 e `h3 swallowed SSR error`; a rede também registrou conexão recusada. Preview encerrado. Fluxos visuais não validados e causa raiz não diagnosticada.

### Identificação local e acesso de publicação

O plugin de versão gerou `public/version.json` e `src/generated/system-version.json`, com release declarada `1.0.0` e sourceHash `0e2a32b488807611511cb64f1d729993347f7c0d1bd886c30f83dd58a9c18b16`. A inicialização do preview regenerou os metadados; a impressão digital permaneceu igual. Não há commit porque esta pasta não tem `.git`. Manifesto local não comprova build final nem código publicado.

`npx --yes vercel@latest whoami` retornou **Logged out**. Não existe `.vercel/project.json`; o destino exato ainda precisa ser vinculado e confirmado na conta autorizada. A tentativa de abrir `vercel login` no terminal foi negada pelas permissões da sessão. Não houve tentativa de contornar a recusa, ler credenciais armazenadas ou criar deploy temporário em outro destino.

A consulta web a `https://norauto-app-alpha.vercel.app/version.json` retornou HTTP 404 sem corpo recuperado. Não foi possível verificar a identificação publicada; isso não comprova ausência do aplicativo nem igualdade/diferença com a cópia local.

### Pendências históricas para publicar na Vercel — não executar para Hostinger

Resolver/validar as falhas de teste, concluir typecheck e build, validar o preview e disponibilizar login autorizado da Vercel. Em seguida, confirmar o projeto existente e suas variáveis, publicar primeiro em preview e verificar o manifesto antes de promover para produção. Permanecem fora do escopo migrations automáticas, mudança dos destinos de QR/e-mails e acionamento manual de robôs.

**Resultado: publicação não realizada. Sem commit, push, alterações no banco ou acionamento de robôs/e-mails.**

## Preparação posterior para envio

Foi produzido rascunho bloqueado de patch sobre a revisão remota, sem commit/push. As correções de testes passaram: 396 testes aprovados, zero falhas, quatro skips de plataforma; incluem validação determinística de links/EACCES sem relaxar produção. Typecheck com heap de 3 GB foi interrompido por memória física livre próxima de 0,3 GB, sem aprovação; novo build não iniciado. Dois arquivos offline permanecem ilegíveis e explicitamente ausentes do rascunho. A identificação local foi regenerada. Resultados, hashes, exclusões e critérios para completar o envio estão em [preparação de envio](preparacao-envio-2026-12-04.md).
