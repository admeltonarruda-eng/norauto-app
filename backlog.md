## Segurança (verificação completa de 20/11) — corrigido em 20/11
- ✅ [crítico] Assistente IA (`/api/chat`) responde sem login — qualquer pessoa gasta créditos de IA.
- ✅ [crítico] Área do cliente por QR (`validarPosseQr`) não confere se o contrato informado é do veículo do QR — expõe dados de outro cliente.
- ✅ [crítico] Convites antigos (`accept_pending_invites`) dão papel a quem cria conta com o e-mail convidado, sem confirmar o e-mail.
- ✅ [aviso] Relatório CSV da frota não neutraliza células que começam com = + - @ (fórmulas).
- Revisar os 87 `<button>` soltos (chips, cartões clicáveis) caso a caso; não são botões primário/secundário/destrutivo.

## Evolução financeira — imagens de 22/11/2026
- Conciliação: diagnosticar bancos conhecidos sem saldo na data, por empresa/banco; não alterar tolerância ou certificar completude de contas ativas sem cadastro adequado.
- Contas a pagar/receber: razão de títulos, baixas comprovadas e recebimentos parciais exigem modelagem própria; agendas da planilha e associação por número de NF não equivalem a liquidação integral.
- Balanço/índices societários: aguarda fonte contábil por empresa/data, ativo/passivo/PL, dívida, lucro e dividendos; confirmar aplicabilidade de ações antes de calcular índices por ação. Não derivar de saldo de caixa.
- FCFE/FCFF: aguarda CAPEX segregado, dívida captada/principal amortizado (sem aportes), juros e alíquota efetiva, com ponte para caixa operacional compatível. Investimentos genéricos e parcelas mistas não bastam.
- Emissão fiscal de NF: controle de notas já existe; emissão autorizada depende do serviço fiscal, credenciais e requisitos por município, não apenas da criação de nova tela.
- Precificação e reuniões de resultados: escopos futuros na Controladoria, com premissas comerciais aprovadas e pauta/decisões auditadas; reutilizar custos e relatórios existentes, sem inventar preços/margens.

- Formulários: máscaras (CNPJ/CPF, telefone, valores), seções e textos de ajuda por formulário — aguardando aprovação (máscara pode mudar o formato gravado).

## RH — achados fora do incremento documental (21/11/2026)
- ✅ Isolamento da folha corrigido em 21/11: políticas restritivas por colaborador/filial; cabeçalhos seguros, comprovantes com todos os vínculos autorizados e estruturas/originais consolidados restritos ao acesso completo. Sem alteração de salários ou vínculo automático; evidências em `rh-integracao.md`, seção 12.
- ✅ Sigilo de arquivos SGG/folha corrigido em 21/11: endereços não concedem acesso; todos os vínculos de cada arquivo são verificados, originais de folha exigem acesso completo. Fichas EPI permanecem imutáveis; arquivos antigos intactos. Acesso próprio/equipe/tipo documental do portal continua dependente da modelagem futura.
- Avaliar restrição de escrita no **cadastro** SGG: política ALL com `sgg_pode` e filial ainda não distingue autorização RH nem ação de módulo. Documentos foram corrigidos separadamente com ações e vínculo autorizado; não ampliar dados pessoais no cadastro antes de validação específica.
- Avaliar segregação salarial e auditoria: `folha_funcionarios` mantém valores individuais com leitura de módulo; não disponibilizar essa linha a gestor para gerar resumo. Não foi encontrado trigger de auditoria salarial nessa tabela no catálogo consultado; auditoria de competência não substitui salário/cargo/desligamento. Sem correção nesta etapa.
- Revisar completude de leituras legadas de colaboradores/atividades: cadastro usa uma leitura sem paginação e atividades limitam linhas; não usar essas listas como base completa dos KPIs RH novos. Nenhuma consulta operacional alterada.
- Folha: diferenciar no roteiro/conferência a leitura restrita por filial da conferência consolidada. Ocorrências/importações ocultas por sigilo não devem ser interpretadas como “empresa sem pendências”; ajuste de apresentação pendente, sem modificar cálculos/validações nesta correção de acesso.

## Metadados de páginas — fora da correção de sigilo RH
- Sete páginas de conteúdo preexistentes não definem `head` próprio: Administração, Auditoria, Regras, SLA, lista de Medições e lista/detalhe de Orçamento. Nenhuma dessas páginas foi modificada neste pedido; revisar título/descrição/metadados em incremento de apresentação separado.

## Dupla conferência — riscos de tratamento fora do painel de consulta
- Dupla conferência: o painel de 21/11 impede apresentar resultados/controles durante erro/carregamento histórico; a função `registrar` permanece intacta. Revisar futuramente atomicidade e validação de completude no registro servidor/banco; não considerar o guard de apresentação uma garantia transacional de histórico completo.
- `folha/conferencia.tsx:63-70`: `ignoreDuplicates` preserva ocorrências antigas sem atualizar esperado/apurado; definir versionamento de evidências antes de mudar a regra de registro.
- `components/folha/shared.tsx:15-17`: permissão de editar do módulo pode mostrar ações consolidadas que a proteção de filial recusa; ajustar visibilidade sem ampliar RLS em incremento próprio.
- `components/folha/importar.ts:38-44,63-85`: gravações separadas e consultas de identidade/matrícula sem o paginador podem limitar comprovação de completude da origem; revisar transação/paginação sem mudar identidade ou deduplicação.
- `src/lib/bm-padrao.test.js` não carrega no vitest (arquivo antigo em .js) — avaliar remoção.

## SGQ — divergências fora dos cinco incrementos aprovados (22/11/2026)
- ✅ Complemento aprovado/corrigido em 22/11: `/conferir` delega ao reconhecimento compartilhado com fontes; cargo divergente/anexo/empate exigem conferência. Sem escrita em registros.
- ✅ `/comparar` e pendências normalizam rótulos equivalentes (`REV02` e `2.0`), preservando rótulos/decisões originais.
- ✅ `sugerirDocumento` delega ao reconhecedor compartilhado, preservando assinatura; 88 testes passaram. Conferência visual com respostas isoladas, sem dados privados; consulta autenticada real aguarda sessão da conta solicitante.

- Postos sem cadastro (POSTO MANAUS, ALIANÇA, BREU BRANCO, TUCURUÍ, ITAITUBA, MENINO DEUS, MIRITITUBA, LONGO, PARAGOMINAS): cadastrar com CNPJ para os abastecimentos ganharem referência de preço por posto.
- Proposta (aguarda aprovação): achado novo no motor da Revisão de Preço "produto incompatível com o veículo" usando produtoCompativel (ex.: gasolina em veículo diesel) — exige nova engine_version + suíte de regressão.
- Produto do abastecimento: 1.391 lançamentos sem combustível ("Não informado") — sugerir pelo tipo do veículo.
- Robô da planilha do SharePoint (abastecimento) sem rodada concluída desde 19/11/2026; Monday sem sucesso há 2+ dias — investigar (rodadas cortadas, status 0).
- Km suspeito: pedir conferência do hodômetro ao motorista pelo celular (precisa definir motorista responsável por placa).
- Robôs atrasados: rodadas automáticas da planilha de abastecimento (e às vezes placas/preços, cupons, monday) são cortadas em ~30 s no segundo plano; deixar a leitura incremental para caber no tempo (precisa aprovação — muda a lógica de sincronização).
