# CI Node 22 para Hostinger

O workflow `.github/workflows/testes-robos.yml` valida pushes e pull requests; não publica na Hostinger e não modifica DNS, banco ou configuração do painel.

## Jobs

- **Node 22 / npm / Nitro:** checkout, Node 22, cache npm, npm ci, nove regressões Node de configuração, npm run build:hostinger com heap de 5120 MB somente no passo de build, conferência de .output/server/index.mjs, .output/public e .output/nitro.json.
- **Regras de acesso aos robôs:** mesma instalação npm ci; Bun 1.3.3 somente como runner dos testes existentes que importam bun:test. Não usa bun install ou bun.lock para instalar.

Permissão do token: contents read. Execuções antigas do mesmo workflow/PR são canceladas. Timeouts: 30 minutos no build e 15 minutos nos testes. Não se trata de typecheck integral, auditoria ou smoke test autenticado.

## Banco de teste

O teste de integração verifica RLS tentando updates/deletes; se a proteção estiver incorreta, pode modificar dados. Por isso só é considerado em workflow_dispatch, usando ROBOS_TESTE_SUPABASE_URL, ROBOS_TESTE_SUPABASE_PUBLISHABLE_KEY, ROBOS_TESTE_ADMIN_TOKEN e ROBOS_TESTE_USUARIOS nos secrets. Usar somente ambiente de testes autorizado e fixtures descartáveis. Sem configuração completa a suíte existente é pulada; isso não comprova RLS. Não fornecer credenciais de produção.

## GitHub e implantação

Após o push, conferir os dois jobs no PR. Um commit enviado não equivale a CI aprovado. Configurar checks obrigatórios na proteção da branch de produção é uma ação administrativa separada. A Hostinger monitora a branch definida no painel: não há garantia de que espere GitHub Actions. Não fazer merge baseado em resultados antigos ou indicadores de Vercel.

O build local anterior passou com Node 22 e heap 5 GB; esta edição do workflow ainda precisa completar no runner Linux. A tentativa de validação local adicional foi bloqueada pela política da sessão, não aprovada silenciosamente.

Procedimento de hospedagem: [DEPLOY-HOSTINGER.md](DEPLOY-HOSTINGER.md). Este documento atualiza o registro anterior que descrevia CI exclusivamente Bun sem build: o novo workflow passa a validar o build npm/Nitro; o resultado remoto deve ser consultado após cada alteração.
