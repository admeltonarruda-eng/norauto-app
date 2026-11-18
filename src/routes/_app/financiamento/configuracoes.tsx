import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { usePermissoes } from "@/hooks/use-permissoes";
import { useCarteira, useInvalidarFinan, dataBr } from "@/components/financiamento/dados";
import { useCredores } from "@/components/financiamento/Importacao";
import { CAMPO_LABEL, normCredor, type CamposContrato } from "@/lib/financiamento-leitura";

export const Route = createFileRoute("/_app/financiamento/configuracoes")({
  component: Configuracoes,
  head: () => ({
    meta: [
      { title: "Configurações · Financiamento | Norauto" },
      { name: "description", content: "Bancos e modelos de leitura aprendidos, tolerâncias de conciliação, antecedência dos alertas e custo de oportunidade." },
      { property: "og:title", content: "Configurações · Financiamento | Norauto" },
      { property: "og:description", content: "Bancos, tolerâncias e regras de alerta do módulo de financiamento." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Configuracoes() {
  const { config } = useCarteira();
  const { pode } = usePermissoes();
  const inval = useInvalidarFinan();
  const credores = useCredores();
  const podeAdm = pode("financiamento", "aprovar");
  const [f, setF] = useState({ tol_valor: "1", tol_pct_ajuste: "2", tol_dias: "3", tol_arredondamento: "0,05", dias_aviso: "7", taxa_oportunidade_aa: "" });
  useEffect(() => {
    if (config) setF({
      tol_valor: String(config.tol_valor).replace(".", ","), tol_pct_ajuste: String(Number(config.tol_pct_ajuste) * 100).replace(".", ","), tol_dias: String(config.tol_dias),
      tol_arredondamento: String(config.tol_arredondamento).replace(".", ","), dias_aviso: String(config.dias_aviso), taxa_oportunidade_aa: config.taxa_oportunidade_aa == null ? "" : String(Math.round(Number(config.taxa_oportunidade_aa) * 1e4) / 100).replace(".", ","),
    });
  }, [config]);
  const n = (s: string) => Number(s.replace(",", "."));
  const salvar = async () => {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("fin_financ_config").upsert({
      id: 1, tol_valor: n(f.tol_valor), tol_pct_ajuste: n(f.tol_pct_ajuste) / 100, tol_dias: Math.round(n(f.tol_dias)), tol_arredondamento: n(f.tol_arredondamento), dias_aviso: Math.round(n(f.dias_aviso)),
      taxa_oportunidade_aa: f.taxa_oportunidade_aa.trim() ? n(f.taxa_oportunidade_aa) / 100 : null, atualizado_por: u.user?.id ?? null, atualizado_em: new Date().toISOString(),
    });
    if (error) return toast.error(error.message);
    toast.success("Configurações salvas."); await inval();
  };
  const [novo, setNovo] = useState("");
  const addBanco = async () => {
    if (!novo.trim()) return;
    const { error } = await supabase.from("fin_credores").insert({ codigo: normCredor(novo), nome: novo.trim(), agente_financeiro: novo.trim() });
    if (error) return toast.error(error.code === "23505" ? "Banco já cadastrado." : error.message);
    setNovo(""); credores.refetch();
  };
  const atualizarBanco = async (id: string, campo: "programa_repasse" | "conta_debito" | "nome", valor: string) => {
    const patch = campo === "nome" ? { nome: valor || "—" } : campo === "programa_repasse" ? { programa_repasse: valor || null } : { conta_debito: valor || null };
    const { error } = await supabase.from("fin_credores").update(patch).eq("id", id);
    if (error) toast.error(error.message); else credores.refetch();
  };
  const campo = (k: keyof typeof f, label: string, sub: string) => (
    <div><Label>{label}</Label><Input disabled={!podeAdm} inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /><p className="mt-1 text-xs text-muted-foreground">{sub}</p></div>
  );
  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <h3 className="text-sm font-semibold">Tolerâncias e alertas</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {campo("tol_valor", "Tolerância de valor (R$)", "Diferença até este valor concilia direto.")}
          {campo("tol_pct_ajuste", "Faixa de ajuste (%)", "Acima do valor e até este % da parcela: conciliado com ajuste.")}
          {campo("tol_dias", "Tolerância de data (dias)", "Pagamento até estes dias após o vencimento.")}
          {campo("tol_arredondamento", "Arredondamento do saldo final (R$)", "O cronograma precisa fechar em zero dentro deste valor.")}
          {campo("dias_aviso", "Aviso de vencimento (dias)", "Antecedência do alerta de parcela vencendo.")}
          {campo("taxa_oportunidade_aa", "Custo de oportunidade (% a.a.)", "Contratos com custo acima disso geram alerta de quitação vantajosa.")}
        </div>
        {podeAdm ? <Button onClick={salvar}>Salvar</Button> : <p className="text-xs text-muted-foreground">Somente quem tem "Aprovar/executar" em Financiamento altera estes valores.</p>}
        {config?.atualizado_em && <p className="text-xs text-muted-foreground">Última alteração em {dataBr(config.atualizado_em)}.</p>}
      </Card>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Bancos e modelos de leitura</h3>
          {pode("financiamento", "editar") && <div className="flex gap-2"><Input className="h-9 w-56" placeholder="Nome do banco" value={novo} onChange={(e) => setNovo(e.target.value)} /><Button size="sm" variant="outline" onClick={addBanco}><Plus className="mr-1 h-4 w-4" />Banco</Button></div>}
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Banco</TableHead><TableHead>Programa de repasse</TableHead><TableHead>Conta de débito</TableHead><TableHead>Modelo aprendido</TableHead></TableRow></TableHeader>
            <TableBody>
              {(credores.data ?? []).map((c) => {
                const l = (c.layout ?? {}) as { leitor?: string; confirmacoes?: number; corrigidos?: Record<string, number>; ultima?: string };
                const top = Object.entries(l.corrigidos ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
                return (
                  <TableRow key={c.id}>
                    <TableCell><Input className="h-8" defaultValue={c.nome} disabled={!pode("financiamento", "editar")} onBlur={(e) => e.target.value !== c.nome && atualizarBanco(c.id, "nome", e.target.value)} /><div className="text-xs text-muted-foreground">{c.codigo}</div></TableCell>
                    <TableCell><Input className="h-8" defaultValue={c.programa_repasse ?? ""} disabled={!pode("financiamento", "editar")} onBlur={(e) => e.target.value !== (c.programa_repasse ?? "") && atualizarBanco(c.id, "programa_repasse", e.target.value)} /></TableCell>
                    <TableCell><Input className="h-8" defaultValue={c.conta_debito ?? ""} disabled={!pode("financiamento", "editar")} onBlur={(e) => e.target.value !== (c.conta_debito ?? "") && atualizarBanco(c.id, "conta_debito", e.target.value)} /></TableCell>
                    <TableCell className="text-xs">
                      {l.confirmacoes ? <>{l.leitor === "ia" ? "Leitura assistida" : "Modelo do banco"} · {l.confirmacoes} importação(ões) confirmada(s){l.ultima ? ` · última ${dataBr(l.ultima)}` : ""}
                        {top.length > 0 && <div className="text-muted-foreground">Mais corrigidos: {top.map(([k, q]) => `${CAMPO_LABEL[k as keyof CamposContrato] ?? k} (${q})`).join(", ")}</div>}</> : <span className="text-muted-foreground">Ainda sem importações</span>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">Cada importação confirmada ensina o sistema: os campos que você costuma corrigir num banco passam a aparecer com confiança baixa e a leitura assistida recebe essas dicas na próxima vez.</p>
      </Card>
      <Card className="p-4 text-sm text-muted-foreground">
        Permissões: "Ver" consulta a carteira; "Incluir/editar" importa, registra pagamentos e trata divergências; "Excluir" remove registros; "Aprovar/executar" altera tolerâncias. Configure por perfil ou usuário em Usuários e permissões.
      </Card>
    </div>
  );
}
