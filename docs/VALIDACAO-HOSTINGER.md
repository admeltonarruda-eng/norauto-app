# Resultado de validação Node/Nitro

## Evidências desta rodada

- Node 22.23.5, npm 10.9.9, Windows.
- Dependência runtime @lovable.dev/mcp-js 3.6.2 declarada: rotas existentes a importam; plugin de build Lovable não foi restaurado.
- npm install seguido de npm ci completo: saída 0, 1.026 pacotes. Resolução de ajv-formats: 2.1.1 na raiz e 3.0.1 aninhado no SDK MCP.
- Nove testes de configuração/helper: passaram, sem skips.
- Build padrão alcançou cliente e SSR; Nitro final esgotou heap próximo de 4 GB.
- Nova execução com NODE_OPTIONS=--max-old-space-size=5120: build completo passou, saída 0; .output/server/index.mjs e nitro.json gerados.
- Servidor de produção Node iniciado localmente na porta 3002: tela Entrar | Norauto Gestão renderizada; log do servidor sem erros na consulta.
- Navegador: logotipo em /__l5e/assets-v1/.../logo_norauto.png retornou 404. Repositório contém descritor .asset.json, não o PNG original. Não foi inventada imagem substituta.

## Limites e liberação

O heap de 5 GB foi aplicado somente ao processo local. Confirmar recursos do executor Hostinger antes de configurar NODE_OPTIONS no build remoto; não alegar que a hospedagem oferece essa memória. Aumentar heap não altera autenticação, tipos ou regras de negócio.

Login autenticado, OAuth/MCP, IA, e-mail, cron e demais integrações não foram homologados. Typecheck integral não foi executado nesta rodada. Assets originais devem ser recuperados de fonte autorizada. Nenhum deploy, merge em main ou alteração de banco foi executado. Última consulta API Hostinger retornou 401.

Este resultado atualiza os bloqueios anteriores em DEPLOY-HOSTINGER.md e HOSTINGER-BUILD-FIX.md: lockfile e instalação foram corrigidos, build e startup locais passaram com o limite indicado; publicação remota continua pendente. Arquivos de versão e árvore de rotas são regenerados pelo build, não devem ser usados como prova de publicação.
