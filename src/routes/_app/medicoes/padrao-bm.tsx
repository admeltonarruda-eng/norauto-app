import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { confirmar } from "@/components/Confirmar";
import { baixarBmPadraoPdf, hashConteudo, montarConteudoBm, type BmLayout } from "@/lib/bm-padrao";
import { carregarDadosBm } from "@/lib/bm-padrao-dados";

export const Route = createFileRoute("/_app/medicoes/padrao-bm")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Padrão de BM | Norauto" },
      { name: "description", content: "Versões do padrão único de boletim de medição da Norauto: prévia, validação e versão vigente." },
      { property: "og:title", content: "Padrão de BM | Norauto" },
      { property: "og:description", content: "Controle de versão do BM gerado pelo sistema." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Padrao = { id: string; versao: string; descricao: string; layout: BmLayout; status: string; created_at: string; validado_em: string | null };
const ROT: Record<string, string> = { rascunho: "Rascunho", em_validacao: "Em validação", validado: "Validado (vigente)", substituido: "Substituído" };

function Page() {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const gestor = isAnyRole(["admin", "gerente_geral"]);
  const q = useQuery({
    queryKey: ["bm-padroes"],
    queryFn: async () => { const { data, error } = await supabase.from("bm_padroes").select("id,versao,descricao,layout,status,created_at,validado_em").order("created_at", { ascending: false }); if (error) throw error; return (data ?? []) as Padrao[]; },
  });
  const meds = useQuery({
    queryKey: ["bm-padroes-meds"],
    queryFn: async () => { const { data, error } = await supabase.from("measurements").select("id,competencia,contracts(numero_contrato,contratada)").order("periodo_fim", { ascending: false }).limit(200); if (error) throw error; return data ?? []; },
  });
  const [nova, setNova] = useState({ versao: "", descricao: "", titulo: "BOLETIM DE MEDIÇÃO", observacao: "", mostrarGlosa: true });
  const [medPrevia, setMedPrevia] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const recarregar = () => qc.invalidateQueries({ queryKey: ["bm-padroes"] });

  const criar = async () => {
    if (!nova.versao.trim()) { toast.error("Informe o número da versão (ex.: 1.0)."); return; }
    const { error } = await supabase.from("bm_padroes").insert({ versao: nova.versao.trim(), descricao: nova.descricao, layout: { titulo: nova.titulo, observacao: nova.observacao, mostrarGlosa: nova.mostrarGlosa } as never });
    if (error) { toast.error(error.message.includes("duplicate") ? "Já existe essa versão." : error.message); return; }
    toast.success(`Versão ${nova.versao} criada como rascunho.`); setNova({ ...nova, versao: "", descricao: "" }); void recarregar();
  };
  const mudar = async (p: Padrao, status: string) => {
    setOcupado(p.id);
    const { error } = status === "validado"
      ? await supabase.rpc("validar_bm_padrao", { _id: p.id })
      : await supabase.from("bm_padroes").update({ status }).eq("id", p.id);
    setOcupado(null);
    if (error) { toast.error(error.message); if (status === "validado") window.__lovableEvents?.track?.("project.bm_padrao_falhou", { etapa: "validacao" }); return; }
    if (status === "validado") window.__lovableEvents?.track?.("project.bm_padrao_validado", { versao: p.versao });
    toast.success(status === "validado" ? `Versão ${p.versao} validada e vigente.` : "Situação atualizada."); void recarregar();
  };
  const previa = async (p: Padrao) => {
    if (!medPrevia) { toast.error("Escolha uma medição para a prévia."); return; }
    setOcupado(p.id);
    try {
      const c = montarConteudoBm(await carregarDadosBm(medPrevia, p)); await baixarBmPadraoPdf(c, await hashConteudo(c), { previa: true });
      window.__lovableEvents?.track?.("project.bm_padrao_previa", { versao: p.versao });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha na prévia.");
      window.__lovableEvents?.track?.("project.bm_padrao_falhou", { etapa: "previa" });
    }
    setOcupado(null);
  };

  if (q.isError) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  return (
    <PaginaInterna embutida icone={FileText} titulo="Padrão de BM" descricao="Padrão único de BM para todos os clientes, usado nas medições geradas pelo sistema. Os BMs anexados continuam no formato original.">
      {gestor && (
        <Card className="grid gap-3 p-4 sm:grid-cols-2">
          <div className="font-semibold sm:col-span-2">Nova versão</div>
          <div><Label htmlFor="v">Versão</Label><Input id="v" placeholder="1.0" value={nova.versao} onChange={(e) => setNova({ ...nova, versao: e.target.value })} /></div>
          <div><Label htmlFor="t">Título do documento</Label><Input id="t" value={nova.titulo} onChange={(e) => setNova({ ...nova, titulo: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label htmlFor="d">O que muda nesta versão</Label><Textarea id="d" value={nova.descricao} onChange={(e) => setNova({ ...nova, descricao: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label htmlFor="o">Observação no rodapé</Label><Textarea id="o" value={nova.observacao} onChange={(e) => setNova({ ...nova, observacao: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={nova.mostrarGlosa} onChange={(e) => setNova({ ...nova, mostrarGlosa: e.target.checked })} />Mostrar glosa e SLA</label>
          <div className="sm:text-right"><Button onClick={criar}>Criar rascunho</Button></div>
        </Card>
      )}
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[280px] flex-1"><Label htmlFor="mp">Medição para a prévia</Label>
          <NativeSelect id="mp" value={medPrevia} onChange={(e) => setMedPrevia(e.target.value)}>
            <option value="">Escolha…</option>
            {(meds.data ?? []).map((m) => { const c = m.contracts as { numero_contrato: string | null; contratada: string | null } | null; return <option key={m.id} value={m.id}>{c?.numero_contrato ?? "—"} · {c?.contratada ?? "—"} · {m.competencia ?? "—"}</option>; })}
          </NativeSelect></div>
      </Card>
      {q.isLoading ? <Carregando /> : !q.data?.length ? <EstadoVazio texto="Nenhuma versão cadastrada" dica="Crie a versão 1.0, gere a prévia com uma medição real e envie para validação." /> : (
        <div className="space-y-3">{q.data.map((p) => (
          <Card key={p.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-semibold">v{p.versao}<Badge variant={p.status === "validado" ? "default" : "outline"}>{ROT[p.status] ?? p.status}</Badge></div>
              <div className="text-sm text-muted-foreground">{p.descricao || "Sem descrição"}</div>
              <div className="text-xs text-muted-foreground">Criada em {new Date(p.created_at).toLocaleString("pt-BR")}{p.validado_em ? ` · validada em ${new Date(p.validado_em).toLocaleString("pt-BR")}` : ""}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={ocupado === p.id} onClick={() => previa(p)}>{ocupado === p.id && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Prévia PDF</Button>
              {gestor && p.status === "rascunho" && <Button size="sm" variant="outline" onClick={() => mudar(p, "em_validacao")}>Enviar para validação</Button>}
              {gestor && p.status === "em_validacao" && <>
                <Button size="sm" variant="outline" onClick={() => mudar(p, "rascunho")}>Voltar a rascunho</Button>
                <Button size="sm" onClick={async () => { if (await confirmar(`Validar a versão ${p.versao}? Ela passa a ser o padrão vigente para os BMs gerados pelo sistema e não poderá mais ser editada. A versão vigente anterior fica como substituída.`)) void mudar(p, "validado"); }}>Validar</Button>
              </>}
            </div>
          </Card>
        ))}</div>
      )}
    </PaginaInterna>
  );
}
