# Nora rules

- Nora (AI attendant, `/assistente`, `api/chat.ts`) only uses predefined tools; read tools query as the user (RLS), write tools only insert a `nora_acoes` proposal, and changes run solely through the `nora_decidir_acao` RPC triggered by the on-screen Confirmar button, which rechecks permission/filial and stores antes/depois — chat text can never execute an action.
- Nora learns only through `nora_instrucoes` (admin-written), `nora_avaliacoes` with an admin-activated `orientacao`, and per-user `nora_preferencias`, read under the caller's RLS and appended to the system prompt after the mandatory rules — learning can shape answers but never widens permissions or skips Confirmar.
