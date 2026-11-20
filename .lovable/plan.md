# Pipeline de chamados de risco baixo (v1)

## O que dá para fazer dentro do sistema
1. **Tela de chamados de melhoria** (`/melhorias`): abrir chamado, ver status, spec, eventos, alterações e botão "Reverter esta alteração".
2. **Portão de risco (regra testada)**: módulo `pipeline-risco` com allowlist (src/components, src/routes de página, estilos/textos, leituras, validações de formulário) e blocklist absoluta (drizzle/migrations, supabase/migrations, policies RLS, auth, .env/secrets, pagamento). Qualquer arquivo bloqueado ou fora da allowlist ⇒ `auto_aplicavel = false` e vai para a fila humana. A regra também roda no banco (trigger) para ninguém marcar à mão um chamado bloqueado como automático.
3. **Spec técnico por IA**: função no servidor (IA do Lovable) que lê o chamado e grava arquivos prováveis + mudança proposta + classificação; o portão acima decide.
4. **Estados**: rascunho → em_analise → aguardando_aprovacao → em_execucao → concluido; falha de build/teste volta para em_analise com o erro em `ticket_events`. Conclusão exige `aprovado_por` (humano) e grava `execucao_tipo = 'ia_assistida'`. Status muda só por uma função do banco que registra o evento.
5. **Rollback**: `ticket_changes` ganha `commit_anterior`; o botão cria um pedido de revert e registra evento. Sem `commit_anterior`, a alteração não pode ser aprovada.
6. **Feature flag**: tabela `feature_flags` (chave, ticket, solicitante, liberar_todos_em = +24/48h). Hook `useFlag(chave)` liga só para o solicitante até a data; depois para todos.

## O que depende de fora do sistema
- **Branch, build/lint/testes, PR e merge** acontecem no GitHub, não dentro do app. É preciso conectar o projeto a um repositório GitHub e um token com permissão de criar branch e PR. Sem isso, os passos 2, 3, 5 e 7 do seu fluxo ficam como "pedido pendente" no chamado.
- **Screenshot antes/depois**: o preview do Lovable existe, mas gerar print automático exige um serviço que abra o preview (GitHub Actions com Playwright).

## Ordem (uma etapa por vez, com verificação)
1. Portão de risco + testes. 2. Estados/eventos no banco. 3. Tela de chamados. 4. Spec por IA. 5. Rollback e flags. 6. Integração GitHub (após token).

## Detalhes técnicos
- Novas colunas aditivas: `tickets.spec jsonb`, `tickets.auto_aplicavel bool`, `ticket_changes.commit_anterior text`, `ticket_changes.flag_chave text`.
- RPC `ticket_mudar_status(ticket, novo, motivo)` SECURITY DEFINER, perfis ti/admin/agente.
