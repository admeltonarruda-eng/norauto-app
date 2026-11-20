# Análise geral do sistema — velocidade e integração

Nada foi alterado. Abaixo, só problemas confirmados, do mais grave ao mais leve.

## 1. Dados que ficam desencontrados entre telas (integração)
- **Abastecimento pode deixar o km do veículo errado.** Na importação de fatura, cada linha compara com o km antigo guardado na tela; uma fatura com 200 e depois 150 pode gravar 150 por último. No lançamento manual, se a atualização do km falhar, a tela diz "salvo" mesmo assim.
- **Uma tela não avisa a outra.** Depois de abastecer, fechar O.S., transferir ou alocar veículo, Manutenção, Gestão da frota e Relatórios continuam mostrando o km/contrato antigo até recarregar a página (5 lugares).
- **Erros escondidos viram "sucesso".** A auditoria de abastecimento, a sincronização do SharePoint e a checagem de duplicidade da fatura tratam falha de leitura como "nada encontrado" — podem gerar auditoria sem histórico ou oferecer duplicados.

## 2. Telas lentas (responsividade)
- **Telas que baixam tudo de uma vez:** 27 consultas pedem até 5.000–10.000 linhas (Receita, Por filial, Executivo, sino de notificações, Pneus, BMs entregues). Hoje as tabelas são pequenas, mas o servidor corta em 1.000 linhas sem avisar — quando crescerem, os números saem errados em silêncio.
- **O sino de notificações** roda em toda página e baixa medições, QQP e saúde dos robôs a cada abertura — pesa em todas as telas.
- **Telas gigantes:** importação de BM (2.263 linhas), contrato (1.297), resumo MPSA (1.291), abastecimento (707). Abrem devagar no celular e são difíceis de manter.
- **337 cortes de lista com "primeiros N"** ainda existem (parte em resumos, parte escondendo linhas).

## 3. Qualidade de código
- 351 pontos que desligam a checagem de tipos (`as any`) — erros de dados só aparecem com o usuário.
- 122 testes existem, mas nenhum cobre a gravação de abastecimento + km, que é o fluxo que mais quebra.

## Plano proposto (cada passo deixa o sistema funcionando)
1. **Km do abastecimento no banco:** lançamento e importação gravam o km pela função única do banco (maior km por veículo, nunca desce) e mostram erro se falhar. Teste novo. *Conferir: importar fatura de teste com km fora de ordem.*
2. **Uma única "atualização de veículo":** toda mudança de veículo atualiza Frota, Manutenção e Relatórios juntos. *Conferir: abastecer e ver o km novo nas três telas sem recarregar.*
3. **Parar de esconder erros** nas 3 rotinas citadas. *Conferir: simular falha e ver aviso.*
4. **Sino mais leve:** contar no banco em vez de baixar tabelas; atualizar a cada poucos minutos. *Conferir: tempo de abertura das páginas.*
5. **Painéis Receita/Por filial/Executivo:** leitura paginada ou totais calculados no banco. *Conferir: mesmos números de hoje.*
6. **Dividir as 4 telas gigantes** em partes carregadas só quando abertas. *Conferir: mesma tela, abertura mais rápida.*

Segurança: não incluída aqui — rode uma varredura na aba Segurança.
