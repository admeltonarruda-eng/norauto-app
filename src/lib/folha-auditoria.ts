// Auditorias extras da folha por tomador (além das validações de fechamento em `folha-tomador`).
// Somente leitura: apontam riscos; quem trata é o RH na tela de Conferência. Navegador e testes usam a mesma regra.
import { normNomeFolha, type Pendencia } from "./folha-tomador";

const r2 = (n: number) => Math.round(n * 100) / 100;
export const ALIQ_FGTS = 0.08;
export const LIMITE_LIQUIDO_X_SALARIO = 2.5;
export const LIMITE_VARIACAO_PCT = 30;

type Func = { id: string; nome: string; matricula: string; tomador_id: string | null; colaborador_id: string | null; salario_contratual: number | null; rendimentos: number; descontos: number; liquido: number; base_fgts: number; fgts: number; situacao: string | null; competencia_id: string };
type Comp = { id: string; favorecido: string; valor: number; funcionario_id: string | null; funcionarios_extra?: string[] | null; pago_em: string | null; status: string };
type Tom = { id: string; nome: string; empresa: string };

export function auditoriasFolha(p: { funcionarios: Func[]; comprovantes: Comp[]; tomadores: Tom[]; anteriores?: { matricula: string; nome: string; liquido: number }[] }): Pendencia[] {
  const out: Pendencia[] = [];
  for (const f of p.funcionarios) {
    const calc = r2(f.rendimentos - f.descontos);
    if (Math.abs(calc - f.liquido) >= 0.05) out.push({ chave: `liq_calc:${f.id}`, tipo: "Líquido diferente de rendimentos − descontos", gravidade: "critica", descricao: f.nome, esperado: calc, apurado: f.liquido });
    if (f.base_fgts > 0) {
      const esp = r2(f.base_fgts * ALIQ_FGTS);
      if (Math.abs(esp - f.fgts) > 1) out.push({ chave: `fgts:${f.id}`, tipo: "FGTS diferente de 8% da base", gravidade: "aviso", descricao: f.nome, esperado: esp, apurado: f.fgts });
    }
    if (f.salario_contratual && f.salario_contratual > 0 && f.liquido > f.salario_contratual * LIMITE_LIQUIDO_X_SALARIO)
      out.push({ chave: `liq_alto:${f.id}`, tipo: `Líquido acima de ${String(LIMITE_LIQUIDO_X_SALARIO).replace(".", ",")}× o salário`, gravidade: "aviso", descricao: `${f.nome} (rescisão, férias ou erro de lançamento?)`, esperado: f.salario_contratual, apurado: f.liquido });
    if (!f.colaborador_id) out.push({ chave: `sem_cadastro:${f.id}`, tipo: "Colaborador da folha sem cadastro no SGG", gravidade: "aviso", descricao: `${f.matricula} · ${f.nome}` });
    if (/afastado definitivamente|rescis|deslig/i.test(f.situacao ?? "") && p.comprovantes.some((c) => (c.funcionario_id === f.id || (c.funcionarios_extra ?? []).includes(f.id)) && c.status !== "divergente"))
      out.push({ chave: `desligado_pago:${f.id}`, tipo: "Desligado com pagamento — conferir rescisão", gravidade: "aviso", descricao: `${f.nome} · ${f.situacao}` });
  }
  // mesmo favorecido e mesmo valor pago duas vezes
  const vistos = new Map<string, Comp[]>();
  for (const c of p.comprovantes) { const k = `${normNomeFolha(c.favorecido)}|${c.valor.toFixed(2)}`; vistos.set(k, [...(vistos.get(k) ?? []), c]); }
  for (const g of vistos.values()) if (g.length > 1) out.push({ chave: `pag_dup:${g.map((c) => c.id).sort().join(",")}`, tipo: "Possível pagamento em duplicidade", gravidade: "critica", descricao: `${g[0].favorecido}: ${g.length}× o mesmo valor`, apurado: r2(g[0].valor * g.length), esperado: g[0].valor });
  // mesma pessoa em mais de uma linha da folha (empresas/tomadores diferentes)
  const porNome = new Map<string, Func[]>();
  for (const f of p.funcionarios) porNome.set(normNomeFolha(f.nome), [...(porNome.get(normNomeFolha(f.nome)) ?? []), f]);
  for (const g of porNome.values()) if (g.length > 1) out.push({ chave: `func_dup:${g.map((f) => f.id).sort().join(",")}`, tipo: "Mesma pessoa em mais de uma folha", gravidade: "aviso", descricao: `${g[0].nome}: ${g.length} lançamentos` });
  // tomadores com nome repetido na mesma empresa (lotações duplicadas no sistema de folha)
  const porTom = new Map<string, Tom[]>();
  for (const t of p.tomadores) { const k = `${t.empresa}|${normNomeFolha(t.nome).replace(/\b(S A|S\/A|SA|LTDA)\b/g, "").replace(/\s+/g, " ").trim()}`; porTom.set(k, [...(porTom.get(k) ?? []), t]); }
  for (const g of porTom.values()) if (g.length > 1) out.push({ chave: `tom_dup:${g.map((t) => t.id).sort().join(",")}`, tipo: "Tomador cadastrado mais de uma vez", gravidade: "aviso", descricao: `${g[0].empresa}: ${g.map((t) => t.nome).join(" / ")}` });
  // variação forte do líquido contra o mês anterior
  if (p.anteriores?.length) {
    const ant = new Map(p.anteriores.map((a) => [a.matricula + "|" + normNomeFolha(a.nome), a.liquido]));
    for (const f of p.funcionarios) {
      const a = ant.get(f.matricula + "|" + normNomeFolha(f.nome));
      if (a && a > 0 && Math.abs((f.liquido - a) / a) * 100 > LIMITE_VARIACAO_PCT)
        out.push({ chave: `variacao:${f.id}`, tipo: `Líquido variou mais de ${LIMITE_VARIACAO_PCT}% vs mês anterior`, gravidade: "aviso", descricao: f.nome, esperado: a, apurado: f.liquido });
    }
  }
  return out;
}

export type Sugestao = { titulo: string; detalhe: string; prioridade: "alta" | "media" | "baixa" };
/** Sugestões para o auditor a partir do que foi encontrado (o que olhar primeiro e por quê). */
export function sugestoesAuditor(pend: Pendencia[], ctx: { funcionarios: number; comprovantes: number; tomadoresSemContrato: number }): Sugestao[] {
  const n = (prefixo: string) => pend.filter((p) => p.chave.startsWith(prefixo)).length;
  const s: Sugestao[] = [];
  const valor = n("valor:"), semComp = n("sem_comprovante:"), dup = n("pag_dup:");
  if (dup) s.push({ prioridade: "alta", titulo: `Conferir ${dup} possível(is) pagamento(s) em duplicidade`, detalhe: "Mesmo favorecido e mesmo valor em mais de um comprovante. Confirme no extrato bancário antes de fechar." });
  if (valor) s.push({ prioridade: "alta", titulo: `${valor} pagamento(s) com valor diferente do líquido`, detalhe: "Verifique adiantamentos, pensão ou pagamento parcial. Diferença sem explicação deve virar acerto na próxima folha." });
  if (semComp) s.push({ prioridade: "alta", titulo: `${semComp} colaborador(es) sem comprovante`, detalhe: "Importe os comprovantes que faltam ou registre o motivo (pagamento em espécie, conta bloqueada, rescisão paga à parte)." });
  if (n("liq_calc:")) s.push({ prioridade: "alta", titulo: "Líquido não fecha com rendimentos − descontos", detalhe: "Indica leitura incompleta do PDF ou rubrica fora do resumo; reimporte a folha ou confira no sistema de folha." });
  if (n("desligado_pago:")) s.push({ prioridade: "media", titulo: "Desligados com pagamento no mês", detalhe: "Confirme que o valor é a rescisão (TRCT) e que não houve salário cheio pago depois da saída." });
  if (n("liq_alto:")) s.push({ prioridade: "media", titulo: "Líquidos muito acima do salário", detalhe: "Normal em férias e rescisões; fora disso, revise horas extras e prêmios." });
  if (n("variacao:")) s.push({ prioridade: "media", titulo: "Variações fortes contra o mês anterior", detalhe: "Compare horas extras, faltas e adicionais por colaborador." });
  if (n("fgts:")) s.push({ prioridade: "media", titulo: "FGTS fora de 8% da base", detalhe: "Aprendiz (2%) é esperado; demais casos podem gerar diferença na guia." });
  if (ctx.tomadoresSemContrato) s.push({ prioridade: "media", titulo: `${ctx.tomadoresSemContrato} tomador(es) sem contrato`, detalhe: "Vincule o contrato em Tomadores para o custo da folha entrar na margem do cliente." });
  if (n("tom_dup:")) s.push({ prioridade: "baixa", titulo: "Tomadores repetidos", detalhe: "Lotações com o mesmo cliente separam o custo; avalie unificar no sistema de folha ou usar o mesmo contrato." });
  if (n("sem_cadastro:")) s.push({ prioridade: "baixa", titulo: "Colaboradores da folha fora do cadastro", detalhe: "Cadastre no SGG para cruzar EPI, treinamentos e escalas com a folha." });
  s.push({ prioridade: "baixa", titulo: "Amostragem mensal", detalhe: `Sorteie ${Math.max(3, Math.ceil(ctx.funcionarios * 0.05))} colaboradores (5%) e confira holerite × ponto × comprovante.` });
  s.push({ prioridade: "baixa", titulo: "Custo da folha × faturamento do tomador", detalhe: "Compare o custo por tomador com a medição do mês do contrato; margem negativa pede revisão de dimensionamento." });
  return s;
}
