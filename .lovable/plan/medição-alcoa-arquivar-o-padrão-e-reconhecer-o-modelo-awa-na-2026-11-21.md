# Medição Alcoa: arquivar o padrão e reconhecer o modelo AWA na importação em lote

## O que muda para você
1. **Dossiê da medição**: cada medição passa a ter uma pasta com BM, release (OC parcelada), fatura/NF e declarações. Os 7 PDFs de outubro/2026 já entram nela como medição de referência, 100% concluída.
2. **Importar BMs em lote reconhece o modelo AWA**: identifica o contrato pela OC 2151316, o mês pelo período e a frente pela letra do boletim (A = Veículos, B = Mão de obra), e lê o valor do período, o acumulado e o saldo.
3. **Conferência automática**: confere BM × release × fatura/NF, a soma acumulado anterior + período = acumulado atual, e o saldo da OC. Divergência aparece como alerta e nunca altera valor sozinha.
4. Release, fatura, NF e declaração jogados na importação em lote são reconhecidos e anexados ao dossiê do mês certo.

## Regras
- O lançamento só acontece com o seu clique, pelo mesmo caminho já usado no BMM (medição aberta, ainda editável).
- O histórico de outubro fica registrado como concluído, sem passar de novo pela aprovação nem disparar e-mail.
- Os arquivos seguem o acesso do contrato (perfil + filial).

## Ordem (uma entrega por vez, com teste)
1. Dossiê + arquivo de outubro.
2. Leitor AWA e conferências.
3. Reconhecimento de release/fatura/NF na importação em lote.

## Detalhes técnicos
- Tabela nova de documentos por medição (tipo, número, valor, data, hash), em pasta privada, com a regra de acesso do contrato.
- Módulo novo, que roda no navegador, para o modelo AWA, com testes usando os textos de outubro; mapeamento das linhas da OC para as frentes.
- A medição histórica de outubro é criada como aprovada, com origem "histórico importado", sem disparo pelo robô.
