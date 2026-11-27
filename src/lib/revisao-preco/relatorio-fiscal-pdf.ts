/** Browser-safe extraction of fiscal reports grouped by driver/plate. Coordinates come from PDF text. */
export type TextoPdf = { str: string; transform: number[] };
export function lerRelatorioFiscal(bandas: TextoPdf[][], motoristaAnterior = '', placaAnterior = '') {
  const texto = bandas.map(b => b.map(x => x.str).join(' '));
  const cab = bandas.find(b => b.some(x => x.str.trim() === 'Descrição') && b.some(x => /Qtde/i.test(x.str)) && b.some(x => /KM \/ HM/i.test(x.str)));
  if (!cab) return null;
  const x = (re: RegExp) => cab.find(t => re.test(t.str.trim()))?.transform[4];
  const descricao = x(/^Descrição$/), qtde = x(/^Qtde\b/), icms = x(/^Valor ICMS/), desconto = x(/^Desconto$/), total = x(/^Valor Total$/);
  // PDF.js may merge adjacent labels. The quantity/price split lies between their numeric columns.
  const preco = x(/^Valor Unit/) ?? (qtde != null && icms != null ? (qtde*2+icms)/3 : undefined);
  const km = x(/^KM \/ HM$/), media = x(/^KM \/ L$/), emissao = x(/^Emissão$/), natureza = x(/^Nat\. Op/), serie = x(/^Série$/), status = x(/^S$/);
  if ([descricao,qtde,preco,icms,desconto,total,km,media,emissao,natureza,status].some(v => v == null)) return null;
  const cnpj = texto.join(' ').match(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/)?.[0] ?? '';
  const nome = bandas.flat().find(t => /\bPOSTO\b.*\bLTDA\b/i.test(t.str))?.str.trim() ?? '';
  let motorista = motoristaAnterior, placa = placaAnterior;
  const rows: unknown[][] = [];
  for (const b of bandas) {
    const t = b.map(v => v.str).join(' ');
    if (/Motorista\s*\/\s*Placa\s*:/i.test(t)) {
      const m = t.replace(/^.*?Motorista\s*\/\s*Placa\s*:\s*/i,'').match(/^(.*?)\s*\/\s*(.*)$/);
      motorista = m?.[1]?.trim() ?? ''; placa = m?.[2]?.trim() ?? '';
      if (/SEM VEICULO/i.test(placa)) placa = '';
      continue;
    }
    const intervalo = (inicio: number | undefined, fim: number | undefined, tolerancia = 0) => inicio == null || fim == null ? '' : b.filter(v => v.str.trim() && (v.transform[4] ?? 0) >= inicio-tolerancia && (v.transform[4] ?? 0) < fim-tolerancia).map(v => v.str).join(' ').trim();
    const data = intervalo(emissao,natureza).match(/^\d{2}\/\d{2}\/\d{4}\b/)?.[0] ?? '';
    const numero = b.find(v => v.str.trim())?.str.trim() ?? '';
    if (!/^\d+$/.test(numero) || !/^\d{2}\/\d{2}\/\d{4}$/.test(data)) continue;
    const odometro = (intervalo(km,media).match(/^[\d.]+\b/)?.[0] ?? '').replace(/\./g,'');
    const numeroSerie = serie == null ? t.trim().match(/^\d+\s+(\d+)\b/)?.[1] ?? '' : intervalo(serie,status);
    rows.push([numero,numeroSerie,data,'',placa,motorista,[nome,cnpj].filter(Boolean).join(' '),intervalo(descricao,qtde,12),intervalo(qtde,preco,12),intervalo(preco,icms),odometro,intervalo(desconto,total),intervalo(total,Infinity)]);
  }
  return { rows, motorista, placa };
}