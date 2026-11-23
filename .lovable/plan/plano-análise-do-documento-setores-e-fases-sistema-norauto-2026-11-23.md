# Plano: análise do documento "setores e fases" × sistema Norauto

## Diagnóstico (o que já existe)
| Tema do documento | Situação hoje |
|---|---|
| Permissões por perfil | Existe (perfil + exceção por usuário, com histórico) |
| Portal do cliente (manutenção) | Existe (QR, autorizações, avaliação) |
| Nora com confirmação humana | Parcial: falta painel de taxa de aceite |
| Cadastro único (veículo/cliente/motorista) | Parcial: veículos do SGG e da Frota em listas separadas; cliente só dentro do contrato |
| Trilha de auditoria | Parcial: por módulo, sem visão única |
| Vencimento de documentos do veículo | Parcial: falta régua 60/30/7 e escalonamento |
| Escalas com travas | Parcial: não confere CNH/exames nem conflito de veículo |
| CNH/toxicológico | Parcial: controla validade, mas não bloqueia escala |
| Margem/CPK/TCO | Parcial |
| Alçada 500/5.000 na manutenção | Parcial: hoje é limite configurável |
| Renovação de contrato | Parcial: aviso 90/60/30 via n8n |
| Faturamento/cobrança | Parcial: falta régua de cobrança |
| Sinistros, Suprimentos, POPs/LGPD, KPIs com dono | Parcial |
| Veículo parado, Multas com prazo, Vistoria de locação, Mapa de disponibilidade | Não existe |

Fora do escopo (o documento também recomenda): ERP fiscal, CT-e, DETRAN, gateway de pagamento continuam nos sistemas próprios.

## Fase 0 — Fundação e segurança (somente leitura/acréscimos, sem mudar regras)
1. Backup das regras antes de mudanças, com restauração (aguardando sua escolha na pergunta).
2. Linha do tempo única de auditoria: tela que junta os históricos já existentes (contratos, permissões, O.S., chamados, SGQ), só leitura.
3. Relatório de cadastro duplicado: placas/chassis do SGG que não batem com a Frota, e CPFs repetidos — só aponta, não une.
4. Catálogo de KPIs: fórmula, fonte, meta e responsável de cada indicador do painel executivo.

## Fase 1 — Alertas que já usam dados existentes (regra nova = precisa sua aprovação)
5. Veículo parado: sem contrato ativo e sem O.S. há mais de X dias (X configurável, sugestão 3).
6. Régua de vencimento de documentos do veículo 60/30/7 dias, com chamado ao gestor se vencer.
7. Aviso na escala quando o motorista tem CNH/exame vencido (aviso, sem bloquear, até você aprovar o bloqueio).
8. Painel de taxa de aceite da Nora.

## Fase 2 — Novos módulos (cada um precisa sua aprovação antes)
9. Multas: cadastro, condutor pelo contrato/escala na data, prazo D-5/D-2.
10. Vistoria de entrega/devolução de locação com fotos guiadas e comparador.
11. Mapa de disponibilidade por placa com aviso de dupla alocação.
12. Régua de cobrança e renovação 60/30/15.

## Regras seguidas
- Uma melhoria por vez, com verificação; nenhum nome de tabela/campo alterado.
- Antes de cada item, listo arquivos e motivo; depois, o que mudou e o que não foi tocado.
- Itens 5–12 mudam ou criam regras: só começo com sua aprovação explícita de cada um.

## Detalhes técnicos
- Item 1 (opção "foto das configurações"): tabela append-only com cópia em JSON das tabelas de regras (`permissoes_perfil`, `fin_alerta_limites`, `manut_kpi_metas`, `frota_km_parametros`, etc.), restauração por RPC com motivo e permissão admin/gerente geral; o backup diário do Lovable Cloud continua como rede de segurança do banco inteiro.
- Itens 2–4: telas de leitura sobre tabelas existentes, sem migrações de regra.
