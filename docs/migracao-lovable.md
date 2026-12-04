# Migração para infraestrutura própria — preparação local

## Destino aprovado
Cloudflare Workers em conta própria, Supabase atual preservado e IA direta Anthropic. Dados, usuários, UUIDs, arquivos, RPCs, RLS e auditoria não devem ser recriados nem alterados para facilitar a migração. Não publicar, enviar mensagens, executar IA paga, ativar robôs ou cancelar o Lovable sem autorização específica.

## Estado desta primeira entrega
A configuração Vite passa a compor plugins oficiais explicitamente, sem o preset `@lovable.dev/vite-tanstack-config`. A entrada `src/server.ts` e seu contexto de segundo plano são preservados. **O plugin e o runtime MCP Lovable ainda são necessários**: suas rotas são geradas e não serão apagadas ou reimplementadas silenciosamente. Portanto, o build ainda não é totalmente independente.

Bun 1.4.5 é o gerenciador escolhido, preservando as suites `bun:test`; npm pode executar um Bun temporário se ele não estiver instalado. O lockfile atual e o package-lock legado ainda precisam ser reconciliados com uma instalação limpa antes de qualquer declaração de reprodutibilidade.

## Ambiente local seguro
Vite lê apenas `.local-env/.env.development` (e arquivos do mesmo diretório por modo), não o `.env` da raiz. Criar esse arquivo a partir de `.env.example` e usar somente backend local/de teste com dados sintéticos. Não copiar chaves de produção. Builds usam `.local-env/.env.production`; segredos do Worker precisam de configuração separada e autorizada na hospedagem.

A alteração de `envDir` impede o carregamento automático do `.env` raiz pelo Vite; não é sandbox de rede. Não iniciar com credenciais reais exportadas no shell ou serviços ativos. Não executar a suite completa indiscriminadamente: há testes de integração que usam rede e podem gravar fixtures.

**Atenção:** o `.env` já está rastreado no Git. Acrescentar regras ao `.gitignore` não o remove do histórico nem do índice. O conteúdo não foi lido nesta preparação. Antes de compartilhar/push, revisar a classificação das variáveis por processo seguro e, se houver segredos, removê-los do rastreamento e rotacioná-los com autorização. Não apagar o arquivo local.

## Verificação local
- `bun run typecheck`: TypeScript, sem migrações.
- `bun --no-env-file run test:unit:bun`: amostra offline de permissões de robôs, faturamento e medições automáticas; desabilita o carregamento automático de `.env` também no processo pai. Usar `bun --no-env-file` igualmente antes de `run dev`, `run build` e `install`; a configuração Vite sozinha não impede Bun de carregar o ambiente antes dela.
- `bun run test:unit:vitest`: amostra offline isolada da configuração Vite e do `.env` raiz. Não equivale à regressão completa.
- `bun run build`: ainda depende do plugin/runtime MCP transitório; não executa deploy.
- `bun run lint`: auditoria estática; registrar falhas existentes sem ocultá-las.

A variável de conexão administrativa do Drizzle foi renomeada para `DATABASE_MIGRATION_URL`. Não executar migrações: o schema Drizzle é vazio e as migrações pressupõem uma base anterior. O Git não substitui backup completo e ensaio de restauração. Storage exige backup dos bytes além dos metadados.

## Verificação desta preparação
- `git diff --check`: passou.
- Manifesto JSON: válido; preset de build removido do manifesto.
- Bun 1.4.5 temporário, amostra offline: **42 testes passaram, zero falhas**, em três arquivos.
- Vitest instalado: **17 testes passaram em quatro arquivos**. A tentativa anterior via npm temporário falhou antes da execução.
- Instalação de dependências terminou com exit code 0, scripts de pacotes desabilitados e sem salvar lockfile. Isso não comprova instalação limpa independente: o lockfile antigo foi mantido e ainda contém URLs proprietárias. O Bun informou carregamento automático de `.env`; valores não foram exibidos. Próximas execuções devem usar `--no-env-file`.
- TypeScript passou com limite de heap de 4 GB após a primeira execução falhar por memória (~2 GB). Script `typecheck` atualizado; repetição após adaptação MCP também passou (exit code 0).
- Corrigida a entrada do hook `configResolved` do plugin MCP com `path.resolve(config.root)`, sem alterar config compartilhada, node_modules ou rotas geradas manualmente. Teste direto do hook passou e o build ultrapassou esse bloqueio. Esta correção é transitória e não elimina o SDK Lovable.
- Build local completo passou (exit code 0), gerando `dist/server` e `.wrangler/deploy/config.json`. A colisão de `https` foi tratada por hook de resolução restrito ao servidor; o alias em `environments.ssr` foi removido por incompatibilidade de tipos. O build iniciado antes da preparação de staging não valida o novo ambiente de homologação. Há avisos de APIs depreciadas e chunks grandes. Não houve publicação nem validação do aplicativo em execução.
- Lint das três configurações alteradas passou após formatação; não foi executado lint completo. Browser ainda não validado.
- Nenhuma conexão de aplicação, backup, migração de dados, publicação ou envio externo executado.

O checklist de contas e permissões está em [contas-migracao.md](contas-migracao.md).

## Contas confirmadas pelo usuário
O usuário informou que já utiliza Microsoft 365/Outlook e ainda precisa criar a conta Cloudflare. Avaliar Microsoft Graph para envio transacional, sujeito a consentimento, controle da caixa remetente e restrições do tenant; isso não comprova que permissões ou envio estejam configurados. Graph não substitui automaticamente supressões, logs e idempotência do serviço anterior: essas garantias continuam obrigatórias no adaptador. Não solicitar senhas/chaves no chat.

## Próximos gates da migração
1. Confirmar controle independente e backup restaurável do Supabase atual, sem presumir que precisa transferir o banco.
2. Substituir geração/runtime MCP e OAuth Lovable; preservar token do usuário, consentimento e RLS. Retirar broker de preview apenas com regressão de login/refresh/logout.
3. Migrar os três padrões de IA para o SDK oficial Anthropic, preservando schemas, evidências, ferramentas, protocolo de streaming da UI e confirmação humana por botão/RPC.
4. Definir provedor de e-mail e controle do remetente/DNS; preservar supressão, logs e idempotência. Configurar Auth SMTP separadamente.
5. Criar acesso Graph autorizado (verificar suporte de workbook ao fluxo OAuth), WhatsApp/webhook próprio e captura de tickets independente. Preservar inbox, assinatura, deduplicação e retries.
6. Preparar Cloudflare, endereço público e callbacks. URL atual e QR codes distribuídos dependem do domínio Lovable; mudar constante não corrige QRs impressos.
7. Transferir agendas reais só após inventário; parar os antigos antes de ativar novos. `waitUntil` não é fila durável.
8. Validar matriz de acesso (admin/filial/motorista/externo/anônimo), arquivos privados, propostas Nora e liberações BM. Cortar tráfego somente com autorização.

## Rollback
Rollback de código, tráfego e executores mantendo o mesmo banco e os dados novos. Não restaurar snapshot antigo por cima de produção como rollback. Revogar dependências Lovable somente depois da validação e da janela de estabilização acordada.
