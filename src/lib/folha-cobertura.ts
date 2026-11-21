import { ALIQ_FGTS, LIMITE_LIQUIDO_X_SALARIO, LIMITE_VARIACAO_PCT, type auditoriasFolha } from "./folha-auditoria";
import { normNomeFolha, type Pendencia } from "./folha-tomador";

type Auditoria = Parameters<typeof auditoriasFolha>[0];
export type RegraCobertura = {
  id: string; titulo: string; elegiveis: number; unidade: string;
  estado: "Executada no recorte" | "Sem base"; apontamentos: number; criterio: string;
};
export function estadoLeituraCobertura(p: {
  erroAtual: unknown; erroAnterior: unknown; carregandoAtual: boolean;
  carregandoAnterior: boolean; temAnterior: boolean;
}) {
  const erro = p.erroAtual || (p.temAnterior ? p.erroAnterior : null);
  if (erro) return { estado: "erro" as const, erro };
  if (p.carregandoAtual || (p.temAnterior && p.carregandoAnterior)) return { estado: "carregando" as const, erro: null };
  return { estado: "pronto" as const, erro: null };
}

/** Describes candidates and the findings already produced by the original engines; never recalculates payroll. */
export function resumirCoberturaFolha(p: Auditoria & {
  rateios: { funcionario_id: string }[]; rubricasUsadas: string[]; pendencias: Pendencia[];
}) {
  const fs = p.funcionarios, cs = p.comprovantes, ts = p.tomadores;
  const ids = new Set(fs.map((f) => f.id));
  const tomUsados = new Set(fs.map((f) => f.tomador_id));
  const anteriores = new Map((p.anteriores ?? []).map((f) => [f.matricula + "|" + normNomeFolha(f.nome), f.liquido]));
  const comparaveis = fs.filter((f) => {
    const valor = anteriores.get(f.matricula + "|" + normNomeFolha(f.nome));
    return valor !== undefined && valor > 0;
  }).length;
  const regra = (id: string, titulo: string, elegiveis: number, unidade: string, prefixos: string[], criterio: string): RegraCobertura => ({
    id, titulo, elegiveis, unidade, estado: elegiveis > 0 ? "Executada no recorte" : "Sem base",
    apontamentos: p.pendencias.filter((a) => prefixos.some((prefixo) => a.chave.startsWith(prefixo))).length,
    criterio,
  });
  const regras: RegraCobertura[] = [
    regra("liquido", "Líquido × rendimentos e descontos", fs.length, "linhas", ["liq_calc:"], "Rendimentos − descontos, arredondados a centavos; diferença ≥ R$ 0,05 gera crítica."),
    regra("fgts", "FGTS × base informada", fs.filter((f) => f.base_fgts > 0).length, "linhas", ["fgts:"], `Base FGTS positiva × ${ALIQ_FGTS * 100}%; diferença acima de R$ 1,00 gera aviso. Aprendiz e outras exceções exigem revisão; não é validação legal completa.`),
    regra("alto", "Líquido elevado", fs.filter((f) => (f.salario_contratual ?? 0) > 0).length, "linhas", ["liq_alto:"], `Salário contratual positivo; líquido acima de ${String(LIMITE_LIQUIDO_X_SALARIO).replace(".", ",")}× o salário gera aviso, não correção.`),
    regra("cadastro", "Vínculo com cadastro SGG", fs.length, "linhas", ["sem_cadastro:"], "Cada linha sem colaborador_id gera aviso; nenhum vínculo é inferido."),
    regra("desligado", "Desligamento × pagamento", fs.filter((f) => /afastado definitivamente|rescis|deslig/i.test(f.situacao ?? "")).length, "linhas", ["desligado_pago:"], "Situação com desligamento/rescisão/afastamento definitivo e comprovante não divergente ligado à pessoa; confirmar a natureza do pagamento."),
    regra("pag_dup", "Possível pagamento repetido", cs.length, "comprovantes", ["pag_dup:"], "Agrupa favorecido normalizado e mesmo valor; grupos repetidos são suspeitas, não prova de duplicidade."),
    regra("func_dup", "Possível pessoa repetida", fs.length, "linhas", ["func_dup:"], "Agrupa nome normalizado; homônimos e folhas distintas podem exigir revisão manual."),
    regra("tom_dup", "Possível tomador repetido", ts.length, "tomadores", ["tom_dup:"], "Nome normalizado na mesma empresa; lotações distintas não são unificadas."),
    regra("variacao", "Líquido × mês anterior", comparaveis, "linhas", ["variacao:"], `Mesma matrícula + nome normalizado na mesma empresa e líquido anterior positivo; variação absoluta > ${LIMITE_VARIACAO_PCT}% gera aviso. Sem correspondência/base positiva não é avaliada.`),
    regra("tomador", "Tomador na linha", fs.length, "linhas", ["sem_tomador:"], "Linha sem tomador gera crítica."),
    regra("rateio", "Soma dos rateios existentes", new Set(p.rateios.filter((r) => ids.has(r.funcionario_id)).map((r) => r.funcionario_id)).size, "linhas", ["rateio:"], "Somente linhas com rateio existente; diferença da soma para 100% acima de 0,01 ponto percentual gera crítica. Ausência de rateio não é validada por essa regra."),
    regra("rubrica", "Classificação de rubricas", new Set(p.rubricasUsadas).size, "rubricas", ["rubrica:"], "Rubricas usadas e sem classe no catálogo da empresa geram crítica."),
    regra("contrato", "Tomador × contrato", ts.filter((t) => tomUsados.has(t.id)).length, "tomadores", ["tomador_contrato:"], "Tomador usado, não interno e sem contrato gera aviso; custo não é recalculado."),
    regra("pagamento", "Líquido × comprovantes", cs.length ? fs.filter((f) => f.liquido > 0).length : 0, "linhas", ["sem_comprovante:", "valor:"], "Exige ao menos um comprovante no recorte; compara líquidos positivos e pagamentos vinculados (inclusive extras). Diferença ≥ R$ 0,01 gera crítica. Sem comprovantes, essa verificação não é executada."),
    regra("comp_vinculo", "Vínculo dos comprovantes", cs.length, "comprovantes", ["comp_sem_func:"], "Comprovante sem vínculo principal na folha gera aviso."),
  ];
  return {
    linhas: fs.length, comprovantes: cs.length, comparaveis, semComparacao: fs.length - comparaveis,
    criticas: p.pendencias.filter((p) => p.gravidade === "critica").length,
    avisos: p.pendencias.filter((p) => p.gravidade === "aviso").length,
    regras, executadas: regras.filter((r) => r.elegiveis > 0).length,
    semBase: regras.filter((r) => r.elegiveis === 0).length,
  };
}