## Segurança (verificação completa de 20/11) — corrigido em 20/11
- ✅ [crítico] Assistente IA (`/api/chat`) responde sem login — qualquer pessoa gasta créditos de IA.
- ✅ [crítico] Área do cliente por QR (`validarPosseQr`) não confere se o contrato informado é do veículo do QR — expõe dados de outro cliente.
- ✅ [crítico] Convites antigos (`accept_pending_invites`) dão papel a quem cria conta com o e-mail convidado, sem confirmar o e-mail.
- ✅ [aviso] Relatório CSV da frota não neutraliza células que começam com = + - @ (fórmulas).
- Revisar os 87 `<button>` soltos (chips, cartões clicáveis) caso a caso; não são botões primário/secundário/destrutivo.

- Formulários: máscaras (CNPJ/CPF, telefone, valores), seções e textos de ajuda por formulário — aguardando aprovação (máscara pode mudar o formato gravado).

## RH — achados fora do incremento documental (21/11/2026)
- Avaliar isolamento da folha por filial/contrato: políticas atuais consultadas verificam `tem_permissao('folha',ação)` sem predicado de filial; seletor NRT/LOG no navegador não é fronteira de segurança. Nenhuma política alterada.
- Avaliar sigilo de arquivos SGG/folha: leitura atual por bucket + papel/permissão, sem vínculo individual do documento nessas políticas; validar todos os caminhos de arquivo antes de portal RH. Nenhum arquivo, bucket ou política alterado.
- Avaliar restrição de escrita no cadastro/documentos SGG: política ALL com `sgg_pode` e filial não distingue autorização RH nem ação de módulo. Não ampliar dados pessoais ali antes de validação específica.
- Avaliar segregação salarial e auditoria: `folha_funcionarios` mantém valores individuais com leitura de módulo; não disponibilizar essa linha a gestor para gerar resumo. Não foi encontrado trigger de auditoria salarial nessa tabela no catálogo consultado; auditoria de competência não substitui salário/cargo/desligamento. Sem correção nesta etapa.
- Revisar completude de leituras legadas de colaboradores/atividades: cadastro usa uma leitura sem paginação e atividades limitam linhas; não usar essas listas como base completa dos KPIs RH novos. Nenhuma consulta operacional alterada.
