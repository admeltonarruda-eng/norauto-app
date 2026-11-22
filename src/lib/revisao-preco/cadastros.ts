// Regras dos cadastros da Revisão de Preço por Litro (browser-safe).
// O servidor reaplica exatamente estes esquemas antes de gravar; o banco tem as travas finais.
import { z } from "zod";

export const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"] as const;
export const PERFIS_APROVADOR = ["analista","fiscal","gestor","gerente_geral","admin"] as const;
export const STATUS_VEICULO = ["ativo","manutencao","inativo"] as const;
export const STATUS_MOTORISTA = ["ativo","afastado","inativo"] as const;
export const STATUS_POSTO = ["ativo","suspenso","inativo"] as const;

export const soDigitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

export function cnpjValido(v: unknown): boolean {
  const d = soDigitos(v);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (n: number) => {
    const pesos = n === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2];
    const s = pesos.reduce((acc, p, i) => acc + Number(d[i]) * p, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

const uuid = z.string().uuid();
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const opcional = z.string().trim().max(150).optional().transform((v) => (v ? v : null));

export const veiculoSchema = z.object({
  veiculo_id: uuid,
  capacidade_tanque_l: z.coerce.number({ error: "Informe a capacidade do tanque" }).positive("Capacidade do tanque obrigatória").max(2000, "Capacidade acima de 2.000 L"),
  consumo_homologado_km_l: z.coerce.number({ error: "Informe o consumo homologado" }).positive("Consumo homologado obrigatório").max(50, "Consumo acima de 50 km/l"),
  combustivel_padrao: opcional,
  categoria: opcional,
  status: z.enum(STATUS_VEICULO),
});

export const motoristaSchema = z.object({
  id: uuid.optional(),
  filial_id: uuid,
  nome: z.string().trim().min(3, "Nome com ao menos 3 letras").max(150),
  cnh: z.string().transform(soDigitos).refine((v) => /^\d{11}$/.test(v) && !/^(\d)\1{10}$/.test(v), "CNH deve ter 11 dígitos"),
  status: z.enum(STATUS_MOTORISTA),
});

export const postoSchema = z.object({
  posto_id: uuid,
  cnpj: z.string().transform(soDigitos).refine(cnpjValido, "CNPJ inválido: confira os dígitos"),
  razao_social: opcional, nome_fantasia: opcional, bandeira: opcional, cidade: opcional,
  uf: z.enum(UFS, { error: "Informe a UF" }),
  lat: z.coerce.number().min(-90, "Latitude entre -90 e 90").max(90, "Latitude entre -90 e 90").nullable().optional(),
  lng: z.coerce.number().min(-180, "Longitude entre -180 e 180").max(180, "Longitude entre -180 e 180").nullable().optional(),
  status: z.enum(STATUS_POSTO),
});

export const contratoSchema = z.object({
  id: uuid.optional(),
  posto_id: uuid,
  produto: z.string().trim().min(2, "Informe o produto").max(60),
  preco_litro: z.coerce.number().positive("Preço por litro obrigatório").max(50, "Preço acima de R$ 50/L"),
  vigencia_inicio: dataIso,
  vigencia_fim: dataIso.nullable().optional(),
  forma_pagamento: opcional,
  ativo: z.boolean(),
}).refine((c) => !c.vigencia_fim || c.vigencia_fim >= c.vigencia_inicio, { message: "Fim da vigência antes do início", path: ["vigencia_fim"] });

export const limiteSchema = z.object({
  id: uuid.optional(),
  filial_id: uuid.nullable(),
  valor_min: z.coerce.number().min(0, "Valor mínimo não pode ser negativo"),
  valor_max: z.coerce.number().nullable().optional(),
  perfil_aprovador: z.enum(PERFIS_APROVADOR),
}).refine((l) => l.valor_max == null || l.valor_max > l.valor_min, { message: "Valor máximo deve ser maior que o mínimo", path: ["valor_max"] });

export const regraSchema = z.object({
  filial_id: uuid.nullable(),
  chave: z.string().trim().regex(/^[a-z0-9_.]{2,80}$/, "Chave: letras minúsculas, números, ponto ou _"),
  valor: z.string().transform((v, ctx) => { try { return JSON.parse(v) as unknown; } catch { ctx.addIssue({ code: "custom", message: "Valor deve ser JSON válido (ex.: 15, true, \"texto\")" }); return z.NEVER; } }),
  vigencia_inicio: dataIso,
});

export interface Vigencia { id?: string; posto_id: string; produto: string; vigencia_inicio: string; vigencia_fim?: string | null; ativo: boolean }

/** Dois contratos ativos do mesmo posto e produto não podem ter vigências que se cruzem (fim em aberto = sem fim). */
export function contratosSobrepostos(novo: Vigencia, existentes: readonly Vigencia[]): Vigencia[] {
  if (!novo.ativo) return [];
  const fim = (v?: string | null) => v ?? "9999-12-31";
  const prod = novo.produto.trim().toUpperCase();
  return existentes.filter((e) => e.ativo && e.id !== novo.id && e.posto_id === novo.posto_id && e.produto.trim().toUpperCase() === prod
    && e.vigencia_inicio <= fim(novo.vigencia_fim) && novo.vigencia_inicio <= fim(e.vigencia_fim));
}

export interface Faixa { id?: string; filial_id: string | null; perfil_aprovador: string; valor_min: number; valor_max?: number | null }
/** Faixas do mesmo perfil e filial não podem se cruzar ([mín, máx)). */
export function faixasSobrepostas(nova: Faixa, existentes: readonly Faixa[]): Faixa[] {
  const max = (v?: number | null) => v ?? Number.POSITIVE_INFINITY;
  return existentes.filter((e) => e.id !== nova.id && e.perfil_aprovador === nova.perfil_aprovador && e.filial_id === nova.filial_id
    && e.valor_min < max(nova.valor_max) && nova.valor_min < max(e.valor_max));
}

export const primeiroErro = (e: z.ZodError) => e.issues[0]?.message ?? "Dados inválidos";
