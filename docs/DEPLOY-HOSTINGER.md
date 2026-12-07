# Deploy automático — Hostinger Node/Nitro

## Escopo e estado

Este é o procedimento canônico de hospedagem da aplicação. Destino solicitado: `norauto-log.com`; repositório `admeltonarruda-eng/norauto-app`. A branch `fix/hostinger-nitro-build` é de revisão, não a branch de produção por padrão. O usuário informou que a hospedagem usa `main`.

A documentação está direcionada à Hostinger; isso **não significa homologação operacional**. Na validação desta entrega: Node portátil 22.23.5 e npm 10.9.9 funcionaram; `npm ci` falhou porque o lockfile é inválido; a regeneração foi bloqueada pelas permissões da ferramenta; testes, build e startup não foram aprovados. A última consulta ao conector Hostinger retornou HTTP 401. Não houve publicação nesta revisão documental.

Hospedagem não equivale a migração de banco, autenticação, armazenamento, IA, e-mail ou scheduler. Esta branch conserva integrações e identificadores anteriores; configurá-los conforme o código e verificar compatibilidade com Node, sem presumir serviços gerenciados disponíveis na nova hospedagem.

## 1. Configuração de build

Conferir no hPanel do site exato, sem substituir conteúdo de outro domínio:

| Campo | Valor esperado |
|---|---|
| Origem | Integração GitHub autorizada para o repositório acima |
| Branch de produção | `main`, após revisão e homologação |
| Framework | Nitro |
| Node | 22.x |
| Gerenciador | npm, incluindo dependências de desenvolvimento no build |
| Raiz | `./` |
| Comando | `npm run build` |
| Saída | `.output` |
| Entrada relativa à saída | `server/index.mjs` |
| Entrada no repositório após build | `.output/server/index.mjs` |
| Assets | `.output/public` |

Esses valores decorrem de `vite.config.ts` e da configuração informada pelo usuário; não são confirmação do estado atual do painel. Não publicar apenas arquivos estáticos em `public_html`: a aplicação exige servidor Node persistente. Conferir porta, bind, proxy HTTPS, logs, reinício e recursos disponíveis na hospedagem. Não fixar porta pública arbitrária nem colocar preset de outra plataforma no ambiente.

O script `start` não existe nesta branch. Para verificar o artefato, usar diretamente a entrada Node; não recomendar `npm start` até haver alteração correspondente no package.json.

## 2. Variáveis e integrações

Usar o inventário de nomes no [README](../README.md#5-variáveis-de-ambiente) e conferir os pontos de leitura no código. Variáveis `VITE_*` podem integrar o JavaScript público e precisam existir durante o build; alteração exige rebuild. Service role, tokens e segredos de cron nunca recebem prefixo `VITE_`.

Configurar valores privados somente no ambiente protegido da hospedagem, sem chat, screenshots, documentação, commits ou logs. A presença de três variáveis no painel não comprova cobertura de todas as integrações. Não substituir projeto Supabase ou credenciais por conveniência de acesso.

Nomes como `LOVABLE_API_KEY`, `LOVABLE_SEND_URL` e `LOVABLE_CRON_SECRET` ainda refletem código existente: não renomeá-los para HOSTINGER_* sem migração funcional. OAuth/MCP, IA, e-mails, SharePoint, Monday e agendamentos exigem homologação separada; o deploy não os ativa automaticamente. Callbacks e destinos de QR/e-mails também não devem ser alterados em massa.

## 3. Validação antes de habilitar automação

Usar checkout limpo do commit candidato, sem reutilizar node_modules ou artefatos antigos. Com Node 22 e npm disponíveis, executar sequencialmente:

```powershell
npm ci
```

```powershell
node --test tests/hostinger-config-regression.node.test.mjs
```

```powershell
npm run typecheck
```

```powershell
npm run build
```

```powershell
node .output/server/index.mjs
```

Executar também os testes dos módulos afetados. O teste Hostinger é estático e não comprova build ou runtime. Instalação com `--ignore-scripts` é diagnóstico limitado, não equivalente à instalação completa. Parar no primeiro gate reprovado; não usar `npm install` para esconder lockfile inválido nem `--force` para simular aprovação.

Verificar pelo navegador a tela esperada, assets sem 404, rotas profundas e comportamento de login/rotas protegidas. Não disparar robôs, mensagens ou escritas reais para um smoke test. Conferir logs e manifesto de versão do commit, sem assumir que um 200 ou tela antiga corresponde ao novo build.

## 4. Integração GitHub e deploy por push

1. No hPanel, selecionar o Web App/site correto e importar/conectar o repositório GitHub autorizado.
2. Conferir a branch monitorada e a configuração da seção 1. Habilitar implantação automática somente após os gates de validação e uma recuperação conhecida.
3. Trabalhar em branches de revisão; abrir PR e revisar as alterações antes de promover para `main`. Criar PR não mescla código. Merge/push na branch monitorada pode disparar deploy imediatamente.
4. Cada push na branch configurada aciona a integração, conforme documentação oficial. Conferir o commit que a Hostinger efetivamente clonou.
5. Acompanhar a implantação até sucesso ou falha. Estado queued/running não significa publicado. Em falha, ler o erro terminal, corrigir na branch e repetir após validação; não repetir cegamente o mesmo commit.
6. Após sucesso do build, verificar HTTPS, tela, assets, rotas, logs e versão servida no domínio. Registrar commit, horário e resultado sem segredos.

**CI e hospedagem são controles distintos.** O workflow atual `.github/workflows/testes-robos.yml` usa Bun e não implementa build Hostinger nem deploy. Não há evidência de que o auto-deploy espere checks GitHub. Configurar e verificar checks obrigatórios/proteção de branch antes de tratar CI como gate de merge; isso não impede necessariamente deploys de pushes diretos se forem permitidos.

## 5. Diagnóstico e recuperação

- **ERR_MODULE_NOT_FOUND na configuração:** conferir imports e manifestos do commit clonado; ver [correção de build](HOSTINGER-BUILD-FIX.md).
- **npm ci / JSON inválido:** regenerar e versionar lockfile válido a partir do package.json, verificar sincronismo e instalação limpa. Não modificar o lock manualmente para fingir sucesso.
- **OOM:** registrar fase, memória e saída; verificar recursos/otimização antes de aumentar heap, sem considerar assets parciais um build aprovado.
- **401 do conector:** revisar autenticação privadamente; não comprova falha do aplicativo nem ausência do site. Não contornar controles lendo credenciais.
- **Build aprovado, erro no domínio:** verificar variáveis runtime, logs, porta/proxy, assets e compatibilidade de integrações. Não expor corpos com dados privados.
- **Push sem deploy:** conferir branch monitorada, autorização GitHub e automação habilitada no painel; não confundir workflow GitHub com implantação Hostinger.

Antes de produção, conferir se o painel disponibiliza uma versão anterior válida e como restaurá-la. A documentação oficial descreve rollback com retenção limitada; não presumir backup completo ou retenção ilimitada. Registrar commit conhecido e tratar rollback de código separadamente de banco/variáveis. Nunca aplicar downgrade de schema como parte automática de recuperação do aplicativo.

## 6. Pendências técnicas desta branch

| Pendência | Consequência |
|---|---|
| package-lock.json inválido | Instalação limpa não aprovada |
| build/startup não executados com sucesso | Release não homologada |
| script build:vercel e wrapper tooling/validate-release.mjs legados | Não usar essa tarefa para Hostinger; o typecheck usa outra tarefa do mesmo helper |
| tests/build-vercel.node.test.mjs incompatível com funções removidas | Suíte antiga precisa ser reconciliada, não alegar todos os testes aprovados |
| wrangler.jsonc e bun.lock legados | Não representam o contrato de build npm/Nitro; não removidos por documentação |
| Workflow sem build npm/gate comprovado | Automação segura não homologada |
| Integrações gerenciadas anteriores ainda no código | Compatibilidade e agendamento Node precisam ser verificados |
| Último acesso Hostinger 401 | Estado remoto/automação não verificados |

Resolver essas pendências requer alterações e validação próprias; este guia não afirma que foram resolvidas. Publicação não inclui migrations, DNS, ativação de jobs, limpeza de locks ou envios sem autorização específica.

## Referência oficial

[Hostinger — How to deploy a Node.js website](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/) — consultada nesta revisão para integração GitHub, deploy por push, versões Node e variáveis. A tabela Nitro acima é específica do projeto; não foi inferida de configuração genérica do provedor. Registros datados de outras plataformas são evidências históricas, não o procedimento atual.
