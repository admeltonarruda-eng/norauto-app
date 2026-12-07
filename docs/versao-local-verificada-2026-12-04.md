# Versão da pasta verificada — 04/12/2026

> **Registro histórico — 04/12/2026.** Comparações, hashes, resultados e referências à Vercel descrevem o snapshot examinado naquela data, não a versão atualmente publicada. Para o deploy atual na Hostinger, consulte [DEPLOY-HOSTINGER.md](DEPLOY-HOSTINGER.md). As evidências e pendências abaixo não certificam o estado atual de produção.

## Conclusão

A pasta local não corresponde ao último commit da branch `main` do repositório https://github.com/admeltonarruda-eng/norauto-app. Ela contém evoluções funcionais ausentes dessa revisão. Não se deve restaurar a pasta pelo commit remoto sob a suposição de que ele contém todo o trabalho atual.

A consulta Git atual confirmou `main` em `0f686c11b2e794846eb22b78505827cd9de03f4a`, o mesmo commit mostrado na captura fornecida pelo usuário. A pasta original continua sem `.git`; por isso não é possível provar sua ancestralidade ou atribuir-lhe um commit local.

## Identificação local

A função real `computeSourceHash` foi executada sem gravar arquivos. Resultado:

- Versão declarada: `1.0.0`.
- SHA-256 atual: `0e2a32b488807611511cb64f1d729993347f7c0d1bd886c30f83dd58a9c18b16`.
- O hash atual coincide com `public/version.json`.
- Commit declarado no manifesto: `null`.

`1.0.0` é o marco inicial do mecanismo local, não uma sequência histórica comprovada de releases. O hash cobre somente o conjunto definido pelo gerador; não inclui testes, documentação, segredos, banco ou dependências instaladas. Logo, as alterações recentes nos testes e neste relatório não mudam necessariamente o fingerprint.

## Nova comparação de conteúdo

Comparação atual por SHA-256, normalizando quebras de linha de texto; sem ler segredos ou executar o código remoto:

| Situação | Quantidade |
|---|---:|
| Arquivos iguais | 1.830 |
| Arquivos diferentes | 85 |
| Arquivos apenas locais | 84 |
| Arquivos apenas remotos | 0 |
| Entradas não suportadas | 0 |
| Arquivos locais cuja leitura falhou | 2 |

As 84 exclusividades foram inventariadas antes da criação deste relatório. O aumento de 83 para 84 na comparação anterior decorre da inclusão do relatório de comparação, não de nova funcionalidade. A presença dos arquivos locais foi inventariada, mas dois não puderam ter conteúdo lido; não tratar a comparação como aprovação integral de legibilidade.

## Evidências de evoluções ausentes no commit remoto

- `src/routes/_app/versoes.tsx`, `src/components/VersaoSistema.tsx` e `tooling/versions/`: identificação e comparação de versões.
- `src/routes/_app/operacoes/ociosidade.tsx` e `src/lib/ociosidade-frota.ts`: ociosidade e cenário de receita.
- Rotas e componentes `src/routes/_app/sgg/ranking*` e `src/components/sgg/ranking/`: ranking recebido de clientes.
- `src/lib/bluefleet-api-contrato.ts`, `src/lib/frota-api-http.server.ts` e alterações nos clientes: validação OAuth, sanitização e contrato restrito de leitura.
- Leitor Cascão, regressões de fatura, completude de manutenção/tarefas e melhorias de chamados/financeiro presentes apenas localmente ou diferentes no remoto.
- Migrations 0257–0259 preparadas localmente; sua presença não comprova aplicação ao banco.

Dez diferenças `.xlsx` já foram examinadas em nível de pacote: diferenças em metadados Office, sem alteração nas partes de células. Não são evidência de dez atualizações funcionais de planilhas.

## O que falta para enviar/publicar

Dois arquivos falharam na leitura atual com EINVAL:

- `docs/previa-controle-versoes.html`;
- `tests/ociosidade-frota.node.test.mjs`.

As correções da suíte de versão continuam parciais. O teste isolado de fatura passou em execução anterior desta sessão (23 testes), mas typecheck/build completos continuam sem aprovação, após esgotarem heap na tentativa registrada. É necessário concluir as correções, garantir arquivos legíveis e validar a entrega antes de enviar uma atualização segura.

Nenhum commit, push, deploy, sobrescrita por fontes remotas ou alteração de banco foi realizado nesta conferência. O GitHub continua no commit consultado. Os indicadores vermelhos da captura mostram verificações com falhas; a imagem não informa quais falharam nem comprova qual versão está servida na Vercel.
