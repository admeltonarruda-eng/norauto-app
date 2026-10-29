import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, FileText } from "lucide-react";
import { GanttChart, type GanttItem } from "@/components/GanttChart";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/contratos/")({ component: Page });

function Page() {
  const { isAnyRole } = useAuth();
  const canCreate = isAnyRole(["admin", "gestor"]);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: contracts = [] } = useQuery({
    queryKey: ["contracts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const create = useMutation({
    mutationFn: async (form: FormData) => {
      const obj = Object.fromEntries(form);
      const { error } = await supabase.from("contracts").insert({
        cod_sap: String(obj.cod_sap),
        numero_contrato: String(obj.numero_contrato),
        contratada: String(obj.contratada),
        cnpj: String(obj.cnpj || ""),
        objeto: String(obj.objeto || ""),
        unidade_negocio: String(obj.unidade_negocio || ""),
        data_inicio: String(obj.data_inicio),
        data_vencimento: String(obj.data_vencimento),
      });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["contracts"] }); setOpen(false); toast.success("Contrato criado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:flex sm:flex-wrap sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="truncate font-display text-2xl font-semibold sm:text-3xl">Contratos</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">Cadastro de contratos e tabela QQP</p>
        </div>
        {canCreate && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />Novo Contrato</Button></DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader><DialogTitle>Novo Contrato</DialogTitle></DialogHeader>
              <form onSubmit={(e) => { e.preventDefault(); create.mutate(new FormData(e.currentTarget)); }} className="grid grid-cols-2 gap-4">
                <Field name="cod_sap" label="Cód. SAP" required />
                <Field name="numero_contrato" label="Nº Contrato" required />
                <Field name="contratada" label="Contratada" required colSpan />
                <Field name="cnpj" label="CNPJ" />
                <Field name="unidade_negocio" label="Unidade de Negócio" />
                <Field name="objeto" label="Objeto" colSpan />
                <Field name="data_inicio" label="Data início" type="date" required />
                <Field name="data_vencimento" label="Data vencimento" type="date" required />
                <div className="col-span-2 flex justify-end gap-2"><Button type="submit" disabled={create.isPending}>Salvar</Button></div>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Gantt: vigência de todos os contratos */}
      {contracts.length > 0 && (() => {
        const today = new Date();
        const items: GanttItem[] = contracts
          .filter((c: any) => c.data_inicio && c.data_vencimento)
          .map((c: any) => {
            const start = new Date(c.data_inicio);
            const end = new Date(c.data_vencimento);
            const diasRest = Math.round((end.getTime() - today.getTime()) / 86400000);
            const status: GanttItem["status"] = diasRest < 0 ? "danger" : diasRest <= 60 ? "warning" : "ok";
            const total = end.getTime() - start.getTime();
            const elapsed = today.getTime() - start.getTime();
            const progress = total > 0 ? Math.max(0, Math.min(1, elapsed / total)) : 0;
            return {
              id: c.id,
              label: `${c.numero_contrato} · ${c.contratada}`,
              start,
              end,
              progress,
              status,
              href: `/contratos/${c.id}`,
            };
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
        {contracts.map((c) => (
          <Link key={c.id} to="/contratos/$id" params={{ id: c.id }}>
            <Card className="cursor-pointer p-5 transition-shadow hover:shadow-md">
              <div className="mb-3 flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-md bg-secondary text-primary"><FileText className="h-4 w-4" /></div>
                <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success capitalize">{c.status}</span>
              </div>
              <h3 className="font-display text-lg font-semibold leading-tight">{c.contratada}</h3>
              <p className="mt-1 text-xs text-muted-foreground">Contrato {c.numero_contrato} · SAP {c.cod_sap}</p>
              <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{c.objeto}</p>
              <div className="mt-4 flex justify-between border-t pt-3 text-xs text-muted-foreground">
                <span>Início: {new Date(c.data_inicio).toLocaleDateString("pt-BR")}</span>
                <span>Vence: {new Date(c.data_vencimento).toLocaleDateString("pt-BR")}</span>
              </div>
            </Card>
          </Link>
        ))}
        {contracts.length === 0 && (
          <Card className="col-span-full p-12 text-center text-muted-foreground">Nenhum contrato cadastrado ainda.</Card>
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
