import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
const sql=readFileSync(new URL('../drizzle/migrations/0258_sgg_ranking_clientes.sql',import.meta.url),'utf8');
const anexos=readFileSync(new URL('../drizzle/migrations/0259_sgg_ranking_anexos_modelos.sql',import.meta.url),'utf8');
it('contrato estático: tabelas têm RLS e escrita não é concedida diretamente',()=>{
 for(const t of ['sgg_rankings','sgg_ranking_modelos','sgg_ranking_eventos','sgg_ranking_corporativas','sgg_ranking_execucoes'])expect(sql).toContain(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`);
 expect(sql).not.toMatch(/GRANT\s+(INSERT|UPDATE|DELETE|ALL)\b/i);
 expect(sql).toContain("FROM PUBLIC,anon;");
});
it('contrato estático: gravação tem versão, lock, autorização e histórico',()=>{
 for(const x of ["FOR UPDATE","r.revisao<>_revisao","r.status<>'rascunho'","public.sgg_ranking_acesso(_contrato,'editar')","INSERT INTO public.sgg_ranking_eventos","length(trim(coalesce(_motivo,'')))<10"])expect(sql).toContain(x);
});
it('contrato estático: execução corporativa revalida destinos e não conclui outras ações',()=>{
 expect(sql).toContain("Destino sem autorização");expect(sql).toContain("count(DISTINCT contract_id)");
 expect(sql).toContain("INSERT INTO public.sgg_acoes");expect(sql).not.toContain("SET status='concluida'");
 expect(sql).toContain('e.corporativa_id=sgg_ranking_corporativas.id');
});
it('contrato estático: modelos limpam resultados e publicação global exige gestão',()=>{
 expect(sql).toContain("Somente gestão publica padrão global");
 expect(sql).toContain("'resultado','','nota','','observacao',''");
});
it('contrato estático: anexos privados isolam policies legadas e bloqueiam alteração',()=>{
 expect(anexos).toContain("'sgg-ranking-documentos',false");
 for(const operacao of ['SELECT','INSERT','UPDATE','DELETE'])expect(anexos).toContain(`AS RESTRICTIVE FOR ${operacao}`);
 expect(anexos).toContain("owner_id=auth.uid()::text");expect(anexos).toContain("r.status<>'rascunho'");
});
