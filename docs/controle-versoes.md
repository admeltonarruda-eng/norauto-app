# Controle visual de versões do Norauto

> **Registro histórico das validações, com orientação funcional de versões.** Os resultados datados e as referências à Vercel abaixo são históricos; não comprovam a publicação atual. O comando `build:vercel` citado no histórico **não deve ser executado para Hostinger**. Para o deploy atual na Hostinger, consulte [DEPLOY-HOSTINGER.md](DEPLOY-HOSTINGER.md).

Implementação local inicial em 04/12/2026. Referência antiga confirmada pelo usuário naquela etapa, preservada apenas como proveniência histórica: https://norauto-app-alpha.vercel.app/. O endereço-alvo informado para a Hostinger é `norauto-log.com`; este ajuste documental não verificou sua disponibilidade, o deploy nem o manifesto de versão nesse endereço. O endereço antigo em `URL_PUBLICA` não foi alterado, pois afeta QR codes e comunicações, fora do escopo desta edição. A origem fixa de produção mencionada no uso funcional abaixo depende da configuração efetiva do aplicativo; esta documentação não a redireciona nem comprova que já aponte para a Hostinger.

## Uso visual

A nova tela fica em Administração → Versões do sistema, caminho `/versoes`. O cabeçalho contém selo clicável com versão e oito caracteres da impressão digital, quando disponíveis. A tela compara hashes completos e mostra mesmo código, código diferente ou não verificável. Data, versão declarada e commit isoladamente não determinam igualdade. Build IDs diferentes podem corresponder ao mesmo conteúdo.

Na cópia local, execute `npm run version:generate`. O gerador atualiza `src/generated/system-version.json` e `public/version.json` com a mesma identificação. Na tela publicada, carregue o `public/version.json` local para comparar com o build aberto, ou abra a tela local e consulte a publicação. O JSON enviado pelo usuário é rotulado como evidência manual, sem autenticar sua procedência. O navegador também pode consultar a origem fixa de produção, sem cookies/token, com cache desabilitado e timeout. Falha de rede, CORS ou manifesto não é prova de versão antiga.

Não há envio automático de código, commit, push, deploy, consulta ao banco ou execução de migrations nesta tela. Metadados de versão são públicos; a rota visual usa a área autenticada já existente e não executa operações administrativas. Nenhuma permissão de banco nova foi criada.

## Como identificar uma entrega

A versão declarada inicial é 1.0.0, apenas marco do novo mecanismo, sem alegar que esse foi o número de versões passadas. Altere `tooling/versions/release.json` para a próxima versão aprovada e registre mudanças num documento de release revisado. O fingerprint detecta alterações mesmo se alguém esquecer de incrementar o número. O gerador também aceita `--release`, `--env` e `--commit` com valores públicos explícitos; não infere commit da pasta sem .git. Não há histórico automático nem rollback nesta primeira entrega; preserve os JSONs de cada release no processo de publicação.

O plugin de Vite gera a identificação antes de resolver os imports do build. O processo falha se arquivos cobertos estiverem ilegíveis: não há fallback de produção para hash parcial. No desenvolvimento, o hash é snapshot da inicialização; alterações posteriores exigem regeneração/reinício. Não é monitor contínuo da pasta do Claude.

## Escopo do hash

SHA-256 determinístico de nomes relativos ordenados e conteúdo com enquadramento de comprimento; texto normalizado em LF, binários byte a byte. A lista explícita inclui fontes, arquivos públicos, SQL versionado, configurações selecionadas, manifests/lockfiles de dependências e o mecanismo de geração. Exclui segredos, .env, .git, node_modules, cópias ocultas, backups, testes, documentação, routeTree gerada e os próprios manifestos. Extensões e configurações novas exigem manutenção da lista. Mesmo hash comprova igualdade apenas desse conjunto, não de dados do banco, SQL efetivamente aplicado, segredos, flags de ambiente ou dependências realmente instaladas. Não é assinatura criptográfica de procedência.

## Atualização da tentativa no Windows — 04/12/2026

Na nova execução no host Windows, o plugin gerou os dois manifestos sem EINVAL, com sourceHash `0e2a32b488807611511cb64f1d729993347f7c0d1bd886c30f83dd58a9c18b16` e release declarada `1.0.0`. A inicialização do preview regenerou os metadados, mantendo a impressão digital. Build e validação visual não foram aprovados e não houve publicação. A consulta a `/version.json` na origem de referência retornou HTTP 404 sem corpo recuperado; a versão publicada continua não verificável nesta tentativa. Detalhes dos testes, memória e autenticação em [validação de publicação](validacao-publicacao-2026-12-04.md).

## Resultado e bloqueios da tentativa anterior

18 testes offline passaram: determinismo, normalização Windows/Linux, mudanças relevantes, exclusões, symlinks, limites, manifestos idênticos, comparação, validação e consulta HTTP simulada. Comando: `npm run version:test` (equivale a `node --test tests/system-version.node.test.mjs tests/system-version-ui.node.test.mjs`). Nenhuma rede é usada pelos testes.

A geração real foi tentada e falhou ao abrir `bun.lock` com EINVAL no mount desta sessão. Foram deixados placeholders explícitos com hash/data/build nulos e status unverified; o validador os recusa como prova de igualdade. Não foram excluídos arquivos difíceis para fabricar um hash. Para resolver, disponibilize os arquivos cobertos integralmente na pasta local e rode o comando no host. Pode haver outros arquivos indisponíveis após o primeiro erro; não houve download em massa.

A consulta externa pela ferramenta web foi bloqueada pela allowlist de rede antes da confirmação da URL Vercel. Nenhuma identificação do site publicado foi recuperada nesta sessão. Não há conclusão sobre igualdade ou diferença atual. O usuário pode liberar o host exato nas configurações de rede ou fornecer o JSON público da publicação. Uma publicação anterior sem este mecanismo não terá identificação verificável até receber uma entrega que inclua os manifestos.

Não foram executados build, dev server, geração TanStack de rotas ou typecheck integral, devido aos bloqueios locais já encontrados. O novo arquivo de rota precisa da geração normal do routeTree pelo plugin do projeto; não houve edição manual do arquivo gerado. Navegação e renderização autenticada ainda precisam ser testadas. A prévia HTML entregue é ilustrativa do estado real não verificado, não captura do app. A ferramenta de screenshot da prévia não encontrou painel aberto e não produziu imagem.

## Preparação posterior do envio

Os testes do gerador foram separados entre verificações determinísticas (metadados de symlink e EACCES simulados nos caminhos de fixture) e verificações reais dependentes da plataforma. Skips específicos do Windows não comprovam execução dos casos reais. Nenhuma regra de produção foi relaxada. O helper `tooling/validate-release.mjs` entrou na lista explícita do fingerprint porque configura a execução do build. `npm run typecheck` e `npm run build:vercel` são entradas portáveis com heap de 3.072 MB por processo, para execução sequencial. A preparação não aprova o build nem publica; resultados finais em [preparação de envio](preparacao-envio-2026-12-04.md).

## Fontes locais

[Tela](../src/routes/_app/versoes.tsx), [selo](../src/components/VersaoSistema.tsx), [validação e comparação](../src/lib/system-version.ts), [gerador](../tooling/versions/system-version.mjs), [rótulo da release](../tooling/versions/release.json), [configuração Vite](../vite.config.ts) e [prévia estática](previa-controle-versoes.html).
