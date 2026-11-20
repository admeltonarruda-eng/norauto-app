/**
 * SGG — Segurança, Saúde Ocupacional e Auditorias.
 * Módulo puro (sem acesso a banco): matriz de requisitos legais, situação de
 * vencimentos, conformidade e nota de auditoria. Usado por todas as telas SGG.
 *
 * Prazos são referências usuais da legislação brasileira para transporte de
 * pessoas e locação de veículos; a data de validade de cada documento pode ser
 * ajustada manualmente quando o laudo/órgão definir outro prazo.
 */

export type Escopo = "empresa" | "colaborador" | "veiculo";
export type SituacaoDoc = "ok" | "a_vencer" | "vencido" | "faltando" | "sem_validade";

export interface ColaboradorLike { funcao?: string | null; cnh_categoria?: string | null; cnh_ear?: boolean | null }
export interface VeiculoLike { tipo?: string | null; capacidade?: number | null }

export interface Requisito {
  codigo: string;
  escopo: Escopo;
  label: string;
  categoria: string;
  /** Meses de validade a partir da emissão. null = sem vencimento fixo. */
  validadeMeses: number | null;
  referencia: string;
  /** Obrigatório conta como pendência quando faltar; recomendado só aparece. */
  obrigatorio: boolean;
  aplica?: (e: ColaboradorLike & VeiculoLike) => boolean;
}

export const AVISO_DIAS = 30;

export const ehMotorista = (c: ColaboradorLike) => /motorista|condutor/i.test(c.funcao ?? "");
const ehPassageiros = (v: VeiculoLike) => (v.tipo ?? "passageiros") === "passageiros";

export const REQUISITOS: Requisito[] = [
  // ---------- Empresa ----------
  { codigo: "pgr", escopo: "empresa", categoria: "Programas de SST", label: "PGR — Programa de Gerenciamento de Riscos (inventário de riscos + plano de ação)", validadeMeses: 24, referencia: "NR-01 (item 1.5.4.4.6)", obrigatorio: true },
  { codigo: "pcmso", escopo: "empresa", categoria: "Programas de SST", label: "PCMSO — Programa de Controle Médico de Saúde Ocupacional (relatório analítico anual)", validadeMeses: 12, referencia: "NR-07", obrigatorio: true },
  { codigo: "ltcat", escopo: "empresa", categoria: "Programas de SST", label: "LTCAT — Laudo Técnico das Condições Ambientais do Trabalho", validadeMeses: 12, referencia: "Lei 8.213/91 art. 58 · IN PRES/INSS 128/2022", obrigatorio: true },
  { codigo: "aet", escopo: "empresa", categoria: "Programas de SST", label: "AEP/AET — Avaliação Ergonômica (motoristas)", validadeMeses: 24, referencia: "NR-17", obrigatorio: true },
  { codigo: "cipa", escopo: "empresa", categoria: "Programas de SST", label: "CIPA ou designado — ata de eleição/designação e treinamento", validadeMeses: 12, referencia: "NR-05", obrigatorio: true },
  { codigo: "laudo_insalubridade", escopo: "empresa", categoria: "Programas de SST", label: "Laudo de insalubridade/periculosidade", validadeMeses: 12, referencia: "NR-15 / NR-16", obrigatorio: false },
  { codigo: "autorizacao_fretamento", escopo: "empresa", categoria: "Licenças de transporte", label: "Autorização de fretamento da empresa (ANTT ou órgão estadual — ARCON-PA, ARSEPAM, MOB-MA)", validadeMeses: 12, referencia: "Res. ANTT 4.777/2015 · regulamentos estaduais", obrigatorio: true },
  { codigo: "seguro_rc", escopo: "empresa", categoria: "Licenças de transporte", label: "Seguro de responsabilidade civil (passageiros e terceiros)", validadeMeses: 12, referencia: "Res. ANTT 4.777/2015 · contrato do cliente", obrigatorio: true },
  { codigo: "alvara", escopo: "empresa", categoria: "Licenças da base", label: "Alvará de funcionamento", validadeMeses: 12, referencia: "Legislação municipal", obrigatorio: true },
  { codigo: "avcb", escopo: "empresa", categoria: "Licenças da base", label: "Licença do Corpo de Bombeiros (AVCB/CLCB)", validadeMeses: 12, referencia: "Legislação estadual de prevenção a incêndio", obrigatorio: true },
  { codigo: "licenca_ambiental", escopo: "empresa", categoria: "Licenças da base", label: "Licença ambiental (oficina/lavagem/abastecimento)", validadeMeses: 48, referencia: "Res. CONAMA 237/1997", obrigatorio: false },

  // ---------- Colaborador ----------
  { codigo: "aso", escopo: "colaborador", categoria: "Saúde ocupacional", label: "ASO — Atestado de Saúde Ocupacional (periódico)", validadeMeses: 12, referencia: "NR-07 (item 7.5.8)", obrigatorio: true },
  { codigo: "ordem_servico", escopo: "colaborador", categoria: "Treinamentos", label: "Ordem de serviço / integração de SST", validadeMeses: null, referencia: "NR-01 (item 1.4.1)", obrigatorio: true },
  { codigo: "nr06", escopo: "colaborador", categoria: "Treinamentos", label: "Treinamento e ficha de entrega de EPI", validadeMeses: 12, referencia: "NR-06", obrigatorio: true },
  { codigo: "cnh", escopo: "colaborador", categoria: "Habilitação", label: "CNH válida com EAR (categoria D ou E para passageiros)", validadeMeses: null, referencia: "CTB arts. 143 e 145", obrigatorio: true, aplica: ehMotorista },
  { codigo: "toxicologico", escopo: "colaborador", categoria: "Saúde ocupacional", label: "Exame toxicológico de larga janela", validadeMeses: 30, referencia: "Lei 13.103/2015 · CTB art. 148-A", obrigatorio: true, aplica: ehMotorista },
  { codigo: "curso_coletivo", escopo: "colaborador", categoria: "Treinamentos", label: "Curso especializado — transporte coletivo de passageiros", validadeMeses: 60, referencia: "Res. CONTRAN 789/2020", obrigatorio: true, aplica: ehMotorista },
  { codigo: "direcao_defensiva", escopo: "colaborador", categoria: "Treinamentos", label: "Direção defensiva", validadeMeses: 12, referencia: "PGR · exigência usual dos clientes", obrigatorio: true, aplica: ehMotorista },
  { codigo: "primeiros_socorros", escopo: "colaborador", categoria: "Treinamentos", label: "Primeiros socorros", validadeMeses: 24, referencia: "NR-07 · exigência de clientes", obrigatorio: false, aplica: ehMotorista },
  { codigo: "nr35", escopo: "colaborador", categoria: "Treinamentos", label: "NR-35 — Trabalho em altura (quando aplicável)", validadeMeses: 24, referencia: "NR-35", obrigatorio: false },

  // ---------- Veículo ----------
  { codigo: "crlv", escopo: "veiculo", categoria: "Documentação", label: "CRLV — licenciamento anual", validadeMeses: 12, referencia: "CTB arts. 130 e 131", obrigatorio: true },
  { codigo: "licenca_veiculo", escopo: "veiculo", categoria: "Documentação", label: "Licença/autorização do veículo para fretamento (ANTT ou órgão estadual)", validadeMeses: 12, referencia: "Res. ANTT 4.777/2015 · regulamentos estaduais", obrigatorio: true, aplica: ehPassageiros },
  { codigo: "seguro_app", escopo: "veiculo", categoria: "Documentação", label: "Seguro APP/RC passageiros do veículo", validadeMeses: 12, referencia: "Res. ANTT 4.777/2015", obrigatorio: true, aplica: ehPassageiros },
  { codigo: "cronotacografo", escopo: "veiculo", categoria: "Segurança veicular", label: "Cronotacógrafo — verificação INMETRO", validadeMeses: 24, referencia: "CTB art. 105 II · Portaria INMETRO", obrigatorio: true, aplica: (v) => ehPassageiros(v) && (v.capacidade == null || v.capacidade > 10) },
  { codigo: "inspecao_tecnica", escopo: "veiculo", categoria: "Segurança veicular", label: "Inspeção técnica / vistoria de segurança do órgão gestor", validadeMeses: 12, referencia: "Res. ANTT 4.777/2015 · órgão estadual", obrigatorio: true, aplica: ehPassageiros },
  { codigo: "manutencao_preventiva", escopo: "veiculo", categoria: "Segurança veicular", label: "Manutenção preventiva (plano do fabricante)", validadeMeses: 6, referencia: "CTB art. 230 XVIII · contrato do cliente", obrigatorio: true },
  { codigo: "extintor", escopo: "veiculo", categoria: "Segurança veicular", label: "Extintor de incêndio (veículos de passageiros)", validadeMeses: 12, referencia: "Res. CONTRAN 556/2015", obrigatorio: false, aplica: ehPassageiros },
];

export const requisitosDo = (escopo: Escopo) => REQUISITOS.filter((r) => r.escopo === escopo);
export const requisito = (codigo: string) => REQUISITOS.find((r) => r.codigo === codigo);
export const labelTipo = (codigo: string) => requisito(codigo)?.label ?? (codigo === "outro" ? "Outro documento" : codigo);

const DAY = 86_400_000;
const toUtc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
export const diasAte = (validade: string, hoje: string) => Math.round((toUtc(validade) - toUtc(hoje)) / DAY);

export function somarMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const alvo = new Date(Date.UTC(y, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** Validade sugerida = emissão + prazo legal do tipo. */
export function validadeSugerida(tipo: string, emissao: string | null | undefined): string | null {
  const meses = requisito(tipo)?.validadeMeses;
  if (!emissao || meses == null) return null;
  return somarMeses(emissao, meses);
}

export function situacaoValidade(validade: string | null | undefined, hoje: string): SituacaoDoc {
  if (!validade) return "sem_validade";
  const dias = diasAte(validade, hoje);
  if (dias < 0) return "vencido";
  if (dias <= AVISO_DIAS) return "a_vencer";
  return "ok";
}

export interface DocLike { id?: string; tipo: string; emissao?: string | null; validade?: string | null; resultado?: string | null; created_at?: string | null }

export interface ItemAvaliacao<D extends DocLike = DocLike> {
  req: Requisito;
  doc: D | null;
  situacao: SituacaoDoc;
  /** Motivo extra de pendência (ex.: ASO inapto, categoria de CNH incompatível). */
  alerta?: string;
}

/** Documento mais recente de cada tipo (maior validade; depois maior emissão). */
export function maisRecente<D extends DocLike>(docs: D[], tipo: string): D | null {
  const lista = docs.filter((d) => d.tipo === tipo);
  if (!lista.length) return null;
  return lista.sort((a, b) =>
    (b.validade ?? "9999").localeCompare(a.validade ?? "9999") ||
    (b.emissao ?? "").localeCompare(a.emissao ?? "") ||
    (b.created_at ?? "").localeCompare(a.created_at ?? ""),
  )[0];
}

export function avaliar<D extends DocLike>(
  escopo: Escopo,
  entidade: ColaboradorLike & VeiculoLike,
  docs: D[],
  hoje: string,
): ItemAvaliacao<D>[] {
  return requisitosDo(escopo)
    .filter((r) => !r.aplica || r.aplica(entidade))
    .map((req) => {
      const doc = maisRecente(docs, req.codigo);
      let situacao: SituacaoDoc = doc ? situacaoValidade(doc.validade, hoje) : "faltando";
      let alerta: string | undefined;
      if (doc && situacao === "sem_validade" && req.validadeMeses == null) situacao = "ok";
      if (doc && situacao === "sem_validade" && req.codigo === "cnh") situacao = "ok";
      if (doc && req.codigo === "aso" && /inapto/i.test(doc.resultado ?? "")) alerta = "ASO com resultado inapto";
      if (req.codigo === "cnh" && doc) {
        const cat = (entidade.cnh_categoria ?? "").toUpperCase();
        if (cat && !/[DE]/.test(cat)) alerta = `Categoria ${cat} não permite transporte de passageiros (exige D ou E)`;
        else if (entidade.cnh_ear === false) alerta = "CNH sem EAR (exerce atividade remunerada)";
      }
      return { req, doc, situacao, alerta };
    });
}

/** Pendência = obrigatório faltando/vencido, ou com alerta. "A vencer" é aviso, não pendência. */
export const ehPendencia = (i: ItemAvaliacao) =>
  !!i.alerta || (i.req.obrigatorio && (i.situacao === "faltando" || i.situacao === "vencido"));

export interface Conformidade { total: number; conformes: number; pendencias: number; aVencer: number; pct: number }

/** % = requisitos obrigatórios em dia (sem alerta) ÷ requisitos obrigatórios aplicáveis. */
export function conformidade(itens: ItemAvaliacao[]): Conformidade {
  const obrig = itens.filter((i) => i.req.obrigatorio);
  const conformes = obrig.filter((i) => !ehPendencia(i)).length;
  return {
    total: obrig.length,
    conformes,
    pendencias: itens.filter(ehPendencia).length,
    aVencer: itens.filter((i) => i.situacao === "a_vencer").length,
    pct: obrig.length ? Math.round((conformes / obrig.length) * 1000) / 10 : 100,
  };
}

/** Processos de colaborador com nota própria: ASO (saúde ocupacional) e treinamentos. */
export const ehItemAso = (i: ItemAvaliacao) => i.req.codigo === "aso";
export const ehItemTreinamento = (i: ItemAvaliacao) => i.req.categoria === "Treinamentos";
export function conformidadePorProcesso(itens: ItemAvaliacao[]): { aso: Conformidade; treinamentos: Conformidade } {
  return { aso: conformidade(itens.filter(ehItemAso)), treinamentos: conformidade(itens.filter(ehItemTreinamento)) };
}

// ---------------- Auditorias ----------------

export type RespostaAud = "conforme" | "parcial" | "nao_conforme" | "na";
export interface RespostaLike { resultado: RespostaAud | null; peso: number; obrigatorio: boolean; categoria?: string | null }
export type ResultadoAud = "aprovado" | "aprovado_ressalvas" | "reprovado";
/** itens = peso dos itens; secoes = média das notas de cada seção (régua Artemyn). */
export type MetodoNota = "itens" | "secoes";
export const METODO_NOTA_LABEL: Record<MetodoNota, string> = { itens: "Por item (pesos)", secoes: "Média das seções" };
/** Fração do item que conta para a nota: Bom/atendido 100%, Regular 70%, Ruim/não atendido 0. */
export const VALOR_RESPOSTA: Record<Exclude<RespostaAud, "na">, number> = { conforme: 1, parcial: 0.7, nao_conforme: 0 };

export const RESULTADO_LABEL: Record<ResultadoAud, string> = {
  aprovado: "Aprovado",
  aprovado_ressalvas: "Aprovado com ressalvas",
  reprovado: "Reprovado",
};

export interface NotaAuditoria {
  nota: number | null;
  resultado: ResultadoAud | null;
  respondidas: number;
  total: number;
  naoConformes: number;
  parciais: number;
  ncObrigatorias: number;
  completa: boolean;
  /** Nota de cada seção (categoria), na ordem em que aparecem. */
  secoes: { categoria: string; nota: number | null; itens: number }[];
}

const pctPeso = (l: RespostaLike[]) => {
  const aplic = l.filter((r) => r.resultado != null && r.resultado !== "na");
  const peso = aplic.reduce((s, r) => s + Number(r.peso || 0), 0);
  const ok = aplic.reduce((s, r) => s + Number(r.peso || 0) * VALOR_RESPOSTA[r.resultado as Exclude<RespostaAud, "na">], 0);
  return peso > 0 ? (ok / peso) * 100 : null;
};
const um = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);

/**
 * Nota por item = Σ(peso × valor) ÷ peso dos itens aplicáveis × 100 (atendido 1, regular 0,7, não atendido 0; NA fora).
 * Nota por seção = média simples das notas de cada seção com itens aplicáveis.
 * Resultado: qualquer item obrigatório não conforme reprova; senão ≥ 90 aprovado,
 * ≥ 75 aprovado com ressalvas, abaixo disso reprovado.
 */
export function notaAuditoria(respostas: RespostaLike[], metodo: MetodoNota = "itens"): NotaAuditoria {
  const respondidas = respostas.filter((r) => r.resultado != null);
  const aplic = respondidas.filter((r) => r.resultado !== "na");
  const nc = aplic.filter((r) => r.resultado === "nao_conforme");
  const ncObrig = nc.filter((r) => r.obrigatorio).length;
  const cats = Array.from(new Set(respostas.map((r) => r.categoria || "Geral")));
  const secoes = cats.map((c) => {
    const l = respostas.filter((r) => (r.categoria || "Geral") === c);
    return { categoria: c, nota: um(pctPeso(l)), itens: l.length };
  });
  let bruta: number | null;
  if (metodo === "secoes") {
    const v = cats.map((c) => pctPeso(respostas.filter((r) => (r.categoria || "Geral") === c))).filter((n): n is number => n != null);
    bruta = v.length ? v.reduce((s, n) => s + n, 0) / v.length : null;
  } else bruta = pctPeso(respostas);
  const nota = um(bruta);
  let resultado: ResultadoAud | null = null;
  if (nota != null) resultado = ncObrig > 0 ? "reprovado" : nota >= 90 ? "aprovado" : nota >= 75 ? "aprovado_ressalvas" : "reprovado";
  return {
    nota, resultado,
    respondidas: respondidas.length,
    total: respostas.length,
    naoConformes: nc.length,
    parciais: aplic.filter((r) => r.resultado === "parcial").length,
    ncObrigatorias: ncObrig,
    completa: respostas.length > 0 && respondidas.length === respostas.length,
    secoes,
  };
}

/** Prazo da ação corretiva: 15 dias para item obrigatório, 30 para os demais. */
export const prazoAcao = (dataAuditoria: string, obrigatorio: boolean) => {
  const t = new Date(toUtc(dataAuditoria) + (obrigatorio ? 15 : 30) * DAY);
  return t.toISOString().slice(0, 10);
};

export const acaoAtrasada = (a: { status: string; prazo: string | null }, hoje: string) =>
  a.status !== "concluida" && !!a.prazo && diasAte(a.prazo, hoje) < 0;

/** Checklist base Norauto — ponto de partida para os checklists de cada cliente. */
export const CHECKLIST_BASE: { categoria: string; pergunta: string; obrigatorio: boolean; peso: number; referencia: string }[] = [
  { categoria: "Documentação legal", pergunta: "PGR vigente com inventário de riscos e plano de ação da atividade de transporte", obrigatorio: true, peso: 3, referencia: "NR-01" },
  { categoria: "Documentação legal", pergunta: "PCMSO vigente e relatório analítico do último ano", obrigatorio: true, peso: 3, referencia: "NR-07" },
  { categoria: "Documentação legal", pergunta: "LTCAT atualizado", obrigatorio: true, peso: 2, referencia: "Lei 8.213/91" },
  { categoria: "Documentação legal", pergunta: "Autorização de fretamento (ANTT/órgão estadual) válida", obrigatorio: true, peso: 3, referencia: "Res. ANTT 4.777/2015" },
  { categoria: "Documentação legal", pergunta: "Apólice de seguro de responsabilidade civil vigente", obrigatorio: true, peso: 2, referencia: "Contrato" },
  { categoria: "Motoristas", pergunta: "Todos os motoristas com ASO periódico válido e apto", obrigatorio: true, peso: 3, referencia: "NR-07" },
  { categoria: "Motoristas", pergunta: "CNH categoria D/E com EAR válida para todos os motoristas", obrigatorio: true, peso: 3, referencia: "CTB art. 145" },
  { categoria: "Motoristas", pergunta: "Exame toxicológico dentro do prazo", obrigatorio: true, peso: 3, referencia: "Lei 13.103/2015" },
  { categoria: "Motoristas", pergunta: "Curso de transporte coletivo de passageiros válido", obrigatorio: true, peso: 2, referencia: "Res. CONTRAN 789/2020" },
  { categoria: "Motoristas", pergunta: "Treinamento de direção defensiva em dia", obrigatorio: false, peso: 2, referencia: "PGR" },
  { categoria: "Motoristas", pergunta: "Controle de jornada e tempo de direção/descanso registrado", obrigatorio: true, peso: 2, referencia: "Lei 13.103/2015 · CLT art. 235-C" },
  { categoria: "Motoristas", pergunta: "Fichas de entrega de EPI assinadas", obrigatorio: false, peso: 1, referencia: "NR-06" },
  { categoria: "Veículos", pergunta: "CRLV do exercício para todos os veículos", obrigatorio: true, peso: 3, referencia: "CTB art. 130" },
  { categoria: "Veículos", pergunta: "Cronotacógrafo aferido pelo INMETRO", obrigatorio: true, peso: 2, referencia: "CTB art. 105" },
  { categoria: "Veículos", pergunta: "Plano de manutenção preventiva executado no prazo", obrigatorio: false, peso: 2, referencia: "Contrato" },
  { categoria: "Veículos", pergunta: "Checklist pré-uso diário preenchido pelo motorista", obrigatorio: false, peso: 1, referencia: "PGR" },
  { categoria: "Veículos", pergunta: "Cintos de segurança, extintor, triângulo e itens obrigatórios em condições", obrigatorio: true, peso: 2, referencia: "CTB art. 105 · Res. CONTRAN" },
  { categoria: "Veículos", pergunta: "Pneus, freios e iluminação em boas condições na inspeção visual", obrigatorio: true, peso: 2, referencia: "CTB art. 230" },
  { categoria: "Operação", pergunta: "Lista de passageiros/controle de embarque atualizado", obrigatorio: false, peso: 1, referencia: "Res. ANTT 4.777/2015" },
  { categoria: "Operação", pergunta: "Registro e tratativa de incidentes/acidentes (CAT quando aplicável)", obrigatorio: true, peso: 2, referencia: "NR-01 · Lei 8.213/91 art. 22" },
  { categoria: "Operação", pergunta: "Plano de atendimento a emergências conhecido pelos motoristas", obrigatorio: false, peso: 1, referencia: "PGR" },
];

export interface AcaoDaResposta { resposta_id: string | null; status: string }

/**
 * Nota atualizada após as tratativas: item não atendido ou regular cuja ação foi concluída (o banco só permite
 * concluir com tratativa + evidência) passa a contar como atendido; o resto segue a mesma regra de `notaAuditoria`.
 */
export function notaAtualizada<R extends RespostaLike & { id: string }>(respostas: R[], acoes: AcaoDaResposta[], metodo: MetodoNota = "itens"): NotaAuditoria & { corrigidos: number } {
  const fechadas = new Set(acoes.filter((a) => a.status === "concluida" && a.resposta_id).map((a) => a.resposta_id as string));
  let corrigidos = 0;
  const atual = respostas.map((r) => {
    if ((r.resultado === "nao_conforme" || r.resultado === "parcial") && fechadas.has(r.id)) { corrigidos++; return { ...r, resultado: "conforme" as RespostaAud }; }
    return r;
  });
  return { ...notaAuditoria(atual, metodo), corrigidos };
}
