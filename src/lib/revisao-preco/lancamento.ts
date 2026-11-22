// Lançamento pela tela da Revisão de Preço (browser-safe): esquema e cálculo do total. O servidor reaplica tudo.
import { z } from "zod";

export const TOLERANCIA_TOTAL = 0.02;
export const totalCalculado = (litros: number, preco: number, desconto = 0) => Math.round((litros * preco - desconto) * 100) / 100;
/** Valor digitado diverge do calculado (litros × preço − desconto) além de R$ 0,02. */
export const totalDiverge = (digitado: number, litros: number, preco: number, desconto = 0) => Math.abs(digitado - totalCalculado(litros, preco, desconto)) > TOLERANCIA_TOTAL + 1e-9;

const opt = (s: z.ZodString) => s.trim().optional().nullable().transform((v) => (v ? v : null));
export const lancamentoSchema = z.object({
  filial_id: z.string().uuid({ message: "Escolha a filial" }),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida"),
  veiculo_id: z.string().uuid({ message: "Escolha o veículo" }),
  motorista: opt(z.string().max(120)),
  posto_id: z.string().uuid({ message: "Escolha o posto" }),
  produto: z.string().trim().min(2, "Informe o produto").max(40),
  litros: z.number().positive("Litros devem ser maiores que zero").max(5000),
  preco_litro: z.number().positive("Informe o preço").max(100).refine((v) => Math.round(v * 1000) / 1000 === v, "Preço com até 3 casas"),
  valor_total: z.number().min(0).max(500000),
  desconto: z.number().min(0).max(100000).default(0),
  tipo: z.enum(["completo", "parcial"]),
  forma_pagamento: opt(z.string().max(40)),
  km: z.number().int().min(0).max(9_999_999).nullable(),
  horimetro: z.number().min(0).max(999_999).nullable(),
  nota_serie: opt(z.string().max(10)),
  nf_numero: opt(z.string().max(20)),
  chave_acesso: opt(z.string().regex(/^\d{44}$/, "Chave de acesso com 44 dígitos")),
  cupom_path: opt(z.string().max(300)),
  cupom_sha256: opt(z.string().regex(/^[0-9a-f]{64}$/)),
  observacao: opt(z.string().max(1000)),
});
export type Lancamento = z.infer<typeof lancamentoSchema>;
