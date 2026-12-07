# Correção do carregamento da configuração de build na Hostinger

## Causa

O build do commit c272cf6 parou ao carregar vite.config.ts: o arquivo importava
@lovable.dev/mcp-js/stacks/tanstack/vite, mas o pacote não estava declarado em
package.json. Não se trata dos avisos npm de depreciação.

## Alteração isolada

A configuração passa a usar diretamente os plugins Vite, TanStack Start, React,
Tailwind, tsconfigPaths e Nitro já declarados no projeto. O wrapper Lovable e o
plugin MCP deixam de ser carregados pela configuração. Nenhum pacote foi
adicionado ou removido; package.json e package-lock.json permanecem inalterados.
Esta alteração não migra integrações da aplicação nem copia a versão local inteira.

Mantidos: entrada src/server.ts, geração do manifesto de versão, aliases de
entities e deduplicação React/TanStack. O destino passa explicitamente a Nitro
node-server, com saída .output/server/index.mjs e assets em .output/public.

## Validação necessária antes da publicação

Em instalação limpa com Node 22 e dependências de desenvolvimento disponíveis:

1. npm ci
2. node --test tests/hostinger-config-regression.node.test.mjs
3. npm run build
4. node .output/server/index.mjs

Os testes adicionados são estáticos: não comprovam compilação nem funcionamento
do artefato. Na preparação inicial, Node não estava disponível. Posteriormente,
Node portátil 22.23.5 e npm 10.9.9 foram preparados e testados. A instalação limpa
foi tentada no commit 3eedda4, mas npm ci falhou: package-lock.json não é JSON
válido (conteúdo após o fim do objeto, linha 18936). A regeneração e a execução
dos testes foram bloqueadas pela política da ferramenta; nenhum bloqueio foi
contornado. Build, startup e deploy continuam não homologados.

O procedimento operacional completo, incluindo implantação automática por GitHub,
variáveis e gates de liberação, está em [Deploy Hostinger](DEPLOY-HOSTINGER.md).
Esta revisão documental não corrige o lockfile nem migra integrações de runtime.

Configuração informada para Hostinger: Nitro, Node 22.x, raiz ./, comando
npm run build, saída .output, entrada relativa à saída server/index.mjs.
Não selecionar a branch de correção em produção antes de validar o build.

Este documento complementa o README sem declarar homologação de produção.
A branch não publica o site, não altera variáveis, DNS ou banco e não autoriza
merge automático. Outros erros podem aparecer quando a compilação avançar.
