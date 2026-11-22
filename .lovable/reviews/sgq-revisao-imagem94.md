# Conferência da revisão — imagem 94

## Regra
A revisão recebida deve corresponder ao documento original; texto extraído, revisão da lista mestre e sugestão 001 não comprovam validação visual. Revisão explícita 00 não pode ser substituída por presunção. Registros existentes permanecem intactos.

## Caminhos lidos e resultado
- **Envio individual e lote** (`EnviarArquivo.tsx`, `EnviarLote.tsx`, `ReconhecimentoArquivo.tsx`, `PreviaOriginal.tsx`): confirmação humana mantida; prévia local do PDF disponível nos dois caminhos. Aviso de compatibilidade com texto não é validação; fonte apresentada como trecho inicial, não cabeçalho visualmente confirmado. Testes de navegador isolados em 384/1440px, sem escrita.
- **Leitura e reconhecimento** (`arquivo.ts`, `leitura.ts`, `leitura-texto.ts`, `revisao.ts`, `reconhecimento.ts`, `natureza.ts`, `conferencia-arquivo.ts`, `lote.ts`): valores explícitos preservados, conflitos não decidem, 001 separado da evidência; escolhas manuais e linhas salvas preservadas. PDF usa primeiros 2.000 caracteres, não geometria do cabeçalho. Sem original não há falha de extração comprovada.
- **/conferir** (`AtalhosSgq.tsx`, `atalhos.ts`, `atalhos.functions.ts`): acrescentados os avisos existentes de diferença entre registro e revisão extraída; identidade compatível não encobre diferença de revisão. Navegador isolado 384/1440px confirmou 001 registrado × 2.0 extraído, sem escrita.
- **/comparar e /rastrear** (mesmos arquivos): rótulos normalizados apenas na comparação, registros e auditoria preservados; comparação de bytes não certifica mudança técnica. Código lido; /comparar exercitado com respostas isoladas.
- **Lista mestre, importação, exportação, ficha e aprovação** (`ImportarLista.tsx`, `Painel.tsx`, `Detalhe.tsx`, `regras.ts`, `sgq.functions.ts`): revisão de origem separada da recebida; importação não aprova PDFs; aprovação depende de decisão humana e vigência. Código lido; nenhuma importação/decisão executada neste ajuste.
- **IA documental** (`Analise.tsx`, `analise.ts`, `analise.functions.ts`): citações literais validadas; instrução reforçada para não certificar cabeçalho pelo texto, não tratar 001 como evidência e não substituir 00 por presunção. Contratos/modelo/permissões mantidos. Código lido e regressões executadas; nenhuma nova análise real enviada.
- **Banco**: definições atuais de `sgq_enviar`, `sgq_importar`, `sgq_decidir`, `sgq_imutavel`, `sgq_listar`, `sgq_registrar_acesso` consultadas somente leitura. Recebimento registra revisão declarada, sem aprovar; decisões append-only sem obsoletar outras automaticamente; importação preserva códigos existentes. Migrações 0178/0179/0180 lidas. Nenhuma alteração SQL.
- **Rotinas automáticas**: entradas robo-avaliador, consistencia-diaria, vigia-robos lidas e referências SGQ pesquisadas; sem rotina dedicada de reconhecimento. Consulta às regras dinâmicas por tabela/SQL SGQ retornou zero linhas. Não foi executado nenhum job.

## Limites
- PDF original do Anexo A — Auxiliar de RH ainda não recebido. A imagem só prova que a tela mostra texto extraído “Rev. Atual: 00”, não qual valor o PDF visualmente contém.
- Não houve validação em sessão real nem gravação/releitura de nova versão. Testes de interface usaram respostas e documentos isolados, sem criar usuário/permissões/dados.
- A confirmação dos formulários é uma etapa da interface: a função autorizada de registro não tem campo estruturado de confirmação visual. Acrescentá-lo mudaria assinatura/contrato, vedado sem aprovação explícita; não alterado. Não implica aprovação automática.
- Nenhum registro recebido/aprovado/enviado, permissão, configuração ou dado de exemplo foi alterado.