/** Relatório de inconsistências do sistema (browser-safe e testado).
 *  Os padrões são aprendidos do próprio histórico (mediana por veículo e por posto) — quanto mais lançamentos, mais preciso.
 *  Cada achado "desmonta" o desvio: o que foi lançado, qual é o padrão, de onde veio o padrão e o que fazer. Nada aqui altera dados. */
import { ehCombustivel } from "./fatura-posto";
import { REGRA_LABEL, revisarPrecos, type LancRevisao } from "./abastecimento-precos";
import { normPlaca, placaValida } from "./placa";

export type Severidade = "alta" | "media" | "baixa";
export type Modulo = "Abastecimento" | "Frota" | "Pneus" | "Manutenção";
export type Inconsistencia = {
  chave: string; modulo: Modulo; tipo: string; severidade: Severidade; placa: string | null; data: string | null;
  detalhe: string; padrao: string; sugestao: string; link: { to: string; aba?: string }; registros: number;
};

export type AbastInc = LancRevisao & { veiculo_id: string | null; motorista?: string | null; colaborador_id?: string | null };
export type VeiculoInc = {
  id: string; placa: string; ativo: boolean; filial_id: string | null; km_atual: number | null; modelo?: string | null; contract_id?: string | null;
  locacao_contrato?: string | null; chassi?: string | null; renavam?: string | null;
};
export type PneuInc = { id: string; numero_fogo: string; status: string; veiculo_id: string | null; sulco_atual: number | null; custo_total?: number | null; nf_numero?: string | null };
export type OsInc = { id: string; numero: number | null; status: string; aberta_em: string | null; veiculo_id: string | null; tipo?: string | null };

/** Parâmetros dos padrões (ajustáveis, explicados no relatório). */
export const PADRAO = {
  minHistorico: 5, // abastecimentos com km para o veículo ter padrão próprio
  consumoBaixo: 0.65, consumoAlto: 1.5, // km/l (janela de 3 abastecimentos) abaixo de 65% ou acima de 150% do padrão do veículo
  litrosAlto: 1.5, // litros acima de 1,5× o maior abastecimento habitual (p90) do veículo
  kmPorDiaMax: 1500, // salto de hodômetro impossível
  precoPosto: 0.2, // preço 20% fora da mediana do posto para o mesmo produto
  sulcoLegal: 1.6, // mm (CONTRAN)
  osDias: 30,
  semAbastecerDias: 45,
};

const sev: Record<Severidade, number> = { alta: 0, media: 1, baixa: 2 };
const nf = (n: number, d = 0) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const fd = (d: string) => d.split("-").reverse().join("/");
const mediana = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const quantil = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; };
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
const postoKey = (p: string | null | undefined) => semAcento(p ?? "").replace(/[^A-Z0-9]/g, "").replace(/S$/, "");

/** Combustível que entra em km/l: produto de combustível, ou produto vazio com preço de combustível. */
function ehComb(a: AbastInc) {
  if (a.combustivel) return ehCombustivel(a.combustivel);
  const p = Number(a.valor_total) / Number(a.litros);
  return p >= 4.5 && p <= 10.5;
}

export function analisarInconsistencias(d: {
  abast: AbastInc[]; veiculos: VeiculoInc[]; pneus?: PneuInc[]; os?: OsInc[];
  /** ids de abastecimento já corrigidos/conferidos na revisão de preços */
  precosConferidos?: Set<string>;
  /** chaves já tratadas (conferido/ignorar) */
  tratadas?: Set<string>;
  hoje: string;
}): Inconsistencia[] {
  const out: Inconsistencia[] = [];
  const add = (i: Omit<Inconsistencia, "registros"> & { registros?: number }) => { if (!d.tratadas?.has(i.chave)) out.push({ registros: 1, ...i }); };
  const veic = new Map(d.veiculos.map((v) => [v.id, v]));

  // ---------- Abastecimento: preço por litro impossível (regras da revisão de preços).
  const porId = new Map(d.abast.map((a) => [a.id, a]));
  for (const x of revisarPrecos(d.abast, d.precosConferidos ?? new Set())) {
    const a = porId.get(x.id)!;
    add({
      chave: `preco:${x.id}`, modulo: "Abastecimento", tipo: `Preço por litro — ${REGRA_LABEL[x.regra]}`, severidade: x.regra === "nome_produto" ? "baixa" : x.confianca === "baixa" ? "alta" : "media",
      placa: a.placa, data: a.data, detalhe: `${nf(Number(a.litros), 2)} L por R$ ${nf(Number(a.valor_total), 2)} (${a.combustivel ?? "produto vazio"}, ${a.posto ?? "posto não informado"}) = R$ ${nf(x.precoAtual ?? 0, 3)}/L.`,
      padrao: x.motivo, sugestao: x.sugestao ? "Abrir a revisão de preços e aplicar ou ajustar a sugestão." : "Conferir litros e valor no cupom e corrigir na revisão de preços.",
      link: { to: "/abastecimento", aba: "revisao-precos" },
    });
  }

  // ---------- Abastecimento: padrões por veículo (só combustível, com km).
  const porVeic = new Map<string, AbastInc[]>();
  for (const a of d.abast) if (a.veiculo_id && Number(a.litros) > 0 && ehComb(a)) (porVeic.get(a.veiculo_id) ?? porVeic.set(a.veiculo_id, []).get(a.veiculo_id)!).push(a);
  for (const [vid, lista] of porVeic) {
    const v = veic.get(vid);
    const placa = v?.placa ?? lista[0].placa;
    const comKm = lista.filter((a) => a.km != null && a.km > 0).sort((a, b) => a.data.localeCompare(b.data) || (a.km! - b.km!));
    // Leituras de km em ordem: saltos impossíveis viram outlier (não servem de base); leituras menores que a base são "voltou".
    type Int = { a: AbastInc; ant: AbastInc; km: number; dias: number };
    const ints: Int[] = [];
    let base: AbastInc | null = null;
    for (let idx = 0; idx < comKm.length; idx++) {
      const a = comKm[idx];
      if (!base) { base = a; continue; }
      const km = a.km! - base.km!;
      const dias = Math.max(1, diasEntre(base.data, a.data));
      if (km > PADRAO.kmPorDiaMax * dias) {
        add({
          chave: `kmsalto:${a.id}`, modulo: "Abastecimento", tipo: "Salto de hodômetro", severidade: "alta", placa, data: a.data,
          detalhe: `${nf(km)} km em ${dias} dia(s) (de ${nf(base.km!)} em ${fd(base.data)} para ${nf(a.km!)} em ${fd(a.data)}).`,
          padrao: `Mais de ${nf(PADRAO.kmPorDiaMax)} km por dia não é possível na operação.`, sugestao: "Conferir o km digitado (dígito a mais ou trocado) e corrigir o lançamento.", link: { to: "/abastecimento", aba: "lancamentos" },
        });
        continue; // leitura errada não vira base
      }
      if (km < 0) {
        // As leituras seguintes confirmam o km menor: a leitura errada era a base (alta demais).
        const prox = comKm[idx + 1];
        if (-km > 500 && prox && prox.km! >= a.km! && prox.km! < base.km!) {
          add({
            chave: `kmsalto:${base.id}`, modulo: "Abastecimento", tipo: "Km fora da sequência", severidade: "alta", placa, data: base.data,
            detalhe: `Km ${nf(base.km!)} em ${fd(base.data)}, mas os abastecimentos seguintes seguem em ${nf(a.km!)} (${fd(a.data)}) e ${nf(prox.km!)} (${fd(prox.data)}).`,
            padrao: "A sequência do hodômetro do veículo mostra que esta leitura está fora.", sugestao: "Conferir o km deste lançamento (dígito trocado ou placa de outro veículo).", link: { to: "/abastecimento", aba: "lancamentos" },
          });
          base = a;
          continue;
        }
        if (-km > 20) add({
          chave: `kmregressivo:${a.id}`, modulo: "Abastecimento", tipo: "Hodômetro voltou", severidade: -km > 500 ? "alta" : "media", placa, data: a.data,
          detalhe: `Km ${nf(a.km!)} em ${fd(a.data)} é menor que o km ${nf(base.km!)} lançado em ${fd(base.data)} (${nf(-km)} km a menos).`,
          padrao: "O hodômetro só pode subir.", sugestao: "Conferir o km na foto do hodômetro ou no cupom; provável dígito trocado, ordem de lançamento ou placa errada.", link: { to: "/abastecimento", aba: "lancamentos" },
        });
        continue;
      }
      if (km > 0) ints.push({ a, ant: base, km, dias });
      base = a;
    }
    // Consumo km/l: janela de 3 abastecimentos (abastecimento parcial não distorce), comparado com o padrão do próprio veículo.
    const JAN = 3;
    const janelas: { it: Int; km: number; litros: number; kml: number; de: string }[] = [];
    for (let k = JAN - 1; k < ints.length; k++) {
      const w = ints.slice(k - JAN + 1, k + 1);
      const km = w.reduce((s0, x) => s0 + x.km, 0), litros = w.reduce((s0, x) => s0 + Number(x.a.litros), 0);
      if (litros > 0) janelas.push({ it: ints[k], km, litros, kml: km / litros, de: w[0].ant.data });
    }
    if (ints.length >= PADRAO.minHistorico && janelas.length) {
      const totKm = ints.reduce((s0, x) => s0 + x.km, 0), totL = ints.reduce((s0, x) => s0 + Number(x.a.litros), 0);
      const med = totKm / totL;
      let anterior = false;
      for (const w of janelas) {
        const r = w.kml / med;
        const fora = r < PADRAO.consumoBaixo || r > PADRAO.consumoAlto;
        if (fora && !anterior) { // um achado por sequência fora do padrão
          const baixo = r < PADRAO.consumoBaixo;
          add({
            chave: `consumo:${w.it.a.id}`, modulo: "Abastecimento", tipo: baixo ? "Consumo muito acima do normal (km/l baixo)" : "Km/l alto demais", severidade: baixo ? "alta" : "media", placa, data: w.it.a.data,
            detalhe: `De ${fd(w.de)} a ${fd(w.it.a.data)}: ${nf(w.km)} km ÷ ${nf(w.litros, 1)} L (últimos ${JAN} abastecimentos) = ${nf(w.kml, 2)} km/l.`,
            padrao: `Padrão deste veículo: ${nf(med, 2)} km/l (${nf(totKm)} km ÷ ${nf(totL, 0)} L em ${ints.length} abastecimentos; normal entre ${nf(med * PADRAO.consumoBaixo, 2)} e ${nf(med * PADRAO.consumoAlto, 2)}).`,
            sugestao: baixo ? "Verificar litros lançados, abastecimento de outro veículo/galão, km faltando, vazamento ou desvio de combustível." : "Provável abastecimento não lançado no período ou km digitado errado.",
            link: { to: "/abastecimento", aba: "alertas" },
          });
        }
        anterior = fora;
      }
    }
    // Litros acima do maior abastecimento habitual.
    const litrosHist = lista.map((a) => Number(a.litros));
    if (litrosHist.length >= PADRAO.minHistorico) {
      const p90 = quantil(litrosHist, 0.9);
      for (const a of lista) if (Number(a.litros) > p90 * PADRAO.litrosAlto && Number(a.litros) - p90 > 20) {
        add({
          chave: `litros:${a.id}`, modulo: "Abastecimento", tipo: "Litros acima da capacidade habitual", severidade: "media", placa, data: a.data,
          detalhe: `${nf(Number(a.litros), 2)} L em um abastecimento (${a.posto ?? "posto não informado"}).`,
          padrao: `Os maiores abastecimentos deste veículo ficam em até ${nf(p90, 0)} L (90% de ${litrosHist.length} lançamentos).`,
          sugestao: "Conferir no cupom: pode ser soma de dois veículos, galão ou litros digitados errado.", link: { to: "/abastecimento", aba: "lancamentos" },
        });
      }
    }
    // Sem km (um achado por veículo).
    const semKm = lista.filter((a) => a.km == null);
    if (semKm.length) {
      const ult = semKm.map((a) => a.data).sort().at(-1)!;
      add({
        chave: `semkm:${vid}:${ult}`, modulo: "Abastecimento", tipo: "Abastecimento sem km", severidade: semKm.length >= 5 ? "media" : "baixa", placa, data: ult, registros: semKm.length,
        detalhe: `${semKm.length} abastecimento(s) sem hodômetro (último em ${fd(ult)}).`, padrao: "Todo abastecimento precisa do km para calcular consumo e manutenção por km.",
        sugestao: "Cobrar o km do motorista/posto; pelo QR do veículo a foto do hodômetro é obrigatória.", link: { to: "/abastecimento", aba: "lancamentos" },
      });
    }
  }

  // Preço fora do padrão do posto (dentro da faixa possível, mas longe do que o posto costuma cobrar).
  const precoPosto = new Map<string, number[]>();
  const chaveProd = (a: AbastInc) => `${semAcento(a.combustivel ?? "")}|${postoKey(a.posto)}`;
  const combPrecificaveis = d.abast.filter((a) => a.combustivel && ehCombustivel(a.combustivel) && a.posto && Number(a.litros) > 0 && Number(a.valor_total) > 0);
  for (const a of combPrecificaveis) (precoPosto.get(chaveProd(a)) ?? precoPosto.set(chaveProd(a), []).get(chaveProd(a))!).push(Number(a.valor_total) / Number(a.litros));
  const pendPreco = new Set(out.filter((i) => i.chave.startsWith("preco:")).map((i) => i.chave.slice(6)));
  for (const a of combPrecificaveis) {
    if (pendPreco.has(a.id) || d.precosConferidos?.has(a.id)) continue;
    const xs = precoPosto.get(chaveProd(a))!;
    if (xs.length < PADRAO.minHistorico) continue;
    const med = mediana(xs), p = Number(a.valor_total) / Number(a.litros);
    if (Math.abs(p - med) / med > PADRAO.precoPosto) {
      add({
        chave: `precoposto:${a.id}`, modulo: "Abastecimento", tipo: p > med ? "Preço acima do praticado no posto" : "Preço abaixo do praticado no posto", severidade: "baixa", placa: a.placa, data: a.data,
        detalhe: `${a.combustivel} a R$ ${nf(p, 3)}/L em ${a.posto}.`, padrao: `Este posto cobra em média R$ ${nf(med, 3)}/L de ${a.combustivel} (mediana de ${xs.length} lançamentos).`,
        sugestao: "Conferir o cupom; se o preço for real, cobrar o posto ou registrar o reajuste.", link: { to: "/abastecimento", aba: "lancamentos" },
      });
    }
  }

  // Placa fora da frota (agrupado por placa).
  const semVeic = new Map<string, AbastInc[]>();
  for (const a of d.abast) if (!a.veiculo_id) { const p = normPlaca(a.placa) || "(sem placa)"; (semVeic.get(p) ?? semVeic.set(p, []).get(p)!).push(a); }
  for (const [p, xs] of semVeic) {
    const ult = xs.map((a) => a.data).sort().at(-1)!;
    add({
      chave: `semveiculo:${p}`, modulo: "Abastecimento", tipo: "Placa fora da frota", severidade: "media", placa: p, data: ult, registros: xs.length,
      detalhe: `${xs.length} lançamento(s) com a placa ${p}${placaValida(p) ? "" : " (não é uma placa válida)"} — R$ ${nf(xs.reduce((s, a) => s + Number(a.valor_total), 0), 2)}.`,
      padrao: "Todo abastecimento precisa estar ligado a um veículo cadastrado.", sugestao: "Corrigir a placa (fica aprendido para as próximas sincronizações) ou cadastrar o veículo.",
      link: { to: "/abastecimento", aba: "lancamentos" },
    });
  }
  // Motorista sem cadastro de colaborador (agrupado por nome).
  const semColab = new Map<string, number>();
  for (const a of d.abast) if (a.motorista && "colaborador_id" in a && !a.colaborador_id) { const n = semAcento(a.motorista); semColab.set(n, (semColab.get(n) ?? 0) + 1); }
  for (const [nome, qtd] of semColab) add({
    chave: `motorista:${nome}`, modulo: "Abastecimento", tipo: "Motorista sem cadastro", severidade: "baixa", placa: null, data: null, registros: qtd,
    detalhe: `"${nome}" aparece em ${qtd} abastecimento(s) sem ligação com um colaborador.`, padrao: "Cada abastecimento deve apontar o colaborador responsável.",
    sugestao: "Vincular o nome ao colaborador (o vínculo fica aprendido) ou cadastrar o colaborador.", link: { to: "/sgg", aba: "colaboradores" },
  });

  // ---------- Frota.
  const ultAbast = new Map<string, { data: string; km: number | null }>();
  const maxKmAbast = new Map<string, AbastInc>();
  for (const a of d.abast) if (a.veiculo_id) {
    const u = ultAbast.get(a.veiculo_id);
    if (!u || a.data > u.data) ultAbast.set(a.veiculo_id, { data: a.data, km: a.km });
    if (a.km != null && (!maxKmAbast.get(a.veiculo_id) || a.km > maxKmAbast.get(a.veiculo_id)!.km!)) maxKmAbast.set(a.veiculo_id, a);
  }
  const saltos = new Set(out.filter((i) => i.chave.startsWith("kmsalto:")).map((i) => i.chave.slice(8)));
  for (const v of d.veiculos) {
    if (!v.ativo) continue;
    if (!v.filial_id) add({ chave: `semfilial:${v.id}`, modulo: "Frota", tipo: "Veículo sem filial", severidade: "media", placa: v.placa, data: null,
      detalhe: `${v.placa} (${v.modelo ?? "modelo não informado"}) está ativo sem filial.`, padrao: "Todo veículo ativo pertence a uma filial (define quem vê e o código dos pneus).",
      sugestao: "Informar a filial no cadastro do veículo.", link: { to: "/gestao-frota" } });
    if (v.locacao_contrato && !v.contract_id) add({ chave: `semcontrato:${v.id}`, modulo: "Frota", tipo: "Locado sem vínculo de contrato", severidade: "media", placa: v.placa, data: null,
      detalhe: `${v.placa} consta como locado no contrato "${v.locacao_contrato}", mas não está ligado a um contrato do sistema.`, padrao: "Veículo locado precisa estar no contrato para entrar no faturamento e nos indicadores.",
      sugestao: "Ligar o veículo ao contrato na Gestão da frota.", link: { to: "/gestao-frota" } });
    if (!v.chassi || !v.renavam) add({ chave: `documento:${v.id}`, modulo: "Frota", tipo: "Cadastro incompleto", severidade: "baixa", placa: v.placa, data: null,
      detalhe: `Falta ${[!v.chassi && "chassi", !v.renavam && "Renavam"].filter(Boolean).join(" e ")}.`, padrao: "Chassi e Renavam são obrigatórios para documentos e seguro.",
      sugestao: "Completar a ficha do veículo (a reimportação do relatório de locação também preenche).", link: { to: "/gestao-frota" } });
    const mk = maxKmAbast.get(v.id);
    if (mk && v.km_atual != null && v.km_atual < mk.km! && !saltos.has(mk.id)) add({ chave: `kmcadastro:${v.id}:${mk.km}`, modulo: "Frota", tipo: "Km do cadastro abaixo do abastecimento", severidade: "media", placa: v.placa, data: mk.data,
      detalhe: `Cadastro com ${nf(v.km_atual)} km, mas houve abastecimento com ${nf(mk.km!)} km em ${fd(mk.data)}.`, padrao: "O km do veículo é o maior km confiável já lançado.",
      sugestao: "Conferir se o km do abastecimento está certo; se estiver, atualizar o km do veículo.", link: { to: "/gestao-frota" } });
    const u = ultAbast.get(v.id);
    if (u && diasEntre(u.data, d.hoje) > PADRAO.semAbastecerDias) add({ chave: `parado:${v.id}:${u.data}`, modulo: "Frota", tipo: "Ativo sem abastecer", severidade: "baixa", placa: v.placa, data: u.data,
      detalhe: `Último abastecimento em ${fd(u.data)} (${diasEntre(u.data, d.hoje)} dias).`, padrao: `Veículos ativos abastecem pelo menos a cada ${PADRAO.semAbastecerDias} dias.`,
      sugestao: "Confirmar se o veículo está parado, em manutenção, vendido ou se os lançamentos estão faltando.", link: { to: "/gestao-frota" } });
  }

  // ---------- Pneus.
  for (const p of d.pneus ?? []) {
    if (p.status !== "montado") continue;
    const v = p.veiculo_id ? veic.get(p.veiculo_id) : null;
    if (p.sulco_atual != null && Number(p.sulco_atual) < PADRAO.sulcoLegal) add({ chave: `sulco:${p.id}`, modulo: "Pneus", tipo: "Pneu abaixo do limite legal", severidade: "alta", placa: v?.placa ?? null, data: null,
      detalhe: `Pneu ${p.numero_fogo} montado com ${nf(Number(p.sulco_atual), 1)} mm.`, padrao: `Limite legal de sulco: ${nf(PADRAO.sulcoLegal, 1)} mm.`, sugestao: "Retirar o pneu e mandar para recapagem ou sucata.", link: { to: "/pneus" } });
    if (!v || !v.ativo) add({ chave: `pneuveic:${p.id}`, modulo: "Pneus", tipo: "Pneu montado sem veículo ativo", severidade: "media", placa: v?.placa ?? null, data: null,
      detalhe: `Pneu ${p.numero_fogo} está como montado${v ? ` no veículo inativo ${v.placa}` : " sem veículo"}.`, padrao: "Pneu montado precisa estar num veículo ativo.", sugestao: "Desmontar para o estoque ou corrigir o veículo.", link: { to: "/pneus" } });
  }
  for (const p of d.pneus ?? []) if (Number(p.custo_total ?? 0) > 0 && !p.nf_numero) add({ chave: `pneunf:${p.id}`, modulo: "Pneus", tipo: "Custo sem nota fiscal", severidade: "baixa", placa: null, data: null,
    detalhe: `Pneu ${p.numero_fogo} com custo R$ ${nf(Number(p.custo_total), 2)} sem NF.`, padrao: "Todo custo de pneu precisa de NF e OC.", sugestao: "Informar NF e OC no cadastro do pneu.", link: { to: "/pneus" } });

  // ---------- Manutenção.
  for (const o of d.os ?? []) {
    if (["concluida", "cancelada"].includes(o.status) || !o.aberta_em) continue;
    const dias = diasEntre(o.aberta_em.slice(0, 10), d.hoje);
    if (dias > PADRAO.osDias) add({ chave: `os:${o.id}`, modulo: "Manutenção", tipo: "Ordem de serviço parada", severidade: "media", placa: o.veiculo_id ? veic.get(o.veiculo_id)?.placa ?? null : null, data: o.aberta_em.slice(0, 10),
      detalhe: `OS ${o.numero ?? ""} (${o.tipo ?? "manutenção"}) aberta há ${dias} dias.`, padrao: `OS deve ser concluída em até ${PADRAO.osDias} dias.`, sugestao: "Concluir ou cancelar a OS com o motivo.", link: { to: "/manutencao" } });
  }

  return out.sort((a, b) => sev[a.severidade] - sev[b.severidade] || (b.data ?? "").localeCompare(a.data ?? ""));
}

/** Confiabilidade por módulo: % de registros sem inconsistência aberta. */
export function confiabilidade(incs: Inconsistencia[], totais: Partial<Record<Modulo, number>>) {
  return (Object.keys(totais) as Modulo[]).map((m) => {
    const total = totais[m] ?? 0;
    const comProblema = incs.filter((i) => i.modulo === m).reduce((s, i) => s + i.registros, 0);
    return { modulo: m, total, comProblema, pct: total ? Math.max(0, Math.round((1 - comProblema / total) * 1000) / 10) : 100 };
  });
}
