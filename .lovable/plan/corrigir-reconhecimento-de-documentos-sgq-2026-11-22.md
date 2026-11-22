# Corrigir reconhecimento de documentos SGQ

## Resultado esperado

O SGQ distingue o cargo do arquivo, seu documento principal e referências a anexos; reconhece revisões explícitas com evidências, sem inventar versões ou perder conferências manuais.

Avaliação aprofundada: `.lovable/reviews/sgq-reconhecimento.md`. Seis problemas confirmados; 38 testes atuais passaram, mas não cobrem os casos reproduzidos nesta avaliação.

## Correções em incrementos

1. **Identificação de cargos e candidatos.** Impedir que “Assistente Operacional” seja considerado identificação segura de “Auxiliar de RH” só por palavras genéricas. Apresentar relação possível com `POL-RH-001`, sem atribuir o cargo do principal ao anexo e sem destacar um vencedor em empate.
   - Verificar: testes de cargos distintos, identificação correta, código comum e empate; prévia em celular e computador, sem envio de documentos.
2. **Natureza do arquivo.** Distinguir anexo identificado no título/cabeçalho de principal que apenas cita “Anexo A”. Preservar confirmação explícita de destino e avisos de contradição.
   - Verificar: testes de principal com referência, anexo real e cabeçalhos contraditórios; conferir prévia antes de continuar.
3. **Revisão e fontes.** Reconhecer rótulo/valor em células Excel e preservar estrutura textual útil de PDF; citar origem. Datas, revisões anteriores e revisões contraditórias não serão usadas como revisão atual.
   - Verificar: arquivos isolados PDF/Excel com revisão explícita, ausente e conflitante; conferir o Anexo D original se recebido. Sem o PDF, sua revisão permanece pendente.
4. **Reavaliação sem perda de trabalho.** Manter escolhas manuais e mostrar diferenças das sugestões novas; retirar confirmação somente quando algo relevante mudar.
   - Verificar: selecionar destino/revisão, reconhecer novamente, confirmar preservação e necessidade de nova conferência quando aplicável; verificar falha/retentativa sem duplicar envio.
5. **Mesmos cuidados no envio individual.** Reusar reconhecimento e avisos na ficha; separar revisão da lista mestre da revisão encontrada no arquivo. Continuar usando o envio atual com confirmação humana.
   - Verificar: lote e ficha do mesmo arquivo mostram evidências consistentes; testes de regressão; fluxo autenticado de envio/releitura apenas com documento de teste autorizado e sem mudar documentos reais.

Cada incremento será validado antes do seguinte; falhas não serão mascaradas como sucesso. Não é reescrita do módulo.

## Arquivos e motivos — detalhes técnicos

- `src/lib/sgq/reconhecimento.ts` e `.test.ts`: identidade específica, anexos, revisões e regressões dos casos confirmados.
- `src/lib/sgq/leitura.ts` e novo teste adjacente: preservar contexto de texto/células para reconhecimento com fontes.
- `src/components/sgq/ReconhecimentoArquivo.tsx`: distinguir candidato, principal relacionado e empate.
- `src/components/sgq/EnviarLote.tsx` e teste adjacente de estado compartilhável: preservar revisão/destino manuais e conferir retentativas.
- `src/components/sgq/Detalhe.tsx`: aplicar os mesmos avisos à ficha, sem revisão importada pré-assumida.
- Helpers novos e pequenos, se necessários, serão criados antes dos consumidores; não alterar contratos/assinaturas dos helpers existentes.
- `src/lib/sgq/AGENTS.md`, `README.md` e `roadmap.md`: documentar comportamento e validação efetivamente concluídos.

## Não será alterado

Cadastros, códigos, nomes da lista mestre, arquivos/versões já recebidos, vigência, aprovações, permissões, tabelas, colunas, tipos existentes, assinaturas de funções e regras de outros módulos. Anexos não serão cadastrados automaticamente como novos processos nem aprovados como principal.

Separação estrutural de anexos não faz parte deste plano: hoje os arquivos são versões do cadastro e a natureza fica na observação. Qualquer mudança desse modelo exigirá proposta e aprovação próprias.

## Pendências e segurança

- PDF do **Anexo D — Assistente Operacional** solicitado; imagem não permite determinar sua revisão verdadeira.
- Scanner não lista findings, mas a varredura profunda está desatualizada. Atualizar pela aba **Segurança**; nenhuma mudança de segurança/dependência incluída.
- Esta aprovação libera somente as correções SGQ acima, uma por vez; não libera mudanças gerais no restante do sistema.