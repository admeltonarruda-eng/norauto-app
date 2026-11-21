# RH Academy — 12 módulos

## Adaptação necessária
O sistema não usa `App.tsx`/`pages/` nem dados locais no navegador. Para funcionar igual ao resto (login, filial, permissões, auditoria), o RH Academy será criado assim:
- Telas em `src/routes/rh-academy.*.tsx` (uma por módulo + painel inicial), dentro do grupo **Pessoas e segurança** do menu.
- Dados salvos no banco do sistema (não no navegador), filtrados por filial como as demais telas de pessoas, e com histórico de alterações.
- Colaboradores vêm do cadastro já existente (SGG/folha) — sem cadastro duplicado.
- Sem dados fictícios: as telas começam vazias ("Sem base").

## Módulos
1. Painel (KPIs: vagas abertas, candidatos em seleção, avaliações pendentes, desligamentos/turnover, metas, PDIs)
2. NR-1 (riscos psicossociais/GRO: perigo, risco, nível, medida, responsável, prazo)
3. Recrutamento (vagas: cargo, filial, contrato, status, abertura)
4. Seleção (candidatos por vaga com etapas)
5. Cargos e salários (cargo, CBO, faixa mín/méd/máx)
6. Pesquisas (clima/engajamento, perguntas e respostas)
7. Entrevistas (agenda, entrevistador, parecer)
8. Avaliações (ciclos e notas por competência)
9. Desempenho (gráficos por filial/cargo/ciclo)
10. Desligamentos (motivo, tipo, entrevista de saída, turnover)
11. 9BOX (matriz desempenho × potencial calculada das avaliações)
12. Metas (meta, indicador, peso, % atingido)
13. PDI (ações de desenvolvimento ligadas a treinamentos existentes)

## Arquivos
- `src/components/navegacao.ts` — novo item "RH Academy" (motivo: atalho).
- `src/routes/rh-academy.tsx` (layout) + `rh-academy.index.tsx` + 12 telas.
- `src/components/rh-academy/CrudRh.tsx` — tabela/formulário reutilizável (padrão `PaginaInterna`, `EstadosLista`, `Paginacao`).
- `src/lib/rh-academy.ts` + teste — cálculo do 9BOX, turnover e % de metas.
- Migração: tabelas novas `rh_*` com RLS por filial e permissão `rh_academy`. Nenhuma tabela existente é alterada.

## Não será tocado
Folha, escalas, EPI, SGG, treinamentos e suas regras.

## Entrega
Em incrementos: (1) banco + painel + CRUD genérico + Cargos/Recrutamento/Seleção; (2) Entrevistas, Pesquisas, NR-1, Desligamentos; (3) Avaliações, Desempenho, 9BOX, Metas, PDI — verificando cada etapa.
