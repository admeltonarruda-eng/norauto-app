import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3, Building2, CalendarClock, ClipboardCheck, Cog, FileText, HardHat, Receipt, Truck, Wrench,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";


// Conta linhas respeitando as regras de acesso (role × filial) do próprio usuário.
async function contar(tabela: string, filtro?: (q: any) => any): Promise<number | null> {
  let q: any = supabase.from(tabela as any).select("id", { count: "exact", head: true });
  if (filtro) q = filtro(q);
  const { count, error } = await q;
  return error ? null : count ?? 0;
}

export function VisaoGeralSistema() {
  const hoje = new Date().toISOString().slice(0, 10);
  const em90 = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
  const mes = hoje.slice(0, 7) + "-01";

  const { data } = useQuery({
    queryKey: ["visao-geral-sistema", hoje],
    staleTime: 60_000,
    queryFn: async () => {
      const [
        contratosAtivos, contratosVencendo, medAprov, medRasc, ciclosMes, nfPendentes,
        frota, semContrato, transfer, osAbertas, planosAtivos, modelos, colaboradores, docsVencidos,
        acoesAbertas, escalas, filiais,
      ] = await Promise.all([
        contar("contracts", (q) => q.eq("status", "ativo")),
        contar("contracts", (q) => q.eq("status", "ativo").eq("prazo_indeterminado", false).gte("data_vencimento", hoje).lte("data_vencimento", em90)),
        contar("measurements", (q) => q.in("status", ["enviado_fornecedor", "em_validacao_fiscal", "em_rateio_analista", "aprovacao_gestor"])),
        contar("measurements", (q) => q.eq("status", "rascunho")),
        contar("billing_cycles", (q) => q.eq("competencia", mes)),
        contar("billing_cycles", (q) => q.eq("competencia", mes).is("nf_emitida_em", null)),
        contar("manut_veiculos", (q) => q.eq("ativo", true)),
        contar("manut_veiculos", (q) => q.eq("ativo", true).is("contract_id", null).like("observacoes", "%Situação: LOCADO%")),
        contar("manut_transferencias"),
        contar("manut_os", (q) => q.is("concluida_em", null)),
        contar("manut_planos", (q) => q.eq("ativo", true)),
        contar("frota_modelos"),
        contar("sgg_colaboradores", (q) => q.eq("ativo", true)),
        contar("sgg_documentos", (q) => q.lt("validade", hoje)),
        contar("sgg_acoes", (q) => q.is("concluida_em", null)),
        contar("escalas", (q) => q.eq("ativo", true)),
        contar("filiais", (q) => q.eq("ativo", true)),
      ]);
      return {
        contratosAtivos, contratosVencendo, medAprov, medRasc, ciclosMes, nfPendentes, frota, semContrato, transfer,
        osAbertas, planosAtivos, modelos, colaboradores, docsVencidos, acoesAbertas, escalas, filiais,
      };
    },
  });
  const d = data;
  const f = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("pt-BR"));

  const modulos: { to: string; titulo: string; icon: typeof FileText; linhas: [string, number | null | undefined, boolean?][] }[] = [
    { to: "/contratos", titulo: "Contratos", icon: FileText, linhas: [["Ativos", d?.contratosAtivos], ["Vencem em 90 dias", d?.contratosVencendo, true]] },
    { to: "/medicoes", titulo: "Medições", icon: ClipboardCheck, linhas: [["Em aprovação", d?.medAprov, true], ["Provisionadas (rascunho)", d?.medRasc]] },
    { to: "/faturamento", titulo: "Faturamento", icon: Receipt, linhas: [["Ciclos do mês", d?.ciclosMes], ["NF a emitir no mês", d?.nfPendentes, true]] },
    { to: "/relatorios", titulo: "Frota e relatórios", icon: Truck, linhas: [["Veículos ativos", d?.frota], ["Contrato a vincular", d?.semContrato, true], ["Transferências", d?.transfer]] },
    { to: "/manutencao", titulo: "Manutenção", icon: Cog, linhas: [["O.S. abertas", d?.osAbertas, true], ["Planos ativos", d?.planosAtivos]] },
    { to: "/frota", titulo: "Vida útil de peças", icon: Wrench, linhas: [["Modelos cadastrados", d?.modelos]] },
    { to: "/sgg", titulo: "SGG — Segurança", icon: HardHat, linhas: [["Colaboradores", d?.colaboradores], ["Documentos vencidos", d?.docsVencidos, true], ["Ações abertas", d?.acoesAbertas, true]] },
    { to: "/escalas", titulo: "Escalas", icon: CalendarClock, linhas: [["Escalas ativas", d?.escalas]] },
    { to: "/por-filial", titulo: "Matriz e filiais", icon: Building2, linhas: [["Filiais visíveis", d?.filiais]] },
  ];

  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <BarChart3 className="h-4 w-4 text-primary" />
        <h2 className="font-display text-lg font-semibold">Visão geral do sistema</h2>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {modulos.map((m) => (
          <Link key={m.to} to={m.to} className="group">
            <Card className="h-full p-3 transition-colors group-hover:border-primary">
              <div className="mb-2 flex items-center gap-2 font-semibold text-primary">
                <m.icon className="h-4 w-4" /> {m.titulo}
              </div>
              <div className="space-y-1">
                {m.linhas.map(([rot, n, alerta]) => (
                  <div key={rot} className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{rot}</span>
                    <span className={alerta && (n ?? 0) > 0 ? "font-bold text-destructive" : "font-semibold"}>{f(n)}</span>
                  </div>
                ))}
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </section>
  );
}

