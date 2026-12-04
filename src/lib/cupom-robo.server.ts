// Robô: lê pela IA a foto do cupom de cada lançamento (uma vez só), compara com o lançamento (regra de alerta-abastecimento)
// e abre alerta (fonte "ia") quando placa, data, litros ou valor não batem. Nunca altera o lançamento.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { compararCupom, type CupomPosto } from "./alerta-abastecimento";
import { CUPOM_SCHEMA } from "./abastecimento-auditoria.functions";
import { finalizarRobo } from "./robo-execucao.server";
import { confere } from "./saude-robos";
import { buscarTodas } from "./buscar-todas";
import { correcaoPeloCupom } from "./cupom-correcao";
import { lerChave, conferirChave } from "./chave-nfce";
import { prepararFoto } from "./foto-cupom.server";

type Db = SupabaseClient<Database>;
export const ROBO_CUPOM = "cupom-ia";
const MODEL = "openai/gpt-6-astra" as const;
const TIPO: Record<string, "placa" | "data" | "litros" | "valor" | "preco" | "km" | "combustivel"> = { Placa: "placa", Data: "data", Litros: "litros", "Valor total (R$)": "valor", "Preço por litro (R$)": "preco", "Km / hodômetro": "km", Combustível: "combustivel" };
const mime = (p: string) => (/\.png$/i.test(p) ? "image/png" : /\.webp$/i.test(p) ? "image/webp" : "image/jpeg");

export type ResultadoCupomRobo = { status: "ok" | "parcial" | "erro" | "pausado" | "ocupado"; lidos: number; corrigidos: number; confere: number; divergentes: number; alertas: number; motivo?: string };

export async function lerCuponsPendentes(db: Db, lote = 48, paralelo = 8, limiteMs = 10_000): Promise<ResultadoCupomRobo> {
  const res: ResultadoCupomRobo = { status: "ok", lidos: 0, corrigidos: 0, confere: 0, divergentes: 0, alertas: 0 };
  const { data: pausa } = confere(await db.from("robo_pausas").select("motivo").eq("nome", ROBO_CUPOM).maybeSingle(), "Consultar pausa dos cupons");
  if (pausa) return { ...res, status: "pausado", motivo: pausa.motivo };
  const { data: got } = confere(await db.rpc("try_automation_lock", { _name: ROBO_CUPOM, _minutes: 5 }), "Reservar leitura dos cupons");
  if (!got) return { ...res, status: "ocupado" };
  const t0 = Date.now(); let naFila = 0, processados = 0, ilegiveis = 0, falhas = 0;
  try {
    const feitos = await buscarTodas<{ abastecimento_id: string }>((de, ate) => db.from("abastecimento_cupom_leituras").select("abastecimento_id").order("abastecimento_id").range(de, ate));
    const ja = new Set((feitos ?? []).map((f) => f.abastecimento_id));
    const { data: cands, error } = await db.from("frota_abastecimentos").select("id,data,placa,litros,valor_total,km,combustivel,posto,filial_id,foto_cupom").not("foto_cupom", "is", null).order("data", { ascending: false }).limit(5000);
    if (error) throw new Error(error.message);
    const fila = (cands ?? []).filter((c) => !ja.has(c.id)).slice(0, lote);
    naFila = (cands ?? []).filter((c) => !ja.has(c.id)).length;
    const { generateResponse } = await import("@lovable.dev/ai-gateway");
    const inicio = Date.now();
    const umCupom = async (reg: (typeof fila)[number]): Promise<boolean> => {
      const path = reg.foto_cupom!;
      processados++;
      const marcar = async (v: Partial<Database["public"]["Tables"]["abastecimento_cupom_leituras"]["Insert"]>) => {
        if (v.status === "ilegivel") ilegiveis++; else if (v.status === "erro" || v.status === "sem_leitura") falhas++;
        return confere(await db.from("abastecimento_cupom_leituras").upsert({ abastecimento_id: reg.id, foto_path: path, status: "erro", ...v }, { onConflict: "abastecimento_id" }), "Registrar leitura do cupom");
      };
      if (/\.heic$/i.test(path)) { await marcar({ status: "sem_leitura" }); return false; }
      const file = await db.storage.from("frota-evidencias").download(path);
      if (file.error || !file.data) { await marcar({ status: "erro", observacoes: ["arquivo não encontrado"] }); return false; }
      const buf = Buffer.from(await file.data.arrayBuffer());
      if (buf.length > 15_000_000) { await marcar({ status: "sem_leitura", observacoes: ["arquivo grande demais"] }); return false; }
      const ehPdf = /\.pdf$/i.test(path);
      const prep = !ehPdf && /\.jpe?g$/i.test(path) ? prepararFoto(buf) : null;
      if (!ehPdf && !prep && buf.length > 5_000_000) { await marcar({ status: "sem_leitura", observacoes: ["arquivo grande demais"] }); return false; }
      const imagens = prep?.imagens ?? [`data:${mime(path)};base64,${buf.toString("base64")}`];
      let lido: CupomPosto & { legivel: boolean; observacoes: string[] };
      try {
        const r = await generateResponse({
          model: MODEL,
          instructions: "Extraia fielmente os dados de um cupom fiscal/comprovante de abastecimento de posto de combustível: data (AAAA-MM-DD), hora (HH:MM), placa do veículo, litros, preço por litro, valor total em reais, km/hodômetro, combustível, nome e CNPJ do posto, número do cupom/NFC-e, chave de acesso da NFC-e (44 dígitos), forma de pagamento, endereço/cidade do posto, número da bomba e nome do frentista. 'itens' = uma linha por produto do cupom (produto, litros, valor em R$), inclusive Arla e aditivos; litros/valor_total do topo = soma do cupom. Use null para o que não aparecer; nunca invente nem complete. 'legivel' = false se o documento estiver ilegível ou não for um cupom de abastecimento. 'observacoes' = sinais de rasura, emenda, valores escritos à mão ou outro ponto de atenção.",
          input: [{ role: "user", content: ehPdf
            ? [{ type: "input_file", filename: "cupom.pdf", file_data: `data:application/pdf;base64,${buf.toString("base64")}` }]
            : [{ type: "input_text", text: imagens.length > 1 ? "Imagem 1 = foto inteira; imagens 2 e 3 = metades ampliadas da mesma foto, para ler números pequenos (chave de acesso, valores)." : "Foto do cupom." },
               ...imagens.map((u) => ({ type: "input_image" as const, image_url: u, detail: "high" as const }))] }],
          reasoning: { effort: "low" },
          text: { format: { type: "json_schema", name: "cupom_posto", strict: true, schema: CUPOM_SCHEMA as unknown as Record<string, unknown> } },
        });
        const out = ((r.output ?? []) as { type: string; content?: { type: string; text?: string }[] }[]).flatMap((i) => (i.type === "message" ? i.content ?? [] : [])).map((c) => (c.type === "output_text" ? c.text ?? "" : "")).join("");
        lido = JSON.parse(out);
      } catch (e) {
        const st = (e as { httpStatus?: number }).httpStatus;
        if (st === 402 || st === 403 || st === 429) {
          confere(await db.from("robo_pausas").upsert({ nome: ROBO_CUPOM, motivo: st === 429 ? "limite de uso da IA (aguardando)" : "sem créditos ou sem permissão de IA" }), "Registrar pausa dos cupons");
          res.status = "pausado"; res.motivo = String(st); return true;
        }
        await marcar({ status: "erro", observacoes: ["falha na leitura"] }); return false;
      }
      const { legivel, ...cupom } = lido;
      // QR code lido na foto vale mais que a chave lida pela IA (é o dado gravado no próprio documento)
      const kQr = lerChave(prep?.qr);
      const k = kQr?.valida ? kQr : lerChave((lido as { chave_acesso?: string | null }).chave_acesso) ?? kQr;
      if (kQr?.valida) (lido as { chave_acesso?: string | null }).chave_acesso = kQr.chave;
      const probChave = k ? conferirChave(k, { cnpj: (lido as { cnpj_posto?: string | null }).cnpj_posto, numero: (lido as { numero_cupom?: string | null }).numero_cupom, data: reg.data }) : [];
      const chave_status = !k ? "sem_chave" : !k.valida ? "invalida" : probChave.length ? "divergente" : "valida";
      const observacoes = [...(lido.observacoes ?? []), ...probChave.map((x) => `Chave: ${x}`), ...(kQr?.valida ? [`Chave confirmada pelo QR code (${prep?.tentativa})`] : [])];
      const comp = compararCupom(cupom, { data: reg.data, placa: reg.placa, litros: Number(reg.litros), valor_total: Number(reg.valor_total), km: reg.km, combustivel: reg.combustivel, posto: reg.posto });
      const div = comp.filter((c) => c.status === "divergente" && TIPO[c.campo]);
      await marcar({ status: !legivel ? "ilegivel" : div.length ? "divergente" : "confere", divergencias: div.length, lido: cupom as unknown as Json, comparacao: comp as unknown as Json, observacoes, chave_status });
      res.lidos++;
      const cor = chave_status === "invalida" || chave_status === "divergente" ? null : correcaoPeloCupom(comp, legivel, observacoes);
      if (cor) {
        const { data: ok } = confere(await db.rpc("abastecimento_aplicar_ajuste_interno", {
          _id: reg.id, _litros: cor.litros as unknown as number, _valor: cor.valor as unknown as number, _combustivel: cor.combustivel as unknown as string,
          _excluir: false, _regra: "cupom_ia", _motivo: cor.motivo, _confianca: "alta", _automatica: true, _usuario: null as unknown as string,
        }), "Aplicar ajuste do cupom");
        if (!ok) throw new Error("Ajuste do cupom não confirmado.");
        if (ok) { res.corrigidos++; await marcar({ status: "confere", divergencias: 0, lido: cupom as unknown as Json, comparacao: comp as unknown as Json, observacoes: [...observacoes, cor.motivo], chave_status }); return false; }
      }
      if (legivel && div.length) {
        res.divergentes++;
        const linhas = div.map((c) => ({ abastecimento_id: reg.id, filial_id: reg.filial_id, tipo: TIPO[c.campo]!, severidade: "alta", fonte: "ia",
          motivo: `[Cupom] ${c.campo}: cupom ${c.cupom} × lançamento ${c.lancamento}${c.detalhe ? ` (${c.detalhe})` : ""}` }));
        const { data: ins } = confere(await db.from("abastecimento_alertas").upsert(linhas, { onConflict: "abastecimento_id,tipo,fonte", ignoreDuplicates: true }).select("id"), "Registrar alertas do cupom");
        res.alertas += ins?.length ?? 0;
      } else if (legivel) res.confere++;
      return false;
    };
    // Vários cupons ao mesmo tempo e parada antes do corte do servidor (~30 s): o que sobrar fica para a próxima rodada.
    let i = 0;
    const trabalhador = async () => {
      while (i < fila.length && res.status !== "pausado" && Date.now() - inicio < limiteMs) {
        const reg = fila[i++]!;
        try { if (await umCupom(reg)) return; } catch (e) { falhas++; console.error("cupom", reg.id, e); }
      }
    };
    await Promise.all(Array.from({ length: paralelo }, trabalhador));
    // Cupom corrigiu o lançamento: o antigo em duplicidade sai sozinho (registrado, com desfazer).
    // Só se sobrar tempo antes do corte (~30 s), senão fica para a próxima rodada.
    if (res.lidos > 0 && Date.now() - t0 < 18_000) {
      const { autoExcluirDuplicados } = await import("./duplicidade-abastecimento.server");
      try { const r = await autoExcluirDuplicados(db); falhas += r.falhas.length; }
      catch (e) { falhas++; console.error("cupom duplicados", e); }
    }
    if (res.status === "ok" && falhas) { res.status = "parcial"; res.motivo = `${falhas} falha(s) na leitura ou persistência dos cupons.`; }
    return res;
  } catch (e) {
    res.status = "erro"; res.motivo = e instanceof Error ? e.message : "Falha na leitura dos cupons.";
    throw e;
  } finally {
    const rodada = await db.from("robo_cupom_rodadas").insert({ duracao_ms: Date.now() - t0, na_fila: naFila, processados, lidos: res.lidos, confere: res.confere,
      divergentes: res.divergentes, corrigidos: res.corrigidos, ilegiveis, falhas, status: res.status, motivo: res.motivo ?? null });
    if (rodada.error) { res.status = "erro"; res.motivo = "Não foi possível registrar a rodada dos cupons."; }
    await finalizarRobo(db, ROBO_CUPOM, res.status === "erro" ? "erro" : res.status === "pausado" || res.status === "parcial" ? "parcial" : "ok", res.motivo ?? null, res);
    if (rodada.error) throw new Error(res.motivo);
  }
}
