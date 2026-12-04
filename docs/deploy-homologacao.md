# Preparação de deploy — homologação

Nada foi publicado. A conta Cloudflare ainda precisa ser criada. Um build local completo anterior à configuração de staging passou; o build específico de homologação e o deploy ainda não foram validados. Os comandos abaixo são preparação, não comprovação de deploy.

## Proteções
- Worker separado `norauto-app-staging`; nenhum comando de produção adicionado.
- Endereços workers.dev, previews públicos e cron desabilitados. A primeira publicação não fornecerá um site público navegável. Configurar acesso restrito/hostname em etapa autorizada antes de abrir o aplicativo.
- Usar projeto Supabase de teste isolado com dados sintéticos, nunca a produção neste primeiro ensaio. Manter o Supabase de produção é a decisão para o corte futuro, não para homologação.
- Não configurar chaves administrativas, cron, IA, e-mail ou conectores nesse ambiente inicial. APP_ENV é identificação, não uma trava universal de segurança da aplicação.
- O script reduz o ambiente herdado e valida nomes/configuração gerada, sempre refazendo build antes de dry-run/deploy. Não envia secrets ou executa migrações.

## Configuração local
Criar `.local-env/.env.staging` a partir de `.env.example`, com URL, project ID e chave `sb_publishable_` do Supabase de teste. Sem esse arquivo, o comando recusa continuar. Não usar credenciais de produção nem colar valores no chat. Chaves JWT legadas são recusadas até classificação específica.

Após conferir que o backend é isolado, no PowerShell:

```powershell
$env:STAGING_ISOLATED_BACKEND_CONFIRMED = 'yes'
```

Verificar requisitos sem publicar:

```powershell
npm run deploy:check
```

Gerar artefatos:

```powershell
npm run build:staging
```

Ensaio de empacotamento Wrangler, sem publicação:

```powershell
npm run deploy:staging:dry-run
```

## Publicação posterior — não executada nesta preparação
Criar conta Cloudflare e configurar `CLOUDFLARE_ACCOUNT_ID` e token de escopo mínimo em mecanismo seguro. O comando de publicação exige confirmação adicional `CONFIRM_STAGING_DEPLOY=yes`. Não adicionar esses valores ao Git, VITE_ ou ao chat.

Somente após autorização explícita:

```powershell
$env:CONFIRM_STAGING_DEPLOY = 'yes'
```

```powershell
npm run deploy:staging
```

Mesmo após publicação, o acesso público permanece desabilitado. Configurar domínio/acesso restrito, callbacks Supabase e testes de login/RLS em etapa separada. Não ativar robôs ou mensagens.

## Alterações seguintes
Fazer mudanças na branch, revisar diff, rodar testes/typecheck/build, publicar primeiro homologação e testar no runtime real. Nenhum GitHub Actions de deploy automático foi habilitado. Commit/push não será usado como publicação sem configuração e aprovação específicas.

## Pendências
Substituir serviços Lovable, reconciliar lockfile e completar build ainda são necessários. Um deploy de homologação não conclui a migração. Ver [migracao-lovable.md](migracao-lovable.md) e [contas-migracao.md](contas-migracao.md).
