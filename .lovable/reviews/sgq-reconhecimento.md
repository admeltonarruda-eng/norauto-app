# Avaliação aprofundada — reconhecimento SGQ

Data: 22/11/2026. Escopo: reconhecimento e envio de documentação SGQ mostrados na imagem; não é auditoria de todos os módulos.

## Conclusão

Há falhas confirmadas que podem sugerir um cargo errado, confundir uma referência a anexo com o próprio anexo e perder revisões de planilhas. A ausência de seleção automática para anexos e a recusa em inventar a revisão são proteções válidas, não erros a remover.

Nenhum código de produção, cadastro, documento, versão, aprovação ou permissão foi alterado nesta avaliação. As correções funcionais aguardam aprovação do plano, conforme a regra permanente de alterações e o fluxo de revisão de código.

## Evidências e impacto

### 1. Cargo diferente tratado como título compatível — prioridade alta

**Onde:** `src/lib/sgq/reconhecimento.ts`, `tituloCompativel` e composição de `seguro`.

**Reprodução:** cadastro `POL-RH-001 · Descrição de Cargos — Auxiliar de RH`; arquivo e conteúdo `POL-RH-001 · Descrição de Cargos — Assistente Operacional`.

**Resultado observado:** candidato marcado `seguro: true`, com 13 pontos; quando o nome não contém “ANEXO”, o cadastro de Auxiliar de RH é automaticamente selecionado, sem alerta. As três palavras genéricas “descrição”, “de”, “cargos” atingem 75% dos quatro termos considerados do cadastro, mesmo sem “auxiliar”.

**Custo:** um cargo diferente pode receber vínculo documental indevido. No anexo da imagem a confirmação manual permanece, mas a sugestão transmite confiança injustificada.

**Correção proposta:** separar compatibilidade com a família documental da identificação específica do cargo; não confirmar Auxiliar de RH com evidência de Assistente Operacional. Preservar o código original e permitir vínculo ao principal somente como relação sugerida e conferida.

### 2. Menção a anexo transforma o principal em anexo — prioridade alta

**Onde:** inicialização de `tipo` em `reconhecerDocumento`.

**Reprodução:** PDF com nome/título de documento principal e conteúdo inicial `POL-RH-001 Descrição de Cargos Auxiliar de RH Revisão: 02. Consulte o Anexo A para responsabilidades.`

**Resultado observado:** `tipo: anexo`, destino vazio, apesar de identificação completa do principal. A busca pela palavra “anexo” em qualquer posição dos primeiros 500 caracteres não distingue título de referência.

**Custo:** documentos principais válidos viram pendências, exigindo confirmação de anexo desnecessária.

**Correção proposta:** reconhecer anexo por identificação do próprio arquivo/cabeçalho; tratar referências como relações, não como natureza do documento. Contradições continuam manuais.

### 3. Revisão explícita de Excel não é reconhecida — prioridade média

**Onde:** `src/lib/sgq/leitura.ts` e leitura de revisão em `reconhecimento.ts`.

**Reprodução no formato textual efetivamente produzido pelo leitor:** `A3: Revisão\nB3: 02`.

**Resultado observado:** revisão vazia. O identificador de célula entre rótulo e valor impede a expressão atual de localizar a revisão.

**Custo:** exige digitação manual de informação já presente, aumentando o risco de erro.

**Correção proposta:** interpretar rótulo e valor de células relacionadas, citando aba/coordenada, sem confundir data de revisão com número da revisão. Conflitos permanecem sem preenchimento automático.

### 4. “Candidato principal” pode esconder empate — prioridade média

**Onde:** `src/components/sgq/ReconhecimentoArquivo.tsx`.

**Evidência:** a tela sempre apresenta `r.candidatos[0]`, mesmo com destino vazio e alerta de vários candidatos. Reprodução com dois cadastros igualmente compatíveis retorna ambos seguros e nenhum selecionado, mas o primeiro seria exibido como principal.

**Custo:** a ordem da lista pode parecer uma decisão técnica, induzindo escolha incorreta.

**Correção proposta:** indicar ambiguidade e mostrar evidências por candidato; só apresentar uma sugestão preferencial quando justificada. Distinguir principal relacionado e identidade do anexo.

### 5. Reavaliar apaga conferência manual — prioridade média

**Onde:** `reavaliar` em `src/components/sgq/EnviarLote.tsx`.

**Evidência no código:** para todo arquivo não salvo com SHA, a ação substitui `documento` e `revisao` pelos resultados automáticos, mesmo quando vazios, e apaga as confirmações. Não guarda a origem manual dos campos.

**Custo:** decisões já conferidas sobre anexos/revisões ausentes são perdidas; o responsável precisa refazer o lote.

**Correção proposta:** preservar escolhas manuais, apresentar diferenças da nova sugestão e invalidar confirmações apenas quando a evidência relevante ou o destino efetivamente mudar.

### 6. Envio individual e lote divergem — prioridade média

**Onde:** `src/components/sgq/Detalhe.tsx`, `EnviarLote.tsx`.

**Evidência:** envio individual inicia revisão com `d.versao_fonte`, não chama o reconhecedor e mantém o destino da ficha; lote deixa revisão ausente em branco e cruza nome/conteúdo/histórico. Ambos gravam por `registrarVersaoSgq`.

**Custo:** abrir a ficha pode levar a registrar como revisão recebida um rótulo que veio apenas da lista mestre; os avisos de identidade do lote não aparecem no envio individual.

**Correção proposta:** reutilizar reconhecimento e avisos também na ficha; manter revisão da origem apenas como referência separada, nunca como revisão detectada no PDF.

## Limitações estruturais confirmadas — sem alteração nesta etapa

- A RPC `sgq_enviar` recebe todo arquivo como linha de `sgq_versoes`, incrementando `numero`. “Anexo” é gravado pelo lote na observação, não como entidade independente. Portanto, a frase “não substitui o principal” não equivale a controle separado de vigência/aprovação do anexo. Não propor alteração de esquema ou assinatura neste incremento; esclarecer a natureza antes da confirmação e manter revisão humana.
- `sgq_listar` retorna de uma vez catálogo, versões, decisões, relações e importações. Atualmente há 64 documentos e duas versões recebidas; não foi confirmado gargalo de desempenho atual. Monitorar crescimento, sem refatoração especulativa.
- O PDF pesquisável é concatenado com espaços por página; imagens não recebem OCR por esse leitor. O código confirma a limitação, não comprova que o PDF do print seja digitalizado.
- A imagem não contém os bytes do Anexo D. Cabeçalho, revisão verdadeira e conteúdo desse arquivo continuam sem verificação; PDF solicitado ao usuário.

## Proteções mantidas

- Nome/código sozinho não deve decidir o vínculo.
- Não criar cargos, códigos, revisões ou relações técnicas automaticamente.
- Revisão da lista mestre não comprova revisão do arquivo.
- Anexos continuam exigindo destino confirmado.
- Aprovação, vigência e decisões são humanas; histórico e arquivos existentes não são reescritos.
- Sem mudanças de tabelas, colunas, tipos existentes, assinaturas ou permissões.

## Validação realizada

- **38 testes existentes passaram**, em quatro arquivos: reconhecimento (20), lote (6), regras (9), análise (3).
- Cinco reproduções isoladas executadas em `/tmp`, sem gravar registros: cargo conflitante, anexo de cargo diferente, principal que cita anexo, revisão Excel e empate.
- Consultas somente leitura confirmaram cadastro original de `POL-RH-001`, revisão de origem `REV1`, duas versões recebidas e funcionamento das RPCs de listagem/envio.
- Logs disponíveis não apresentaram conteúdo de erro nesta avaliação. Não equivale a verificação autenticada de envio nem validação dos PDFs do lote da imagem.

## Segurança

Resumo exclusivo dos resultados do scanner: nenhuma ocorrência listada; varredura profunda concluída em 21/11/2026 às 05:32 UTC, marcada como desatualizada para o código atual. Executar nova varredura na aba **Segurança** para atualizar a avaliação. Nenhuma correção/dispensa de finding nem atualização de dependência foi feita; não há declaração de que o aplicativo é seguro.