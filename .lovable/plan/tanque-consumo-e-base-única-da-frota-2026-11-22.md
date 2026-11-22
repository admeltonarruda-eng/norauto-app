# Tanque, consumo e base única da frota

## Situação encontrada
- 578 veículos na frota, nenhum com tanque ou consumo preenchido (por isso "Pendente" em todos).
- Cerca de 100 modelos diferentes; 10 modelos cobrem mais da metade da frota (Hilux, Bros, Polo, Gol, Mobi, Saveiro, Master, micro-ônibus).
- Tanque/consumo ficam numa tabela separada da Revisão de Preço; a frota já tem "Modelos" (6 cadastrados) e o histórico de abastecimento por placa.

## O que será feito (por etapas, uma de cada vez)
1. **Ficha técnica por modelo** (uma vez por modelo, vale para todas as placas): tanque (L) e consumo Inmetro (km/l, cidade/estrada) pesquisados por IA com fonte citada. Fica como "sugerido" até alguém aprovar; nada é aplicado sozinho.
2. **Consumo real** por placa calculado do histórico (km rodado ÷ litros, ignorando km suspeito).
3. **Comparação real × Inmetro** com cor: verde excelente, amarelo regular, vermelho ruim, cinza sem base.
4. **Vínculo com a frota**: placa herda tanque/consumo do modelo aprovado; ajuste por placa continua possível.
5. **Base única**: a ficha passa a ser a fonte do cadastro de veículos, da Revisão de Preço e dos relatórios da frota — sem copiar dados para vários lugares.
6. Análise geral de pendências de cadastro (veículos sem modelo, postos sem CNPJ, abastecimentos sem posto) num relatório; correções fora do escopo vão para o backlog.

## Decisões que preciso de você
- Faixas das cores (proposta): verde ≥ 95% do Inmetro, amarelo 80–95%, vermelho < 80%.
- Quem aprova a ficha sugerida pela IA (proposta: admin e gerente geral).

## Arquivos (técnico)
- Novo: `src/lib/frota-ficha-tecnica.ts` (+ teste) — cores e consumo real.
- Novo: `src/lib/frota-ficha-tecnica.functions.ts` — pesquisa por IA no servidor.
- Banco: novas colunas opcionais em `frota_modelos` (tanque, consumo Inmetro, fonte, status) — nada renomeado.
- Alterado: tela de cadastro de veículos da Revisão de Preço e leitura de parâmetros do motor, passando a usar a ficha do modelo quando a placa não tiver valor próprio.
- Não tocado: regras de km, motor de pontuação, abastecimentos gravados, permissões.
