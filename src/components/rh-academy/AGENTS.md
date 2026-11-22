# RH Academy rules

- Each module is a `rh_*` table (titulo/status/data/colaborador_id + module fields in `dados` jsonb) under the SGG role × filial RLS, rendered by config-driven `CrudRh` (`configs.ts`); every insert/update/delete is logged by trigger in read-only `rh_academy_historico`; 9BOX, turnover and goal % live only in browser-safe `src/lib/rh-academy` — one generic screen, staff come from `sgg_colaboradores`.
- Cargos e salários shows a read-only per-cargo salary summary from the latest imported payroll per company (`cargos-folha`), under payroll RLS — payroll is never copied or changed.
