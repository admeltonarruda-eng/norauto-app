import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const moduleUrl = s => 'data:text/javascript;base64,' + Buffer.from(s).toString('base64');
const load = name => import(moduleUrl(stripTypeScriptTypes(readFileSync(new URL(name, import.meta.url), 'utf8'))));
const r = await load('./fatura-posto.ts');
const friendly = await load('./erro-amigavel.ts');
const fakePdf = { OPS: { paintImageXObject: 1, paintInlineImageXObject: 2, paintImageXObjectRepeat: 3, paintImageMaskXObject: 4 }, GlobalWorkerOptions: {}, getDocument: () => ({promise: Promise.resolve(globalThis.__doc)}) };
globalThis.__pdf = fakePdf;
const source = stripTypeScriptTypes(readFileSync(new URL('./bm-file-reader.ts', import.meta.url), 'utf8'))
 .replaceAll('import("pdfjs-dist")', 'Promise.resolve(globalThis.__pdf)')
 .replace('import("pdfjs-dist/build/pdf.worker.min.mjs?url")', 'Promise.resolve({default:"worker"})');
const { readBmFile } = await import(moduleUrl(source));
const text = 'CABEÇALHO PESQUISÁVEL '.repeat(20);
function doc(pages) { return {numPages:pages.length,loadingTask:{destroy:async()=>{globalThis.__pdfDestroyed=(globalThis.__pdfDestroyed??0)+1;}},getPage:async n=>({
 getTextContent:async()=>({items:[{str:text,transform:[1,0,0,1,1,1]}]}),
 getOperatorList:async()=>({fnArray:pages[n-1]?[1]:[]}),
 getViewport:()=>({width:100,height:100}),render:()=>({promise:Promise.resolve()}),
})}; }
globalThis.document = {createElement:()=>({getContext:()=>({}),toDataURL:()=> 'data:image/jpeg;base64,abc'})};
const pdfFile = {name:'extrato.pdf',type:'application/pdf',size:10,arrayBuffer:async()=>new ArrayBuffer(0)};
test('PDF libera worker pela loadingTask no sucesso e nas recusas por limite',async()=>{
 globalThis.__pdfDestroyed=0;
 globalThis.__doc=doc([false]);
 await readBmFile(pdfFile,{completo:true});
 assert.equal(globalThis.__pdfDestroyed,1);
 globalThis.__doc=doc(Array(31).fill(false));
 await assert.rejects(readBmFile(pdfFile,{completo:true}),/mais de 30 páginas/);
 assert.equal(globalThis.__pdfDestroyed,2);
 globalThis.__doc=doc([true,true,true,true,true]);
 await assert.rejects(readBmFile(pdfFile,{completo:true}),/capacidade de leitura completa/);
 assert.equal(globalThis.__pdfDestroyed,3);
});
test('PDF misto com cabeçalho longo exige leitura visual, inclusive página posterior',async()=>{
 globalThis.__doc=doc([false,true]);
 const c=await readBmFile(pdfFile,{completo:true});
 assert.equal(c.exigeLeituraVisual,true); assert.equal(c.images.length,1); assert.ok(c.text.includes('Página 2'));
});
test('PDF com mais páginas visuais que o gateway aceita falha sem recorte',async()=>{
 globalThis.__doc=doc([true,true,true,true,true]);
 await assert.rejects(readBmFile(pdfFile,{completo:true}),/capacidade de leitura completa/);
});
test('PDF longo não é aceito como primeiras 30 páginas',async()=>{
 globalThis.__doc=doc(Array(31).fill(false));
 await assert.rejects(readBmFile(pdfFile,{completo:true}),/mais de 30 páginas/);
});
test('CSV não é silenciosamente cortado em modo completo',async()=>{
 const file={name:'extrato.csv',size:200001,type:'text/csv',text:async()=> 'x'.repeat(200001)};
 await assert.rejects(readBmFile(file,{completo:true}),/Nenhuma leitura parcial/);
});
test('arquivo excessivo falha antes de leitura',async()=>{
 await assert.rejects(readBmFile({...pdfFile,size:26*1024*1024},{completo:true}),/25 MB/);
});
test('autenticação ausente é diferente de permissão recusada',()=>{
 assert.match(friendly.mensagemAmigavel('Unauthorized: No authorization header provided'),/autenticar sua sessão/);
 assert.equal(friendly.mensagemAmigavel('42501 permission denied'),'Você não tem permissão para esta ação.');
});
test('conciliação não usa abastecimento com ID de outro posto mesmo com nome igual',()=>{
 const ext={emitente_nome:'POSTO CASCAO',emitente_cnpj:null,linhas:[{placa:'ABC1D23',data:'2026-11-03',produto:'DIESEL',litros:10,valor:65,km:1234,cupom:null,motorista:null,preco_unitario:6.5}]};
 const e={id:'ab',placa:'ABC1D23',data:'2026-11-03',combustivel:'DIESEL',litros:10,valor_total:65,km:1234,posto:'POSTO CASCAO',posto_id:'outro'};
 const vs=[{id:'v',placa:'ABC1D23',filial_id:'f'}];
 assert.equal(r.conciliarFatura(ext,vs,[e],'POSTO CASCAO','correto')[0].situacao,'novo');
 assert.equal(r.conciliarFatura(ext,vs,[{...e,posto_id:'correto'}],'POSTO CASCAO','correto')[0].situacao,'confere');
});
