# Análise geral e melhorias graduais — Norauto

## Resultado da análise

Revisão de qualidade de código, consultas, tratamento de falhas, testes e documentos anteriores. Não é uma auditoria integral de todos os fluxos em produção.

**Verificado agora:** 40 testes existentes de caixa, cobertura, PDF e integrações de agentes passaram. A entrada no celular (384 × 681) abriu sem erros ou deslocamento horizontal. Há registro de falha de carregamento de um arquivo da aplicação no preview, mas ela não se repetiu no teste local; não há causa confirmada para corrigir.

### Problemas confirmados e seu impacto

| Prioridade | Problema | Impacto para quem usa |
|---|---|---|
| 1 | O sino não considera falhas/carregamento de quatro consultas auxiliares ao mostrar “Tudo em dia”; falha da consulta de saúde dos robôs vira lista vazia. | Pode esconder avisos importantes e transmitir uma confirmação indevida. |
| 2 | Financeiro pagina lançamentos, mas não os mapas de finalidade e as classificações manuais. | Acima do limite de resposta, uma classificação salva pode não entrar nas telas e no PDF da Controladoria. O limite efetivo e as quantidades atuais não foram medidos. |
| 3 | Transferências da frota buscam apenas as 300 mais recentes antes de aplicar filtros e exportar. | Uma busca por data/placa antiga pode aparecer vazia; o arquivo exportado herda o corte. |
| 4 | Em erro de resolução do QR, “Já tenho protocolo” limpa o erro e leva ao carregamento sem contexto; falha de agenda vira ausência de preventiva. | O cliente não consegue usar a alternativa oferecida e pode interpretar indisponibilidade como agenda vazia. |
| 5 | Cinco leitores compartilhados de Frota e dois de associações de pagadores do RH não garantem leitura completa. Frota também carrega o conteúdo de todos os documentos retornados. | Listas podem perder itens/versões/associações; o resumo transfere documentos que não precisa exibir. |

**Manutenção:** há importadores de BM com 988–2.263 linhas e uso de tipos genéricos que anulam verificações. O tamanho sozinho não comprova lentidão; separar responsabilidades será um incremento posterior, não uma reescrita.

**Testes:** o projeto tem testes de regras e integração. A única rotina automática encontrada executa testes de robôs; a etapa de banco pode ser pulada sem sessões configuradas. Não foi encontrada proteção automatizada das transições de erro do sino/QR. A configuração real dos segredos do repositório não foi verificada.

## Sequência proposta

A aprovação autoriza estes ajustes de consulta e apresentação, **um por vez**, sem alterar fórmulas, identidade, deduplicação, status, tabelas ou permissões.

1. **[Feito] Corrigir os estados do sino.** Preservar grupos já carregados, informar falhas parciais com nova tentativa e só mostrar “Tudo em dia” após concluir com sucesso todas as consultas habilitadas. Testar cada falha e carregamento; conferir recuperação na tela com sessão autorizada.
2. **[Feito] Completar a leitura das classificações financeiras.** Paginar mapas e ajustes com ordenação estável, mantendo o classificador e o histórico integral. Testar classificação decisiva na segunda página e erro em página posterior; conferir DFC e PDF pelo mesmo recorte.
3. **[Feito] Eliminar o corte do histórico de transferências.** Buscar páginas autorizadas com ordenação estável, mantendo filtros e exportador. Testar mais de 300 registros, empate de datas e falha de leitura; conferir um resultado antigo na lista e no arquivo.
4. **[Feito] Recuperar a consulta por protocolo e a agenda do QR.** Permitir o acompanhamento sem depender da resolução do veículo; distinguir falha de agenda de ausência real e oferecer nova tentativa. Ajustar quebra dos rótulos longos nos dois botões. Testar falha → acompanhamento, falha → nova tentativa e agenda realmente vazia; conferir em 384px. Verificação de e-mail e acesso a registros privados permanecem intactos.
5. **Completar os leitores restantes por módulo.** Primeiro RH: histórico de pagadores e correções; depois Frota: peças, itens e versões de documentos. Separar consulta de resumo do conteúdo imutável somente após testar o download da versão original. Conferir cada leitor isoladamente antes do seguinte.

Não incluir atualização de dependências, exclusão de arquivos/tabelas ou divisão de grandes importadores nesta primeira sequência. Não há código morto ou duplicação divergente suficientemente comprovados para justificar exclusões.

## Segurança — resumo do scan existente

O scan profundo de 21/11/2026 às 05:32 UTC lista **17 avisos**: redirecionamentos, consultas de informações de acesso de outros usuários, fórmulas em exportações, consultas públicas/links cancelados e mudança de prazos de chamados. Os demais scanners retornaram zero achados. Todos os resultados estão marcados como não atualizados em relação ao código atual.

Não foi feita revisão de segurança independente, nenhuma ocorrência foi corrigida ou ignorada, e isso não comprova que o sistema está seguro. Atualizar o scan pela aba Segurança e escolher os achados para correção em um incremento separado.

## Arquivos e detalhes técnicos

- Etapa 1: `src/components/NotificationCenter.tsx:106–137,160–243`; teste focado do estado agregado, sem alterar regras de quais eventos geram alerta.
- Etapa 2: `src/components/financeiro/dados.tsx:31–56`; testes próximos ao módulo. O PDF continua usando esse mesmo classificador.
- Etapa 3: `src/routes/_app/gestao-frota.tsx:296–335`; testes de completude do histórico e recorte.
- Etapa 4: `src/routes/c.$token.tsx:48–76,89–121`; testes de recuperação e estados vazios, sem modificar funções servidoras ou acesso público.
- Etapa 5: `src/routes/_app/folha/importar.tsx:52–70` e `src/components/frota/shared.tsx:34–88`, com respectivos testes e consumidores mínimos quando necessário.
- Documentação: `README.md` e `roadmap.md` em cada incremento; listar arquivos exatos antes de editar e registrar o que permaneceu intacto.

Leitura completa usa páginas com ordenação determinística e propaga falhas; não substituir um corte por outro. Não limitar o histórico financeiro ao mês visível: ele também sustenta a classificação. O snapshot completo da importação selecionada da Controladoria é intencional e será preservado.

## Condição de conclusão de cada etapa

Testes focados e regressões existentes aprovados, preview sem erros de compilação, fluxo central conferido com acesso autorizado, telas de celular e computador verificadas e dados temporários removidos. Depois, iniciar a próxima etapa; qualquer mudança de regra fora deste plano exige aprovação específica.

**Até a aprovação:** apenas diagnóstico e documentação; nenhuma mudança funcional, registro financeiro, cálculo ou permissão alterados.