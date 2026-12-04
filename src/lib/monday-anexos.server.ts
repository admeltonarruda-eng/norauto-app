// Anexos Monday: só preenche foto vazia, sem alterar litros/valor/data.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ORIGEM_MONDAY } from "./monday";
import { confere } from "./saude-robos";

type Db = SupabaseClient<Database>;
type Asset = { id: string; name: string; public_url: string | null };
const EXT_OK = /\.(jpe?g|png|webp|heic|pdf)$/i;
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", pdf: "application/pdf" };
export type ResultadoAnexos = { verificados: number; anexados: number; sem_anexo: number; falhas: number; pendentes?: number };

/** leaseDaRodada é exclusivo do sincronizador que já adquiriu monday-sync. */
export async function importarCuponsMonday(db: Db, limite = 300, leaseDaRodada = false): Promise<ResultadoAnexos> {
  const token = process.env["MONDAY_API_TOKEN"];
  if (!token) throw new Error("Chave do monday.com não configurada.");
  const headers = { Authorization: token, "Content-Type": "application/json", "API-Version": "2024-10" };
  if (!leaseDaRodada) {
    const { data } = confere(await db.rpc("try_automation_lock", { _name: "monday-sync", _minutes: 10 }), "Reservar importação de cupons Monday");
    if (!data) throw new Error("Já existe uma sincronização Monday em andamento.");
  }
  try {
    return await importar();
  } finally {
    if (!leaseDaRodada) {
      const { data } = confere(await db.from("automation_locks").update({ locked_until: new Date().toISOString() }).eq("name", "monday-sync").select("name"), "Liberar importação de cupons Monday");
      if (!data?.length) throw new Error("Registro da importação Monday ausente.");
    }
  }

  async function importar(): Promise<ResultadoAnexos> {
    const res: ResultadoAnexos = { verificados: 0, anexados: 0, sem_anexo: 0, falhas: 0 };
    const signal = AbortSignal.timeout(20_000);
    const { data: pend } = confere(await db.from("frota_abastecimentos").select("id,origem_id").eq("origem", ORIGEM_MONDAY).is("foto_cupom", null).not("origem_id", "is", null).order("data", { ascending: true }).order("id").limit(limite + 1), "Consultar cupons Monday pendentes");
    res.pendentes = (pend ?? []).length > limite ? 1 : 0;
    const porItem = new Map<string, string[]>();
    for (const r of (pend ?? []).slice(0, limite)) {
      const item = String(r.origem_id).split("|")[0]!;
      if (/^\d+$/.test(item)) porItem.set(item, [...(porItem.get(item) ?? []), r.id]);
      else res.falhas++;
    }
    const itens = [...porItem.keys()];
    for (let i = 0; i < itens.length; i += 50) {
      signal.throwIfAborted();
      const lote = itens.slice(i, i + 50);
      const r = await fetch("https://api.monday.com/v2", { method: "POST", signal, headers,
        body: JSON.stringify({ query: `query($ids:[ID!]){ items(ids:$ids){ id assets{ id name public_url } } }`, variables: { ids: lote } }) });
      if (!r.ok) throw new Error(`Cupons Monday: HTTP ${r.status}.`);
      const j = await r.json() as { errors?: unknown[]; data?: { items?: { id: string; assets: Asset[] }[] } };
      if (j.errors?.length || !Array.isArray(j.data?.items)) throw new Error("Cupons Monday: resposta GraphQL inválida ou recusada.");
      const vistos = new Set<string>();
      for (const it of j.data.items) {
        if (!lote.includes(it.id) || vistos.has(it.id) || !Array.isArray(it.assets)) throw new Error("Cupons Monday: itens inválidos na resposta.");
        vistos.add(it.id);
        const ids = porItem.get(it.id)!;
        res.verificados += ids.length;
        const a = it.assets.find((x) => typeof x.name === "string" && EXT_OK.test(x.name) && x.public_url);
        if (!a) { res.sem_anexo += ids.length; continue; }
        try {
          signal.throwIfAborted();
          const bin = await fetch(a.public_url!, { signal });
          if (!bin.ok) throw new Error(`HTTP ${bin.status}`);
          const ext = (a.name.match(EXT_OK)?.[1] ?? "jpg").toLowerCase();
          const path = `monday/${it.id}/${a.id}.${ext}`;
          const bytes = await bin.arrayBuffer();
          signal.throwIfAborted();
          confere(await db.storage.from("frota-evidencias").upload(path, bytes, { contentType: MIME[ext] ?? "application/octet-stream", upsert: true }), "Gravar cupom Monday");
          const gravado = confere(await db.from("frota_abastecimentos").update({ foto_cupom: path }).in("id", ids).is("foto_cupom", null).select("id"), "Vincular cupom Monday");
          res.anexados += gravado.data?.length ?? 0;
        } catch { res.falhas += ids.length; }
      }
      for (const id of lote) if (!vistos.has(id)) res.falhas += porItem.get(id)!.length;
    }
    return res;
  }
}
