# Auditoria de acesso a dados — 20/11/2026

Somente leitura: nada foi alterado no banco nem no app.

## Resumo
- **186 tabelas** no esquema público: **todas com RLS habilitado**.
- **Nenhuma política usa `USING (true)` / `WITH CHECK (true)`.**
- **Nenhuma política libera por "usuário autenticado" sem vínculo** (dono, filial, contrato, papel ou permissão). Todas passam por `filial_visivel`/`contrato_filial_ok`/`filiais_efetivas`, `has_role`, `tem_permissao`, `user_id = auth.uid()` ou equivalentes.
- **3 tabelas com RLS e sem política** (ninguém do app lê/grava; só o servidor): `frota_import_valores`, `manut_qr_sessoes`, `manut_qr_tentativas`. Correto — acesso só por código de servidor.
- **Papéis ficam em tabela separada** (`user_roles`): inserir/alterar/apagar só admin. Permissões (`permissoes_perfil`, `permissoes_usuario`) e acesso a filial (`filial_acessos`) também só admin.

## Colunas que o próprio usuário pode editar
`profiles` tem a política `users_update_own_profile` (UPDATE onde `auth.uid() = id`) **sem restrição de coluna** e sem gatilho de proteção (só `trg_profiles_updated`, que atualiza a data). O usuário pode mudar no próprio perfil:

| Coluna | Risco |
|---|---|
| `full_name`, `phone`, `matricula`, `empresa` | Baixo (cadastro), mas `matricula` pode ser usada para cruzar com folha/SGG — conferir. |
| `filial_ativa` | **Sem risco**: `filial_filtro` só aceita o valor se estiver em `filiais_permitidas`. |
| `organization_id` | Baixo: estrutura legada; `is_org_admin` não usa essa coluna. |
| **`email`** | **ALTO**: `accept_pending_invites()` dá papel e acesso comparando convites pendentes com `profiles.email`. Um usuário logado pode trocar o próprio e-mail no perfil para o de alguém convidado e receber o papel do convite (agrava o achado crítico da verificação completa). |

Não há coluna de papel/perfil em `profiles` (papel só em `user_roles`).

## Pontos de atenção (sem alteração)
1. **[alto]** `profiles.email` editável + `accept_pending_invites` (acima).
2. **[alto]** Achados da verificação completa já no `backlog.md`: assistente de IA sem login, área do cliente por QR aceitando contrato de outro cliente, convite aceito sem e-mail confirmado.
3. **[médio]** Políticas de `profiles`/`user_roles` estão para o papel `public` (inclui visitante sem login). Hoje bloqueiam porque dependem de `auth.uid()`, mas o padrão do projeto é `authenticated`.
4. **[baixo]** Tabelas legadas `branch_access`, `organization_roles`, `organization_invites`, `organizations`, `branches` continuam com políticas ativas e uma função (`accept_pending_invites`) que dá papel — candidatas a desativar.
5. **[baixo]** `user_roles` tem políticas sobrepostas (`admins_manage_roles` ALL + INSERT/UPDATE/DELETE separados) — redundante, não inseguro.

## Tabela por tabela
Todas com RLS = sim. Nenhuma com `USING (true)` nem "só autenticado".

| Tabela | RLS | Nº políticas | Políticas (comando:nome) |
|---|---|---|---|
| abastecimento_alerta_historico | sim | 1 | SELECT:abast_hist_select |
| abastecimento_alerta_notas | sim | 2 | INSERT:abast_notas_insert · SELECT:abast_notas_select |
| abastecimento_alertas | sim | 2 | INSERT:abast_alertas_insert · SELECT:abast_alertas_select |
| abastecimento_sync_execucoes | sim | 1 | SELECT:abastecimento_sync_ver |
| allocations | sim | 2 | ALL:manage_alloc · SELECT:view_alloc |
| anomalies | sim | 3 | ALL:manage_anomalies · INSERT:insert_anomalies_admin_gestor · SELECT:view_anomalies_admin_gestor |
| automation_locks | sim | 1 | SELECT:al_select |
| billing_cycles | sim | 2 | ALL:bc_write · SELECT:bc_select |
| billing_fronts | sim | 2 | ALL:bf_write · SELECT:bf_select |
| bm_ai_reviews | sim | 3 | INSERT:Fiscal registra conferência · SELECT:Ver conferências de contratos acessíveis · UPDATE:Fiscal atualiza pendências |
| bm_send_approvals | sim | 1 | SELECT:Ver liberações das medições acessíveis |
| branch_access | sim | 2 | ALL:branch_access_write · SELECT:branch_access_select |
| branches | sim | 2 | ALL:branches_write · SELECT:branches_select |
| budget_actuals | sim | 2 | ALL:budget_actuals_write · SELECT:budget_actuals_select |
| budget_lines | sim | 2 | ALL:budget_lines_write · SELECT:budget_lines_select |
| budget_period_closures | sim | 2 | ALL:bpc_write · SELECT:bpc_select |
| budget_projections | sim | 2 | ALL:bp_write · SELECT:bp_select |
| budgets | sim | 4 | DELETE:budgets_delete · INSERT:budgets_insert · SELECT:budgets_select · UPDATE:budgets_update |
| chamado_historico | sim | 1 | SELECT:ler |
| chamado_interacoes | sim | 2 | INSERT:escrever · SELECT:ler |
| chamado_itens | sim | 3 | INSERT:gravar · SELECT:ler · UPDATE:editar |
| chamado_membros | sim | 3 | DELETE:apagar · INSERT:gravar · SELECT:ler |
| chamado_servicos | sim | 3 | INSERT:gravar · SELECT:ler · UPDATE:editar |
| chamado_setores | sim | 3 | INSERT:gravar · SELECT:ler · UPDATE:editar |
| chamado_sla | sim | 3 | INSERT:gravar · SELECT:ler · UPDATE:editar |
| chamados | sim | 3 | INSERT:abrir · SELECT:ler · UPDATE:atender |
| cliente_logos | sim | 2 | ALL:cliente_logos_write · SELECT:cliente_logos_select |
| colaborador_apelidos | sim | 1 | SELECT:colaborador_apelidos_ver |
| combustivel_nfe | sim | 3 | DELETE:combustivel_nfe_excluir · INSERT:combustivel_nfe_incluir · SELECT:combustivel_nfe_ver |
| consistencia_pendencias | sim | 1 | SELECT:cp_select |
| contract_amendments | sim | 3 | DELETE:amend_delete · INSERT:amend_insert · SELECT:amend_select |
| contract_filiais | sim | 2 | ALL:contract_filiais_admin · SELECT:contract_filiais_select |
| contract_readjustments | sim | 1 | SELECT:readj_select |
| contracts | sim | 4 | DELETE:contracts_delete · INSERT:contracts_insert · SELECT:contracts_select · UPDATE:contracts_update |
| contrato_frota | sim | 4 | DELETE:frota contrato exclusao · INSERT:frota contrato insercao · SELECT:frota contrato leitura · UPDATE:frota contrato atualizacao |
| contrato_frota_documentos | sim | 1 | SELECT:documentos frota leitura |
| contrato_frota_vida_util | sim | 4 | DELETE:vida util contrato exclusao · INSERT:vida util contrato insercao · SELECT:vida util contrato leitura · UPDATE:vida util contrato atualizacao |
| cost_centers | sim | 2 | ALL:manage_cc · SELECT:view_cc |
| epi_assinaturas | sim | 3 | INSERT:epi_assinaturas_criar · SELECT:epi_assinaturas_ler · UPDATE:epi_assinaturas_revogar |
| epi_auditoria | sim | 1 | SELECT:epi_auditoria_ler |
| epi_ca_base | sim | 1 | SELECT:epi_ca_base_ler |
| epi_entregas | sim | 1 | ALL:epi_entregas_colab |
| epi_estoque_movimentos | sim | 2 | INSERT:epi_estoque_lancar · SELECT:epi_estoque_ler |
| epi_fichas_importadas | sim | 3 | INSERT:epi_fichas_importadas_criar · SELECT:epi_fichas_importadas_ler · UPDATE:epi_fichas_importadas_atualizar |
| epi_item_apelidos | sim | 3 | INSERT:gravar · SELECT:ler · UPDATE:editar |
| epi_itens | sim | 3 | INSERT:epi_itens_criar · SELECT:epi_itens_ler · UPDATE:epi_itens_editar |
| epi_liberacao_historico | sim | 1 | SELECT:epi_lib_hist_ler |
| epi_prazo_historico | sim | 1 | SELECT:epi_prazo_hist_ler |
| epi_tamanhos | sim | 1 | ALL:epi_tamanhos_colab |
| escala_ajustes | sim | 1 | ALL:ajustes da escala visivel |
| escala_modelos | sim | 1 | ALL:modelos de escala por contrato e filial |
| escalas | sim | 1 | ALL:escalas por filial |
| expense_records | sim | 4 | DELETE:delete_expense_records · INSERT:insert_expense_records · SELECT:view_expense_records_restricted · UPDATE:update_expense_records |
| feedback | sim | 4 | ALL:manage_feedback_admin · INSERT:insert_feedback · SELECT:view_feedback_owner_or_admin · UPDATE:update_own_feedback |
| feedback_loop | sim | 3 | ALL:manage_feedback_loop · INSERT:insert_feedback_loop_priv · SELECT:view_feedback_loop_priv |
| filiais | sim | 2 | ALL:filiais_admin · SELECT:filiais_select |
| filial_acessos | sim | 2 | ALL:filial_acessos_admin · SELECT:filial_acessos_select |
| fin_classificacao_historico | sim | 1 | SELECT:fin_hist_ver |
| fin_credores | sim | 3 | INSERT:fin_credores_ins · SELECT:fin_credores_ver · UPDATE:fin_credores_upd |
| fin_dividas_saldo | sim | 4 | DELETE:fin_ds_del · INSERT:fin_ds_ins · SELECT:fin_ds_ver · UPDATE:fin_ds_upd |
| fin_empresas | sim | 1 | SELECT:fin_empresas_ver |
| fin_finalidade_mapa | sim | 4 | DELETE:fin_mapa_del · INSERT:fin_mapa_ins · SELECT:fin_mapa_ver · UPDATE:fin_mapa_upd |
| fin_financ_alertas | sim | 4 | DELETE:fin_financ_alertas_del · INSERT:fin_financ_alertas_ins · SELECT:fin_financ_alertas_ver · UPDATE:fin_financ_alertas_upd |
| fin_financ_ativos | sim | 4 | DELETE:fin_financ_ativos_del · INSERT:fin_financ_ativos_ins · SELECT:fin_financ_ativos_ver · UPDATE:fin_financ_ativos_upd |
| fin_financ_config | sim | 3 | INSERT:fin_fconfig_ins · SELECT:fin_fconfig_ver · UPDATE:fin_fconfig_upd |
| fin_financ_correcoes | sim | 2 | INSERT:fin_fcorr_ins · SELECT:fin_fcorr_ver |
| fin_financ_divergencias | sim | 4 | DELETE:fin_financ_divergencias_del · INSERT:fin_financ_divergencias_ins · SELECT:fin_financ_divergencias_ver · UPDATE:fin_financ_divergencias_upd |
| fin_financ_documentos | sim | 4 | DELETE:fin_financ_documentos_del · INSERT:fin_financ_documentos_ins · SELECT:fin_financ_documentos_ver · UPDATE:fin_financ_documentos_upd |
| fin_financ_eventos | sim | 1 | SELECT:fin_feventos_ver |
| fin_financ_garantias | sim | 4 | DELETE:fin_financ_garantias_del · INSERT:fin_financ_garantias_ins · SELECT:fin_financ_garantias_ver · UPDATE:fin_financ_garantias_upd |
| fin_financ_importacoes | sim | 4 | DELETE:fin_financ_importacoes_del · INSERT:fin_financ_importacoes_ins · SELECT:fin_financ_importacoes_ver · UPDATE:fin_financ_importacoes_upd |
| fin_financ_pagamentos | sim | 4 | DELETE:fin_financ_pagamentos_del · INSERT:fin_financ_pagamentos_ins · SELECT:fin_financ_pagamentos_ver · UPDATE:fin_financ_pagamentos_upd |
| fin_financ_parcelas | sim | 4 | DELETE:fin_financ_parcelas_del · INSERT:fin_financ_parcelas_ins · SELECT:fin_financ_parcelas_ver · UPDATE:fin_financ_parcelas_upd |
| fin_financiamentos | sim | 4 | DELETE:fin_financiamentos_del · INSERT:fin_financiamentos_ins · SELECT:fin_financiamentos_ver · UPDATE:fin_financiamentos_upd |
| fin_lancamento_classificacao | sim | 4 | DELETE:fin_lc_del · INSERT:fin_lc_ins · SELECT:fin_lc_ver · UPDATE:fin_lc_upd |
| fin_lancamentos | sim | 1 | SELECT:fin_lancamentos_ver |
| fin_meses | sim | 1 | SELECT:fin_meses_ver |
| fin_saldos_banco | sim | 4 | DELETE:fin_sb_del · INSERT:fin_sb_ins · SELECT:fin_sb_ver · UPDATE:fin_sb_upd |
| fin_saldos_iniciais | sim | 1 | SELECT:fin_saldos_iniciais_ver |
| fin_sync_execucoes | sim | 1 | SELECT:fin_sync_ver |
| folha_auditoria | sim | 1 | SELECT:folha_ver |
| folha_competencias | sim | 2 | INSERT:folha_inserir · SELECT:folha_ver |
| folha_comprovantes | sim | 4 | DELETE:folha_excluir · INSERT:folha_inserir · SELECT:folha_ver · UPDATE:folha_editar |
| folha_funcionarios | sim | 4 | DELETE:folha_excluir · INSERT:folha_inserir · SELECT:folha_ver · UPDATE:folha_editar |
| folha_importacoes | sim | 4 | DELETE:folha_excluir · INSERT:folha_inserir · SELECT:folha_ver · UPDATE:folha_editar |
| folha_lancamentos | sim | 4 | DELETE:folha_excluir · INSERT:folha_inserir · SELECT:folha_ver · UPDATE:folha_editar |
| folha_ocorrencias | sim | 4 | DELETE:folha_excluir · INSERT:folha_inserir · SELECT:folha_ver · UPDATE:folha_editar |
| folha_rateios | sim | 4 | DELETE:folha_excluir · INSERT:folha_inserir · SELECT:folha_ver · UPDATE:folha_editar |
| folha_rubricas | sim | 4 | DELETE:folha_excluir · INSERT:folha_inserir · SELECT:folha_ver · UPDATE:folha_editar |
| folha_tomadores | sim | 4 | DELETE:folha_excluir · INSERT:folha_inserir · SELECT:folha_ver · UPDATE:folha_editar |
| frota_abastecimento_ajustes | sim | 1 | SELECT:frota_abastecimento_ajustes_ver |
| frota_abastecimentos | sim | 2 | ALL:frota_abastecimentos_filial · SELECT:frota_abastecimentos_proprio_ver |
| frota_alinhamentos | sim | 2 | INSERT:alinhamentos_insercao · SELECT:alinhamentos_leitura |
| frota_doc_tipos | sim | 3 | INSERT:frota_doc_tipos_incluir · SELECT:frota_doc_tipos_ler · UPDATE:frota_doc_tipos_editar |
| frota_fatura_aprovacoes | sim | 1 | SELECT:frota_fatura_aprovacoes_ver |
| frota_fatura_posto_itens | sim | 2 | INSERT:frota_fatura_itens_incluir · SELECT:frota_fatura_itens_ver |
| frota_faturas_posto | sim | 2 | INSERT:frota_faturas_posto_incluir · SELECT:frota_faturas_posto_ver |
| frota_import_valores | sim | 0 | — |
| frota_km_correcoes | sim | 1 | SELECT:km_correcoes_ler |
| frota_km_parametros | sim | 2 | SELECT:km_param_ler · UPDATE:km_param_editar |
| frota_km_saltos_ignorados | sim | 1 | SELECT:km_saltos_ler |
| frota_locacao_aliases | sim | 2 | ALL:frota_locacao_aliases_gravar · SELECT:frota_locacao_aliases_ver |
| frota_locacao_importacoes | sim | 2 | INSERT:frota_locacao_importacoes_incluir · SELECT:frota_locacao_importacoes_ver |
| frota_modelos | sim | 4 | DELETE:modelos exclusao · INSERT:modelos edicao · SELECT:modelos leitura interna · UPDATE:modelos atualizacao |
| frota_placa_correcoes | sim | 2 | ALL:frota_placa_correcoes_gravar · SELECT:frota_placa_correcoes_ver |
| frota_pneu_catalogo | sim | 2 | ALL:catalogo_escrita · SELECT:catalogo_leitura |
| frota_pneu_movimentos | sim | 3 | INSERT:frota_pneu_mov_ins · INSERT:frota_pneu_mov_insert_permitidas · SELECT:frota_pneu_mov_ver |
| frota_pneus | sim | 3 | ALL:frota_pneus_filial · INSERT:frota_pneus_insert_permitidas · SELECT:frota_pneus_select_permitidas |
| frota_posto_medicoes | sim | 1 | ALL:frota_medicoes_posto_filial |
| frota_posto_turnos | sim | 1 | ALL:frota_turnos_filial |
| frota_postos | sim | 1 | ALL:frota_postos_filial |
| frota_veiculo_documentos | sim | 1 | ALL:frota_veiculo_documentos_acesso |
| frota_vida_util | sim | 4 | DELETE:vida util exclusao · INSERT:vida util insercao · SELECT:vida util leitura interna · UPDATE:vida util atualizacao |
| inconsistencia_tratativas | sim | 4 | DELETE:inconsistencia_tratativas_reabrir · INSERT:inconsistencia_tratativas_incluir · SELECT:inconsistencia_tratativas_ver · UPDATE:inconsistencia_tratativas_alterar |
| manut_etapas | sim | 3 | INSERT:manut_etapas_incluir · SELECT:manut_etapas_ver · UPDATE:manut_etapas_editar |
| manut_glosas | sim | 1 | ALL:manut_glosas_reserva |
| manut_kpi_metas | sim | 2 | SELECT:Ver metas de manutenção · UPDATE:Alterar metas de manutenção |
| manut_kpi_metas_historico | sim | 1 | SELECT:Ver histórico das metas |
| manut_manuais | sim | 3 | INSERT:manut_manuais_ins · SELECT:manut_manuais_ler · UPDATE:manut_manuais_upd |
| manut_manuais_historico | sim | 1 | SELECT:manut_manuais_historico_ler |
| manut_os | sim | 1 | ALL:manut_os_filial |
| manut_os_assinaturas | sim | 3 | INSERT:manut_os_assinaturas_criar · SELECT:manut_os_assinaturas_ler · UPDATE:manut_os_assinaturas_revogar |
| manut_os_atestados | sim | 1 | ALL:manut_os_atestados_filial |
| manut_os_cadastros | sim | 3 | INSERT:manut_os_cadastros_incluir · SELECT:manut_os_cadastros_ver · UPDATE:manut_os_cadastros_editar |
| manut_os_checklists | sim | 1 | ALL:manut_os_checklists_filial |
| manut_os_compra_historico | sim | 1 | SELECT:manut_os_compra_historico_ler |
| manut_os_compra_itens | sim | 1 | ALL:manut_os_compra_itens_acesso |
| manut_os_documentos | sim | 1 | ALL:manut_os_documentos_filial |
| manut_os_fiscal | sim | 1 | ALL:manut_os_fiscal_filial |
| manut_os_fotos | sim | 1 | ALL:manut_os_fotos_acesso |
| manut_os_itens | sim | 1 | ALL:manut_os_itens_filial |
| manut_os_laudo_itens | sim | 1 | ALL:manut_os_laudo_itens_filial |
| manut_os_orcamentos | sim | 1 | ALL:manut_os_orcamentos_acesso |
| manut_os_reuso_decisoes | sim | 2 | INSERT:manut_os_reuso_decisoes_incluir · SELECT:manut_os_reuso_decisoes_ler |
| manut_plano_itens | sim | 4 | DELETE:manut_itens_del · INSERT:manut_itens_ins · SELECT:manut_itens_ler · UPDATE:manut_itens_upd |
| manut_planos | sim | 4 | DELETE:manut_planos_del · INSERT:manut_planos_ins · SELECT:manut_planos_ler · UPDATE:manut_planos_upd |
| manut_preventivas_agendadas | sim | 1 | SELECT:manut_preventivas_agendadas_ver |
| manut_qr_sessoes | sim | 0 | — |
| manut_qr_tentativas | sim | 0 | — |
| manut_qr_tokens | sim | 2 | SELECT:manut_qr_tokens_interno · UPDATE:manut_qr_tokens_revogar |
| manut_reserva_config | sim | 2 | INSERT:manut_reserva_config_nova · SELECT:manut_reserva_config_ler |
| manut_reserva_suspensoes | sim | 1 | ALL:manut_reserva_susp |
| manut_reservas | sim | 1 | ALL:manut_reservas_filial |
| manut_solicitacao_historico | sim | 1 | SELECT:manut_solicitacao_historico_ver |
| manut_solicitacoes | sim | 2 | SELECT:manut_solicitacoes_ver · UPDATE:manut_solicitacoes_editar |
| manut_transferencias | sim | 1 | SELECT:manut_transferencias_ver |
| manut_veiculo_planos | sim | 3 | INSERT:manut_veiculo_planos_ins · SELECT:manut_veiculo_planos_ler · UPDATE:manut_veiculo_planos_upd |
| manut_veiculos | sim | 1 | ALL:manut_veiculos_filial |
| measurement_dispatches | sim | 1 | SELECT:md_select |
| measurement_import_reviews | sim | 2 | INSERT:measurement_import_reviews_insert · SELECT:measurement_import_reviews_select |
| measurement_items | sim | 4 | DELETE:delete_meas_items · INSERT:insert_meas_items · SELECT:view_meas_items · UPDATE:update_meas_items |
| measurement_rule_profiles | sim | 2 | ALL:manage_rule_profiles · SELECT:view_rule_profiles |
| measurement_status_history | sim | 1 | SELECT:msh_select |
| measurements | sim | 4 | DELETE:delete_measurements · INSERT:insert_measurements · SELECT:view_measurements · UPDATE:update_measurements |
| monday_manutencao | sim | 1 | SELECT:monday_manutencao_filial |
| organization_invites | sim | 2 | ALL:invites_write · SELECT:invites_select |
| organization_roles | sim | 2 | ALL:org_roles_write · SELECT:org_roles_select |
| organizations | sim | 3 | INSERT:orgs_insert · SELECT:orgs_select · UPDATE:orgs_update |
| passagens | sim | 4 | DELETE:delete_passagens · INSERT:insert_passagens · SELECT:view_passagens_restricted · UPDATE:update_passagens |
| permissoes_log | sim | 1 | SELECT:log admin |
| permissoes_perfil | sim | 2 | ALL:perfil admin · SELECT:perfil le |
| permissoes_usuario | sim | 2 | ALL:usuario admin · SELECT:usuario le |
| plans | sim | 1 | SELECT:plans_read |
| process_logs | sim | 4 | DELETE:delete_process_logs_admin · INSERT:insert_process_logs_admin · SELECT:view_process_logs_scoped · UPDATE:update_process_logs_admin |
| profiles | sim | 4 | ALL:admins_manage_profiles · SELECT:users_view_own_profile · SELECT:admins_and_scoped_gestor_view_profiles · UPDATE:users_update_own_profile |
| qqp_items | sim | 2 | ALL:manage_qqp · SELECT:view_qqp |
| ride_records | sim | 4 | DELETE:ride_records_delete · INSERT:ride_records_insert · SELECT:view_rides · UPDATE:ride_records_update |
| sgg_acao_evidencias | sim | 3 | DELETE:sgg_acao_evidencias_excluir · INSERT:sgg_acao_evidencias_incluir · SELECT:sgg_acao_evidencias_ver |
| sgg_acao_tratativas | sim | 2 | INSERT:sgg_acao_tratativas_incluir · SELECT:sgg_acao_tratativas_ver |
| sgg_acoes | sim | 1 | ALL:sgg_filial |
| sgg_auditoria_respostas | sim | 1 | ALL:sgg_filial |
| sgg_auditorias | sim | 1 | ALL:sgg_filial |
| sgg_checklist_itens | sim | 1 | ALL:SGG equipe interna |
| sgg_checklist_modelos | sim | 1 | ALL:SGG equipe interna |
| sgg_colaboradores | sim | 1 | ALL:sgg_filial |
| sgg_documentos | sim | 1 | ALL:sgg_filial |
| sgg_treinamento_dispensas | sim | 1 | SELECT:sgg_filial_ler |
| sgg_treinamento_exigencias | sim | 1 | ALL:sgg_treinamento_exigencias_tudo |
| sgg_treinamento_participacoes | sim | 1 | ALL:sgg_filial |
| sgg_treinamento_turmas | sim | 1 | ALL:sgg_filial |
| sgg_treinamentos | sim | 3 | INSERT:sgg_treinamentos_criar · SELECT:sgg_treinamentos_ler · UPDATE:sgg_treinamentos_editar |
| sgg_veiculos | sim | 1 | ALL:sgg_filial |
| sla_evaluations | sim | 2 | ALL:manage_sla · SELECT:view_sla |
| sla_indicators | sim | 2 | ALL:manage_sla_ind · SELECT:view_sla_ind |
| supplier_bm_comparisons | sim | 2 | INSERT:supplier_bm_comparisons_insert · SELECT:supplier_bm_comparisons_read |
| user_roles | sim | 6 | ALL:admins_manage_roles · DELETE:only_admin_delete_user_roles · INSERT:only_admin_insert_user_roles · SELECT:view_own_roles · SELECT:admins_view_roles · UPDATE:only_admin_update_user_roles |