import { usePermissoes } from "@/hooks/use-permissoes";
import { useMemo, useState } from "react";
import { confirmar } from "@/components/Confirmar";
import { EstadoVazio } from "@/components/EstadosLista";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CalendarPlus, FilePlus2, Loader2, Percent, Trash2, UserCog, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { provisionMeasurements } from "@/lib/provisioning.functions";
import { faturadoAcumulado, fimDoPrazo, valorContratado } from "@/lib/contract-revenue";
import { ALERTA_LABEL, saldoDoContrato, somaAditivos, type AlertaSaldo } from "@/lib/contract-balance";
import { isEmAprovacao } from "@/lib/measurement-finance";
import { hojeIso } from "@/lib/billing-status";
import { brl, fmtData } from "@/lib/panel-filters";
import { cn } from "@/lib/utils";

type Contract = {
  id: string;
  data_inicio: string;
  data_vencimento: string;
  termino_aditivo_vigente: string | null;
  prazo_indeterminado: boolean;
  vigencia_meses: number | null;
  gestor_id: string | null;
  fiscal_id: string | null;
  analista_id: string | null;
  proximo_reajuste: string | null;
  indice_reajuste: string | null;
};

const ALERTA_TONE: Record<AlertaSaldo, string> = {
  sem_saldo: "border-destructive/60 bg-destructive/10",
  insuficiente: "border-warning/60 bg-warning/10",
  baixo: "border-warning/60 bg-warning/10",
  ok: "border-success/40 bg-success/10",
  sem_valor: "border-border bg-muted/40",
};

const TIPO_LABEL: Record<string, string> = { prazo: "Prazo", valor: "Valor", prazo_valor: "Prazo e valor" };
const pct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(1).replace(".", ",")}%`);

/** Gestão do contrato: saldo físico × financeiro, aprovisionamento sob demanda, responsáveis, aditivos e reajustes. */
export function ContractManagementPanel({ contract }: { contract: Contract }) {
  const id = contract.id;
  const { isAnyRole } = useAuth();
  const { pode } = usePermissoes();
  const canEdit = isAnyRole(["admin", "gestor"]) && pode("contratos", "editar");
  const canDelete = isAnyRole(["admin", "gestor"]) && pode("contratos", "excluir");
  const canApprove = isAnyRole(["admin", "gestor"]) && pode("contratos", "aprovar");
  const qc = useQueryClient();
  const hoje = hojeIso();

  const q = useQuery({
    queryKey: ["contract-mgmt", id],
    queryFn: async () => {
      // Todas as páginas: totais do contrato nunca podem ser cortados no limite de 1.000 linhas.
      const [qqp, fronts, meds, cycles, aditivos, reajustes] = await Promise.all([
        buscarTodas((a, b) => supabase.from("qqp_items").select("quantidade_contratada,quantidade_aditivo,preco_unitario,preco_unitario_aditivo").eq("contract_id", id).order("id").range(a, b)),
        buscarTodas((a, b) => supabase.from("billing_fronts").select("valor_mensal_medio,valor_contratual,ativo").eq("contract_id", id).order("id").range(a, b)),
        buscarTodas((a, b) => supabase.from("measurements").select("id,status,valor_bruto,valor_liquido").eq("contract_id", id).order("id").range(a, b)),
        buscarTodas((a, b) => supabase.from("billing_cycles").select("nf_emitida_em,valor_faturado,measurement_id").eq("contract_id", id).order("id").range(a, b)),
        buscarTodas((a, b) => supabase.from("contract_amendments").select("*").eq("contract_id", id).order("data_assinatura", { ascending: false }).order("id").range(a, b)),
        buscarTodas((a, b) => supabase.from("contract_readjustments").select("*").eq("contract_id", id).order("data_aplicacao", { ascending: false }).order("id").range(a, b)),
      ]);
      return { qqp, fronts, meds, cycles, aditivos, reajustes };
    },
  });

  const calc = useMemo(() => {
    const d = q.data;
    if (!d) return null;
    const qqpTotal = d.qqp.reduce((s, r) => s + Number(r.quantidade_contratada || 0) * Number(r.preco_unitario || 0) + Number(r.quantidade_aditivo || 0) * Number(r.preco_unitario_aditivo ?? r.preco_unitario ?? 0), 0);
    const mensalRef = d.fronts.filter((f) => f.ativo).reduce((s, f) => s + (Number(f.valor_mensal_medio ?? f.valor_contratual ?? 0) || 0), 0);
    const base = valorContratado(contract, qqpTotal, mensalRef);
    const medById = new Map(d.meds.map((m) => [m.id, m]));
    const faturado = faturadoAcumulado(d.cycles.map((c) => ({ ...c, valor_medicao: c.measurement_id ? medById.get(c.measurement_id)?.valor_liquido ?? null : null })));
    const aprovado = d.meds.filter((m) => m.status === "aprovado").reduce((s, m) => s + Number(m.valor_liquido || 0), 0);
    const emAprov = d.meds.filter((m) => isEmAprovacao(m.status)).reduce((s, m) => s + Number(m.valor_liquido || 0), 0);
    const prov = d.meds.filter((m) => m.status === "rascunho");
    const aditivosValor = somaAditivos(d.aditivos);
    const s = saldoDoContrato({
      contratadoBase: base.valor, aditivosValor, aprovadoLiquido: aprovado, emAprovacaoLiquido: emAprov,
      provisionado: prov.reduce((x, m) => x + Number(m.valor_bruto || 0), 0), faturado, mensalRef, fimPrazo: fimDoPrazo(contract), hoje,
    });
    return { s, base, aditivosValor, aprovado, emAprov, faturado, mensalRef, mesesProv: prov.length };
  }, [q.data, contract, hoje]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["contract-mgmt", id] });
    qc.invalidateQueries({ queryKey: ["contract", id] });
    qc.invalidateQueries({ queryKey: ["measurements", id] });
  };

  return (
    <div className="space-y-4">
      {calc && <SaldoCard calc={calc} />}
      <div className="grid gap-4 lg:grid-cols-2">
        <ProvisionCard contractId={id} canEdit={canEdit} mensalRef={calc?.mensalRef ?? 0} fim={fimDoPrazo(contract)} onDone={invalidate} />
        <ResponsaveisCard contract={contract} canEdit={canEdit} onDone={invalidate} />
      </div>
      <AditivosCard contractId={id} canEdit={canEdit} canDelete={canDelete} aditivos={q.data?.aditivos ?? []} onDone={invalidate} />
      <ReajustesCard contract={contract} canEdit={canApprove} reajustes={q.data?.reajustes ?? []} mensalRef={calc?.mensalRef ?? 0} onDone={invalidate} />
    </div>
  );
}

function SaldoCard({ calc }: { calc: { s: ReturnType<typeof saldoDoContrato>; base: { valor: number; origem: string }; aditivosValor: number; aprovado: number; emAprov: number; faturado: number; mensalRef: number; mesesProv: number } }) {
  const { s } = calc;
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">Saldo do contrato</h2>
        </div>
        <div className="text-right text-sm">
          <div className="text-xs text-muted-foreground">Valor atual</div>
          <div className="font-display text-xl font-semibold">{brl(s.valorAtual)}</div>
          <div className="text-2xs text-muted-foreground">
            {brl(calc.base.valor)} {calc.base.origem === "qqp" ? "(QQP)" : "(mensal × vigência)"}{calc.aditivosValor ? ` ${calc.aditivosValor > 0 ? "+" : "−"} ${brl(Math.abs(calc.aditivosValor))} de aditivos` : ""}
          </div>
        </div>
      </div>

      <div className={cn("flex gap-3 rounded-lg border p-3 text-sm", ALERTA_TONE[s.alerta])}>
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <strong>{ALERTA_LABEL[s.alerta]}.</strong>{" "}
          {s.alerta === "sem_valor" && "Cadastre a tabela QQP ou o valor mensal nas frentes de faturamento."}
          {s.alerta !== "sem_valor" && s.mesesCobertos != null && (
            <>Disponível {brl(s.disponivel)} cobre cerca de <strong>{s.mesesCobertos.toFixed(1).replace(".", ",")} mês(es)</strong> no valor mensal de {brl(calc.mensalRef)}</>
          )}
          {s.mesesRestantes != null && s.mesesRestantes > 0 && <> · faltam {s.mesesRestantes} mês(es) de prazo{s.folga != null && s.folga < 0 ? `, faltarão ${brl(-s.folga)}` : ""}.</>}
          {s.mesesRestantes === 0 && " · prazo encerrado."}
          {s.mesesRestantes == null && " · prazo indeterminado."}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <SaldoBox titulo="Saldo físico (medido aprovado)" saldo={s.saldoFisico} consumido={calc.aprovado} pctv={s.consumoFisicoPct} extra={calc.emAprov > 0 ? `${brl(calc.emAprov)} em aprovação · disponível ${brl(s.disponivel)}` : `disponível ${brl(s.disponivel)}`} />
        <SaldoBox titulo="Saldo financeiro (faturado)" saldo={s.saldoFinanceiro} consumido={calc.faturado} pctv={s.consumoFinanceiroPct} extra="notas emitidas no Faturamento" />
      </div>
      <p className="text-xs text-muted-foreground">
        Provisionado: {calc.mesesProv} mês(es) em rascunho somando {brl(s.provisionado)} — não entra no saldo até ser medido e aprovado.
      </p>
    </Card>
  );
}

function SaldoBox({ titulo, saldo, consumido, pctv, extra }: { titulo: string; saldo: number; consumido: number; pctv: number | null; extra: string }) {
  return (
    <div className="rounded-lg border p-4">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{titulo}</div>
      <div className={cn("mt-1 font-display text-2xl font-semibold", saldo < 0 && "text-destructive")}>{brl(saldo)}</div>
      <div className="mt-2 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, (pctv ?? 0) * 100))}%` }} /></div>
      <div className="mt-1 text-xs text-muted-foreground">Consumido {brl(consumido)} ({pct(pctv)})</div>
      <div className="text-xs text-muted-foreground">{extra}</div>
    </div>
  );
}

function ProvisionCard({ contractId, canEdit, mensalRef, fim, onDone }: { contractId: string; canEdit: boolean; mensalRef: number; fim: string | null; onDone: () => void }) {
  const run = useServerFn(provisionMeasurements);
  const [desde, setDesde] = useState(() => `${hojeIso().slice(0, 7)}-01`);
  const [ate, setAte] = useState<"hoje" | "fim">("fim");
  const [valor, setValor] = useState<"mensal" | "zero">("mensal");
  const m = useMutation({
    mutationFn: () => run({ data: { contractId, desde, ate, valor } }),
    onSuccess: (r) => {
      const erro = r.results.find((x) => x.erro)?.erro;
      if (erro) toast.error(erro);
      else toast.success(r.totalCriadas > 0 ? `${r.totalCriadas} mês(es) provisionado(s)` : "Nenhum mês novo — os meses desse período já existem");
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card className="space-y-3 p-5">
      <div className="flex items-center gap-2"><CalendarPlus className="h-5 w-5 text-primary" /><h3 className="font-semibold">Aprovisionamento</h3></div>
      <p className="text-sm text-muted-foreground">Cria os meses do contrato em rascunho, somente quando você pedir. Meses já existentes não são alterados.</p>
      {canEdit ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1"><Label className="text-xs">A partir de</Label><Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></div>
          <div className="space-y-1">
            <Label className="text-xs">Até</Label>
            <Select value={ate} onValueChange={(v) => setAte(v as "hoje" | "fim")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="fim">Fim do prazo{fim ? ` (${fmtData(fim)})` : " (12 meses)"}</SelectItem>
                <SelectItem value="hoje">Mês atual</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Valor</Label>
            <Select value={valor} onValueChange={(v) => setValor(v as "mensal" | "zero")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="mensal">Mensal de referência ({brl(mensalRef)})</SelectItem>
                <SelectItem value="zero">Zerado</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button className="sm:col-span-3" disabled={m.isPending || !desde} onClick={() => m.mutate()}>
            {m.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CalendarPlus className="mr-1.5 h-4 w-4" />}Provisionar meses
          </Button>
        </div>
      ) : <p className="text-xs text-muted-foreground">Somente administradores e gestores podem provisionar.</p>}
    </Card>
  );
}

function ResponsaveisCard({ contract, canEdit, onDone }: { contract: Contract; canEdit: boolean; onDone: () => void }) {
  const people = useQuery({
    queryKey: ["people-roles"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [p, r] = await Promise.all([
        supabase.from("profiles").select("id,full_name,email").order("full_name"),
        supabase.from("user_roles").select("user_id,role"),
      ]);
      if (p.error) throw p.error;
      const roles = new Map<string, string[]>();
      (r.data ?? []).forEach((x) => roles.set(x.user_id, [...(roles.get(x.user_id) ?? []), x.role]));
      return (p.data ?? []).map((x) => ({ ...x, roles: roles.get(x.id) ?? [] }));
    },
  });
  const save = useMutation({
    mutationFn: async (patch: Partial<Pick<Contract, "gestor_id" | "fiscal_id" | "analista_id">>) => {
      const { error } = await supabase.from("contracts").update(patch).eq("id", contract.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { toast.success("Responsável atualizado"); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const campos: { key: "gestor_id" | "fiscal_id" | "analista_id"; label: string; role: string }[] = [
    { key: "gestor_id", label: "Gestor", role: "gestor" },
    { key: "fiscal_id", label: "Fiscal", role: "fiscal" },
    { key: "analista_id", label: "Analista", role: "analista" },
  ];
  const lista = people.data ?? [];
  return (
    <Card className="space-y-3 p-5">
      <div className="flex items-center gap-2"><UserCog className="h-5 w-5 text-primary" /><h3 className="font-semibold">Responsáveis</h3></div>
      <p className="text-sm text-muted-foreground">Quem acompanha este contrato. O responsável passa a ver o contrato e suas medições.</p>
      <div className="space-y-2">
        {campos.map((c) => {
          const atual = contract[c.key];
          const opcoes = lista.filter((p) => p.roles.includes(c.role) || p.roles.includes("admin") || p.id === atual);
          return (
            <div key={c.key} className="grid grid-cols-[90px_1fr] items-center gap-2">
              <Label className="text-sm">{c.label}</Label>
              <Select disabled={!canEdit || save.isPending} value={atual ?? "none"} onValueChange={(v) => save.mutate({ [c.key]: v === "none" ? null : v })}>
                <SelectTrigger><SelectValue placeholder="Não definido" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Não definido</SelectItem>
                  {opcoes.map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name || p.email}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          );
        })}
      </div>
      {lista.length <= 1 && <p className="text-xs text-muted-foreground">Cadastre mais pessoas em Usuários (com o perfil certo) para escolher aqui.</p>}
    </Card>
  );
}

function AditivosCard({ contractId, canEdit, canDelete, aditivos, onDone }: { contractId: string; canEdit: boolean; canDelete: boolean; aditivos: any[]; onDone: () => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [tipo, setTipo] = useState("prazo_valor");
  const add = useMutation({
    mutationFn: async (f: FormData) => {
      const o = Object.fromEntries(f) as Record<string, string>;
      const valor = Number(String(o.valor ?? "").replace(/\./g, "").replace(",", ".")) || 0;
      const { error } = await supabase.from("contract_amendments").insert({
        contract_id: contractId,
        numero: o.numero.trim(),
        tipo,
        data_assinatura: o.data_assinatura,
        novo_vencimento: tipo === "valor" ? null : o.novo_vencimento || null,
        valor_acrescimo: tipo === "prazo" ? 0 : valor,
        descricao: o.descricao?.trim() || null,
        created_by: user?.id ?? null,
      });
      if (error) throw new Error(error.message.includes("amend_") ? "Preencha a nova data de vencimento e/ou o valor do aditivo." : error.message);
    },
    onSuccess: () => { toast.success("Aditivo registrado — prazo e saldo atualizados"); setOpen(false); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (aid: string) => {
      const { error } = await supabase.from("contract_amendments").delete().eq("id", aid);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { toast.success("Aditivo removido"); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><FilePlus2 className="h-5 w-5 text-primary" /><h3 className="font-semibold">Aditivos</h3></div>
        {canEdit && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button size="sm" variant="outline">Registrar aditivo</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Novo aditivo</DialogTitle></DialogHeader>
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); add.mutate(new FormData(e.currentTarget)); }}>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1"><Label>Número</Label><Input name="numero" required placeholder="1º Termo Aditivo" /></div>
                  <div className="space-y-1">
                    <Label>Tipo</Label>
                    <Select value={tipo} onValueChange={setTipo}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="prazo_valor">Prazo e valor</SelectItem>
                        <SelectItem value="prazo">Só prazo</SelectItem>
                        <SelectItem value="valor">Só valor</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1"><Label>Assinatura</Label><Input name="data_assinatura" type="date" required /></div>
                  {tipo !== "valor" && <div className="space-y-1"><Label>Novo vencimento</Label><Input name="novo_vencimento" type="date" required /></div>}
                  {tipo !== "prazo" && <div className="col-span-2 space-y-1"><Label>Valor do aditivo (R$, negativo para supressão)</Label><Input name="valor" required inputMode="decimal" placeholder="250.000,00" /></div>}
                </div>
                <div className="space-y-1"><Label>Descrição</Label><Input name="descricao" placeholder="Prorrogação por 12 meses com acréscimo de 2 veículos" /></div>
                <Button type="submit" className="w-full" disabled={add.isPending}>{add.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Salvar aditivo</Button>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>
      {aditivos.length === 0 ? <EstadoVazio texto="Nenhum aditivo registrado." /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-muted-foreground"><tr><th className="py-2">Aditivo</th><th>Tipo</th><th>Assinatura</th><th>Novo vencimento</th><th className="text-right">Valor</th><th /></tr></thead>
            <tbody>
              {aditivos.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="py-2"><div className="font-medium">{a.numero}</div>{a.descricao && <div className="text-xs text-muted-foreground">{a.descricao}</div>}</td>
                  <td><Badge variant="secondary">{TIPO_LABEL[a.tipo] ?? a.tipo}</Badge></td>
                  <td>{fmtData(a.data_assinatura)}</td>
                  <td>{a.novo_vencimento ? fmtData(a.novo_vencimento) : "—"}</td>
                  <td className={cn("text-right", Number(a.valor_acrescimo) < 0 && "text-destructive")}>{Number(a.valor_acrescimo) ? brl(Number(a.valor_acrescimo), 2) : "—"}</td>
                  <td className="text-right">{canDelete && <Button size="icon" variant="ghost" aria-label="Remover aditivo" disabled={del.isPending} onClick={async () => { if ((await confirmar(`Remover ${a.numero}?`))) del.mutate(a.id); }}><Trash2 className="h-4 w-4" /></Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function ReajustesCard({ contract, canEdit, reajustes, mensalRef, onDone }: { contract: Contract; canEdit: boolean; reajustes: any[]; mensalRef: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [pctTxt, setPctTxt] = useState("");
  const p = Number(pctTxt.replace(",", ".")) || 0;
  const apply = useMutation({
    mutationFn: async (f: FormData) => {
      const o = Object.fromEntries(f) as Record<string, string>;
      const { error } = await supabase.rpc("apply_contract_readjustment", {
        _contract_id: contract.id, _percentual: p, _indice: o.indice, _data_aplicacao: o.data_aplicacao, _observacoes: o.observacoes || undefined,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { toast.success("Reajuste aplicado — valor mensal das frentes atualizado"); setOpen(false); setPctTxt(""); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Percent className="h-5 w-5 text-primary" /><h3 className="font-semibold">Reajustes aplicados</h3></div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">Próximo: {contract.proximo_reajuste ? fmtData(contract.proximo_reajuste) : "—"}</span>
          {canEdit && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button size="sm" variant="outline">Aplicar reajuste</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Aplicar reajuste</DialogTitle></DialogHeader>
                <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); apply.mutate(new FormData(e.currentTarget)); }}>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1"><Label>Índice</Label><Input name="indice" required defaultValue={contract.indice_reajuste ?? "IPCA"} /></div>
                    <div className="space-y-1"><Label>Percentual (%)</Label><Input value={pctTxt} onChange={(e) => setPctTxt(e.target.value)} required inputMode="decimal" placeholder="4,50" /></div>
                    <div className="col-span-2 space-y-1"><Label>Vigente a partir de</Label><Input name="data_aplicacao" type="date" required defaultValue={contract.proximo_reajuste ?? hojeIso()} /></div>
                  </div>
                  <div className="space-y-1"><Label>Observações</Label><Input name="observacoes" placeholder="Carta de reajuste nº..." /></div>
                  <p className="rounded-md bg-muted/50 p-2 text-sm">
                    Valor mensal: {brl(mensalRef, 2)} → <strong>{brl(Math.round(mensalRef * (1 + p / 100) * 100) / 100, 2)}</strong>. O próximo reajuste passa para 1 ano depois.
                  </p>
                  <Button type="submit" className="w-full" disabled={apply.isPending || !p}>{apply.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Confirmar reajuste</Button>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>
      {reajustes.length === 0 ? <EstadoVazio texto="Nenhum reajuste aplicado pelo sistema." /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-muted-foreground"><tr><th className="py-2">Vigência</th><th>Índice</th><th className="text-right">%</th><th className="text-right">Mensal antes</th><th className="text-right">Mensal depois</th></tr></thead>
            <tbody>
              {reajustes.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="py-2">{fmtData(r.data_aplicacao)}{r.observacoes && <div className="text-xs text-muted-foreground">{r.observacoes}</div>}</td>
                  <td>{r.indice}</td>
                  <td className="text-right">{Number(r.percentual).toFixed(2).replace(".", ",")}%</td>
                  <td className="text-right">{brl(Number(r.valor_mensal_anterior), 2)}</td>
                  <td className="text-right font-medium">{brl(Number(r.valor_mensal_novo), 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
