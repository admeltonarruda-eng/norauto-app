## Segurança (verificação completa de 20/11) — corrigido em 20/11
- ✅ [crítico] Assistente IA (`/api/chat`) responde sem login — qualquer pessoa gasta créditos de IA.
- ✅ [crítico] Área do cliente por QR (`validarPosseQr`) não confere se o contrato informado é do veículo do QR — expõe dados de outro cliente.
- ✅ [crítico] Convites antigos (`accept_pending_invites`) dão papel a quem cria conta com o e-mail convidado, sem confirmar o e-mail.
- ✅ [aviso] Relatório CSV da frota não neutraliza células que começam com = + - @ (fórmulas).
- Trocar os 29 `confirm()`/`alert()` do navegador pela janela padrão (AlertDialog): exige tornar as ações assíncronas — mudança de comportamento, precisa de aprovação.
- Revisar os 87 `<button>` soltos (chips, cartões clicáveis) caso a caso; não são botões primário/secundário/destrutivo.
