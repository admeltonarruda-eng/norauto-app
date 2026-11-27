# Portal da Oficina — fluxo e controle

Módulo `/oficina`, em Frota e Manutenção. Login individual escolhido em 27/11/2026; cada pessoa acessa sua própria conta, com serviços atribuídos e permissão `oficina`.

## Fluxo
1. A equipe interna seleciona uma O.S. aberta e os serviços autorizados, identifica o executor (mecânico, lavador ou fornecedor terceiro) e atribui os serviços.
2. O executor vê somente a O.S. e os serviços designados, registra as evidências de antes, a execução e as evidências de depois.
3. Ao enviar para conferência, informa o serviço realizado, observações, resultado e medições quando aplicáveis. O envio não conclui a O.S. nem aprova compra.
4. O responsável interno confere cada serviço e aprova ou devolve para ajuste, sempre com identificação, data e motivo da devolução. O executor não valida o próprio trabalho.
5. As assinaturas oficiais seguem os papéis já existentes da O.S., sem criar uma assinatura de lavador na preventiva ou substituir evidências assinadas.
6. O encerramento continua no fluxo atual da O.S., com todas as suas exigências técnicas, fiscais, de lavagem e autorização.

## Perfis e isolamento
- Mecânico: somente serviços atribuídos; antes/depois, peças utilizadas, resultado e medições.
- Lavador: somente lavagens atribuídas; sete posições oficiais com antes/depois, total de 14 fotos.
- Terceiro: somente serviços atribuídos ao executor no portal, sem ampliar leitura direta de O.S., orçamentos ou financeiro. Quando designado como signatário oficial, o link de assinatura mantém a apresentação integral do documento já existente.
- Gestão da manutenção: atribuição, acompanhamento e validação dentro das filiais permitidas e da permissão de manutenção.
- Administração: gestão de acesso e auditoria; sem poder sobrescrever evidências já assinadas ou O.S. encerradas.
- Gestão: combinação de perfil, permissões de oficina/manutenção e filial/contrato da O.S. obrigatória. Executor: vínculo explícito com o serviço, sem receber acesso geral à filial. Convite de conta por administrador; contas existentes não têm seus papéis substituídos.

## Campos e arquivos
- Identificação: O.S., placa/TAG, filial, contrato da O.S., serviço e executor/fornecedor.
- Evidência: momento antes/depois, descrição, posição da lavagem quando aplicável, arquivo, autor, data de envio e serviço vinculado.
- Execução: descrição do realizado, resultado, medição/unidade e observação técnica, sem inventar medições.
- Arquivos privados com tipos e tamanhos validados; nomes próprios de armazenamento, links de visualização temporários e conferência do vínculo à O.S.
- O portal não copia fotos de outra O.S. nem usa fotos gerais para completar evidências do serviço. Fotos reaproveitadas no fluxo original da O.S. mantêm sua identificação e não são contadas como novos envios pelo portal.

## Assinaturas e rastreabilidade
- Reutilizar os links e papéis oficiais da O.S.: preventiva = líder/fornecedor, assistente e gestor; corretiva = mecânico e responsável Norauto.
- Assinatura eletrônica com imagem, nome, instante, conteúdo/hash e registro de origem; não anunciar certificado ICP-Brasil quando não existe.
- Histórico imutável de atribuições, inclusões de arquivos, envio para conferência, devoluções, validações, cancelamentos e solicitação de assinatura. Identificação do autor, revisão, instante e snapshot das evidências em cada envio/decisão.
- Alterações após devolução geram nova revisão, preservando o que foi conferido/assinado antes; uma validação não dispensa a conclusão oficial da O.S.

## Interface
- Em Frota e Manutenção: Portal da Oficina com visões Serviços, Aguardando validação e Histórico.
- Filtros por O.S./placa, empresa/filial, executor, fornecedor e situação; paginação no padrão do sistema.
- No celular: identificação da O.S. e do serviço no topo, evidências antes/depois lado a lado e ações de foto, envio e assinatura.
- Gestão: detalhes do serviço, comparação das evidências, observações e histórico; ações Validar e Devolver com motivo.
- Estados claros para sem atribuição, arquivo recusado, envio em andamento, link expirado/revogado e serviço bloqueado por O.S. encerrada.

## Estado da implementação
- Implementados atribuição a conta existente, convite de executor por administrador, envio privado de imagens, execução/resultado/medição, envio para validação, devolução com motivo, nova revisão e validação por outra pessoa.
- Tabelas: `manut_oficina_servicos`, `manut_oficina_evidencias`, `manut_oficina_historico`. Fotos são as mesmas de `manut_os_fotos`, disponíveis no fluxo e nos documentos existentes da O.S.; não há cópia paralela.
- Arquivos JPG/PNG/WebP de até 10 MB; conteúdo real e SHA-256 conferidos no servidor. Caminho limitado à O.S., serviço e revisão, autorização somente para o executor e estado aberto.
- Não existe exclusão de evidências pelo portal; fotos vinculadas são protegidas também no fluxo original da O.S. Devolução não apaga arquivos nem decisões anteriores.
- Não altera custo, fornecedor aprovado, quilometragem, aceite técnico, checklist oficial, agenda ou estado da O.S.; a validação é do serviço, não um encerramento automático.
- Assinaturas oficiais só são solicitadas no portal após envio para validação. Assinatura de lavador não é adicionada à preventiva. Certificado ICP-Brasil não foi implementado.

## Organização recomendada
- Contas individuais, nunca senha compartilhada pela oficina; atribuir apenas os serviços que a pessoa executará.
- Fotos de antes antes da intervenção e fotos de depois após o resultado; data registrada é de envio, não prova automática de captura.
- Definir prazo e fornecedor na atribuição, descrever a medição com unidade e usar a devolução com motivo para registrar o que falta.
- Solicitar assinaturas oficiais depois da conferência da execução e antes de validar o serviço; todas as demais exigências da O.S. permanecem.
- Convites reais, upload real e assinatura de uma execução pela equipe devem ser conferidos na primeira utilização; testes transacionais não comprovam entrega de e-mail nem assinatura de pessoas reais.

## Verificação desta entrega
- 34 testes de evidências, permissões, taxonomia e regressão de compras passaram.
- Teste transacional com rollback: atribuição, isolamento por conta, bloqueio sem antes/depois, envio, devolução com motivo/revisão 2, validação por outra pessoa, bloqueio de alteração, snapshot das evidências e exigência de 14 fotos de lavagem.
- Interface autenticada de gestão e executor verificada no computador/celular; formulário sem excesso horizontal, executor sem ações de gestão e chamada protegida recusada. Acesso anônimo redirecionado ao login.
- Nenhum serviço, evidência ou histórico de teste permaneceu no banco; acesso temporário de administrador removido.
- Limite: envio real de convite, upload completo pela interface e assinatura pela equipe não foram executados; não foram inseridas fotos fictícias em O.S. reais.