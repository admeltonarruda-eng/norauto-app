# SGQ · Gestão de documentos — análise e proposta

## O que a sua tela mostra
61 arquivos lidos, **0 lançados sozinhos**, 61 parados:
- **31 sem documento de destino**: o sistema não achou com segurança a qual documento da lista mestre o arquivo pertence (em geral são documentos que ainda não estão cadastrados ou têm nomes muito diferentes).
- **29 reconhecidos mas retidos**: hoje o lançamento automático só acontece se não houver **nenhum** alerta. Um simples aviso de "nome fora do padrão" já segura o arquivo, mesmo que o código, a revisão e o conteúdo estejam certos.
- O sistema **não aprende** com o que você confere: na próxima vez que chegar um arquivo igual, ele faz a mesma pergunta de novo.

## Como funciona hoje (resumo)
Leitura do PDF/Excel → reconhecimento (código, assunto, conteúdo, histórico, código do arquivo) → sugestão de destino e revisão → conferência humana → versão recebida → aprovação humana com data de vigência. Revisões em 3 dígitos, base 000, histórico e auditoria imutáveis.

## Melhorias propostas (cada uma é independente)
1. **Aprender com cada conferência** — guardar o par "arquivo → documento/revisão" que uma pessoa confirmou e usar como mais um critério (junto com código, conteúdo e histórico). Quanto mais lotes conferidos, mais arquivos passam sozinhos. Pode desfazer cada aprendizado.
2. **Separar alerta que bloqueia de alerta que só avisa** — nome fora do padrão e data no nome passam a ser apenas aviso; continuam bloqueando: anexo, duplicado, revisão menor que a do histórico, destino incerto.
3. **"Por que ficou retido" por arquivo + conferir em bloco** — cada arquivo mostra o motivo em uma frase, e um botão "Confirmar os N com destino seguro" marca a conferência de uma vez (a aprovação continua humana).
4. **Documentos não reconhecidos viram cadastro sugerido** — para os 31 sem destino, o sistema sugere código, título e setor tirados do próprio PDF; você só confirma para criar na lista mestre.
5. **Controles ISO 9001 (7.5)** — prazo de revisão periódica por documento (ex.: 24 meses), alerta de revisão vencida, documento obsoleto bloqueado para uso, e confirmação de leitura pelos responsáveis.
6. **Indicadores do SGQ** — % de documentos vigentes, revisões vencidas, tempo médio até a aprovação, % lançados sozinhos, retidos por motivo e evolução do aprendizado mês a mês.

Nada disso aprova documento sozinho nem altera arquivos, revisões ou histórico já recebidos.
