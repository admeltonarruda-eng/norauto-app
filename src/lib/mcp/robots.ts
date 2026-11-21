import { ToolError, type ToolContext } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "./supabase";

/** Module authorization is checked before any records; RLS narrows every page by branch. */
export async function readRobots(ctx: ToolContext, filter: { status?: string | undefined; includeInactive?: boolean | undefined; offset: number }) {
  const db = supabaseForUser(ctx);
  const { data: permitted, error: permissionError } = await db.rpc("tem_permissao", {
    _uid: ctx.getUserId(), _modulo: "manutencao", _acao: "ver",
  });
  if (permissionError || permitted !== true) throw new ToolError("You do not have permission to view maintenance robots.");
  let query = db.from("manut_robos").select("id,codigo,nome,filial_id,local,status,ultima_leitura_em,ativo")
    .order("codigo").order("id").range(filter.offset, filter.offset + 49);
  if (!filter.includeInactive) query = query.eq("ativo", true);
  if (filter.status) query = query.eq("status", filter.status);
  const { data, error } = await query;
  if (error) throw new ToolError("Could not load robots. Please try again.");
  return (data ?? []).map(row => ({
    id: row.id as string, codigo: row.codigo as string, nome: row.nome as string,
    filial_id: row.filial_id as string | null, local: row.local as string | null,
    status: row.status as string, ultima_leitura_em: row.ultima_leitura_em as string | null, ativo: row.ativo as boolean,
  }));
}