# Nora na área do cliente (QR)

Hoje a Nora só funciona para usuários internos com login. O cliente que abre o QR não tem login; por isso, toda ação da Nora ali precisa valer **só para o veículo do QR** e **só depois do código por e-mail** (verificação já existente).

## O que o cliente poderá fazer pela Nora
1. **Tirar dúvidas** sobre o veículo do QR (plano, próxima preventiva, etapa dos pedidos).
2. **Ver histórico de manutenção** do veículo: O.S. concluídas, datas e serviços (sem valores internos de compra, fornecedores ou custos).
3. **Solicitar cópia de O.S. antiga**: a Nora registra o pedido; a equipe envia o PDF. Nada é baixado direto pela IA.
4. **Agendar manutenção**: a Nora monta o pedido (preventiva/corretiva, data, período) e mostra um botão **Confirmar**; só o clique cria a solicitação, pelo mesmo caminho do formulário atual.
5. **Avaliar a O.S. nova**: nota de 1 a 5 e comentário, uma vez por O.S. concluída.
6. **Autorizar O.S. e avarias**: o cliente vê o orçamento/avaria (descrição, fotos, valor ao cliente) e clica **Autorizar** ou **Recusar com motivo**. A Nora apenas explica; a decisão é sempre o clique.

## Regras de segurança
- Sem verificação por e-mail: só dúvidas gerais e acompanhamento por protocolo + telefone (como hoje).
- Nenhuma ação sem clique explícito; tudo auditado (quem, quando, IP, antes/depois).
- Autorização de cliente não substitui aprovações internas (orçamentos, gerente geral) nem muda valores.

## Decisões que preciso de você
- Quem do cliente pode autorizar O.S./avarias: qualquer e-mail verificado do contrato, ou só um responsável cadastrado?
- Quais valores o cliente vê na autorização (total ao cliente, ou por item)?

## Etapas (uma por vez, com testes)
1. Nora somente leitura no QR (dúvidas + histórico), após verificação.
2. Agendamento com botão Confirmar.
3. Pedido de O.S. antiga e avaliação da O.S.
4. Autorização de O.S. e avarias (novas tabelas de decisão/avaliação, append-only).

## Detalhes técnicos
- Nova rota servidora de chat pública validando a sessão verificada (`manut_qr_sessoes`) e o token do QR; ferramentas predefinidas sem SQL, filtradas pelo veículo.
- Tabelas novas: `manut_os_avaliacoes_cliente`, `manut_os_autorizacoes_cliente`, `manut_os_pedidos_copia` (RLS, só service role escreve via funções verificadas).
- Arquivos: `src/routes/c.$token.tsx`, `src/lib/area-cliente.functions.ts`, novo `src/components/nora/NoraCliente.tsx`, `src/routes/api/public/nora-cliente.ts`.
