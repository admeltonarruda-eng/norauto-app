/** Histórico por arquivo da importação em lote (append-only em `bm_lote_eventos`). Falha de registro nunca trava a importação. */
import { supabase } from "@/integrations/supabase/client";

export type AcaoLote = "identificado" | "conferido" | "arquivado" | "lancado" | "falhou";
export type Divergencia = { severidade: string; mensagem: string };
export type EventoLote = {
  lote_id: string; arquivo_nome: string; arquivo_sha256: string; tipo_documento: string; acao: AcaoLote;
  contract_id?: string | null; measurement_id?: string | null; competencia?: string | null; valor?: number | null;
  divergencias?: Divergencia[]; detalhe?: string | null;
};

export async function sha256Arquivo(file: File) {
  const b = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}

export async function registrarEventoLote(e: EventoLote) {
  const { error } = await supabase.from("bm_lote_eventos").insert({ ...e, divergencias: (e.divergencias ?? []) as never });
  if (error) console.error("histórico do lote", error);
}

export const contarDivergencias = (ds: Divergencia[]) => ({
  criticas: ds.filter((d) => d.severidade === "critica").length,
  alertas: ds.filter((d) => d.severidade === "alerta").length,
});
