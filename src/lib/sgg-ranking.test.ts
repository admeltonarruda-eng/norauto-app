import { describe, expect, it } from "vitest";
import { itensDeModelo, novoItemRanking, novoRanking, resumoExecucoes, validarRanking } from "./sgg-ranking";

describe("ranking recebido do cliente", () => {
 it("não calcula nota ou posição ausentes",()=>{const d=novoRanking();d.titulo="Avaliação";expect(d.nota).toBe("");expect(d.posicao).toBe("");expect(validarRanking(d)).toEqual([]);});
 it("aceita nota textual com escala sem transformar em fórmula",()=>{const d={...novoRanking(),titulo:"Cliente",nota:"A / 92,5",escala:"Classificação do cliente"};expect(validarRanking(d)).toEqual([]);expect(d.nota).toBe("A / 92,5");});
 it("nota informada exige identificar a escala",()=>{expect(validarRanking({...novoRanking(),titulo:"X",nota:"90"})).toContain("Informe a escala/unidade da nota recebida.");});
 it("valida posição e número de participantes",()=>{expect(validarRanking({...novoRanking(),titulo:"X",posicao:"5",participantes:"4"})).toContain("A posição não pode superar o total de participantes.");for(const posicao of ["0","-1","1.5","NaN","1000000000"])expect(validarRanking({...novoRanking(),titulo:"X",posicao})).not.toEqual([]);});
 it("finalização exige fonte data e período, não inventa resultados",()=>{const d={...novoRanking(),titulo:"X"};expect(validarRanking(d,true)).not.toEqual([]);expect(validarRanking({...d,data:"2026-12-03",periodo:"Novembro",fonte:"Relatório recebido"},true)).toEqual([]);});
 it("modelo copia configuração sem notas resultados ou observações do cliente",()=>{const original={...novoItemRanking(),descricao:"Segurança",referencia:"NR",resultado:"Não atendido",nota:"5",observacao:"Privado"};const [copia]=itensDeModelo([original]);expect(copia.id).not.toBe(original.id);expect(copia.descricao).toBe(original.descricao);expect(copia.resultado).toBe("");expect(copia.nota).toBe("");expect(copia.observacao).toBe("");expect(original.observacao).toBe("Privado");});
 it("recusa itens vazios e identificadores repetidos",()=>{const item=novoItemRanking();expect(validarRanking({...novoRanking(),titulo:"X",itens:[item]})).not.toEqual([]);item.descricao="Item";expect(validarRanking({...novoRanking(),titulo:"X",itens:[item,item]})).toContain("Itens com identificadores repetidos.");});
 it("resumo declara apenas execuções visíveis e conclusão independente",()=>{expect(resumoExecucoes(["concluida","aberta"])).toEqual({totalVisivel:2,concluidasVisiveis:1,rotulo:"Execuções no escopo visível"});});
});
