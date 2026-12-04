# Fatura ou extrato do posto — correções locais e validação

Data: 04/12/2026. Prioridade escolhida pelo usuário durante execução do plano geral. Alterações locais, sem publicação, acesso ao banco ou serviços externos. O plano geral permanece pausado: A1 não foi implementado nesta etapa e a RPC transacional de pneus segue bloqueada pelo contrato SQL não confirmado. Mudanças locais dos demais achados foram preservadas, com validação completa ainda pendente.

## Diagnóstico da imagem

A imagem fornecida mostra arquivo `POSTO CASCAO - 1.pdf` selecionado e mensagem genérica de permissão. Apenas a imagem foi disponibilizada; o PDF original não foi recebido. Não houve reprodução da sessão autenticada ou consulta de logs do ambiente. Portanto, a causa exata da recusa não foi demonstrada e não é correto declarar o incidente resolvido em produção.

O fluxo tem autorização do middleware, verificação de `tem_permissao` na leitura assistida e RLS/papel na RPC de importação. O formatador global anteriormente convertia tanto `Unauthorized`/401 quanto recusa de autorização na mesma mensagem. Agora falha de autenticação é distinguida de permissão recusada. Não foram removidas verificações de identidade, papel, filial ou módulo; nenhum grant foi ampliado.

## Correções aplicadas

O parser preserva células vazias e posições das colunas, valida calendário e números e não trata quantidade ilegível como preço. Linhas de dados reconhecidas como inválidas interrompem a leitura determinística para avaliação assistida, em vez de aceitar um subconjunto conhecido como parcial. A resposta assistida passa por validação local de estrutura, números e datas, não apenas por cast. Erro ao consultar permissão não vira recusa explícita e bloqueia o provedor; o conteúdo não é cortado silenciosamente no handler e erros não registram resposta bruta da fatura/provedor.

A leitura de arquivo recebe opção de completude exclusiva deste fluxo, sem mudar os limites legados dos demais consumidores. Recusa excedentes de 25 MB, 30 páginas ou 200 mil caracteres, em vez de aceitar primeiras páginas/caracteres. Páginas com imagens ou pouco texto exigem análise visual; exceder quatro páginas visuais é recusa explícita, não importação parcial. A política é conservadora: logotipos também podem exigir avaliação visual. Arquivos grandes precisam de formato compatível completo, preferencialmente Excel original ou PDF pesquisável, não divisão arbitrária de uma mesma fatura.

A prévia não cadastra posto nem valida/corrige abastecimentos: essas ações gravavam dados antes da promessa de confirmação. O cadastro de posto continua no fluxo próprio; validação pelo fornecedor permanece no histórico com RPC existente. A importação exige permissões prontas de edição e papel operacional SGG, sem substituir a autorização de servidor.

Correções aprendidas de placa são buscadas integralmente com ordenação e erros explícitos. A comparação carrega o período informado pelo documento, além das datas das linhas, para não omitir abastecimentos nas pontas do fechamento. O casamento não usa abastecimento com ID de outro posto; nome é fallback para registros legados sem vínculo. Não houve alteração da regra de conciliação de pagamento/assinatura.

A confirmação tem trava síncrona, limite explícito de 1.000 linhas da RPC e validação da resposta. Prévia é vinculada à identidade/filial/permissão para impedir confirmação sob contexto alterado. Troca de posto reinicia aceite de divergências. Falha de transporte depois do envio é resultado incerto: o reenvio fica bloqueado na instância da tela, mas é possível fechar e consultar histórico sem apagar esse estado. Isso não é idempotência persistente nem proteção após recarregar a aplicação.

Falhas pós-gravação são apresentadas como fatura já importada, não como convite para importar novamente. O histórico e as linhas são buscados integralmente e paginados na apresentação, com estados independentes de erro e carregamento. Foram retirados recortes silenciosos de 20 faturas e 500 linhas. Invalidação inclui resumo de faturas e dependentes identificados.

## Evidência executada

Comando executado no projeto principal: `node --test src/lib/fatura-posto.regression.test.mjs src/lib/fatura-arquivo.regression.test.mjs src/components/abastecimento/fatura-posto-fluxo.test.mjs`.

Resultado: 29 testes passaram, zero falhas. São testes offline de funções puras, leitor com PDF/documento/canvas simulados, controle síncrono do fluxo e verificações estruturais do componente. Não são testes de cliques/renderização React no navegador, OCR real, provedor IA ou banco. O runner emite aviso experimental de `stripTypeScriptTypes`.

Vitest não conseguiu iniciar: `EINVAL` ao abrir `node_modules/vitest/vitest.mjs` das dependências montadas. As suítes Vitest escritas, inclusive handler com autenticação/gateway mockados, não foram contadas como aprovadas. Typecheck integral e build não foram concluídos. Nenhuma dependência foi instalada ou árvore cloud-only baixada.

Uma revisão independente encontrou problemas adicionais de casamento de posto, contexto durante gravação, cobertura do período e saída do estado incerto; foram tratados nesta etapa. A verificação não é certificação de contabilidade, segurança ou funcionamento integral.

## Pendências antes de considerar operacionalmente concluído

É necessário testar o PDF original que gerou a imagem e a sessão/papel correspondente, sem compartilhar senha ou token. A recusa pode estar no transporte da autenticação, permissão de módulo, papel ou RLS; não atribuir uma dessas causas sem evidência.

Em ambiente de teste autorizado, executar Vitest, typecheck e navegador para seleção, erro por etapa, comparação, aceite de divergências, troca de contexto e importação. Em banco descartável, confirmar a versão efetiva de `importar_fatura_posto`, grants/RLS e integração com alertas, duplicidade entre fontes, limite, rollback e resultado incerto. Rever também validação de conteúdo no servidor: a RPC histórica recebe classificações e vínculos do cliente; a presente etapa não certifica integridade contra cliente adulterado.

A revisão focou importação e histórico. Nota fiscal, aprovação de pagamento e relatórios relacionados não foram certificados ponta a ponta. O casamento legado por nome continua heurístico e exige conferência humana para fornecedores com nomes semelhantes. Paginação por offset não garante snapshot diante de escrita concorrente. A trava em memória não substitui reconciliação/idempotência de servidor.

Não foram executados e-mail, robôs, importações reais, atualização de hodômetro real, migrations, git, deploy ou migração de plataforma. Não é possível afirmar que todas as funções estão 100% operacionais com essas pendências.

## Fontes locais

[Fluxo e histórico](../src/components/abastecimento/ImportarFaturaPosto.tsx), [controle síncrono e resposta RPC](../src/components/abastecimento/fatura-posto-fluxo.ts), [parser e conciliação](../src/lib/fatura-posto.ts), [handler de leitura](../src/lib/fatura-posto.functions.ts), [critérios](../src/lib/fatura-posto-criterios.ts), [leitor de arquivos](../src/lib/bm-file-reader.ts), [mensagens](../src/lib/erro-amigavel.ts), [RPC original](../drizzle/migrations/0009_fatura_posto_conciliacao.sql) e [redefinição histórica](../drizzle/migrations/0019_bloquear_abastecimentos_duplicados.sql).
