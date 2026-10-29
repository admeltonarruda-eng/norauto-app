// Helper de vigência das linhas QQP, expressa em COMPETÊNCIA (ex.: "MAI/2026").
// Quando vazia, a linha vale para qualquer competência.

const MESES_PT: Record<string, number> = {
  JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6,
  JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12,
};

// Converte "MAI/2026" → "2026-05". Retorna null se inválido.
export function competenciaToSort(c: string | null | undefined): string | null {
  if (!c) return null;
  const s = String(c).trim().toUpperCase().replace(/\./g, "");
  const m = /^([A-ZÇ]{3})[\/\-\s]?(\d{2,4})$/.exec(s);
  if (!m) return null;
  const mes = MESES_PT[m[1]];
  if (!mes) return null;
  let ano = parseInt(m[2], 10);
  if (ano < 100) ano += 2000;
  return `${ano}-${String(mes).padStart(2, "0")}`;
}

// A linha vale na medição se a competência de vigência for nula
// ou se vigência <= competência da medição.
export function isQqpVigente(
  q: { vigencia_competencia?: string | null },
  competenciaMedicao: string | null | undefined,
): boolean {
  const v = competenciaToSort(q.vigencia_competencia);
  if (!v) return true;
  const m = competenciaToSort(competenciaMedicao);
  if (!m) return true;
  return v <= m;
}

// Seleciona a linha QQP de "Despesas Reembolsáveis" aplicável à competência da medição.
// Regra: dentre as linhas cuja descrição casa com /despesa.*reembols/i, prefere a de
// MAIOR vigência ≤ competência da medição; se não houver vigência preenchida, usa a
// primeira (ordem alfabética da linha decrescente como desempate).
export function pickDespesaReembolsavelQqp<T extends { linha: string; descricao: string; vigencia_competencia?: string | null }>(
  qqp: T[],
  competenciaMedicao: string | null | undefined,
): T | null {
  const candidates = qqp.filter((q) => /despesa.*reembols/i.test(q.descricao ?? ""));
  if (candidates.length === 0) return null;
  const medSort = competenciaToSort(competenciaMedicao);
  const vigentes = candidates.filter((q) => isQqpVigente(q, competenciaMedicao));
  const pool = vigentes.length > 0 ? vigentes : candidates;
  // Ordena: vigência preenchida primeiro (desc), depois sem vigência; desempate por linha desc.
  const sorted = [...pool].sort((a, b) => {
    const va = competenciaToSort(a.vigencia_competencia);
    const vb = competenciaToSort(b.vigencia_competencia);
    if (va && vb) return vb.localeCompare(va);
    if (va && !vb) return -1;
    if (!va && vb) return 1;
    return String(b.linha).localeCompare(String(a.linha));
  });
  void medSort;
  return sorted[0] ?? null;
}

// Parse de célula de planilha (string ou data) para "MMM/AAAA" no formato canônico.
// Aceita "MAI/2026", "mai/26", "05/2026", "2026-05", Date, número serial Excel.
const MES_LABEL = ["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];

export function parseSheetCompetencia(v: unknown): string | null {
  if (v == null || v === "") return null;
  // Date
  if (v instanceof Date && !isNaN(v.getTime())) {
    return `${MES_LABEL[v.getMonth()]}/${v.getFullYear()}`;
  }
  // Serial Excel
  if (typeof v === "number" && isFinite(v) && v > 0) {
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const dt = new Date(ms);
    if (!isNaN(dt.getTime())) {
      return `${MES_LABEL[dt.getUTCMonth()]}/${dt.getUTCFullYear()}`;
    }
  }
  const s = String(v).trim().toUpperCase().replace(/\./g, "");
  if (!s) return null;
  // "MAI/2026" ou "MAI-2026" ou "MAI 26"
  const mTxt = /^([A-ZÇ]{3})[\/\-\s]?(\d{2,4})$/.exec(s);
  if (mTxt) {
    const idx = MES_LABEL.indexOf(mTxt[1]);
    if (idx >= 0) {
      let ano = parseInt(mTxt[2], 10);
      if (ano < 100) ano += 2000;
      return `${MES_LABEL[idx]}/${ano}`;
    }
  }
  // "05/2026" ou "5-2026"
  const mNum = /^(\d{1,2})[\/\-](\d{2,4})$/.exec(s);
  if (mNum) {
    const mes = parseInt(mNum[1], 10);
    let ano = parseInt(mNum[2], 10);
    if (ano < 100) ano += 2000;
    if (mes >= 1 && mes <= 12) return `${MES_LABEL[mes - 1]}/${ano}`;
  }
  // "2026-05" ou "2026/05"
  const mIso = /^(\d{4})[\/\-](\d{1,2})/.exec(s);
  if (mIso) {
    const ano = parseInt(mIso[1], 10);
    const mes = parseInt(mIso[2], 10);
    if (mes >= 1 && mes <= 12) return `${MES_LABEL[mes - 1]}/${ano}`;
  }
  // "DD/MM/AAAA"
  const mFull = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/.exec(s);
  if (mFull) {
    const mes = parseInt(mFull[2], 10);
    let ano = parseInt(mFull[3], 10);
    if (ano < 100) ano += 2000;
    if (mes >= 1 && mes <= 12) return `${MES_LABEL[mes - 1]}/${ano}`;
  }
  return null;
}
