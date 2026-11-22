# Conferência dos caminhos SGQ — complemento da revisão de código

## Complemento aprovado e aplicado em 22/11/2026

Os achados marcados abaixo como pendentes representam a revisão anterior. Após aprovação explícita “Corrigir esses caminhos”, foram corrigidos em incrementos:

1. `AtalhosSgq.tsx`/`atalhos.ts`: conferência usa o reconhecedor compartilhado sobre o catálogo visível, com critérios, alertas e trechos/fontes; cargo divergente, anexo, fonte ausente e empate não confirmam identidade. Comparação normaliza rótulos sem reescrevê-los; bytes e diferenças textuais continuam separados. 33 testes passaram antes do próximo incremento.
2. `regras.ts`: monitor detecta revisões equivalentes, preservando estado/vigência e rótulos armazenados. 19 testes de regras/revisão passaram antes do próximo incremento.
3. `lote.ts`: helper legado delega ao reconhecedor preservando assinatura. Regressão final: 88 testes (81 SGQ + sete evidências), todos aprovados; build OK.

Botões reais `/conferir` e `/comparar` testados em 384/1440px usando respostas locais isoladas, sem autenticação ou acesso privado: cargo Assistente Operacional não confirma Auxiliar de RH, fontes/alertas aparecem, REV02/2.0 são equivalentes e seleção da mesma versão é recusada. Sem erros de execução ou deslocamento horizontal da página; capturas inspecionadas. O ensaio substituiu apenas as respostas de leitura e o contexto de ações da tabela no navegador, não código do aplicativo nem permissões reais.

Não houve migração, upload, importação, decisão, análise IA, download privado, cadastro ou alteração de permissões; tabelas, assinaturas, regras de aprovação e outros módulos intactos. Consulta autenticada real deste complemento **não verificada**: tentativa de sessão da conta solicitante não encontrou conta correspondente; nenhum usuário foi criado ou papel concedido para contornar. Gravação/releitura continua fora da validação por escolha “Verificar sem gravar”. Cabeçalho/revisão reais do Anexo D continuam aguardando PDF original.

## Regra em linguagem do usuário

O mesmo arquivo deve ter a mesma identificação e revisão em todas as telas SGQ. Código, cargo/título, conteúdo e histórico precisam ser cruzados; referências não identificam o próprio arquivo, anexos não viram automaticamente revisão do principal e nenhuma revisão/aprovação pode ser inventada.

Escopo preservado: o plano aprovado corrigiu reconhecimento e envio SGQ em cinco incrementos. Os achados adicionais abaixo não foram corrigidos sem aprovação própria; estão no backlog. Nenhum registro já aprovado, enviado, fechado ou pago foi alterado, nem permissões/settings de usuários reais.

## Telas, fluxos e funções encontrados

| Lugar | Código lido ou fluxo/teste executado | Situação |
|---|---|---|
| Envio em massa — seleção, prévia, destino e revisão | `EnviarLote.tsx`, `arquivo.ts`, reconhecimento; prévia autenticada e testes | Corrigido no incremento anterior; cargo divergente não é identificação segura, anexo exige confirmação e revisão ausente não é inventada. |
| Reavaliar lote e retentar envio | `conferencia-arquivo.ts`, `EnviarLote.tsx`; testes e prévia autenticada | Escolhas manuais preservadas, mudanças relevantes exigem conferência. Retentativa da ficha verificada com respostas isoladas, não gravação real. |
| Ficha — envio individual | `Detalhe.tsx`, `EnviarArquivo.tsx`; prévia autenticada e preparação compartilhada testada | Corrigido; revisão da origem só é referência, anexos exigem confirmação e arquivo duplicado é recusado. |
| Fontes/candidatos da prévia | `ReconhecimentoArquivo.tsx`, `reconhecimento.ts`; testes | Corrigido; cargo específico, candidato a conferir e empate são distinguidos. |
| Leitura PDF/Excel | `leitura.ts`, `leitura-texto.ts`, `revisao.ts`, `natureza.ts`; testes | Corrigido; quebras PDF/células Excel mantêm contexto, datas e revisão anterior não são revisão atual. PDF sem texto ainda depende de conferência manual; sem OCR neste leitor. |
| Importar lista mestre | `ImportarLista.tsx`, `leitura.ts`, `importarListaSgq` | Segue a distinção fonte × arquivo: prévia por célula, confirmação e nova leitura no servidor. Não aprova PDF por etiqueta “Atualizado”. Importação nova não executada nesta conferência. |
| Novo documento manual | `Painel.tsx`, `criarDocumentoSgq` | Exige preenchimento humano; não deriva cadastro/versão de PDF automaticamente. Nenhum cadastro foi criado nesta conferência. |
| `/conferir` da ficha | `AtalhosSgq.tsx:30–35`, `fontesAtalhosSgq` | **Diverge:** usa código literal e título inteiro por `includes`, não o reconhecedor compartilhado. Pode aceitar título apenas citado ou não reconhecer código com separador equivalente. Correção pendente de aprovação. |
| `/comparar` de versões | `AtalhosSgq.tsx:18–21` | **Diverge:** rótulos comparados literalmente; `REV02` e `2.0` aparecem diferentes, embora o reconhecedor os considere equivalentes. Bytes e texto continuam separados corretamente. Correção pendente. |
| `/rastrear` | `AtalhosSgq.tsx:23–27`, `atalhos.functions.ts` | Segue: cita fonte original, arquivo, SHA e auditoria; não decide revisão nem aprova. Função verifica pertencimento ao mesmo documento. |
| Monitor, pendências e alertas na ficha | `Painel.tsx`, `Detalhe.tsx`, `regras.ts:18–28` | **Diverge em rótulos equivalentes:** repetição detectada por string literal; `REV02`/`2.0` não geram a pendência de revisão repetida. Não é correção de estado/vigência. |
| Mapa e sugestões de relações | `Painel.tsx`, `Detalhe.tsx`, `sugerirRelacoes`, `relacionarSgq` | Segue para sugestões: termos comuns são exibidos como não confirmados; vínculo exige ação/justificativa humana. Sem execução de vínculo nesta conferência. |
| Decisão humana, vigência e histórico | `Detalhe.tsx`, `estadoDocumento`, `ultimaDecisao`, `decidirSgq` | Segue o modelo atual: arquivo recebido não aprova; vigência futura preserva a versão vigente. Não foi executada aprovação nem alterada decisão existente. |
| Abrir/baixar arquivo e lista original | `Detalhe.tsx`, `Painel.tsx`, `abrirArquivoSgq`, `originalListaSgq` | Código lido: arquivo existente é aberto após registro de acesso; lista retorna bytes originais. Nenhum download privado foi acionado nesta conferência para evitar novo histórico. |
| IA documental e sugestões visuais | `Analise.tsx`, `analise.functions.ts`, `analise.ts` | Código lido e validação de fontes testada: versões selecionadas do mesmo documento, autorização humana, trechos literais e sugestões sem aprovação. Não foi feita nova chamada de IA nem nova gravação de análise. |
| Helper antigo de sugestão | `lote.ts`, todos os usos de `sugerirDocumento` pesquisados em `src` | **Diverge**, mas só é chamado pelos testes: não distingue anexo nem cargo como o helper novo. Não há tela ativa usando esse caminho. Propor delegação preservando assinatura, não exclusão arbitrária. |
| Robôs/background SGQ | Pesquisa em `src/routes/api` e módulos `.server.ts`/`.functions.ts` | Nenhum job SGQ encontrado nesses caminhos. “Monitor documental” é consulta de tela; IA só é solicitada pela pessoa. Agendamentos externos não foram consultados e não são declarados verificados. |

## Funções do banco — definições lidas novamente

| Função | Situação frente à regra |
|---|---|
| `sgq_importar` | Guarda original/células/revisão de origem, preserva código já cadastrado e não cria aprovação. |
| `sgq_criar` | Cadastro por título/código/categoria informados por pessoa; sem identificação automática de PDF. |
| `sgq_enviar` | Registra revisão declarada não vazia, arquivo, SHA e auditoria; não escolhe cadastro/revisão nem aprova. A análise cruzada é prévia humana, não reexecutada nesta função. Retentativa com resposta perdida não foi validada no servidor. |
| `sgq_decidir` | Exige ação humana, justificativa e vigência para aprovação. Não infere aprovação do texto recebido. |
| `sgq_relacionar` | Registra relação explicitamente solicitada com fundamento; sugestões não a acionam automaticamente. |
| `sgq_registrar_acesso` | Registra consulta de versão existente; não a altera. |
| `sgq_listar` | Retorna metadados existentes; sem adivinhar identidade/versão. |
| `sgq_imutavel` | Recusa alteração/exclusão do histórico. Preservada, sem teste destrutivo. |

**Limitação de modelo mantida:** anexo é arquivo no histórico do cadastro, com natureza na observação, não entidade independente de aprovação. Separar anexos estruturalmente não estava autorizado; nenhuma regra de aprovação foi alterada para isso.

## Achados confirmados e proposta adicional

Reproduções isoladas, sem escrita:

1. Um arquivo de Assistente Operacional que cita o título completo de Auxiliar de RH satisfaz o `includes` antigo de `/conferir`; o reconhecedor correto recusa o cargo divergente.
2. Duas versões `REV02` e `2.0` não são detectadas como rótulo repetido no monitor; a normalização compartilhada já os considera equivalentes.
3. O helper legado retorna o cadastro para arquivo `ANEXO_A`; o caminho ativo deixa o destino manual.

Correção adicional proposta, em incrementos: reutilizar reconhecimento no `/conferir`; normalizar comparação de rótulos no `/comparar` e nas pendências; delegar helper legado ao mesmo reconhecedor sem mudar sua assinatura. Preservar sempre rótulos originais exibidos e decisões já registradas. Testar casos contraditórios, equivalentes, anexos e fonte ausente; conferir a tela sem gravações.

## O que foi e não foi verificado

- **74 testes reexecutados passaram** (67 SGQ + sete evidências).
- Fluxos de prévia autenticados em celular/computador e bloqueio de PDF realmente já recebido foram conferidos no incremento anterior; não foram repetidos como se fossem nova execução nesta revisão.
- Não houve nova gravação, aprovação, importação de lista, download privado, chamada de IA ou concessão de acesso nesta revisão complementar.
- Sucesso de envio/releitura de uma nova versão continua **não verificado por escolha do usuário de validar sem gravar**.
- Revisão/cabeçalho do Anexo D continuam **aguardando o PDF original**.
- Scan de segurança anterior não listava findings, mas estava desatualizado; nenhuma avaliação independente de segurança nem declaração de sistema seguro.
- BMs, folha, combustível e outros módulos não foram reavaliados nesta varredura SGQ; o plano aprovado não autorizava ampliar mudanças nesses módulos. Não são declarados verificados por analogia.