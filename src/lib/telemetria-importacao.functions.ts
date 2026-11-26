import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { buscarTodas } from "./buscar-todas";
import { eventoPowerFleet, vinculoVeiculo, chaveEventoPowerFleet, podeImportarEvento } from "./telemetria-api-dados";
import { reincidencia, medidaSugerida } from "./telemetria";

const grupoSchema = z.string().regex(/^\d+$/).max(30);
export const catalogoPowerFleet = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ grupo: grupoSchema.optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: autorizado, error } = await context.supabase.rpc("telemetria_pode_configurar", { _u: context.userId });
    if (error || !autorizado) throw new Error("Sem permissão para configurar a integração.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const lock = await supabaseAdmin.rpc("try_automation_lock", { _name: "powerfleet-importacao", _minutes: 1 });
    if (lock.error || !lock.data) throw new Error("Aguarde um minuto antes de uma nova consulta Power Fleet.");
    const { lerPowerFleet } = await import("./telemetria-importacao.server");
    const groups = await lerPowerFleet("/api/organisationgroups");
    const grupos = groups.map((g) => ({ id: String(g["GroupId"] ?? ""), nome: String(g["Name"] ?? "") }));
    if (data.grupo && !grupos.some((g) => g.id === data.grupo)) throw new Error("Organização não acessível.");
    const types = data.grupo ? await lerPowerFleet(`/api/libraryevents/organisation/${data.grupo}`) : [];
    return { grupos, tipos: types.map((e) => ({ id: String(e["EventTypeId"] ?? ""), nome: String(e["Description"] ?? e["EventType"] ?? "") })) };
  });

export const importarEventosPowerFleet = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ grupo: grupoSchema, dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), mapa: z.record(z.string().regex(/^-?\d+$/), z.string().uuid()).refine((m)=>Object.keys(m).length<=5000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: autorizado, error } = await context.supabase.rpc("telemetria_pode_configurar", { _u: context.userId });
    if (error || !autorizado) throw new Error("Sem permissão para importar telemetria.");
    const dia = Date.parse(`${data.dia}T00:00:00Z`);
    if (!Number.isFinite(dia) || dia > Date.now() || dia < Date.now()-7*864e5) throw new Error("Selecione um dia dos últimos sete dias.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const lock = await supabaseAdmin.rpc("try_automation_lock", { _name: "powerfleet-importacao", _minutes: 2 });
    if (lock.error || !lock.data) throw new Error("Uma consulta Power Fleet está em andamento. Aguarde dois minutos.");
    const { lerPowerFleet } = await import("./telemetria-importacao.server");
    try {
      const groups = await lerPowerFleet("/api/organisationgroups");
      if (!groups.some((g)=>String(g["GroupId"])===data.grupo)) throw new Error("Organização não acessível.");
      const assets = await lerPowerFleet(`/api/assets/group/${data.grupo}`);
      if (assets.length>200) throw new Error("Selecione uma organização com até 200 veículos para esta importação por dia.");
      const drivers = await lerPowerFleet(`/api/drivers/group/${data.grupo}`);
      const stamp = data.dia.replaceAll("-", "");
      const raw: Record<string,unknown>[]=[];
      for (let i=0;i<assets.length;i+=100) {
        const ids=assets.slice(i,i+100).map((a)=>String(a["AssetId"]));
        if (!ids.every((id)=>/^\d+$/.test(id))) throw new Error("Identificador de veículo inválido na resposta.");
        raw.push(...await lerPowerFleet(`/api/events/assets/from/${stamp}000000/to/${stamp}235959`, ids));
      }
      const db=context.supabase;
      const [veiculos, alertas, plano, historico, config] = await Promise.all([
        buscarTodas((de,ate)=>db.from("manut_veiculos").select("id,placa,filial_id").order("id").range(de,ate)),
        db.from("telemetria_alertas").select("*").eq("ativo",true), db.from("telemetria_consequencias").select("*"),
        buscarTodas((de,ate)=>db.from("telemetria_ocorrencias").select("*").order("id").range(de,ate)),
        db.from("telemetria_config").select("*").single(),
      ]);
      if(alertas.error||plano.error||config.error) throw new Error("Não foi possível ler a configuração de telemetria.");
      const existentes = new Set(historico.flatMap((o)=>o.externo_id?[o.externo_id]:[]));
      const hist = historico.map((o)=>({...o,gravidade:alertas.data?.find((a)=>a.id===o.alerta_id)?.gravidade??""}));
      const eventos=raw.map((r)=>eventoPowerFleet.safeParse(r));
      let inseridos=0, repetidos=0, pendentes=0;
      const motivos: Record<string,number>={};
      const pendente=(motivo:string)=>{pendentes++;motivos[motivo]=(motivos[motivo]??0)+1;};
      for (const parsed of eventos.sort((a,b)=>a.success&&b.success?Date.parse(a.data.StartDateTime)-Date.parse(b.data.StartDateTime):0)) {
        if(!parsed.success){pendente("Evento incompleto");continue;}
        const e=parsed.data,key=chaveEventoPowerFleet(e.EventId);
        if(!podeImportarEvento(key,existentes)){repetidos++;continue;}
        const alerta=alertas.data?.find((a)=>a.id===data.mapa[e.EventTypeId]);
        if(!alerta){pendente(`Tipo ${e.EventTypeId} sem classificação`);continue;}
        const asset=assets.find((a)=>String(a["AssetId"])===e.AssetId);
        const veiculo=vinculoVeiculo(String(asset?.["RegistrationNumber"]??""),veiculos);
        if(!veiculo?.filial_id){pendente("Veículo sem vínculo único na filial acessível");continue;}
        const motorista=String(drivers.find((d)=>String(d["DriverId"])===e.DriverId)?.["Name"]??"");
        if(!motorista.trim()){pendente("Motorista não identificado");continue;}
        const n=reincidencia(hist,{motorista,gravidade:alerta.gravidade,ocorrido_em:e.StartDateTime},config.data?.janela_dias??90);
        const medida=medidaSugerida(plano.data??[],alerta.gravidade,n);
        const row={alerta_id:alerta.id,filial_id:veiculo.filial_id,veiculo_id:veiculo.id,placa:veiculo.placa,motorista,ocorrido_em:e.StartDateTime,origem:"api",externo_id:key,reincidencia:n,medida_sugerida:medida?.medida??null,
          valor_medido:e.Value==null?null:`${e.Value} ${e.ValueUnits??""}`.trim(),
          local:e.StartPosition?`${e.StartPosition.Latitude}, ${e.StartPosition.Longitude}`:null,
          responsavel:medida?.responsavel??null,prazo_em:medida?new Date(Date.now()+medida.prazo_dias*864e5).toISOString():null,evidencia_api:e as never};
        const saved=await db.from("telemetria_ocorrencias").upsert(row,{onConflict:"externo_id",ignoreDuplicates:true}).select("id");
        if(saved.error)throw new Error(`Falha ao registrar evento: ${saved.error.message}`);
        existentes.add(key);
        if(saved.data?.length){inseridos++;hist.push({...row,id:saved.data[0]?.id??"",status:"aberta",created_at:new Date().toISOString(),criado_por:context.userId,colaborador_id:null,gravidade:alerta.gravidade});}else repetidos++;
      }
      const old=(config.data?.powerfleet_classificacoes??{}) as Record<string,Record<string,string>>;
      const savedConfig=await db.from("telemetria_config").update({powerfleet_classificacoes:{...old,[data.grupo]:data.mapa}}).eq("id",true);
      if(savedConfig.error) throw new Error("Eventos importados, mas a classificação não pôde ser salva.");
      const resultado={inseridos,repetidos,pendentes,motivos,lidos:raw.length,dia:data.dia,grupo:data.grupo};
      const savedRun=await supabaseAdmin.from("automation_locks").update({last_run_at:new Date().toISOString(),last_status:pendentes?"parcial":"ok",last_result:resultado,last_error:pendentes?"Há eventos pendentes de classificação ou vínculo":null}).eq("name","powerfleet-importacao");
      if(savedRun.error)throw new Error("Não foi possível registrar o resultado da importação.");
      return resultado;
    } catch(e) {
      const msg=e instanceof Error?e.message:"Falha na importação Power Fleet.";
      await supabaseAdmin.from("automation_locks").update({last_run_at:new Date().toISOString(),last_status:"erro",last_error:msg,...(msg.includes("429")?{locked_until:new Date(Date.now()+65*60_000).toISOString()}: {})}).eq("name","powerfleet-importacao");
      throw new Error(msg);
    }
  });