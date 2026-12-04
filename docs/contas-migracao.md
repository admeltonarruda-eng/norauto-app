# Acessos necessários para concluir a migração

Este checklist não pede senhas ou chaves no chat. Configurar segredos somente por mecanismo seguro local/hospedagem. Não há publicação ou contratação autorizada por este documento.

## Cloudflare
- Criar uma conta sob controle da organização; o usuário informou que ainda não a possui.
- Confirmar conta e permissões para Workers, hostname temporário e armazenamento de secrets.
- Publicação, planos pagos e DNS dependem de autorização própria.
- Não ativar agendamentos até desativar/drenar os executores antigos.

## Supabase existente
- Confirmar acesso administrativo independente ao projeto usado pelo aplicativo.
- Verificar backups e ensaiar restauração isolada, incluindo bytes do Storage e identidades/roles/RLS/RPCs.
- Não recriar usuários ou aplicar todas as migrações do Git: a base inicial não está integralmente versionada.
- A configuração local para desenvolvimento não deve receber credenciais administrativas de produção.

## Microsoft 365 / Outlook
O usuário informou que já usa este serviço. Isso não comprova existência de registro de aplicativo ou permissões Graph.

Para avaliar envio por Graph:
- Confirmar conta corporativa/tenant e quem administra o Entra/Exchange.
- Definir uma caixa remetente autorizada; não assumir que o endereço antigo do código é utilizável.
- Registrar aplicação própria e escolher autenticação adequada. Para envio automático sem usuário conectado, avaliar permissão de aplicação `Mail.Send`, consentimento administrativo e restrição efetiva à caixa autorizada. Não conceder acesso indiscriminado a todas as caixas por conveniência.
- Configurar segredo/certificado pelo mecanismo seguro apropriado; nunca enviá-lo no chat, no Git ou em variável `VITE_*`.
- Preservar no aplicativo supressões, log, aprovação de BM e idempotência durável. Não tratar um timeout de envio como autorização para reenviar sem reconciliação.
- `202 Accepted` do Graph significa requisição aceita, não entrega comprovada. Interface e auditoria devem distinguir esses estados.
- Confirmar SMTP/fluxos de convite e recuperação Supabase separadamente do envio do aplicativo.

Referência oficial consultada: https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0

Para SharePoint, inventariar endpoints e permissões separadamente: acesso ao e-mail não dá acesso às planilhas. Verificar suporte das APIs de workbook ao fluxo OAuth escolhido antes da implementação.

## API Anthropic
- Integração interna tem configuração e consumo separados desta conversa.
- Confirmar conta/credencial disponível e autorização para a amostra de documentos e orçamento dos testes reais.
- Desenvolvimento e testes de contrato podem usar mocks antes dessas autorizações.

## Demais integrações
- Google: cliente OAuth próprio, redirects e associação das identidades existentes.
- WhatsApp: controle de número/ativos/templates e assinatura de webhook independente.
- Captura de tickets: serviço independente e allowlist de destinos.
- Agendas: exportar horários/fusos/payloads/retries reais; não deduzir apenas dos nomes de rotas.
- Endereço: resolver links/QR antigos sob domínio Lovable antes de declarar saída total.

## Regra de corte
Não desligar Lovable enquanto build, serviços substitutos, matriz de autorização, backups e continuidade dos links não estiverem aceitos. Rollback preserva os novos dados de produção; não sobrescrever produção com backup antigo.
