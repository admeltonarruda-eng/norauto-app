# Comparação local × GitHub e diagnóstico Blue Fleet — 04/12/2026

> **Registro histórico — 04/12/2026.** Comparações, resultados, URLs e referências a Vercel/Cloudflare/Lovable são preservados como proveniência da análise, não como estado atual. As orientações abaixo para configurar o projeto Vercel ou fazer novo deployment são **históricas: não executar para Hostinger**. Para o deploy atual, consulte [DEPLOY-HOSTINGER.md](DEPLOY-HOSTINGER.md).

## Referência e método

Repositório informado pelo usuário: https://github.com/admeltonarruda-eng/norauto-app. Branch padrão consultada: `main`. Revisão remota: `0f686c11b2e794846eb22b78505827cd9de03f4a`, commit de 03/12/2026, “Fix optional Cloudflare import in Vercel build”.

Foi baixada uma cópia Git isolada, sem checkout nem execução do código remoto. A pasta de trabalho original não contém `.git`; por isso não há ancestral local comprovado que permita classificar automaticamente cada diferença como avanço ou regressão. A comparação usa SHA-256 do conteúdo, normalizando CRLF/CR para LF nos formatos de texto conhecidos. Datas de arquivo não foram usadas como prova de precedência.

Foram excluídos `.env*`, credenciais, chaves, dependências, artefatos, caches e diretórios internos `.claude`, `.lovable` e `.vercel`. A exclusão não significa que tais arquivos não existam no remoto: o inventário Git mostrou `.env` já rastreado na revisão consultada. Seu conteúdo não foi lido nem transferido para a atualização preparada. Nenhum segredo novo deve ser incluído no repositório, que a consulta pública GitHub identificou como público.

## Resultado da amostra integral dos caminhos incluídos

- **1.830 arquivos iguais**.
- **85 arquivos com conteúdo diferente**.
- **83 arquivos apenas na cópia local**.
- **Zero arquivos apenas no remoto**, no escopo incluído.
- Zero entradas de tipo não suportado nesse escopo.

Os números descrevem o snapshot comparado, antes deste relatório e de outros artefatos de comparação. Arquivos locais novos incluem controle de versões, ociosidade, leitores/validações de fatura, suítes de regressão, módulos de segurança dos clientes de frota e migrations preparadas. Diferenças nos fontes Blue Fleet mostram que a cópia local contém validação OAuth e contrato de proxy somente GET que não estão na revisão remota consultada. Isso evidencia evoluções locais concretas, mas não aprovação integral da versão.

### Planilhas: conteúdo funcional igual, metadados diferentes

Dez arquivos `.xlsx` diferem byte a byte. A comparação dos itens ZIP internos encontrou diferenças em `customXml`, propriedades, relações e entradas de descarte do Office, sem diferença nas partes de células/planilhas. Não abriram nem executaram macros. Esses arquivos não devem ser substituídos/publicados apenas para igualar metadados; a preparação da atualização os exclui e preserva ambas as cópias originais.

### Situação da sincronização

A autorização de escrita foi consultada por `git push --dry-run` em uma referência de revisão; o comando retornou sucesso. Uma consulta posterior da referência confirmou que ela **não foi criada**. Não houve push efetivo, commit ou atualização de `main` nesta verificação.

A preparação de um pacote revisável de atualização foi bloqueada por arquivo ilegível: `docs/previa-controle-versoes.html` retornou EINVAL pelo leitor de arquivos do host e também falhou na ferramenta de leitura. O arquivo não foi omitido nem substituído; nenhum pacote parcial foi apresentado como completo. Disponibilizar esse arquivo integralmente no dispositivo ou fornecer uma cópia local legível antes de repetir a preparação.

A atualização integral ainda requer revisão porque há alterações não aprovadas em build/typecheck e migrations 0257–0259 preparadas, não aplicadas. O teste isolado corrigido de fatura passou: **23 testes em dois arquivos**. A correção de portabilidade da suíte de versão foi interrompida pela prioridade de comparação; suas quatro falhas anteriores não estão resolvidas. Não publicar a versão como validada.

## Blue Fleet — ambiente de produção, site publicado

O usuário confirmou que possui Client ID e Client Secret de **produção** e deseja testar o **site publicado**. Nenhum valor dessas credenciais foi solicitado, exibido, gravado ou enviado.

### O que foi efetivamente verificado

1. O código local exige `BLUEFLEET_ENV`, `BLUEFLEET_CLIENT_ID` e `BLUEFLEET_CLIENT_SECRET` no servidor. Os nomes não foram localizados no processo desta sessão nem declarados nos arquivos locais padrão consultados. Valores de configuração não foram exibidos. Isso só descreve a cópia local; não o ambiente da Vercel.
2. A execução isolada do trecho real de configuração, com ambiente vazio e HTTP bloqueado, retornou `{ ok: false, status: 500, codigo: "configuracao" }`, mensagem “Blue Fleet: Configuração incompleta ou inválida.” e **zero requisições HTTP**. Isso confirma a falha anterior à rede quando não há configuração; não é teste real de conexão com o fornecedor.
3. A rota local `/integracoes/bluefleet` redirecionou ao login. Não há sessão autorizada disponível nesta prévia.
4. A tentativa de abrir a URL de produção pela ferramenta oficial de preview foi recusada: esta instalação não habilita a prévia de URL externa. Não foi tentado contornar a restrição por outra ferramenta autenticada.
5. A CLI Vercel já havia retornado `Logged out`, e a abertura de login foi negada na etapa anterior. Portanto não foi possível verificar as variáveis privadas do deploy nem executar o teste autenticado em produção.

**Conclusão: o erro real da Blue Fleet no site publicado permanece não verificado.** Não há evidência nesta sessão para atribuí-lo a credenciais inválidas, IP bloqueado, escopo, timeout ou indisponibilidade da Blue Fleet.

### Procedimento histórico para o teste na Vercel — não executar para Hostinger

No projeto Vercel que serve `https://norauto-app-alpha.vercel.app`, conferir variáveis privadas no escopo Production:

- `BLUEFLEET_ENV=production`;
- `BLUEFLEET_CLIENT_ID`: valor de produção fornecido pela Blue Fleet;
- `BLUEFLEET_CLIENT_SECRET`: segredo de produção, somente no servidor, sem prefixo `VITE_`.

Não gravar esses valores no código, no chat ou no repositório. Alteração de variáveis pode exigir novo deployment para surtir efeito; não redeployar código antigo ou atualizar produção sem a validação da entrega.

Na sessão autenticada de admin/gerente geral, usar **Integração Blue Fleet → Testar conexão**. Não usar “sincronizar” para diagnosticar: esse outro fluxo grava o espelho. O teste consulta apenas OAuth e retorna estado seguro, sem token. Sucesso no token não comprova acesso aos cinco endpoints de negócio.

A implementação local sanitiza corpos do fornecedor e retorna status/código/mensagem. Há uma orientação antiga de UI para `/origin not allowed/i` que não é alcançável pelo cliente sanitizado atual; isso é inconsistência de apresentação, não prova de bloqueio de IP. Para análise, registrar somente o status e a mensagem segura efetivamente exibidos, sem tokens, headers ou corpos brutos.

## Erro informado pelo usuário — autenticação do aplicativo

O usuário informou que o teste no site publicado exibe `Falhou. Unauthorized: Invalid token`. Essa mensagem é evidência fornecida pelo usuário, não uma requisição de produção observada nesta sessão.

A inspeção local e da revisão GitHub confirmou a string exata em `src/integrations/supabase/auth-middleware.ts`: rejeição de Bearer sem três segmentos de JWT (linha 73) ou falha/ausência de claims em `supabase.auth.getClaims(token)` (linha 96). O mesmo middleware precede o handler de `testarBlueFleet`; o navegador obtém o Bearer de `supabase.auth.getSession()` por `auth-attacher.ts`. Portanto, a mensagem é fortemente compatível com rejeição da sessão Supabase antes de OAuth Blue Fleet, não prova de Client ID/Secret recusados pelo fornecedor. A versão efetivamente publicada e a requisição não foram inspecionadas; o cliente remoto antigo também podia repassar texto bruto de fornecedor, portanto não há confirmação absoluta da origem só pela tela.

Próximo diagnóstico seguro: sair e entrar novamente no site publicado, depois repetir apenas “Testar conexão”; se necessário, repetir em janela privada. Se persistir após login novo, conferir se o par público `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY` usado no build e o par servidor `SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY` de Production correspondem ao mesmo backend/projeto e às credenciais válidas desse backend. URLs públicas e internas podem ser diferentes legitimamente; não impor igualdade literal. Não copiar chaves secretas/service role para `VITE_*`, não alterar o projeto do banco às cegas e não desativar validação do token. Uma mudança em `VITE_*` exige novo build para atingir o navegador; publicação permanece sujeita às validações já pendentes.

Causas como token malformado/expirado, projeto divergente ou indisponibilidade da validação de claims ainda não foram distinguidas. Nenhum token, cookie, chave ou resposta privada deve ser enviado no chat.

## Limites

Sem mudanças na produção ou no banco, sem migrations, importações ou robôs/e-mails. Não houve teste OAuth real, validação autenticada de RLS ou confirmação da versão servida pela Vercel. Sincronizar arquivos no GitHub e publicar na Vercel são operações distintas.
