# Módulo Folha por Tomador (Grupo RH) — NRT e LOG separados

Baseado no documento de requisitos e nos arquivos de outubro/2026 (folhas analíticas Nasajon/Persona e comprovantes Itaú SISPAG).

## O que os arquivos mostram
- **Folha analítica (PDF Nasajon)**: empresa (CNPJ 30.181.350 = LOG; Rent a Car = NRT), competência, **Lotação = tomador** (ex.: "0003 - VOTORANTIM CIMENTOS N/NE S/A"), por colaborador: matrícula, nome, cargo, admissão, rubricas de rendimento/desconto, líquido, bases INSS/IRRF/FGTS e FGTS; resumo por rubrica por lotação e geral.
- **Comprovantes (PDF Itaú)**: 1 por página — empresa debitada, favorecido, agência/conta, valor, data/hora, CTRL e autenticação.

## O que será criado (usando a estrutura atual)
- Novo item **RH › Folha por tomador**, com acesso pelo mesmo controle de permissões/filiais do sistema; visão **NRT**, **LOG** e **Consolidado** (como no Financeiro).
- Tomador = cliente já cadastrado (contrato/`tomador` do colaborador), colaborador = cadastro existente do SGG (vínculo por matrícula → nome, mesma regra das fichas de EPI). Logos dos clientes nos relatórios.

### Telas
1. **Cockpit da competência** — etapa do ciclo (D-6 … D+1), pendências críticas, % concluído, bloqueio de nova competência enquanto a anterior não for encerrada.
2. **Importar folha** — envia o PDF; leitura automática (sem IA, regra fixa do layout Nasajon) quebra por lotação/tomador; prévia com totais conferidos contra o "Resumo Geral" antes de gravar; evita duplicidade (hash do arquivo + empresa + competência).
3. **Importar comprovantes** — lê os PDFs Itaú, guarda cada página como comprovante (original imutável) e casa com o colaborador pelo nome + valor líquido; status pendente / recebido / validado / divergente.
4. **Validação** — colaborador sem tomador, rateio ≠ 100%, rubrica sem classificação, tomador sem contrato vigente, líquido da folha ≠ valor pago, colaborador sem comprovante, comprovante sem colaborador. Fechamento bloqueado com pendência crítica aberta (ou justificada).
5. **Alocação e rateio** — colaborador ↔ tomador com % e vigência (padrão: lotação da folha = 100%), histórico.
6. **Rubricas** — classificação provento / desconto / encargo / benefício, aprendida das importações e editável.
7. **Extrato por tomador** — PDF analítico e sintético por tomador (rubricas, encargos FGTS/INSS patronal, líquido), com comprovantes anexados em sequência e nome padrão `tomador_competência_tipo`. Download e envio por e-mail ao responsável do tomador (com registro e reenvio só com justificativa), após aprovação da coordenação.
8. **Painel** — custo por tomador (vs mês anterior e mesmo mês do ano anterior), headcount e rateio, movimentações (admissões/desligamentos), comprovantes e conformidade, KPIs (prazo de fechamento, % conciliados no prazo, divergências). Excel e PDF.

### Governança
- Trilha de auditoria de alocação, rateio, status de comprovante e fechamento (antes/depois, quem, quando).
- Arquivos em armazenamento privado; acesso só para perfis autorizados (LGPD).

## Fases
- **Fase 1 (agora)**: tabelas, importação da folha e dos comprovantes, conciliação, validação/bloqueio, extrato por tomador com comprovantes, painel básico, NRT/LOG.
- **Fase 2**: envio automático agendado (etapas 5 e 6), alertas de pendência, rateio por dias, comparativos anuais completos.

## Detalhes técnicos
- Tabelas: `folha_competencias` (empresa, competência, etapa, fechada_em), `folha_importacoes` (arquivo, hash), `folha_lancamentos` (colaborador, tomador, rubrica, tipo, valor, referência), `folha_colaboradores` (líquido, bases, FGTS por competência), `folha_rubricas`, `folha_alocacoes`, `folha_comprovantes` (+ arquivo em bucket privado), `folha_ocorrencias`, `folha_envios`, `folha_auditoria` (triggers, somente leitura).
- Leitura dos PDFs no navegador (pdf.js) e regras puras em módulo testável `folha-tomador` (parser Nasajon, parser Itaú, conciliação, validações, totais) com testes usando os arquivos enviados.
- RLS via `tem_permissao('folha')` + filiais; mudanças de etapa só por RPC.
