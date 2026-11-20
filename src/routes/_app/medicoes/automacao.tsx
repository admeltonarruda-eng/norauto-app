import { createFileRoute, Link } from "@tanstack/react-router";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Carregando } from "@/components/EstadosLista";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { DataTable, FilterBar, type Coluna } from "@/components/dados";
import { Bot, CalendarClock, Loader2, Mail, MailWarning, Play } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { hojeIso, diffDias } from "@/lib/billing-status";
import { decidirEnvio, decidirGeracao, medicaoDoCiclo, type MedLike } from "@/lib/auto-measurement";
import { runMeasurementAutomationNow } from "@/lib/measurement-automation.functions";
import { EMAIL_ENVIO_ATIVO } from "@/lib/email-config";
import { brl, fmtData } from "@/lib/panel-filters";

export const Route = createFileRoute("/_app/medicoes/automacao")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Medições automáticas | Norauto" },
      { name: "description", content: "Geração automática das medições do mês e envio do fechamento por e-mail na data prevista." },
      { property: "og:title", content: "Medições automáticas | Norauto" },
      { property: "og:description", content: "Próximos fechamentos, medições geradas e envios por e-mail ao cliente." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const STATUS: Record<string, { label: string; cls: string }> = {
  enviar: { label: "Pronta para envio", cls: "bg-success text-success-foreground" },
  enviado: { label: "Enviado", cls: "bg-success text-success-foreground" },
  ja_enviado: { label: "Enviado", cls: "bg-success text-success-foreground" },
  aguardando_liberacao: { label: "Aguardando gerente geral", cls: "bg-warning text-warning-foreground" },
  reter: { label: "Retido", cls: "bg-warning text-warning-foreground" },
  retido: { label: "Retido", cls: "bg-warning text-warning-foreground" },
  sem_destinatario: { label: "Sem e-mail do cliente", cls: "bg-destructive text-destructive-foreground" },
  aguardando_email: { label: "Aguardando e-mail", cls: "bg-secondary text-secondary-foreground" },
  falhou: { label: "Falhou", cls: "bg-destructive text-destructive-foreground" },
  aguardar: { label: "Agendado", cls: "bg-secondary text-secondary-foreground" },
  desligado: { label: "Envio manual", cls: "bg-muted text-muted-foreground" },
  fora_janela: { label: "Envio manual", cls: "bg-muted text-muted-foreground" },
};

function Page() {
  const { isAnyRole } = useAuth();
  const canRun = isAnyRole(["admin", "gestor"]);
  const qc = useQueryClient();
  const run = useServerFn(runMeasurementAutomationNow);
  const hoje = hojeIso();
  const ate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const desde = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);

  const data = useQuery({
    queryKey: ["automacao", hoje],
    queryFn: async () => {
      const [cy, lock, disp, lib] = await Promise.all([
        supabase.from("billing_cycles")
          .select("id,contract_id,front_id,periodo_inicio,periodo_fim,bmm_previsto,bmm_enviado_em,measurement_id,billing_fronts(nome,ativo,envio_automatico,envio_automatico_desde,email_cliente,email_copia_interna),contracts(numero_contrato,contratada)")
          .gte("bmm_previsto", desde).lte("bmm_previsto", ate).order("bmm_previsto").limit(1000),
        supabase.from("automation_locks").select("last_run_at,last_result").eq("name", "medicoes-automaticas").maybeSingle(),
        supabase.from("measurement_dispatches").select("id,billing_cycle_id,status,motivo,destinatarios,enviado_em,updated_at,contracts(numero_contrato,contratada)").order("updated_at", { ascending: false }).limit(50),
        supabase.from("bm_send_approvals").select("measurement_id,decisao,valor_liquido_aprovado,motivo"),
      ]);
      if (lib.error) throw lib.error;
      if (cy.error) throw cy.error;
      const ids = [...new Set((cy.data ?? []).map((c) => c.contract_id))];
      const meds = ids.length
        ? await supabase.from("measurements").select("id,contract_id,status,periodo_inicio,periodo_fim,valor_bruto,valor_liquido,competencia,origem").in("contract_id", ids)
        : { data: [], error: null };
      if (meds.error) throw meds.error;
      return { cycles: cy.data ?? [], lock: lock.data, dispatches: disp.data ?? [], meds: meds.data ?? [], liberacoes: lib.data ?? [] };
    },
  });

  const linhas = useMemo(() => {
    if (!data.data) return [];
    const { cycles, meds, liberacoes } = data.data;
    const libPorMed = new Map(liberacoes.map((l) => [l.measurement_id, l]));
    const frentes = new Map<string, number>();
    for (const c of cycles) if (c.billing_fronts?.ativo) frentes.set(c.contract_id, (frentes.get(c.contract_id) ?? 0) + 1);
    return cycles
      .filter((c) => c.billing_fronts?.ativo && (!c.bmm_enviado_em || diffDias(c.bmm_enviado_em, hoje) >= -7))
      .map((c) => {
        const ms = meds.filter((m) => m.contract_id === c.contract_id) as (MedLike & { valor_liquido: number })[];
        const medicao = medicaoDoCiclo(c, ms) as (MedLike & { valor_liquido: number }) | null;
        const liberacao = medicao ? libPorMed.get(medicao.id) ?? null : null;
        const envio = decidirEnvio({ cycle: c, front: c.billing_fronts!, medicao, liberacao, frentesAtivasNoContrato: frentes.get(c.contract_id) ?? 1, hoje });
        const geracao = decidirGeracao(c, ms, hoje);
        return { c, medicao, envio, geracao };
      });
  }, [data.data, hoje]);

  const [busca, setBusca] = useState(""); const [de, setDe] = useState(""); const [ateF, setAteF] = useState(""); const [sit, setSit] = useState("");
  const [buscaH, setBuscaH] = useState(""); const [stH, setStH] = useState("");
  type LP = (typeof linhas)[number];
  const dataFech = (l: LP) => (l.c.bmm_enviado_em ?? l.c.bmm_previsto ?? "").slice(0, 10);
  const linhasVis = linhas.filter((l) => {
    const d = dataFech(l); if (de && d < de) return false; if (ateF && d > ateF) return false; if (sit && l.envio.acao !== sit) return false;
    const t = busca.trim().toLowerCase();
    return !t || `${l.c.contracts?.contratada ?? ""} ${l.c.contracts?.numero_contrato ?? ""} ${l.c.billing_fronts?.nome ?? ""}`.toLowerCase().includes(t);
  });
  const pill = (k: string) => <Badge className={`rounded-full ${STATUS[k]?.cls ?? ""}`}>{STATUS[k]?.label ?? k}</Badge>;
  const valorMed = (l: LP) => (l.medicao ? Number(l.medicao.valor_liquido) || Number(l.medicao.valor_bruto) || 0 : null);
  const colProx: Coluna<LP>[] = [
    { id: "fechamento", titulo: "Fechamento", valor: dataFech, celula: ({ c }) => <span className="whitespace-nowrap">{fmtData(c.bmm_enviado_em ?? c.bmm_previsto)}</span> },
    { id: "cliente", titulo: "Cliente / frente", valor: ({ c }) => c.contracts?.contratada ?? "", celula: ({ c }) => <><div className="font-medium">{c.contracts?.contratada}</div><div className="text-xs text-muted-foreground">{c.contracts?.numero_contrato} · {c.billing_fronts?.nome}</div></> },
    { id: "medicao", titulo: "Medição", valor: ({ medicao }) => medicao?.competencia ?? "", celula: ({ medicao, geracao }) => <span className="text-xs">
      {medicao ? <Link to="/medicoes/$id" params={{ id: medicao.id }} className="text-primary hover:underline">{medicao.competencia} · {medicao.status.replace(/_/g, " ")}</Link> : "—"}
      {medicao?.origem === "automatico" && <div className="text-muted-foreground">gerada automaticamente</div>}
      {medicao?.origem === "importado" && <div className="text-muted-foreground">importada do boletim</div>}
      {geracao.acao !== "nada" && <div className="text-primary">{geracao.motivo}</div>}</span> },
    { id: "valor", titulo: "Valor", numero: true, valor: valorMed, celula: (l) => (valorMed(l) == null ? "—" : brl(valorMed(l)!)) },
    { id: "situacao", titulo: "Situação", valor: (l) => STATUS[l.envio.acao]?.label ?? l.envio.acao, celula: (l) => pill(l.envio.acao) },
    { id: "envio", titulo: "Envio", detalhe: true, valor: ({ c, envio }) => (c.billing_fronts?.envio_automatico ? `${envio.destinatarios.length} destinatário(s)` : "Manual"), celula: ({ c, envio }) => (c.billing_fronts?.envio_automatico ? <span className="flex items-center gap-1 text-xs"><Mail className="h-3.5 w-3.5" />{envio.destinatarios.length} destinatário(s)</span> : "Manual") },
    { id: "motivo", titulo: "Motivo da situação", detalhe: true, valor: (l) => l.envio.motivo, celula: (l) => <span className="text-xs text-muted-foreground">{l.envio.motivo}</span> },
  ];
  type DH = NonNullable<typeof data.data>["dispatches"][number];
  const histVis = (data.data?.dispatches ?? []).filter((d) => (!stH || d.status === stH) && (!buscaH || `${d.contracts?.contratada ?? ""} ${d.motivo ?? ""}`.toLowerCase().includes(buscaH.toLowerCase())));
  const colHist: Coluna<DH>[] = [
    { id: "data", titulo: "Data", valor: (d) => d.enviado_em ?? d.updated_at, celula: (d) => <span className="whitespace-nowrap text-xs">{new Date(d.enviado_em ?? d.updated_at).toLocaleString("pt-BR")}</span> },
    { id: "cliente", titulo: "Cliente", valor: (d) => d.contracts?.contratada ?? "", celula: (d) => <span className="font-medium">{d.contracts?.contratada}</span> },
    { id: "status", titulo: "Status", valor: (d) => STATUS[d.status]?.label ?? d.status, celula: (d) => pill(d.status) },
    { id: "motivo", titulo: "Motivo", valor: (d) => d.motivo ?? "", celula: (d) => <span className="text-xs text-muted-foreground">{d.motivo}</span> },
  ];
  const exec = useMutation({
    mutationFn: () => run(),
    onSuccess: (r) => {
      if (!r.executado) toast.info(r.motivo ?? "O robô já está em execução.");
      else toast.success(`Robô executado: ${r.geradas + r.preenchidas} medição(ões) gerada(s), ${r.enviadas} enviada(s), ${r.retidas} retida(s).`);
      if (r.falhas.length) toast.error(r.falhas.slice(0, 3).join(" · "));
      qc.invalidateQueries({ queryKey: ["automacao"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao executar"),
  });

  const lr = data.data?.lock?.last_result as { geradas?: number; preenchidas?: number; enviadas?: number; retidas?: number } | null | undefined;
  const autoLigadas = new Set(linhas.filter((l) => l.c.billing_fronts?.envio_automatico).map((l) => l.c.front_id)).size;
  const kpi = {
    hoje: linhas.filter((l) => l.envio.acao === "enviar").length,
    retidas: linhas.filter((l) => l.envio.acao === "reter").length,
    liberar: linhas.filter((l) => l.envio.acao === "aguardando_liberacao").length,
    semEmail: linhas.filter((l) => l.envio.acao === "sem_destinatario").length,
    gerar: linhas.filter((l) => l.geracao.acao !== "nada").length,
  };

  return (
    <PaginaInterna
      embutida
      icone={Bot}
      titulo="Medições automáticas"
      descricao={<>
            Todo dia o robô cria o rascunho da medição até 5 dias antes do fechamento, repetindo o valor do último mês aprovado, e envia o fechamento por e-mail ao cliente (com cópia interna) na data do BMM — somente se a medição estiver aprovada pelo gestor e o envio do BM aprovado pelo gerente geral.
</>}
      acoes={canRun && (
          <Button onClick={() => exec.mutate()} disabled={exec.isPending}>
            {exec.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Play className="mr-1.5 h-4 w-4" />}Executar agora
          </Button>
        )}
    >

      {!EMAIL_ENVIO_ATIVO && (
        <Card className="flex gap-3 border-warning/60 bg-warning/10 p-4 text-sm">
          <MailWarning className="mt-0.5 h-5 w-5 shrink-0" />
          <p>O envio de e-mail ainda não está ativo: falta configurar o domínio de envio. Até lá, as medições continuam sendo geradas e os fechamentos aprovados ficam marcados como “Aguardando e-mail”.</p>
        </Card>
      )}

      {data.error && <QueryErrorCard error={data.error} onRetry={() => data.refetch()} />}

      <FaixaKpis id="routes-app-medicoes-automacao-tsx-144">
        <Kpi label="Frentes com envio automático" value={autoLigadas} />
        <Kpi label="Prontas para envio" value={kpi.hoje} />
        <Kpi label="Aguardando gerente geral" value={kpi.liberar} />
        <Kpi label="Retidas (não aprovadas)" value={kpi.retidas} />
        <Kpi label="Sem e-mail do cliente" value={kpi.semEmail} />
        <Kpi label="Rascunhos a gerar" value={kpi.gerar} />
      </FaixaKpis>
      <p className="text-xs text-muted-foreground">
        Última execução: {data.data?.lock?.last_run_at ? new Date(data.data.lock.last_run_at).toLocaleString("pt-BR") : "ainda não executado"}
        {lr ? ` · ${(lr.geradas ?? 0) + (lr.preenchidas ?? 0)} gerada(s), ${lr.enviadas ?? 0} enviada(s), ${lr.retidas ?? 0} retida(s)` : ""}
        . Para ligar o envio de uma frente, abra o contrato → Frentes de faturamento → editar.
      </p>

      <Card className="p-0">
        <div className="flex items-center gap-2 border-b p-4"><CalendarClock className="h-4 w-4 text-primary" /><h2 className="text-lg">Próximos fechamentos</h2></div>
        <div className="space-y-2 p-3">
          <FilterBar busca={{ value: busca, onChange: setBusca, placeholder: "Buscar cliente, contrato ou frente" }}
            periodo={{ de, ate: ateF, onChange: (d, a) => { setDe(d); setAteF(a); } }}
            status={{ value: sit, onChange: setSit, rotulo: "Situação", opcoes: [{ value: "", label: "Todas as situações" }, ...[...new Set(linhas.map((l) => l.envio.acao))].map((k) => ({ value: k, label: STATUS[k]?.label ?? k }))] }}
            ativos={[busca, de || ateF, sit].filter(Boolean).length} onLimpar={() => { setBusca(""); setDe(""); setAteF(""); setSit(""); }} />
          <DataTable linhas={linhasVis} colunas={colProx} chave={(l) => l.c.id} carregando={data.isLoading} ordemInicial={{ coluna: "fechamento", direcao: "asc" }}
            exportar={{ arquivo: "medicoes_proximos_fechamentos", titulo: "Próximos fechamentos" }} tituloDetalhe={(l) => `${l.c.contracts?.contratada ?? "Fechamento"} · ${l.c.billing_fronts?.nome ?? ""}`}
            visoes={{ id: "medicoes.automacao.proximos", estado: { busca, de, ate: ateF, sit }, aplicar: (e) => { setBusca((e.busca as string) ?? ""); setDe((e.de as string) ?? ""); setAteF((e.ate as string) ?? ""); setSit((e.sit as string) ?? ""); } }}
            textoVazio="Nenhum fechamento nos próximos 30 dias." />
        </div>
      </Card>

      <Card className="p-0">
        <div className="border-b p-4"><h2 className="text-lg">Histórico de envios</h2></div>
        <div className="space-y-2 p-3">
          <FilterBar busca={{ value: buscaH, onChange: setBuscaH, placeholder: "Buscar cliente ou motivo" }}
            status={{ value: stH, onChange: setStH, opcoes: [{ value: "", label: "Todos os status" }, ...[...new Set((data.data?.dispatches ?? []).map((d) => d.status))].map((k) => ({ value: k, label: STATUS[k]?.label ?? k }))] }}
            ativos={(buscaH ? 1 : 0) + (stH ? 1 : 0)} onLimpar={() => { setBuscaH(""); setStH(""); }} />
          <DataTable linhas={histVis} colunas={colHist} chave={(d) => d.id} carregando={data.isLoading} ordemInicial={{ coluna: "data", direcao: "desc" }}
            exportar={{ arquivo: "medicoes_historico_envios", titulo: "Histórico de envios" }}
            visoes={{ id: "medicoes.automacao.historico", estado: { buscaH, stH }, aplicar: (e) => { setBuscaH((e.buscaH as string) ?? ""); setStH((e.stH as string) ?? ""); } }}
            textoVazio="Nenhum envio registrado ainda." />
        </div>
      </Card>
    </PaginaInterna>
  );
}

function Kpi({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-2xl font-bold">{value}</div>
    </Card>
  );
}
