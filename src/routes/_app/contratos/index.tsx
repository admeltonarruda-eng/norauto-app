import { createFileRoute, Link } from "@tanstack/react-router";
import { NativeSelect } from "@/components/ui/native-select";
import { ClientLogo } from "@/components/ClientLogo";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, FileText, Search, Fuel } from "lucide-react";
import { GanttChart, type GanttItem } from "@/components/GanttChart";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/contratos/")({
  head: () => ({
    meta: [
      { title: "Contratos · Norauto Gestão" },
      { name: "description", content: "Cadastro de empresas, contratos e vigências da Norauto Rent a Car." },
      { property: "og:title", content: "Contratos · Norauto Gestão" },
      { property: "og:description", content: "Cadastro de empresas, contratos e vigências da Norauto Rent a Car." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const UF_NOME: Record<string, string> = { PA: "Pará", AM: "Amazonas", MA: "Maranhão" };
const fmt = (d?: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("pt-BR") : "—");

function Page() {
  const { isAnyRole } = useAuth();
  const canCreate = isAnyRole(["admin", "gestor"]);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busca, setBusca] = useState("");
  const [uf, setUf] = useState<string>("todos");
  const [situacao, setSituacao] = useState<string>("todos");

  const { data: contracts = [] } = useQuery({
    queryKey: ["contracts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts").select("*").order("contratada", { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  const filtered = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return contracts.filter((c) => {
      if (uf !== "todos" && (c.uf ?? "") !== uf) return false;
      if (situacao !== "todos" && c.status !== situacao) return false;
      if (!t) return true;
      return `${c.contratada} ${c.numero_contrato} ${c.cnpj ?? ""} ${c.objeto ?? ""}`.toLowerCase().includes(t);
    });
  }, [contracts, busca, uf, situacao]);

  const create = useMutation({
    mutationFn: async (form: FormData) => {
      const obj = Object.fromEntries(form);
      const ufv = String(obj.uf || "").toUpperCase() || null;
      const { error } = await supabase.from("contracts").insert({
        cod_sap: String(obj.cod_sap),
        numero_contrato: String(obj.numero_contrato),
        contratada: String(obj.contratada),
        cnpj: String(obj.cnpj || ""),
        objeto: String(obj.objeto || ""),
        unidade_negocio: String(obj.unidade_negocio || (ufv ? UF_NOME[ufv] ?? "" : "")),
        empresa_norauto: String(obj.empresa_norauto || "NORAUTO RENT A CAR"),
        uf: ufv,
        data_inicio: String(obj.data_inicio),
        data_vencimento: String(obj.data_vencimento),
        proximo_reajuste: obj.proximo_reajuste ? String(obj.proximo_reajuste) : null,
      });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["contracts"] }); setOpen(false); toast.success("Contrato criado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const ufs = Array.from(new Set(contracts.map((c) => c.uf).filter(Boolean))) as string[];

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:flex sm:flex-wrap sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="truncate font-display text-2xl font-semibold sm:text-3xl">Contratos</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">Empresas, contratos e vigências · {contracts.length} cadastrados</p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" asChild><Link to="/contratos/repactuacao"><Fuel className="mr-2 h-4 w-4" />Repactuação de combustível</Link></Button>
        {canCreate && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />Novo Contrato</Button></DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader><DialogTitle>Novo Contrato</DialogTitle></DialogHeader>
              <form onSubmit={(e) => { e.preventDefault(); create.mutate(new FormData(e.currentTarget)); }} className="grid grid-cols-2 gap-4">
                <Field name="cod_sap" label="Cód. SAP / referência" required />
                <Field name="numero_contrato" label="Nº Contrato" required />
                <Field name="contratada" label="Empresa (cliente)" required colSpan />
                <Field name="cnpj" label="CNPJ da empresa" />
                <Field name="uf" label="Estado (PA, AM, MA)" />
                <Field name="empresa_norauto" label="Empresa Norauto" />
                <Field name="unidade_negocio" label="Unidade de Negócio" />
                <Field name="objeto" label="Serviço / objeto" colSpan />
                <Field name="data_inicio" label="Data início" type="date" required />
                <Field name="data_vencimento" label="Data término" type="date" required />
                <Field name="proximo_reajuste" label="Próximo reajuste" type="date" />
                <div className="col-span-2 flex justify-end gap-2"><Button type="submit" disabled={create.isPending}>Salvar</Button></div>
              </form>
            </DialogContent>
          </Dialog>
        )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Buscar empresa, nº do contrato ou CNPJ" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <NativeSelect className="h-9 rounded-md border bg-background px-3 text-sm" value={uf} onChange={(e) => setUf(e.target.value)} aria-label="Estado">
          <option value="todos">Todos os estados</option>
          {ufs.map((u) => <option key={u} value={u}>{UF_NOME[u] ?? u}</option>)}
        </NativeSelect>
        <NativeSelect className="h-9 rounded-md border bg-background px-3 text-sm" value={situacao} onChange={(e) => setSituacao(e.target.value)} aria-label="Situação">
          <option value="todos">Todas as situações</option>
          <option value="ativo">Vigentes</option>
          <option value="vencido">Vencidos</option>
        </NativeSelect>
      </div>

      {filtered.length > 0 && (() => {
        const today = new Date();
        const items: GanttItem[] = filtered
          .filter((c) => c.data_inicio && c.data_vencimento && !c.prazo_indeterminado)
          .map((c) => {
            const start = new Date(c.data_inicio);
            const end = new Date(c.data_vencimento);
            const diasRest = Math.round((end.getTime() - today.getTime()) / 86400000);
            const status: GanttItem["status"] = diasRest < 0 ? "danger" : diasRest <= 60 ? "warning" : "ok";
            const total = end.getTime() - start.getTime();
            const elapsed = today.getTime() - start.getTime();
            const progress = total > 0 ? Math.max(0, Math.min(1, elapsed / total)) : 0;
            return { id: c.id, label: `${c.numero_contrato} · ${c.contratada}`, start, end, progress, status, href: `/contratos/${c.id}` };
          });
        return (
          <GanttChart
            title="Vigência dos contratos"
            subtitle="Linha do tempo com prazo decorrido e alertas de vencimento"
            items={items}
            today={today}
          />
        );
      })()}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((c) => {
          const vencido = c.status === "vencido";
          return (
            <Link key={c.id} to="/contratos/$id" params={{ id: c.id }}>
              <Card className="h-full cursor-pointer p-5 transition-shadow hover:shadow-md">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-md bg-secondary text-primary"><FileText className="h-4 w-4" /></div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${vencido ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>{vencido ? "vencido" : c.status}</span>
                  {c.uf && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{UF_NOME[c.uf] ?? c.uf}</span>}
                  {c.situacao_reajuste && <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground">{c.situacao_reajuste}</span>}
                  <ClientLogo cnpj={c.cnpj} nome={c.contratada} className="ml-auto h-8 max-w-[96px]" />
                </div>
                <h3 className="font-display text-lg font-semibold leading-tight">{c.contratada}</h3>
                <p className="mt-1 text-xs text-muted-foreground">Contrato {c.numero_contrato}{c.cnpj ? ` · CNPJ ${c.cnpj}` : ""}</p>
                <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{c.objeto}</p>
                {c.empresa_norauto && <p className="mt-1 text-xs text-muted-foreground">{c.empresa_norauto}{c.termos_aditivos ? ` · ${c.termos_aditivos}º termo aditivo` : ""}</p>}
                <div className="mt-4 grid grid-cols-2 gap-1 border-t pt-3 text-xs text-muted-foreground">
                  <span>Início: {fmt(c.data_inicio)}</span>
                  <span className="text-right">{c.prazo_indeterminado ? "Prazo indeterminado" : `Término: ${fmt(c.data_vencimento)}`}</span>
                  <span>{c.vigencia_meses ? `Vigência: ${c.vigencia_meses} meses` : ""}</span>
                  <span className="text-right">{c.proximo_reajuste ? `Reajuste: ${fmt(c.proximo_reajuste)}` : c.mes_reajuste ? `Reajuste: ${c.mes_reajuste.toLowerCase()}` : ""}</span>
                </div>
              </Card>
            </Link>
          );
        })}
        {filtered.length === 0 && (
          <Card className="col-span-full p-12 text-center text-muted-foreground">Nenhum contrato encontrado.</Card>
        )}
      </div>
    </div>
  );
}

function Field({ name, label, type = "text", required, colSpan }: { name: string; label: string; type?: string; required?: boolean; colSpan?: boolean }) {
  return (
    <div className={colSpan ? "col-span-2" : ""}>
      <Label>{label}</Label>
      <Input name={name} type={type} required={required} />
    </div>
  );
}
