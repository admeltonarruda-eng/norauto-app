# Candidata de atualização — 04/12/2026

> **Registro histórico — 04/12/2026.** Esta candidata, seus resultados e bloqueios pertencem à tentativa então voltada à Vercel. As orientações de publicação e conferência do projeto Vercel abaixo são **históricas: não executar para Hostinger**. URLs, hashes e evidências permanecem como proveniência, sem comprovar produção atual. Para o deploy atual na Hostinger, consulte [DEPLOY-HOSTINGER.md](DEPLOY-HOSTINGER.md).

## Objetivo

Atualizar o repositório GitHub a partir das evoluções da pasta local, preservando a branch principal e sem apresentar a candidata como aprovada para produção.

Base consultada: `main` em `0f686c11b2e794846eb22b78505827cd9de03f4a`. A atualização será enviada para `revisao/versao-local-20261204`, sem force push e sem merge automático. A pasta original permanece sem `.git`; o commit é preparado em índice/cópia isolada.

## Conteúdo

Inclui fontes e testes locais de controle de versão, ociosidade, lavagens documentais, inativação de frota, ranking SGG, faturas, segurança dos clientes de frota, confiabilidade dos robôs e consultas completas. Inclui migrations preparadas 0257–0259, **não aplicadas**; a presença delas no Git não certifica o esquema implantado.

Não inclui `.env`, chaves, tokens, diretórios privados, dependências, artefatos `.vercel/output`, pacotes ZIP de trabalho ou diferenças apenas de metadados Office nas dez planilhas. Os manifestos e a árvore de rotas serão regenerados pelo build normal; o fingerprint da pasta local não deve ser atribuído à árvore Git, que mantém os binários remotos originais.

A revisão-base já contém `.env` rastreado; esse arquivo não foi lido, modificado ou incluído nas alterações. Adicionar `.gitignore` não remove arquivos já rastreados ou seu histórico. Qualquer revisão/rotação de credenciais exige tratamento próprio, sem expor valores.

## Evidência de validação

- Typecheck integral **aprovado**, saída 0, 2.352 arquivos, 205,86 segundos; heap controlado de 3.072 MB.
- Regressões focadas das correções finais: 24 testes PDF/lavagens, 25 robôs/Monday e 27 chamados/financeiro, sem falhas; mais nove testes de comandos/plugins de build.
- Na etapa anterior, 396 testes passaram com quatro skips específicos Windows. Depois, 39 testes de ociosidade/inativação/lavagens passaram. Execuções sobre momentos diferentes não equivalem a uma única suíte global do commit final.
- Build Vercel: **cliente e SSR concluídos**, mas empacotamento final Nitro falhou por `JavaScript heap out of memory` próximo de 3 GB, saída 134. `.vercel/output/config.json` ausente. Estáticos gerados não formam entrega executável completa.
- Prévia local: após erros/abortos de navegação iniciais, login carregou; leitura de PDF sintético em memória retornou imagem e não lançou o erro anterior de destroy. Sem login de usuário, sem escrita em banco e sem comprovação de fluxos protegidos. Servidor encerrado a pedido do usuário; foco passa a GitHub/site.
- Os arquivos antes offline foram recuperados e o inventário atual não identificou erros de leitura.

## Bloqueios históricos de publicação na Vercel — não executar para Hostinger

1. Concluir build em executor com memória adequada ou reduzir consumo da etapa Nitro com diagnóstico específico, sem desabilitar proteções.
2. Conferir as variáveis privadas do projeto Vercel e backend Supabase correspondente ao build; o usuário informou `Unauthorized: Invalid token` no teste Blue Fleet, compatível com rejeição da sessão Supabase antes do handler, mas a requisição de produção não foi observada.
3. Acesso à Vercel indisponível nesta sessão: login havia sido negado e a nova consulta à CLI também foi bloqueada pelas permissões. Nenhum contorno de credenciais ou autenticação foi tentado.
4. Confirmar no projeto qual branch alimenta produção. Um push de candidata não significa que o site de produção mudou. Não promover artefatos incompletos nem aplicar migrations automaticamente.

Nenhuma importação, job, e-mail ou migration é disparado por esta preparação. A candidata pode acionar verificações/deploy de preview já configurados pelo proprietário do repositório; o resultado precisa ser observado, nunca presumido.
