# Análise de desempenho — 20/11/2026

Somente diagnóstico. **Nenhum código, tabela ou regra foi alterado.**
Fontes: estatísticas reais do banco (consultas mais lentas desde o último reinício), leitura do código e tamanho dos arquivos.

## Resumo do que pesa hoje

| # | Item | Onde | Impacto estimado | Risco da correção |
|---|------|------|------------------|-------------------|
| 1 | Sino de avisos carrega a carteira inteira a cada 5 min em **todas as telas** | `src/components/NotificationCenter.tsx` | **Alto** — 6 das 6 consultas mais lentas do banco vêm dele (~2.000–2.500 chamadas cada, média 0,3–0,8 s, picos de 7,8 s). ≈ 1h40 de tempo de banco somado | Médio (lógica) |
| 2 | Consultas lentas mesmo em tabelas pequenas → custo está nas regras de acesso por filial, avaliadas linha a linha | `billing_cycles`, `measurements`, `billing_fronts`, `contracts`, `escalas` | **Alto** — contagens simples (`competencia = X`) levam 1,0–1,5 s | Alto (banco/RLS) |
| 3 | Faltam índices para filtros usados sempre | `billing_cycles(competencia, pago_em)`, `billing_cycles(competencia, nf_emitida_em)`, `measurements(status, updated_at)`, `contracts(status)`, `escalas(ativo)` | Médio — ganho de 2–5× nas contagens do painel | Baixo (só índice) |
| 4 | Leituras sem limite / “tabela inteira” | 64 arquivos com `select("*")` ou sem colunas; sino lê `qqp_items` e `measurements` até 10.000 linhas | Médio — tráfego e memória no celular | Médio |
| 5 | ~~Muitas chamadas sequenciais~~ **Revisado: não procede** — as leituras já são feitas ao mesmo tempo (uma busca independente por bloco); os `await` contados são gravações que dependem uma da outra. Mantido só como registro: (`await` um após outro) dentro da mesma tela | `pneus.tsx` (22), `contratos/$id.tsx` (16), `sla.tsx`, `abastecimento.tsx` (10), `sgg/checklists.tsx`, `sgg/auditorias_.$id.tsx`, `filiais.tsx` (9) | Médio — cada `await` em série soma ~0,3–0,8 s; agrupar em paralelo pode cortar o carregamento pela metade | Baixo/Médio |
| 6 | Telas/janelas muito grandes num único arquivo (re-renderizam tudo a cada digitação) | `BmFornImportDialog` (2.261 linhas), `BmAraujoImportDialog` (1.370), `contratos/$id` (1.293), `BmMpsaSummary` (1.289), `MedicaoCompletaImportDialog` (988), `medicoes/$id` (790), `OsCompra` (784), `abastecimento` (709), `pneus` (707) | Médio — lentidão perceptível em celular ao digitar/filtrar; download inicial maior dessas páginas | Baixo (UI), feito por partes |
| 7 | Dados buscados após a tela abrir (`useEffect`) em vez do carregamento da rota | `c.$token.tsx`, `manutencao/os.tsx`, `escalas/simular.tsx`, `contratos/repactuacao.tsx`, `assistente.tsx` | Baixo/Médio — tela pisca vazia antes dos dados | Baixo |
| 8 | Saúde dos robôs consulta a cada 60 s | `src/components/SaudeRobos.tsx` | Baixo — só onde o painel aparece | Baixo |
| 9 | Imagens e arquivos pesados | `src/` e `public/` | **Nenhum problema** — nenhum arquivo acima de 150 KB; só `favicon.png` e modelos de planilha | — |

## Detalhes

### 1. Sino de avisos (maior ganho)
Em cada tela aberta, a cada 5 minutos, busca em paralelo: ciclos de faturamento em aberto, todos os contratos, medições pendentes com contagem exata, 200 aprovadas, 2.000 liberações e, para gestores, **contratos + frentes + 10.000 itens QQP + 10.000 medições + aditivos** para calcular saldo.
Sugestões (precisam de aprovação por serem lógica): calcular os avisos uma vez no servidor e guardar por alguns minutos; só calcular o saldo quando o sino for aberto; usar contagem estimada no lugar da exata.
Impacto: corta ~80% do tempo total do banco.

### 2. Regras de acesso por filial
As regras `contrato_filial_ok` / `filial_visivel` já foram otimizadas nas tabelas grandes; `billing_cycles`, `billing_fronts` e `measurements` ainda parecem avaliar por linha (contagem simples > 1 s). Próximo passo seguro: medir com EXPLAIN ANALYZE antes de propor.

### 3. Índices sugeridos (sem mudar dado nem regra)
```sql
CREATE INDEX ON billing_cycles (competencia) WHERE pago_em IS NULL;
CREATE INDEX ON billing_cycles (competencia) WHERE nf_emitida_em IS NULL;
CREATE INDEX ON measurements (status, updated_at DESC);
CREATE INDEX ON contracts (status);
CREATE INDEX ON escalas (ativo);
```
Confirmar com EXPLAIN antes de criar.

## Ordem sugerida (uma por vez, com verificação)
1. ✅ Índices do item 3 — feito em 20/11.
2. ~~Paralelizar item 5~~ — revisado, nada a fazer.
3. ✅ Sino de avisos (item 1) — saldo da carteira separado, atualiza a cada 30 min (20/11).
4. Regras de acesso (item 2) — requer sua aprovação.
5. Dividir telas grandes (item 6) aos poucos.

Observação: as medições reais de velocidade dos visitantes (tempo de abertura das páginas) não foram consultadas nesta análise.

## Medição do item 2 — checagem de acesso (20/11)
Tabelas pequenas (contratos 43, ciclos 137, frentes 62, medições 60, escalas 32 linhas), mas cada linha repete a checagem completa: papel do usuário (até 3×), filiais permitidas e contratos conjuntos.
- `billing_cycles`, `billing_fronts`: `user_can_access_contract(auth.uid(), contract_id)` **por linha**.
- `contracts`: `has_role` ×3 + `contrato_filial_ok` por linha (e também dentro de cada junção com contratos).
- `escalas`: `contrato_na_filial` por linha.
- `measurements` já usa a forma rápida (`contract_id IN (SELECT my_contract_ids())`).

**Proposta (aguarda aprovação):** trocar a forma das regras de leitura de ciclos, frentes e escalas para `contract_id IN (SELECT my_contract_ids())`, calculada uma vez por consulta. Quem vê o quê continua exatamente igual. Ganho estimado: 5–20× nessas leituras.
- ✅ Aplicado (20/11) em `billing_cycles` e `billing_fronts` (leitura e filtro de edição); regra de gravação inalterada. `escalas` ficou de fora: a regra dela é diferente da de `my_contract_ids` e trocar mudaria o acesso.

## Exibição (20/11)
- Páginas de 50 linhas (`Paginacao`) em Gestão de frota (cadastro e economia), Inconsistências, Agenda de preventivas e lista de O.S. — antes cortavam em 300/500 linhas ou mostravam tudo.
- Sob demanda: painel do contrato (Hydro) e importação de medição completa no lote. As demais janelas pesadas de BM já eram sob demanda; as rotas já são divididas automaticamente.
- Virtualização não adicionada: com 50 linhas por página não há ganho e exigiria nova dependência.
- Pendente: Colaboradores da folha (a tela calcula a lista depois de verificações de carregamento; exige reorganizar a ordem).
