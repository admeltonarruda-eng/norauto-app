# Validação das melhorias do documento (mesmo arquivo enviado antes)

## Cadastro único — conferido agora no banco
Placas repetidas na frota: 0 · chassis repetidos: 0 · CPFs repetidos: 0 · colaboradores ativos sem CPF: 0 · veículos do SGG fora da frota: 0.
Conclusão: a base já está íntegra; não precisa criar tela nova para isso agora.

## Setor por setor
| # | Setor | Já existe | Vale implementar |
|---|---|---|---|
| 1 | Comercial | contratos, preços, reajuste, aviso de vencimento 90/60/30 | renovação 60/30/15 no sistema (sem n8n) |
| 2 | Reservas | reserva de substituição com SLA | **novo: mapa de disponibilidade por placa + aviso de dupla alocação** |
| 3 | Entrega/vistoria | checklist e fotos da O.S. | **novo: vistoria de entrega com fotos obrigatórias** |
| 4 | Devolução/avarias | laudo e autorização do cliente na O.S. | **novo: comparador saída × retorno, laudo e contestação** |
| 5 | Frota | ficha, documentos, CPK de pneus, lucro por veículo | alerta de veículo parado; régua 60/30/7 |
| 6 | Manutenção | preventiva, O.S., 3 cotações, pneus, NF/fotos | alçada por faixa (500/5.000) — só se você quiser trocar a regra atual |
| 7 | Fretamento | escalas, medições, SLA | aviso de CNH/exame vencido e checklist pré-viagem |
| 8 | Motoristas/RH | SGG, ASO, treinamentos, CNH | ligar a validade à escala |
| 9 | Logística | — | adiar (baixa dor hoje) |
| 10 | Financeiro | faturamento, conciliação, inadimplência | régua de cobrança |
| 11 | Multas | — | **novo módulo: multas com prazo D-5/D-2** |
| 12 | Sinistros | registro na O.S. corretiva | adiar |
| 13 | Suprimentos | compras da O.S. | adiar |
| 14 | Compliance | SGQ completo, EPI, LGPD parcial | leitura obrigatória de POPs |
| 15 | BI | executivo, KPIs, BM previsto × realizado | catálogo de KPIs com dono |

## Não recomendado
ERP fiscal, CT-e, DETRAN e pagamentos continuam nos sistemas próprios (o documento também orienta isso).

## Ordem sugerida
1. Catálogo de KPIs (só leitura, já aprovado)
2. Veículo parado
3. Régua de documentos 60/30/7
4. Multas (novo módulo)
5. Vistoria + avarias (novo módulo, maior retorno segundo o documento)
