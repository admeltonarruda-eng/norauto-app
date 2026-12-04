# Preventiva de lavagem — conferência documental em lote

Incremento local de 04/12/2026, priorizado pelo usuário. A opção Vendido permanece pendente. Na tela Manutenção → O.S. foi adicionado Lavagens em lote — conferência, para O.S. existentes, abertas/em execução, preventivas exclusivamente LAV. Não cria O.S. novas nem fecha lavagens automaticamente.

Selecionar arquivos mantém prévias em memória, sem upload. Aceita PDF, Excel, CSV, texto e imagens. O CSV reconhece cabeçalho placa,data,valor,os, com delimitador vírgula ou ponto e vírgula e aspas; até 200 linhas. Data deve usar AAAA-MM-DD. Nos demais formatos, o leitor exibe texto/imagens para transcrição e classificação humanas; não há extração automática de placas/valores em PDF/Excel nem IA nesse incremento. Sem exemplo documental de lavagem fornecido, não foi inventado layout de relatório.

Cada linha exige escolha de tipo (relatório, recibo, O.S. externa ou cópia de NF), vínculo humano com O.S. interna e aceite. Placa informada deve corresponder ao veículo da O.S. escolhida. Campos inválidos não são gravados. O.S. externa não vira O.S. interna. Linhas de um mesmo arquivo para a mesma O.S. são agrupadas num vínculo documental, preservando transcrições em observacao; não geram custos/serviços por linha.

Ao confirmar, revalida acesso, identidade e estado LAV da O.S. antes de iniciar upload. Usa cliente autenticado, bucket privado manut-os-anexos, prefixo <os>/docs e manut_os_documentos. RLS e triggers existentes continuam a autoridade; não houve migrations ou ampliação de permissões. A UI exige manutenção/editar e papel operacional existente.

NF anexada aqui é somente cópia documental. Não preenche manut_os_fiscal, não vincula OC fiscal, não reconhece custo, pagamento ou recebimento e não satisfaz pendências fiscais de conclusão. Usar o fluxo fiscal existente para essas ações. Relatório/recibo/O.S./NF não substituem as 14 fotos antes/depois, checklist, conformidade ou demais requisitos da lavagem. Fechamento continua no fluxo existente.

Limites: 20 arquivos, 50 MB por conferência e 25 MB por arquivo; texto 200 mil caracteres; PDF até 30 páginas, no máximo quatro páginas visuais no leitor; imagens até 8192 px e 20 MP. Excedentes são recusados sem recorte silencioso. Arquivos originais podem ser abertos localmente; URLs temporárias são revogadas no descarte/desmontagem.

Hash SHA-256 por conteúdo+O.S. evita repetição local e permite procurar marcador documental persistido. Isso não constitui unicidade transacional entre sessões. Upload e insert não são atômicos; lote tampouco. Cada item tem confirmado, existente, erro ou incerto, sem sucesso global falso. Após qualquer mutação sem confirmação, não repetir cegamente: pode haver objeto órfão ou documento gravado; conferir banco/storage com autorização. Não há limpeza automática de órfãos. Um resultado incerto permanece bloqueado no mapa local da instância, não é idempotência persistente.

Verificação: 16 testes offline passaram por `node --test tests/lavagens-lote.node.test.mjs`, incluindo parser, permissões, campos inválidos, duplicidade, estado fechado, upload/insert e falha parcial/incerta; parte dos testes valida contratos estáticos de UI. Build foi tentado e não iniciou (`vite: Invalid argument`, saída 126). Typecheck, navegador autenticado, políticas do storage e persistência real não foram validados. Não houve gravação em banco/storage, execução de serviço externo ou publicação.

Para ampliar para lançamento financeiro, NF estruturada e fechamento transacional em massa, é necessária etapa própria com exemplos de relatório e regras de vínculo por fornecedor/OC, reconciliação de valores, validações servidor e teste de rollback/concorrência. O incremento atual implementa conferência e anexação documental confirmada, não todo o fechamento financeiro.

Fontes: [componente](../src/components/manutencao/LavagensLote.tsx), [regras do lote](../src/lib/lavagens-lote.ts), [rota O.S.](../src/routes/_app/manutencao/os.tsx), [testes](../tests/lavagens-lote.node.test.mjs).
