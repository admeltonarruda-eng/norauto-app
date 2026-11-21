# Dupla conferência da folha — primeiro incremento

## Avaliação

As melhores ideias do anexo são: conferir o recorte integral, mostrar evidências, contextualizar variações e antecipar pendências antes do fechamento. O sistema já executa várias dessas verificações; o primeiro ganho é tornar a cobertura visível, sem duplicar a folha.

Não construir a página comercial da Apdata nem prometer ausência de erros ou conformidade legal total. A avaliação completa fica em `rh-dupla-conferencia.md`.

## Entrega deste incremento

Na tela **Folha → Conferência e pendências**, acrescentar um painel de consulta com:
- Competência, empresa e recorte de filial claramente identificados.
- Quantidade de linhas autorizadas recebidas, sem confundir linhas com colaboradores únicos.
- Regras executadas, situações sem base e evidências dos apontamentos existentes.
- Fonte e limites: o recorte autorizado não comprova conferência da empresa inteira.
- Carregamento/erro/vazio coerentes; falha de leitura não pode gerar indicação de conferência concluída.

Não alterar salário, valores importados, fórmulas, limites de alerta, identidade das comparações, permissões, justificativas, vínculo de pagamentos ou bloqueios de fechamento. Não gravar nada novo no banco. IA e histórico persistente ficam fora deste incremento.

## Etapas seguintes, não incluídas nesta aprovação

1. Comparativo mensal com evidência e identidade validada.
2. Checklist de pré-fechamento preservando as alçadas existentes.
3. Nora explicando achados autorizados, sem corrigir nem aprovar.
4. Painéis por público e histórico de execuções, com sigilo e retenção aprovados.

## Detalhes técnicos e arquivos previstos

- `src/routes/_app/folha/conferencia.tsx`: encaixar painel e respeitar os estados de todas as leituras necessárias, incluindo mês anterior.
- `src/components/folha/CoberturaConferencia.tsx`: apresentação com os componentes existentes e sem controles de escrita.
- Novo helper browser-safe e teste em `src/lib/`: apenas resumo de cobertura/condições a partir das regras existentes; ler `src/lib/AGENTS.md` antes e definir o nome na implementação.
- Teste de acesso/consulta em `tests/` caso precise ampliar o roteiro existente; sem criar contas permanentes.
- `rh-dupla-conferencia.md`, `README.md`, `roadmap.md` e regras locais: registrar resultado e limites.

## Aceite

- Testar recorte vazio, bases ausentes, erro de leitura e mais de 1.000 linhas; sem percentual sobre total global desconhecido.
- Regressões das regras da folha passam e seus resultados permanecem idênticos.
- Conferir com usuário autorizado e escopo restrito, em 375px e 1440px; nenhuma mutação de folha na rede.
- Entregar uma melhoria de cada vez e registrar o que mudou e o que ficou intacto.