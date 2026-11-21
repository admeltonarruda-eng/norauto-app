import { z } from 'zod';

export const moduloSchema = z.enum(['mobilizacao', 'mensal', 'dre']);
export type ModuloControladoria = z.infer<typeof moduloSchema>;
export const TITULOS: Record<ModuloControladoria, string> = {
  mobilizacao: 'Custo de mobilização contratual — NRT e LOG',
  mensal: "Custo mensal DRE's por contrato — NRT e LOG",
  dre: 'DRE 2026 — Contrato',
};
export const LIMITE_ARQUIVO = 5 * 1024 * 1024;
export const LIMITE_CELULAS = 100000;
const valorSchema = z.union([z.string().max(30000), z.number().finite(), z.boolean(), z.null()]);
export const celulaSchema = z.object({
  endereco: z.string().regex(/^[A-Z]{1,3}[1-9]\d*$/), linha: z.number().int().positive(), coluna: z.number().int().positive(),
  valor: valorSchema, formula: z.string().max(30000).nullable(), formato: z.string().max(1000), erro: z.string().nullable(),
});
export const workbookSchema = z.object({
  abas: z.array(z.object({ nome: z.string().max(200), linhas: z.number().int().nonnegative(), colunas: z.number().int().nonnegative(),
    estado: z.string(), mescladas: z.array(z.string()), celulas: z.array(celulaSchema).max(LIMITE_CELULAS) })).max(40),
  vinculosExternos: z.number().int().nonnegative(),
});
export type CelulaFonte = z.infer<typeof celulaSchema>;
export type WorkbookFonte = z.infer<typeof workbookSchema>;
export type AbaFonte = WorkbookFonte['abas'][number];
export const mapeamentoSchema = z.object({
  aba: z.string().min(1).max(200), linhaCabecalho: z.number().int().min(1).max(20000),
  colunaRotulo: z.number().int().min(1).max(120), colunaValores: z.number().int().min(1).max(120),
});
export type Mapeamento = z.infer<typeof mapeamentoSchema>;
export const importacaoSchema = z.object({
  modulo: moduloSchema, contratoId: z.uuid(), ano: z.number().int().min(2000).max(2100),
  nome: z.string().min(1).max(255).regex(/\.xlsx$/i), base64: z.string().min(1).max(Math.ceil(LIMITE_ARQUIVO * 4 / 3) + 4),
  mapeamento: mapeamentoSchema, observacoes: z.string().max(5000).default(''),
});
export type PedidoImportacao = z.infer<typeof importacaoSchema>;
export type AlertaFonte = { id: string; nivel: 'erro' | 'atencao'; aba: string; celula: string; motivo: string };
export type ImportacaoResumo = { id: string; modulo: ModuloControladoria; contract_id: string; ano: number; nome_arquivo: string; importado_em: string; importado_por: string | null; observacoes: string };
export type ImportacaoCompleta = ImportacaoResumo & { workbook: WorkbookFonte; mapeamento: Mapeamento };
export function celula(aba: AbaFonte | undefined, linha: number, coluna: number) { return aba?.celulas.find(c => c.linha === linha && c.coluna === coluna); }
export function numero(c: CelulaFonte | undefined): number | null { return c && !c.erro && typeof c.valor === 'number' && Number.isFinite(c.valor) ? c.valor : null; }
export function texto(c: CelulaFonte | undefined) { return c?.valor == null ? '' : String(c.valor); }
export function somaValores(valores: (number | null)[]): number | null {
  const presentes = valores.filter((v): v is number => v !== null);
  return presentes.length ? presentes.reduce((a,b) => a+b,0) : null;
}
export function colunaExcel(n: number): string { let s=''; for(let v=n; v>0; v=Math.floor((v-1)/26)) s=String.fromCharCode(65+(v-1)%26)+s; return s; }
