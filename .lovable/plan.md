# Declaração de Nada Consta automática por contrato

## O que muda para você
- Nova tela **Medições → Declarações de nada consta**: uma declaração por contrato e por mês, gerada automaticamente e guardada no sistema (PDF + registro de quem/quando).
- Texto igual ao modelo Alcoa atual, com os dados preenchidos do cadastro do contrato: empresa Norauto (razão social/CNPJ), cliente (razão social/endereço), objeto do contrato, **OC/acordo correta do contrato** (acaba o erro 2154237 × 2151316), cidade e data de emissão.
- Robô diário gera a declaração do mês para cada contrato marcado como "emite nada consta", **somente quando houver base** (ver pergunta abaixo). Botão "Gerar agora" para gerente geral/admin.
- Cada declaração gerada fica imutável; nova versão só por reemissão com motivo (fica no histórico).
- A declaração gerada entra automaticamente no dossiê da medição do mês e na conferência do lote AWA.

## Arquivos (novos/alterados) e motivo
- Banco (nova migração): `nada_consta_config` (por contrato: ativo, cidade, texto do objeto, OC) e `nada_consta_declaracoes` (contrato, competência, versão, PDF, hash, emitido por/quando, motivo de reemissão); RLS por contrato/filial; sem update/delete.
- `src/lib/nada-consta.ts` (novo, testado): regra de quando pode emitir e montagem do texto.
- `src/lib/nada-consta-pdf.ts` (novo): PDF com logos padrão.
- `src/lib/nada-consta.functions.ts` (novo): gerar/reemitir com checagem de perfil.
- `src/routes/api/public/jobs/nada-consta.ts` (novo): robô diário com trava (`automation_locks`).
- `src/routes/_app/medicoes/nada-consta.tsx` (novo) + item no menu `navegacao`.
- Nada é alterado em medições, valores, faturamento, aprovações ou nos documentos já arquivados.

## Decisões pendentes
- Quando gerar (pergunta enviada).
- Assinatura: o PDF sai com linha de assinatura em branco para assinar/carimbar; assinatura eletrônica fica para depois.
