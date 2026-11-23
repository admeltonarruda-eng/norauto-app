# Robôs do sistema — diagnóstico e plano de melhoria

## Situação hoje (22/11/2026)

| Robô | Frequência | Situação |
|---|---|---|
| Planilha de abastecimento (SharePoint) | 1 h | **Parado desde 19/11.** Toda rodada é cortada na etapa "leitura da planilha + base" (limite de ~30 s do servidor). |
| monday.com | 1 dia | **Parado desde 19/11.** Lê ~5.700 itens numa rodada só e é cortado. |
| Leitura dos cupons (IA) | 5 min | Corrigido hoje; volta a andar após publicar. |
| Autorizador da Revisão de Preço | 5 min | Rodadas sem resposta e erro "muitos robôs iniciando ao mesmo tempo" quando coincide com outros. |
| Medições automáticas / Robô avaliador | 1 dia | Não aparecem no painel de saúde (sem registro de execução). |
| Correção de placas/preços, fluxo de caixa, consistência, avisos, satisfação, vigia | — | Em dia. |

Painel "Robôs do sistema" mostra nomes técnicos (ex.: `cupom-ia`) e não mostra quantos itens faltam.

## Plano (uma etapa por vez, com verificação)

1. **Planilha SharePoint em partes** — ler a planilha e gravar em lotes, guardando onde parou; cada rodada continua do ponto anterior até terminar. Verificar: rodada conclui e `inseridos/sem_mudanca` aparecem.
2. **Monday em partes** — mesmo modelo: página por página do Monday, retomando do cursor salvo. Verificar: execução bem-sucedida registrada.
3. **Horários sem colisão** — espalhar os horários (hoje vários começam no mesmo minuto) e reduzir o autorizador de preço para 10 min quando não há nada pendente. Verificar: sem erros 502 nos registros.
4. **Medições automáticas e Robô avaliador no painel** — registrar cada execução como os demais. Verificar: aparecem com último sucesso.
5. **Painel mais claro** — nome amigável, status colorido, "pendentes" (fila de cupons, linhas a importar) e última execução. Verificar: tela aberta no celular.

## O que NÃO muda
Regras de negócio, dados já lançados, nomes de tabelas/colunas, o que cada robô decide. Só a forma de dividir o trabalho e mostrar o andamento.

## Detalhes técnicos
- Cursor de retomada guardado em `automation_locks.last_result` (sem coluna nova) ou tabela própria se necessário.
- Respeitar 6 conexões simultâneas por rodada e corte de ~30 s após responder 202.
- Fora do escopo vai para `backlog.md`.
