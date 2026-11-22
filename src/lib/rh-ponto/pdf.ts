import { jsPDF } from 'jspdf';
import { prepararFaixaLogos,desenharFaixaLogos } from '@/lib/client-logo';
import type { TermoPonto } from './modelo';
export async function baixarTermo(t:TermoPonto){
 const doc=new jsPDF({unit:'pt',format:'a4'}),logos=await prepararFaixaLogos();let y=desenharFaixaLogos(doc,logos)+20;
 const linha=(texto:string)=>{const ls=doc.splitTextToSize(texto,490) as string[];for(const l of ls){if(y>750){doc.addPage();y=desenharFaixaLogos(doc,logos)+20;}doc.text(l,48,y);y+=16;}y+=8;};
 doc.setFontSize(14);linha('TERMO INDIVIDUAL DE AJUSTE DE PONTO');doc.setFontSize(10);
 linha(`Colaborador: ${t.nome} | Data: ${t.data.split('-').reverse().join('/')}`);
 linha(`Termo: ${t.id} | Registrado em: ${t.criado_em}`);
 linha(`Marcações originais: ${t.original.batidas.join(' / ')||'Ausentes'}`);
 linha(`Escala de referência: ${t.original.previsto.map(p=>`${p.inicio}–${p.fim}`).join(' / ')||'Sem horários'} | Situação: ${t.original.status??'Sem escala'}`);
 linha(`Pendências de conferência: ${t.original.achados.join('; ')||'Nenhuma indicada'}`);
 linha(`Ajuste proposto: ${t.proposta.map(p=>`${p.inicio}–${p.fim}`).join(' / ')}`);
 linha(`Justificativa: ${t.motivo}`);
 linha('Declaro que conferi as marcações originais, a escala de referência e o ajuste descrito neste termo. A assinatura registra minha ciência do ajuste proposto e não substitui a validação do RH/DP nem altera automaticamente folha ou marcações originais.');
 linha(`Integridade do conteúdo: ${t.hash}`);
 if(t.assinado_em){linha(`Assinado por ${t.assinante??t.nome} em ${t.assinado_em}`);if(t.assinatura){if(y+90>750){doc.addPage();y=desenharFaixaLogos(doc,logos)+20;}doc.addImage(t.assinatura,'PNG',48,y,220,75);}}
 else linha(t.cancelado_em?'TERMO CANCELADO':'AGUARDANDO ASSINATURA');
 doc.save(`termo-ponto-${t.data}-${t.id.slice(0,8)}.pdf`);
}
