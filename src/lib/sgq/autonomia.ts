// Autonomia do envio em massa do SGQ (browser-safe): aprendizado com conferências humanas,
// avisos simples que não bloqueiam e cadastro sugerido para arquivo não reconhecido.
// Nunca aprova: só decide se um arquivo pode ser lançado para aprovação sem conferência manual.
import type { ReconhecimentoDocumento } from './reconhecimento';
import type { Categoria, Documento, Versao } from './modelo';

export type Aprendido = { chave: string; documento_id: string };
/** Conferências humanas iguais necessárias para o aprendizado lançar sozinho. */
export const CONFIRMACOES_PARA_AUTONOMIA = 2;

const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Nome do arquivo sem extensão, revisão e data: o mesmo documento em revisões diferentes gera a mesma chave. */
export function chaveArquivo(nome: string): string {
  return sem(nome.replace(/\.(pdf|xlsx)$/i, ''))
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ')
    .replace(/\b(?:rev(?:isao)?|versao|v)\s*[.:_-]?\s*\d+(?:[.,]\d+)?\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}
export function confiancaAprendida(chave: string, aprendidos: readonly Aprendido[]) {
  const iguais = aprendidos.filter((a) => a.chave === chave), docs = new Set(iguais.map((a) => a.documento_id));
  return { documento: docs.size === 1 ? [...docs][0]! : null, vezes: iguais.length, conflito: docs.size > 1 };
}

const ID_INSUFICIENTE = /^Identificação insuficiente/, VARIOS = /^Mais de um cadastro/, REV_DIF = /^Revisões diferentes no nome ou conteúdo/, REV_AUSENTE = /^Revisão não encontrada no arquivo/;

/** Aplica aprendizado e separa avisos simples (não bloqueiam) dos alertas que exigem conferência. */
export function aplicarAutonomia(r0: ReconhecimentoDocumento, nome: string, aprendidos: readonly Aprendido[], documentos: readonly Documento[], versoes: readonly Versao[]) {
  const r: ReconhecimentoDocumento = { ...r0, candidatos: [...r0.candidatos], alertas: [...r0.alertas], fontes: [...r0.fontes] };
  const avisos: string[] = [];
  let origem: 'aprendizado' | null = null;
  const ap = confiancaAprendida(chaveArquivo(nome), aprendidos);
  if (r.tipo === 'documento' && ap.conflito) r.alertas.push('Conferências anteriores ligaram este nome de arquivo a documentos diferentes. Confira o destino.');
  if (r.tipo === 'documento' && !r.documento && ap.documento && documentos.some((d) => d.id === ap.documento)) {
    const d = documentos.find((x) => x.id === ap.documento)!;
    const criterio = `Conferido por pessoas ${ap.vezes} vez(es) com este nome de arquivo`;
    const c = r.candidatos.find((x) => x.id === d.id);
    if (c) { c.criterios = [...c.criterios, criterio]; c.seguro = ap.vezes >= CONFIRMACOES_PARA_AUTONOMIA; }
    else r.candidatos.unshift({ id: d.id, codigo: d.codigo ?? 'Sem código', titulo: d.titulo, criterios: [criterio], pontos: 5 * ap.vezes, seguro: ap.vezes >= CONFIRMACOES_PARA_AUTONOMIA });
    r.documento = d.id; origem = 'aprendizado';
    if (ap.vezes >= CONFIRMACOES_PARA_AUTONOMIA) r.alertas = r.alertas.filter((a) => !ID_INSUFICIENTE.test(a) && !VARIOS.test(a));
    else r.alertas.push(`Destino sugerido pelo aprendizado (${ap.vezes} conferência). Confira; com ${CONFIRMACOES_PARA_AUTONOMIA} conferências iguais passa a lançar sozinho.`);
  }
  // Revisão: o nome do arquivo é só um rótulo; se o conteúdo traz uma única revisão, ela vale.
  if (r.alertas.some((a) => REV_DIF.test(a))) {
    const doConteudo = new Set(r.fontes.filter((f) => f.campo === 'Revisão / versão' && f.fonte !== nome).map((f) => f.valor));
    if (doConteudo.size === 1) {
      const v = [...doConteudo][0]!; r.revisao = v; r.alertas = r.alertas.filter((a) => !REV_DIF.test(a));
      avisos.push(`A revisão escrita no nome do arquivo difere da do conteúdo; usada a do conteúdo (${v}).`);
    }
  }
  if (r.alertas.some((a) => REV_AUSENTE.test(a)) && r.documento && !versoes.some((v) => v.documento_id === r.documento)) {
    r.alertas = r.alertas.filter((a) => !REV_AUSENTE.test(a)); r.revisao = r.revisao || '000';
    avisos.push('Revisão não escrita no arquivo; por ser o primeiro recebimento deste documento, entra como revisão 000.');
  }
  return { r, avisos, origem };
}

const CATEGORIA_POR_PREFIXO: [RegExp, Categoria][] = [[/^POP|^PR[OÓ]?C?\b|^IT\b/i, 'procedimentos'], [/^MAN/i, 'manuais'], [/^POL/i, 'politicas'], [/^(DC|DESC|CAR)/i, 'cargos'], [/^OBJ|^PE\b/i, 'objetivos']];
/** Cadastro sugerido para arquivo não reconhecido, a partir do próprio arquivo. Só é criado se a pessoa confirmar. */
export function sugerirCadastro(nome: string, texto: string, r: ReconhecimentoDocumento | null): { codigo: string; titulo: string; categoria: Categoria; fontes: string[] } {
  const fontes: string[] = [];
  const cod = r?.fontes.find((f) => f.campo === 'Código no conteúdo') ?? r?.fontes.find((f) => f.campo === 'Código no arquivo');
  const codigo = cod?.valor.trim() ?? '';
  if (cod) fontes.push(`Código: ${cod.campo.toLowerCase()}`);
  let base = nome.replace(/\.(pdf|xlsx)$/i, '').replace(/\b(?:rev(?:is[aã]o)?|vers[aã]o)\s*[.:_-]?\s*\d+(?:[.,]\d+)?\b/gi, ' ').replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ');
  if (codigo) base = base.split(codigo).join(' ');
  let titulo = base.replace(/[_]+/g, ' ').replace(/^[\s.\-–:]+|[\s.\-–:]+$/g, '').replace(/\s*-\s*-\s*/g, ' - ').replace(/\s+/g, ' ').trim();
  if (titulo.length >= 5) fontes.push('Título: nome do arquivo');
  else { titulo = texto.split('\n').map((l) => l.trim()).find((l) => l.length >= 10 && l.length <= 160 && !/^(c[oó]digo|revis|p[aá]gina|data)/i.test(l)) ?? ''; if (titulo) fontes.push('Título: primeira linha do conteúdo'); }
  const categoria = CATEGORIA_POR_PREFIXO.find(([re]) => re.test(codigo || nome))?.[1] ?? 'registros';
  fontes.push(`Categoria: ${CATEGORIA_POR_PREFIXO.some(([re]) => re.test(codigo || nome)) ? 'prefixo do código' : 'padrão (registros)'}`);
  return { codigo, titulo: titulo.slice(0, 500), categoria, fontes };
}
