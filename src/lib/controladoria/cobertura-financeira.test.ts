import { describe, expect, it } from "vitest";
import { calcularCobertura, detalharCoberturaMensal, lerBasesCobertura, type BaseCobertura } from "./cobertura-financeira";
import fixtures from "./fixtures.json";
import { workbookSchema } from "./modelo";
import { mapeamentoInicial } from "./leitura";
const bases = (empresa="NRT",mes="2026-10"): BaseCobertura[] => [
  {empresa,mes,medida:"ebit",valor:1200,fonte:"DRE!B1"},
  {empresa,mes,medida:"juros",valor:200,fonte:"DRE!B2"},
  {empresa,mes,medida:"alugueis",valor:100,fonte:"DRE!B3"},
];
describe("Cobertura de juros e encargos com bases compatíveis",()=>{
  it('detalha cada mês sem misturar empresas nem tirar média dos índices',()=>{
   const bs=[...bases(),...bases('NRT','2026-11').map(b=>({...b,valor:b.medida==='ebit'?600:b.medida==='juros'?100:50})),...bases('LOG')];
   const r=detalharCoberturaMensal(bs);
   expect(r).toHaveLength(3);expect(r.find(l=>l.empresa==='NRT'&&l.mes==='2026-11')?.coberturaJuros).toBe(6);
   expect(r.every(l=>l.pendencias.length===0)).toBe(true);
  });
  it('diagnóstico identifica mês incompleto e mantém o valor ausente nulo',()=>{
   const r=detalharCoberturaMensal(bases().filter(b=>b.medida!=='juros'))[0];
   expect(r?.coberturaJuros).toBeNull();expect(r?.pendencias).toContain('Despesas de juros: base ausente ou cenário incompatível');
  });
  it('diagnóstico distingue duplicidade, despesa inválida e denominador zero',()=>{
   const b=bases()[0];if(!b)throw new Error('Fixture ausente');
   expect(detalharCoberturaMensal([...bases(),b])[0]?.pendencias).toContain('EBIT: base duplicada/ambígua');
   expect(detalharCoberturaMensal(bases().map(b=>({...b,valor:b.medida==='juros'?-1:b.valor})))[0]?.pendencias).toContain('Despesas de juros: valor inválido');
   expect(detalharCoberturaMensal(bases().map(b=>({...b,valor:b.medida==='ebit'?1200:0})))[0]?.pendencias).toContain('Encargos fixos: denominador zero');
  });
  it("calcula EBIT/juros e (EBIT+aluguéis)/(juros+aluguéis)",()=>{
    const r=calcularCobertura(bases())[0];
    expect(r?.coberturaJuros).toBe(6); expect(r?.coberturaEncargos).toBeCloseTo(1300/300);
  });
  it("não mistura empresa nem substitui a despesa ausente por zero",()=>{
    const r=calcularCobertura([...bases().filter(b=>b.medida!=="juros"),...bases("LOG")]);
    expect(r.find(r=>r.empresa==="NRT")?.coberturaJuros).toBeNull();
    expect(r.find(r=>r.empresa==="NRT")?.coberturaEncargos).toBeNull();
    expect(r.find(r=>r.empresa==="LOG")?.coberturaJuros).toBe(6);
  });
  it("um mês sem base impede o indicador anual parcial",()=>{
    const p=[...bases(),...bases("NRT","2026-11").map(b=>({...b,valor:b.medida==="ebit"?null:b.valor}))];
    expect(calcularCobertura(p)[0]?.coberturaJuros).toBeNull();
  });
  it("base duplicada ou juros negativos não são certificados",()=>{
    const duplicada=bases().find(b=>b.medida==="ebit");if(!duplicada)throw new Error("fixture ausente");
    expect(calcularCobertura([...bases(),duplicada])[0]?.coberturaJuros).toBeNull();
    expect(calcularCobertura(bases().map(b=>({...b,valor:b.medida==="juros"?-200:b.valor})))[0]?.coberturaJuros).toBeNull();
  });
  it("denominador zero fica sem base; prejuízo operacional mantém sinal",()=>{
    expect(calcularCobertura(bases().map(b=>({...b,valor:b.medida==="ebit"?1200:0})))[0]?.coberturaEncargos).toBeNull();
    expect(calcularCobertura(bases().map(b=>({...b,valor:b.medida==="ebit"?-1200:b.valor})))[0]?.coberturaJuros).toBe(-6);
  });
  it("planilha original sem EBIT e juros separados não vira indicador de lucro",()=>{
    const workbook=workbookSchema.parse(fixtures.dre);
    const fonte={id:"test",modulo:"dre" as const,contract_id:"contrato",ano:2026,nome_arquivo:"DRE.xlsx",importado_em:"2026-11-21",importado_por:null,observacoes:"",workbook,mapeamento:mapeamentoInicial(workbook,"dre")};
    const antes=structuredClone(workbook);
    const r=calcularCobertura(lerBasesCobertura(fonte,{empresa:"Todas",mes:"2026-10",cenario:"Realizado"}))[0];
    expect(r?.ebit).toBeNull();expect(r?.juros).toBeNull();expect(r?.coberturaJuros).toBeNull();expect(r?.coberturaEncargos).toBeNull();expect(workbook).toEqual(antes);
  });
  it("lê EBIT, juros e aluguéis por coordenada e respeita competência e cenário",()=>{
    const cel=(linha:number,coluna:number,valor:string|number)=>({linha,coluna,endereco:`${String.fromCharCode(64+coluna)}${linha}`,valor,formula:null,formato:"",erro:null});
    const workbook=workbookSchema.parse({abas:[{nome:"Dados",linhas:7,colunas:4,estado:"visible",mescladas:[],celulas:[
      cel(1,1,"RESUMO MENSAL REALIZADO"),cel(2,1,"MÊS"),cel(2,2,"EBIT"),cel(2,3,"Despesas de juros"),cel(2,4,"Aluguéis"),
      cel(3,1,"2026-10-01"),cel(3,2,1200),cel(3,3,200),cel(3,4,100),
      cel(4,1,"2026-11-01"),cel(4,2,5000),cel(4,3,1000),cel(4,4,0),
      cel(5,1,"RESUMO MENSAL PREVISTO"),cel(6,1,"MÊS"),cel(6,2,"EBIT"),cel(6,3,"Despesas de juros"),cel(6,4,"Aluguéis"),
      cel(7,1,"2026-10-01"),cel(7,2,9000),cel(7,3,100),cel(7,4,100),
    ]}],vinculosExternos:0});
    const fonte={id:"test",modulo:"dre" as const,contract_id:"contrato",ano:2026,nome_arquivo:"DRE.xlsx",importado_em:"2026-11-21",importado_por:null,observacoes:"",workbook,mapeamento:{aba:"Dados",linhaCabecalho:2,colunaRotulo:1,colunaValores:2}};
    const bs=lerBasesCobertura(fonte,{empresa:"Todas",mes:"2026-10",cenario:"Realizado"});
    expect(calcularCobertura(bs)[0]?.coberturaJuros).toBe(6);
    expect(bs.find(b=>b.medida==="ebit")?.fonte).toBe("DRE.xlsx · Dados!B3");
    expect(calcularCobertura(lerBasesCobertura(fonte,{empresa:"Todas",mes:"2026-10",cenario:"Previsto"}))[0]?.coberturaJuros).toBe(90);
  });
  it("exige cenário mensal explícito e não mistura valores NRT/LOG",()=>{
    const cel=(linha:number,coluna:number,valor:string|number)=>({linha,coluna,endereco:`${String.fromCharCode(64+coluna)}${linha}`,valor,formula:null,formato:"",erro:null});
    const workbook=workbookSchema.parse({abas:[{nome:"Mensal",linhas:5,colunas:3,estado:"visible",mescladas:[],celulas:[
      cel(1,1,"REALIZADO"),cel(2,1,"Categoria"),cel(3,1,"EBIT"),cel(3,2,1200),cel(3,3,2400),cel(4,1,"Despesas de juros"),cel(4,2,200),cel(4,3,200),cel(5,1,"Aluguéis"),cel(5,2,100),cel(5,3,100),
    ]}],vinculosExternos:0});
    const fonte={id:"test",modulo:"mensal" as const,contract_id:"contrato",ano:2026,nome_arquivo:"Mensal.xlsx",importado_em:"2026-11-21",importado_por:null,observacoes:"",workbook,mapeamento:{aba:"Mensal",linhaCabecalho:2,colunaRotulo:1,colunaValores:2}};
    const filtro={empresa:"NRT",mes:"2026-01",cenario:"Realizado" as const};
    const r=calcularCobertura(lerBasesCobertura(fonte,filtro));
    expect(r).toHaveLength(1);expect(r[0]?.empresa).toBe("NRT");expect(r[0]?.coberturaJuros).toBe(6);
    const ambiguo=structuredClone(fonte);const header=ambiguo.workbook.abas[0]?.celulas.find(c=>c.linha===1);if(!header)throw new Error("Cabeçalho ausente");header.valor="CUSTOS MENSAIS";
    expect(calcularCobertura(lerBasesCobertura(ambiguo,filtro))[0]?.coberturaJuros).toBeNull();
    expect(calcularCobertura(lerBasesCobertura(fonte,{...filtro,mes:"2026-02"}))[0]?.coberturaJuros).toBeNull();
  });
});