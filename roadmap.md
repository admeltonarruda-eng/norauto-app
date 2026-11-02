# Roadmap

- [x] Etapa 1: cadastro completo (campos de contrato, frentes de faturamento, importação das 62 linhas, divergências)
- [x] Etapa 2: controle mensal de faturamento (ciclos, status automático, ligação com medição aprovada)
- [x] Etapa 3: confiabilidade (aprovações travadas no banco, histórico de status, regra financeira única, erros visíveis, troca de perfil atômica)
- [x] Etapa 4: painéis e gráficos (painel executivo, funil, painel de faturamento, aging, filtros, exportar Excel)
- [x] Etapa 5: alertas (sininho com contagem real, resumo por responsável para o n8n)
- [ ] Confirmar com o usuário: "valor contratual" da planilha é mensal ou total; índice de reajuste padrão (4,5% provisório)
- [x] Medições automáticas: importar BM (PDF/Excel) direto na medição, gerar rascunho repetindo o último aprovado, enviar por e-mail ao cliente (+ cópia interna) na data de fechamento só se aprovada
- [ ] Ativar envio de e-mail: aguardando o usuário configurar o domínio de envio (depois: criar modelo do e-mail, ligar measurement-mailer e EMAIL_ENVIO_ATIVO)
