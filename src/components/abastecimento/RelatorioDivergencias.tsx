import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDown, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useFilial } from "@/hooks/use-filial";
import { DECISAO_LABEL, type Analise, type Decisao } from "@/lib/aprovacao-posto";
import { carregarFatura, carregarFontes, montarAnalise } from "@/lib/aprovacao-posto-dados";
import type { DadosRelatorioDivergencias } from "@/lib/divergencias-posto-export";

/** Conferência completa de uma fatura importada (fatura × planilha × motorista), aprovação assinada e parceiro Norauto da filial. */
export function useConferenciaFatura(faturaId: string | null) {
  return useQuery({
    queryKey: ["aprovacao-posto", faturaId],
    enabled: !!faturaId,
    queryFn: async () => {
      const fat = await carregarFatura(supabase, faturaId!);
      const [fontes, { data: ap, error }, parceiro] = await Promise.all([
        carregarFontes(supabase, fat.fatura, fat.itens),
        supabase.from("frota_fatura_aprovacoes").select("*").eq("fatura_id", faturaId!).maybeSingle(),
        fat.fatura.filial_id
          ? supabase.from("filiais").select("nome,razao_social,cnpj").eq("id", fat.fatura.filial_id).maybeSingle().then((r) => r.data)
          : Promise.resolve(null),
      ]);
      if (error) throw error;
      return { fat, analise: montarAnalise({ ...fat, ...fontes }), aprovacao: ap, parceiro };
    },
  });
}
export type ConferenciaFatura = NonNullable<ReturnType<typeof useConferenciaFatura>["data"]>;

function baixar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Dados do relatório: usa a análise congelada na assinatura quando a fatura já foi aprovada. */
export function dadosRelatorio(c: ConferenciaFatura, nf?: string | null): DadosRelatorioDivergencias {
  const f = c.fat.fatura;
  const ap = c.aprovacao;
  const assinada = (ap?.conteudo as unknown as { analise?: Analise } | null)?.analise;
  return {
    posto: c.fat.posto?.nome ?? f.emitente_nome, cnpj: f.emitente_cnpj, nf: nf || f.nota_fiscal, arquivo: f.arquivo_nome,
    periodo_inicio: f.periodo_inicio, periodo_fim: f.periodo_fim,
    parceiro: c.parceiro ? { nome: c.parceiro.razao_social || c.parceiro.nome, cnpj: c.parceiro.cnpj } : null,
    analise: assinada ?? c.analise,
    aprovacao: ap ? {
      decisao: DECISAO_LABEL[ap.decisao as Decisao] ?? ap.decisao, valor_aprovado: Number(ap.valor_aprovado), nome: ap.assinante_nome, cargo: ap.assinante_cargo,
      assinado_em: ap.assinado_em, codigo: ap.codigo_verificacao, assinatura: ap.assinatura_imagem,
    } : null,
  };
}

/** Botões do relatório de divergências no formato do extrato do posto (PDF completo, PDF só divergências, Excel). */
export function BotoesRelatorioDivergencias({ conferencia, nf }: { conferencia: ConferenciaFatura | undefined; nf?: string | null }) {
  const [gerando, setGerando] = useState<string | null>(null);
  const { ativa, permitidas, master, trocar } = useFilial();
  // Com uma filial no topo, veículos e lançamentos das outras ficam de fora e virariam "placa fora da frota" no relatório.
  const filtrado = !!ativa && (master || permitidas.length > 1) && !conferencia?.aprovacao;
  const gerar = async (tipo: "pdf" | "pdf-div" | "xlsx") => {
    if (!conferencia) return;
    setGerando(tipo);
    try {
      const m = await import("@/lib/divergencias-posto-export");
      const d = dadosRelatorio(conferencia, nf);
      const nome = m.nomeArquivoDivergencias(d);
      if (tipo === "xlsx") baixar(await m.gerarExcelDivergencias(d), `${nome}.xlsx`);
      else baixar(await m.gerarPdfDivergencias(d, { soDivergencias: tipo === "pdf-div" }), `${nome}${tipo === "pdf-div" ? "-so-divergencias" : ""}.pdf`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao gerar o relatório."); }
    finally { setGerando(null); }
  };
  const off = !conferencia || !!gerando;
  if (filtrado) return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span>Para o relatório sair completo, com veículos e lançamentos de todas as filiais:</span>
      <Button size="sm" variant="outline" onClick={() => trocar(null)}>Mostrar todas as filiais e gerar</Button>
    </div>
  );
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={off} onClick={() => gerar("pdf")}><FileDown className="mr-1 h-4 w-4" />{gerando === "pdf" ? "Gerando…" : "Relatório de divergências (PDF)"}</Button>
      <Button size="sm" variant="outline" disabled={off} onClick={() => gerar("pdf-div")}><FileDown className="mr-1 h-4 w-4" />{gerando === "pdf-div" ? "Gerando…" : "Só divergências (PDF)"}</Button>
      <Button size="sm" variant="outline" disabled={off} onClick={() => gerar("xlsx")}><FileSpreadsheet className="mr-1 h-4 w-4" />{gerando === "xlsx" ? "Gerando…" : "Planilha para análise (Excel)"}</Button>
    </div>
  );
}
