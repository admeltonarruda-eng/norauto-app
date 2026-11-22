// Traz a foto/PDF do cupom (coluna "Nota Fiscal" e anexos do item) do quadro Gestão de Abastecimentos do monday
// para o armazenamento de evidências e liga ao lançamento (foto_cupom). Só preenche quando está vazio; nunca altera litros/valor/data.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ORIGEM_MONDAY } from "./monday";

type Db = SupabaseClient<Database>;
type Asset = { id: string; name: string; file_extension: string | null; public_url: string | null };
const EXT_OK = /\.(jpe?g|png|webp|heic|pdf)$/i;
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", pdf: "application/pdf" };

export type ResultadoAnexos = { verificados: number; anexados: number; sem_anexo: number; falhas: number };

export async function importarCuponsMonday(db: Db, limite = 300): Promise<ResultadoAnexos> {
  const token = process.env["MONDAY_API_TOKEN"];
  if (!token) throw new Error("Chave do monday.com não configurada.");
  const res: ResultadoAnexos = { verificados: 0, anexados: 0, sem_anexo: 0, falhas: 0 };
  const { data: pend, error } = await db.from("frota_abastecimentos").select("id,origem_id").eq("origem", ORIGEM_MONDAY).is("foto_cupom", null).not("origem_id", "is", null).order("data", { ascending: false }).limit(limite);
  if (error) throw new Error(error.message);
  const porItem = new Map<string, string[]>();
  for (const r of pend ?? []) { const item = String(r.origem_id).split("|")[0]!; if (/^\d+$/.test(item)) porItem.set(item, [...(porItem.get(item) ?? []), r.id]); }
  const itens = [...porItem.keys()];
  for (let i = 0; i < itens.length; i += 50) {
    const lote = itens.slice(i, i + 50);
    const r = await fetch("https://api.monday.com/v2", { method: "POST", headers: { Authorization: token, "Content-Type": "application/json", "API-Version": "2024-10" },
      body: JSON.stringify({ query: `query($ids:[ID!]){ items(ids:$ids){ id assets{ id name file_extension public_url } } }`, variables: { ids: lote } }) });
    const j = (await r.json()) as { data?: { items: { id: string; assets: Asset[] }[] } };
    for (const it of j.data?.items ?? []) {
      const ids = porItem.get(it.id) ?? [];
      res.verificados += ids.length;
      const a = it.assets.find((x) => EXT_OK.test(x.name) && x.public_url);
      if (!a) { res.sem_anexo += ids.length; continue; }
      try {
        const bin = await fetch(a.public_url!);
        if (!bin.ok) throw new Error(String(bin.status));
        const ext = (a.name.match(EXT_OK)?.[1] ?? "jpg").toLowerCase();
        const path = `monday/${it.id}/${a.id}.${ext}`;
        const up = await db.storage.from("frota-evidencias").upload(path, await bin.arrayBuffer(), { contentType: MIME[ext] ?? "application/octet-stream", upsert: true });
        if (up.error) throw new Error(up.error.message);
        const { error: e2 } = await db.from("frota_abastecimentos").update({ foto_cupom: path }).in("id", ids).is("foto_cupom", null);
        if (e2) throw new Error(e2.message);
        res.anexados += ids.length;
      } catch (e) { console.error("anexo monday", it.id, e); res.falhas += ids.length; }
    }
  }
  return res;
}
