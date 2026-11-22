// Estrutura de integrações da Revisão de Preço (browser-safe: só tipos e adaptadores vazios).
// Cada fornecedor real implementa a interface; nenhuma integração grava direto — os dados entram pelo mesmo lançamento/avaliação.

export class IntegracaoNaoImplementada extends Error {
  constructor(adaptador: string) { super(`Integração "${adaptador}" ainda não implementada.`); this.name = "IntegracaoNaoImplementada"; }
}
export interface InfoAdaptador { id: string; nome: string; fornecedor: string | null; ativo: boolean }

// ---------- Cupom fiscal (NFC-e) por QR Code ou chave de acesso ----------
export interface ItemCupom { descricao: string; codigo_anp: string | null; quantidade: number; unidade: string; valor_unitario: number; valor_total: number }
export interface CupomFiscal {
  chave_acesso: string; serie: string; numero: string; emitido_em: string; cnpj_emitente: string; nome_emitente: string; uf: string;
  itens: ItemCupom[]; desconto: number; valor_total: number; forma_pagamento: string | null; url_consulta: string | null; situacao: "autorizada" | "cancelada" | "denegada" | "desconhecida";
}
export interface CupomFiscalAdapter {
  info: InfoAdaptador;
  /** Lê a URL contida no QR Code da NFC-e. */
  lerPorQrCode(url: string): Promise<CupomFiscal>;
  /** Consulta pela chave de 44 dígitos. */
  lerPorChave(chave: string): Promise<CupomFiscal>;
}
export const cupomFiscalVazio: CupomFiscalAdapter = {
  info: { id: "cupom-vazio", nome: "Leitor de cupom fiscal", fornecedor: null, ativo: false },
  async lerPorQrCode() { throw new IntegracaoNaoImplementada("cupom fiscal"); },
  async lerPorChave() { throw new IntegracaoNaoImplementada("cupom fiscal"); },
};

// ---------- Telemetria (odômetro e horímetro) ----------
export interface LeituraTelemetria { placa: string; lido_em: string; odometro_km: number | null; horimetro_h: number | null; lat: number | null; lng: number | null; ignicao: boolean | null; origem: string }
export interface TelemetriaAdapter {
  info: InfoAdaptador;
  /** Última leitura de cada placa. */
  ultimaLeitura(placas: string[]): Promise<LeituraTelemetria[]>;
  /** Leituras de uma placa no intervalo (ISO). */
  leituras(placa: string, de: string, ate: string): Promise<LeituraTelemetria[]>;
}
export const telemetriaVazia: TelemetriaAdapter = {
  info: { id: "telemetria-vazia", nome: "Telemetria de odômetro/horímetro", fornecedor: null, ativo: false },
  async ultimaLeitura() { throw new IntegracaoNaoImplementada("telemetria"); },
  async leituras() { throw new IntegracaoNaoImplementada("telemetria"); },
};

// ---------- Extrato de cartão frota (conciliação) ----------
export interface TransacaoCartao {
  id_externo: string; cartao_final: string; placa: string | null; motorista: string | null; data_hora: string; cnpj_posto: string | null; nome_posto: string;
  produto: string; litros: number; preco_litro: number; valor_total: number; odometro_km: number | null; nf_numero: string | null; chave_acesso: string | null;
}
export interface ResultadoConciliacao { transacao: TransacaoCartao; abastecimento_id: string | null; situacao: "conciliado" | "so_no_cartao" | "divergente"; diferencas: string[] }
export interface ExtratoCartaoAdapter {
  info: InfoAdaptador;
  /** Transações do período (datas ISO). */
  transacoes(de: string, ate: string): Promise<TransacaoCartao[]>;
  /** Lê um arquivo de extrato enviado pelo usuário (CSV/PDF/OFX do fornecedor). */
  lerArquivo(arquivo: { nome: string; conteudo: ArrayBuffer }): Promise<TransacaoCartao[]>;
}
export const extratoCartaoVazio: ExtratoCartaoAdapter = {
  info: { id: "cartao-vazio", nome: "Extrato de cartão frota", fornecedor: null, ativo: false },
  async transacoes() { throw new IntegracaoNaoImplementada("cartão frota"); },
  async lerArquivo() { throw new IntegracaoNaoImplementada("cartão frota"); },
};

export const ADAPTADORES = { cupomFiscal: cupomFiscalVazio, telemetria: telemetriaVazia, extratoCartao: extratoCartaoVazio };
