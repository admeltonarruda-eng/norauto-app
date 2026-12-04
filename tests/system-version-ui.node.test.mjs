import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const source = readFileSync(new URL('../src/lib/system-version.ts', import.meta.url), 'utf8');
const v = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
const base = {schemaVersion:1,appId:'norauto-gestao',releaseVersion:'1.0.0',sourceHash:'a'.repeat(64),sourceAlgorithm:'hash-v1',generatedAt:'2026-12-04T10:00:00Z',commit:null,buildId:'12345678-1234-1234-1234-123456789abc'};
test('hash igual compara código, não horário nem número de build',()=>{
 assert.equal(v.compararVersoes(base,{...base,buildId:'22345678-1234-1234-1234-123456789abc',generatedAt:'2026-12-04T12:00:00Z'}),'igual');
});
test('label igual com código diferente é diferente',()=>assert.equal(v.compararVersoes(base,{...base,sourceHash:'b'.repeat(64)}),'diferente'));
test('ausência, placeholder e algoritmo inválido nunca viram igualdade',()=>{
 for(const x of [null,{}, {...base,sourceHash:null}, {...base,sourceAlgorithm:'outro'}, {...base,appId:'outra-app'}, {...base,generatedAt:'inválida'}]) assert.equal(v.compararVersoes(base,x),'indisponivel');
});
test('validação elimina campos extras privados',()=>assert.equal(v.validarVersao({...base,segredo:'nao-exportar'}).segredo,undefined));
test('consulta fixa sem credenciais, sem cache e com falhas explícitas',async()=>{
 const old=globalThis.fetch;
 try {
  globalThis.fetch=async(url,options)=>{
   assert.ok(url.startsWith('https://norauto-app-alpha.vercel.app/version.json?'));
   assert.equal(options.credentials,'omit'); assert.equal(options.cache,'no-store'); assert.equal(options.redirect,'error');
   return new Response(JSON.stringify(base),{headers:{'content-type':'application/json'}});
  };
  assert.deepEqual(await v.consultarPublicacao(),base);
  globalThis.fetch=async()=>new Response('<html>login</html>',{headers:{'content-type':'text/html'}});
  await assert.rejects(v.consultarPublicacao(),/não uma identificação/);
  globalThis.fetch=async()=>new Response('',{status:404});
  await assert.rejects(v.consultarPublicacao(),/não forneceu sua versão/);
 } finally {globalThis.fetch=old;}
});
test('tela diferencia fonte fornecida e snapshot embutido, sem deploy',()=>{
 const ui=readFileSync(new URL('../src/routes/_app/versoes.tsx',import.meta.url),'utf8');
 for(const s of ['origem não verificada automaticamente','snapshot da inicialização','não faz commit, push ou deploy','compararVersoes(local, referencia)']) assert.ok(ui.includes(s));
 assert.ok(!ui.includes('localStorage'));
});
