# Portal do colaborador: o que já existe e o fluxo proposto

## Por que aparece "conta ainda não vinculada"
O portal só mostra dados depois que o RH liga o login da pessoa ao cadastro dela (tela **RH › Ponto › Vincular conta**). Hoje **nenhuma conta está ligada**. Ainda não houve importação de ponto nem termo de ajuste.

## O que o sistema já tem (e onde)
| Assunto | Já existe | Aparece no portal hoje? |
|---|---|---|
| Ficha de EPI | Ficha NR-6, entregas, assinatura por link | Não, só pelo link do WhatsApp |
| ASO | Situação (em dia, a vencer, vencido, inapto) no SGG e no crachá | Não |
| Escala e rota | 31 de 32 escalas ligadas ao colaborador, com placa, rota e horários | Não |
| Ponto | Importação da planilha e termo de ajuste criado pelo RH, que o colaborador assina | Sim, só o termo criado pelo RH |
| Justificativa feita pelo colaborador | — | **Não existe** |
| Assinatura do supervisor | — | **Não existe** |

## Proposta: um portal só, com 4 abas
1. **Meu EPI**: itens em uso, troca prevista, fichas pendentes para assinar e botão "Pedir EPI", que usa o pedido já criado.
2. **Meu ASO**: situação, data do próximo exame e restrições (só leitura).
3. **Minha escala**: hoje e próximos 7 dias, com horários, placa, rota e folgas (só leitura).
4. **Meu ponto**: marcações importadas do mês, com destaque para falta, atraso e marcação faltando. Inclui os termos do RH, como já é hoje.

## Fluxo novo: justificativa de ponto (formulário padrão)
```text
Colaborador                    Supervisor                      RH
-----------                    ----------                      --
1. Escolhe o dia no ponto
2. Tipo: marcação errada,
   esquecimento, falta,
   atestado, serviço externo
3. Horário correto e motivo
   (+ foto do atestado)
4. Assina com o dedo ------->  5. Recebe aviso no painel
                                  e link no WhatsApp
                               6. Confere: assina e aprova
                                  ou devolve com motivo ----->  7. Valida (ou recusa com motivo)
                                                               8. PDF do formulário assinado
                                                                  pelos dois fica no histórico
```
Regras propostas:
- O pedido só segue para a próxima pessoa quando está assinado. Cada etapa fica registrada com data e hora, impressão do conteúdo assinado e IP, igual ao termo de hoje.
- Depois de assinado, ninguém edita. Uma correção vira um novo pedido.
- Supervisor = gestor da filial ou do contrato do colaborador (**confirmar com você**).
- Prazo para pedir justificativa: até X dias após o dia (**confirmar com você**).
- A validação do RH **não altera** o ponto importado nem a folha. Ela só registra a decisão, seguindo a regra atual.

## Arquivos que seriam criados ou alterados
- Nova tabela de justificativas, com as três assinaturas e o histórico (só acrescenta, não renomeia nada).
- `src/routes/colaborador.tsx` passa a ter as abas. As funções de leitura do próprio colaborador ficam em um arquivo novo.
- Nova tela no RH para o supervisor e o RH aprovarem.
- Nada muda em ficha de EPI, ASO, escala, termos atuais ou folha.
