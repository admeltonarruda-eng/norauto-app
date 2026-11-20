# Auditoria do projeto — 20/11/2026

Somente leitura. Nenhum arquivo do app foi alterado; este é o único arquivo criado.

## 1. O que existe hoje

**Rotas (133 arquivos)**
- Públicas: `/`, `/login`, `/definir-senha`, `/verificar/$codigo`, `/c/$token`, assinatura de EPI e O.S. por link, telas do motorista (`/motorista`, `/qr/abastecer/$placa`, `/qr/manutencao/$placa`).
- Área logada `_app` com ~38 módulos: contratos, medições, faturamento, receita, orçamento, SLA, frota, gestão de frota, abastecimento, pneus, manutenção (+ painel e custos), inconsistências, financeiro, financiamento, folha (RH), EPI, escalas, SGG, chamados, filiais, admin, automações, assistente IA, relatórios, executivo.
- Robôs (`/api/public/jobs`): abastecimento-planilha, abastecimento-manutencao, fluxo-caixa-planilha, monday-sync, medicoes-automaticas, consistencia-diaria, vigia-robos.

**Componentes**: ~40 na raiz + pastas por módulo (abastecimento, chamados, epi, escala, financeiro, financiamento, folha, frota, manutencao, motorista, pneus, sgg…) + shadcn/ui.

**Hooks / estado global**: `use-auth`, `use-filial` (filial ativa), `use-permissoes`, `use-mobile`; contextos de dados em `financeiro/dados` e `folha/dados`; `global-busy` para a barra de carregamento; TanStack Query como cache.

**Regras de negócio**: 278 arquivos em `src/lib`, com 100 arquivos de teste (medição, faturamento, km, abastecimento, folha, EPI, escalas, permissões…). As regras principais estão em módulos puros testáveis — ponto forte.

**Backend**: ~190 tabelas, todas com RLS; acesso = papel × filial via `contrato_filial_ok`/`filial_visivel`; status sensíveis (medição, kanban de manutenção, km) só mudam por RPC com log. 31 arquivos usam funções de servidor.

**Segurança**: varredura de banco (19/11) sem achados. A checagem de dependências é de 13/11 (desatualizada) e **não há varredura profunda recente** — rode uma pela aba Segurança; não é possível afirmar que o app está seguro.

**Dependências**: TanStack Start/Router/Query, Supabase, Radix/shadcn, recharts, exceljs + read-excel-file, jspdf + pdf-lib + pdfjs, pptxgenjs, jszip, AI SDK + AI Gateway, react-email.

**Estilos**: Tailwind v4 com tokens em `src/styles.css`.

## 2. Pontos frágeis

1. **Arquivos gigantes**: `BmFornImportDialog` (2.261 linhas), `BmAraujoImportDialog` (1.370), `contratos/$id` (1.293), `BmMpsaSummary` (1.289), `MedicaoCompletaImportDialog` (988) e outras 10 telas com mais de 650 linhas. É difícil alterar sem quebrar algo.
2. **Acesso a dados espalhado**: 150 telas/componentes chamam o banco direto (`supabase.from`), sem uma camada por módulo. A mesma leitura aparece de formas diferentes.
3. **Leitura em `useEffect`** em 10 rotas, fora do padrão loader + Query (o que gera telas piscando e estados de carregamento inconsistentes).
4. **274 `as any`**: escondem erros de tipo justamente onde o banco muda com frequência.
5. **Limites silenciosos**: 94 usos de `.limit`/`range(0…)`. Onde não há paginação, uma lista pode ser cortada em 1.000 linhas sem aviso (já aconteceu em abastecimento e foi corrigido lá).
6. **Robôs em segundo plano** cortados em ~30 s: mitigado com etapas e verificação de versão do arquivo, mas a divisão em duas chamadas ainda não foi feita.
7. **Cores fixas**: 41 usos de cores diretas (vermelho/verde/amarelo etc.) fora dos tokens, o que quebra o modo escuro.
8. **Bibliotecas duplicadas**: dois leitores de Excel e três de PDF aumentam o peso do app.
9. **Tabelas legadas** (`organizations`, `branches`, `branch_access`, `organization_*`) ainda existem, mas estão obsoletas.
10. **Telas sem teste de ponta a ponta**: os testes cobrem regras, não fluxos (login → medição → aprovação → envio).

## 3. Melhorias priorizadas

### Risco baixo (sem mudar comportamento)
1. ~~Trocar as cores fixas por tokens~~ — feito (tokens attention e info).
2. Remover código morto e as tabelas/telas legadas que ninguém usa (após confirmar zero leituras).
3. Rodar a varredura profunda de segurança e atualizar a checagem de dependências.
4. Padronizar a exibição de erros com `QueryErrorCard` onde ainda há `catch` que só mostra um aviso.

### Risco médio
5. Paginar ou avisar ("mostrando 1.000 de N") nas listas com limite.
6. Passar as 10 rotas com `useEffect` para o padrão loader + Query.
7. Reduzir os `as any`, começando pelos módulos de medição, faturamento e folha.
8. Criar uma camada de dados por módulo (`*-dados.ts`), migrando tela por tela.
9. Consolidar em um leitor de Excel e um gerador de PDF.

### Risco alto (fazer por etapas, com teste antes e depois)
10. Dividir os importadores de BM (Forn, Araujo, MPSA, Medição Completa) separando leitura do arquivo, regra (em `src/lib`, testada) e tela.
11. Dividir `contratos/$id` e `medicoes/$id` em abas/componentes próprios.
12. Dividir os robôs SharePoint em duas chamadas encadeadas, se as etapas gravadas mostrarem mais de 30 s.
13. Adicionar testes de ponta a ponta nos fluxos críticos: medição → aprovação → liberação → envio de e-mail; abastecimento do motorista; fechamento da folha.

## 4. Ordem sugerida
Fazer 1 → 3 → 5 → 6 → 13 (para criar a rede de proteção) → 10/11 → 7/8/9 → 12. Conferir cada etapa na tela antes de seguir para a próxima.
