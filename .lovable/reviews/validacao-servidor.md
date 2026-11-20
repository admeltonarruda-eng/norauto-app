# Revisão dos endpoints — proposta (nada aplicado)

**Escopo revisado:** 59 funções do servidor, 8 robôs, 3 rotas do n8n e o assistente. Não existem Edge Functions no projeto.

**Já estão protegidos no servidor e ficam como estão:**
- **Robôs:** os 8 exigem a chave do agendador.
- **n8n:** as 3 rotas exigem assinatura válida.
- **Assistente:** exige login.
- **Assinaturas por link:** o token do link é a autorização.
- **Área do cliente pelo QR:** limita tentativas, limita tamanhos e confere o contrato.
- **Funções com login:** 49 exigem login. As que gravam usam as regras do banco, por filial e papel. As de ação sensível conferem o papel antes, como robôs manuais, envio de BM, convites, pagamento do posto e anexo oficial.

## A) Só validação de entrada (comportamento igual) — proposto aplicar

### 1. `src/lib/he-audit.functions.ts` — auditHeContract / applyHeFixes
Os identificadores eram aceitos sem conferência.
```diff
- .inputValidator((input: { contractId: string }) => input)
+ .inputValidator((input: unknown) => z.object({ contractId: z.string().uuid() }).parse(input))
...
- .inputValidator((input: { contractId: string; itemIds?: string[] }) => input)
+ .inputValidator((input: unknown) => z.object({ contractId: z.string().uuid(), itemIds: z.array(z.string().uuid()).max(2000).optional() }).parse(input))
```

### 2. `src/lib/area-cliente.functions.ts` — solicitarQr (pedido público pelo QR)
A foto era decodificada inteira antes de checar o tamanho. Um envio enorme pode travar o servidor.
```diff
- foto: i?.foto && typeof i.foto.base64 === "string" ? { ... } : null,
+ foto: i?.foto && typeof i.foto.base64 === "string" && i.foto.base64.length <= Math.ceil(TAMANHO_FOTO_MAX * 1.37) + 100 ? { ... } : null,
```
Igual a hoje: uma foto grande demais é descartada e o pedido segue, mostrando "sem foto".

### 3. `src/lib/fluxo-caixa.functions.ts`, `abastecimento-sharepoint`, `placa-autocorrecao`, `abastecimento-precos`, `measurement-automation` (`runMeasurementAutomationNow`), `filial-usuarios` (`situacaoLogins`)
Essas funções não recebem dados, ou já filtram o que recebem. Nada a mudar.

## B) Checagem de permissão a mais — muda quem consegue usar, precisa de aprovação

### 4. Leitura de documentos por IA
Funções afetadas: `lerFaturaPosto`, `lerNotaFiscalOs`, `lerOrcamentoOs`, `lerDocumentoFinanciamento`, `lerAuditoriaSgg`, `lerChecklistSgg`, `lerRelacaoItensSgg`, `redigirTextoOs`, `analisarEscalasIA`, `analisarAbastecimentos`, `explicarAlertaAbastecimento`, `conferirCupomAbastecimento`, `resumoExecutivoFinanciamento`, `validateMeasurementWithAI`.

Hoje qualquer pessoa logada pode chamá-las, inclusive motorista e fornecedor, e cada chamada gasta créditos de IA. A proposta é exigir a permissão de editar do módulo correspondente, usando as mesmas permissões do menu:
```diff
+ const { data: pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "<módulo>", _acao: "editar" });
+ if (!pode) throw new Error("Sem permissão para usar esta leitura.");
```
**Exceção:** `lerFotosAbastecimento` continua liberada para o motorista, porque faz parte do lançamento pelo celular.

### 5. Correções automáticas manuais
Funções afetadas: `autoCorrigirPlacasAgora` e `autoAjustarPrecosAgora`.

Hoje basta ser da equipe interna. A proposta é exigir também a permissão de editar abastecimento, igual ao "Sincronizar agora".
