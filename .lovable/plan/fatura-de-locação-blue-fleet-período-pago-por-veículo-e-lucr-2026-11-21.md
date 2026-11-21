# Fatura de locação Blue Fleet → período pago por veículo e lucro × custo

## O que a fatura traz (FA-3965, Alcoa, contrato 2151316)
- 63 linhas "LOCAÇÃO DE VEÍCULO, SEM MOTORISTA, NO PERÍODO DE dd/mm/aaaa A dd/mm/aaaa" com modelo, placa e valor.
- Blocos "REEMBOLSO CONFORME DETALHES: OS-xxxxx … PLACA …" com peças/serviços repassados ao cliente.
- Cabeçalho: número da fatura, emissão, vencimento, CNPJ do cliente, contrato/OC e "Powered by Blue Fleet".

## Fluxo
```text
PDF Blue Fleet ─► leitor (sem IA) ─► validação cruzada ─► prévia por placa ─► Confirmar
                                                                              │
          período de locação do veículo fechado (fatura nº, valor, período) ◄─┘
                                   │
     Painel "Lucro × custo por veículo": receita faturada − custos do mês
     (combustível + O.S./peças + pneus + alinhamento + depreciação), mês a mês e no ano
```

## 1. Leitura da fatura (Blue Fleet)
- Reconhece pelo rodapé "Blue Fleet" + "LOCAÇÃO DE VEÍCULO". Junta as linhas quebradas e lê modelo, placa (sem "-"), período e valor.
- Lê os reembolsos por O.S. e placa como "reembolso" (receita repassada, separada da locação).
- Na importação em lote, a fatura Blue Fleet passa a abrir este fluxo, em vez de só ficar como "Identificado".

## 2. Validação cruzada (vários critérios, nunca um só)
Bloqueia até você confirmar:
- O contrato/OC da fatura não é o de nenhum contrato do sistema, ou o CNPJ do cliente não é o do contrato.
- A placa não está na frota, ou está ligada a outro contrato.
- O mesmo veículo e o mesmo período já foram faturados (em outra fatura ou na mesma).
- A soma das linhas não bate com o total da fatura.

Só avisa:
- O período não é o mês inteiro.
- O valor está diferente do que esse veículo costuma faturar (mais de 15% do padrão).
- A placa é do contrato, mas não aparece na fatura.
- O mês no nome do arquivo não bate com o período.

## 3. Gravação (nova tabela, só com o seu "Confirmar")
- `frota_locacao_periodos`: uma linha por veículo × período, com veículo, placa, contrato, fatura, emissão, vencimento, período de início e fim, valor, tipo (locação/reembolso), O.S. do reembolso, arquivo (SHA-256) e quem importou.
- Uma placa não pode ter dois períodos de locação que se sobrepõem. Isso fica travado no próprio banco.
- A gravação é feita por um único passo seguro (`importar_fatura_locacao`), tudo ou nada: só admin, gerente geral ou gestor, e só para contratos que a pessoa pode ver.
- O histórico só cresce: corrigir um período é estornar e lançar de novo, sempre com o motivo.
- Não muda km, contrato, situação do veículo nem a medição.

## 4. Painel Lucro × custo por veículo (Frota)
- Filtros: contrato, placa, ano.
- Por veículo e por mês: receita faturada (locação + reembolso), custos (combustível, O.S./peças, pneus, alinhamento, depreciação) e lucro.
- Gráficos com a evolução mensal de receita, custo e lucro, e o total do ano. A tabela mostra os meses sem fatura como "—".
- Exportação em Excel/PDF com as logos padrão.
- O cálculo fica num módulo único com testes, reaproveitando os custos que o sistema já calcula. Nenhum valor é inventado.

## Arquivos
- Novos: `src/lib/bluefleet-fatura.ts` (leitor + validação) e teste; `src/lib/lucro-veiculo.ts` (cálculo) e teste; `src/components/frota/ImportarFaturaLocacao.tsx`; rota `src/routes/_app/frota/lucro-veiculos.tsx`; migração com tabela, trava e RPC.
- Alterados: `importar-lote.tsx` (encaminhar a fatura Blue Fleet), `navegacao` (menu Frota), `src/components/frota/AGENTS.md`.
- Não mexo: leitor AWA, medições, fatura do posto, km e contratos.

## Dúvida antes de começar
O reembolso de peças (O.S.) conta como receita do veículo no lucro? Proposta: sim, numa coluna separada, e o custo dessas peças entra pela O.S.
