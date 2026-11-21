# Padrão de medição Alcoa (Juruti) — referência BM10/2026 (outubro/2026)

Fonte: 7 PDFs enviados pelo usuário em 21/11/2026 (medição 100% concluída e enviada ao cliente). Valores copiados dos documentos, sem cálculo próprio.

## Contrato
- Acordo/OC original **2151316**, Alcoa World Alumina Brasil, Juruti/PA (no sistema: CTR2151316/01).
- Valor total da OC: R$ 22.848.181,32. Escopo: leasing/locação de veículos para pessoas e logística.
- O contrato tem duas frentes: **ALCOA - VEÍCULOS** (boletim A) e **ALCOA - MÃO DE OBRA** (boletim B).

## Fluxo de um mês (sequência real de outubro)
1. **BM** no modelo "Planilha Físico Financeira - AWA", período 01/10 a 31/10/2026 (31 dias). Aprovado em 10/11/2026 por Vilson Barata de Andrade Junior (Supervisor de Operação). Acima de R$ 254.000,00 o BM também passa pelo sistema EDAP.
2. **Release (OC parcelada)**: a Alcoa emite uma release do acordo com as linhas e quantidades do BM.
3. **Documento fiscal**: locação sai como fatura de locação, porque a lei municipal 5986 dispensa NF. Mão de obra sai como NFS-e.
4. **Declaração de nada consta**, assinada pela Norauto.

| | BM10/2026 **A** — locação sem mão de obra | BM10/2026 **B** — com mão de obra |
|---|---|---|
| Release | 2151316-39 (17/11/2026) | 2151316-40 (19/11/2026) |
| Linhas | 1 Hilux Powerpack (52 meses-veículo), 2 Polo (5), 3 Strada (5), 14 mau uso (R$ 1.998,00), 19 carro extra Guardião do Fogo ROU5J11 (1) | 15 motoristas (0,83 × R$ 41.451,90 = R$ 34.543,25), 18 lava-jato (1 × R$ 22.797,90) |
| Valor do mês | **R$ 662.463,19** | **R$ 57.341,15** |
| Documento | Fatura de locação FA-4003, emitida em 19/11/2026, R$ 662.463,19 | NFS-e 110, emitida em 19/11/2026, R$ 57.341,15; retenções R$ 9.174,59; líquido R$ 48.166,56 |
| Acumulado anterior → depois | R$ 9.868.467,09 → R$ 10.530.930,28 | R$ 10.530.930,28 → R$ 10.588.271,43 |
| Saldo da OC depois | R$ 12.317.251,04 | R$ 12.259.909,89 |

Os dois BMs são a mesma planilha da OC: o B é lançado em cima do acumulado do A, e o saldo é único.

## Conferências que o sistema deve fazer (regras para validar)
- Valor do BM = total da release = valor da fatura/NF. As três bateram nos dois casos.
- Acumulado anterior + período = acumulado atual, e valor da OC − acumulado = saldo.
- Release A = frente Veículos, release B = frente Mão de obra.
- Quantidades fracionadas (pro rata de dias) são normais, por exemplo 0,83 em motoristas e 1,20 no carro extra.

## Pontos de atenção encontrados
- A **declaração de nada consta** cita a OC/Acordo **2154237**. O usuário confirmou em 21/11/2026 que é erro: o correto é 2151316. A conferência passa a acusar esse erro.
- Os valores de referência das frentes no sistema (R$ 649.439,86 e R$ 64.249,80) diferem dos valores de outubro (R$ 662.463,19 e R$ 57.341,15). É variação normal do mês, não erro.
- O modelo AWA não é o BMM Norauto; a importação em lote agora reconhece os dois.
- Outubro/2026 foi arquivado como medição aprovada (histórico), com os 7 documentos no dossiê.
