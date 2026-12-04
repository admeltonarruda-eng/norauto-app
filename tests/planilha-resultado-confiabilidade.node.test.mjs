import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
const file = new URL('../src/routes/api/public/jobs/abastecimento-planilha.ts', import.meta.url);
let code = stripTypeScriptTypes(await readFile(file, 'utf8')).replace(/^import[^\n]*\n/gm,'').replace('export const Route','const Route').replaceAll('import(', 'load(');
code += '\nreturn Route.server.handlers.POST({request:{json:async()=>({})}});';
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
for (const status of ['ok','parcial','ignorado','erro']) test(`planilha comunica ${status} sem falso sucesso`, async () => {
  const sends=[];
  const q={}; for(const k of ['select','in'])q[k]=()=>q;
  q.then=resolve=>resolve({data:[{user_id:'u',email:'synthetic@example.test'}],error:null});
  const modules={
    '@/integrations/supabase/client.server':{supabaseAdmin:{from:()=>q}},
    '@/lib/abastecimento-sharepoint.server':{sincronizarPlanilhaAbastecimento:async()=>({status})},
    '@/lib/robo-execucao.server':{registrarFalhaRobo:async()=>{}},
    '@/lib/email-templates/send-email':{sendTemplateEmail:async(...a)=>sends.push(a)},
    '@/lib/url-publica':{URL_PUBLICA:'https://example.test'},
  };
  const response=await new AsyncFunction('load','createFileRoute','authenticateCronRequest','confere',code)(async id=>modules[id],()=>x=>x,async()=>null,r=>{if(r.error)throw new Error(r.error.message);return r;});
  assert.equal((await response.json()).ok,status==='ok');
  assert.equal(response.status,status==='parcial'?207:status==='erro'?502:200);
  assert.equal(sends.length,status==='ignorado'?0:1);
  if(status==='parcial')assert.match(sends[0][2].templateData.motivo,/parcialmente/);
});
