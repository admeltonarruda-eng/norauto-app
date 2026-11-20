# Nora rules

- Nora (AI attendant, `/assistente`, `api/chat.ts`) only uses predefined tools; read tools query as the user (RLS), write tools only insert a `nora_acoes` proposal, and changes run solely through the `nora_decidir_acao` RPC triggered by the on-screen Confirmar button, which rechecks permission/filial and stores antes/depois — chat text can never execute an action.
