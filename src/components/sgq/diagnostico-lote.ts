export type EntradaDiagnostico = { salvo: boolean; erro: string; pronto: boolean; faltas: readonly string[] };
/** Mirrors the upload form's decisions; never releases or approves a file. */
export function diagnosticarLote(linhas: readonly EntradaDiagnostico[]) {
 const recebidos=linhas.filter(l=>l.salvo).length;
 const falhas=linhas.filter(l=>!l.salvo&&!!l.erro).length;
 const prontos=linhas.filter(l=>!l.salvo&&!l.erro&&l.pronto).length;
 const pendentes=linhas.length-recebidos-falhas-prontos;
 const motivos=new Map<string,number>();
 for(const l of linhas){if(l.salvo||l.erro||l.pronto)continue;for(const motivo of new Set(l.faltas))motivos.set(motivo,(motivos.get(motivo)??0)+1);}
 return {total:linhas.length,recebidos,falhas,prontos,pendentes,motivos:[...motivos].map(([motivo,quantidade])=>({motivo,quantidade}))};
}