# Importar BMMs passados e gerar os próximos automaticamente

## Como funciona hoje
1. **Leitor de BMM em lote** (Medições → Importar BMs): lê o PDF, acha o contrato e o mês e grava **só o valor bruto** numa medição que já existe e ainda está em rascunho. As linhas do QQP (10, 20…) não são gravadas, e o BMM é recusado se o mês não tiver medição criada.
2. **Robô de medições** (diário): 5 dias antes do fechamento, cria o rascunho do mês **repetindo só o valor bruto** da última medição aprovada. Os itens não são copiados.
3. **Emissão do BM**: usa o padrão vigente (v1.1 BMM) e as linhas de `measurement_items`. Por isso o BMM gerado sai sem as linhas do QQP quando a medição não tem itens.
4. Uma medição só serve de base quando está **aprovada**, e isso exige passar por fiscal, analista e gestor, um passo de cada vez.

**Resultado:** os BMMs antigos importados ficam em rascunho, sem itens, e não viram base. O próximo BMM sai só com o valor total.

## Fluxo proposto
```text
PDF BMM antigo ─► Leitor (modo Histórico) ─► medição do mês criada se faltar
                  + itens QQP (linha, qtd, valor)  ─► "Histórico aprovado" (auditado)
                                                        │
Robô (5 dias antes) ◄───────────── última aprovada ◄───┘
   └► rascunho do mês com os MESMOS itens × preço vigente do QQP/aditivo
        └► fluxo normal: fiscal → analista → gestor → liberação do gerente geral
             └► BM emitido no padrão vigente (com histórico, saldo acumulado e restante) → e-mail
```

### Etapas (uma de cada vez, com verificação)
1. **Leitor em modo Histórico**: opção na importação em lote. Cria a medição do mês quando ela falta (sem duplicar, usando a verificação de BM já lançado) e grava os itens do BMM ligados às linhas do QQP. A ligação é pelo código da linha; se não houver código, pela descrição e preço únicos do QQP ativo, nunca criando linha nova. Uma linha que não se encaixa fica como divergência para tratativa.
2. **Histórico aprovado**: função do banco própria, só para admin ou gerente geral, que marca BMMs passados (meses já faturados) como aprovados. Grava um registro em `measurement_status_history` com o motivo "importação de histórico" e o arquivo de origem. Não passa pela liberação de envio, então nunca manda e-mail de mês antigo.
3. **Robô copia itens**: o rascunho automático passa a copiar as quantidades dos itens da última aprovada, com o preço vigente no período (`precoEsperado`). O valor bruto vira a soma dos itens; sem itens na base, continua repetindo o valor bruto como hoje.
4. **Painel de acompanhamento**: no Painel BMM, mostra por contrato: meses importados, base atual, próximo fechamento e situação do próximo BMM (gerado, em aprovação, liberado, enviado).
5. **Testes** de cada regra: modo histórico sem duplicar, ligação ao QQP, quem pode aprovar o histórico, cópia de itens com preço vigente e o caso sem itens.

## O que não muda
- O envio continua exigindo aprovação do gestor e liberação do gerente geral, com o mesmo valor.
- O padrão de BM autorizado pelo cliente (v1.1) não é alterado.
- Nenhuma tabela ou coluna é renomeada. Mês antigo nunca é enviado por e-mail.

## Técnico
- Arquivos: `src/lib/bm-lote.ts` (+ teste), `src/lib/norauto-bmm-pdf.ts` (itens), `applyBmmPdfToMeasurement` (modo histórico), nova RPC `aprovar_medicao_historico` (SECURITY DEFINER, sem EXECUTE para anon), `src/lib/auto-measurement.ts` / `.server.ts` (cópia de itens, + testes), `painel-bmm.tsx`.
- Regra nova em `AGENTS.md`: a aprovação de histórico é o único atalho de status e é sempre auditada.
