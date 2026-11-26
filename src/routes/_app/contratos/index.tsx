import { useFiltrarEmpresa } from "@/hooks/use-empresa-escopo";
import { usePermissoes } from "@/hooks/use-permissoes";
import { DataTable, FilterBar, type Coluna } from "@/components/dados";
import { PaginaInterna } from "@/components/PaginaInterna";
import { mascaraCnpj } from "@/lib/mascaras";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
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
import { vigenciaContrato, DIAS_ALERTA_VENCIMENTO } from "@/lib/contrato-vigencia";
import { AlertTriangle } from "lucide-react";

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
  const { pode } = usePermissoes();
  const canCreate = isAnyRole(["admin", "gestor"]) && pode("contratos", "editar");
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busca, setBusca] = useState("");
  const [uf, setUf] = useState<string>("todos");
  const [situacao, setSituacao] = useState<string>("todos");

  const { data: contracts = [] } = useFiltrarEmpresa(useQuery({
    queryKey: ["contracts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts").select("*").order("contratada", { ascending: true });
      if (error) throw error;
      return data;
    },
  }), (c) => c.filial_id);

  const filtered = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return contracts.filter((c) => {
      if (uf !== "todos" && (c.uf ?? "") !== uf) return false;
      if (situacao !== "todos" && vigenciaContrato(c) !== situacao) return false;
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

  type C = (typeof filtered)[number];
  const colunas: Coluna<C>[] = [
    { id: "cliente", titulo: "Cliente", valor: (c) => c.contratada, celula: (c) => <Link to="/contratos/$id" params={{ id: c.id }} className="flex items-center gap-2 font-medium hover:underline"><ClientLogo cnpj={c.cnpj} nome={c.contratada} className="h-6 max-w-[64px]" />{c.contratada}</Link> },
    { id: "numero", titulo: "Contrato", valor: (c) => c.numero_contrato, celula: (c) => <span className="text-xs">{c.numero_contrato}</span> },
    { id: "status", titulo: "Situação", valor: (c) => c.status, celula: (c) => <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${c.status === "vencido" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>{c.status === "vencido" ? "vencido" : c.status}</span> },
    { id: "uf", titulo: "Estado", valor: (c) => c.uf ?? "", celula: (c) => (c.uf ? UF_NOME[c.uf] ?? c.uf : "—") },
    { id: "inicio", titulo: "Início", valor: (c) => c.data_inicio, celula: (c) => fmt(c.data_inicio) },
    { id: "termino", titulo: "Término", valor: (c) => (c.prazo_indeterminado ? "9999-12-31" : c.data_vencimento), celula: (c) => (c.prazo_indeterminado ? "Prazo indeterminado" : fmt(c.data_vencimento)) },
    { id: "reajuste", titulo: "Reajuste", valor: (c) => c.proximo_reajuste ?? c.mes_reajuste ?? "", celula: (c) => (c.proximo_reajuste ? fmt(c.proximo_reajuste) : c.mes_reajuste ? c.mes_reajuste.toLowerCase() : "—") },
    { id: "cnpj", titulo: "CNPJ", detalhe: true, valor: (c) => c.cnpj ?? "", celula: (c) => c.cnpj ?? "—" },
    { id: "objeto", titulo: "Serviço / objeto", detalhe: true, valor: (c) => c.objeto ?? "", celula: (c) => c.objeto ?? "—" },
    { id: "empresa", titulo: "Empresa Norauto", detalhe: true, valor: (c) => c.empresa_norauto ?? "", celula: (c) => <>{c.empresa_norauto ?? "—"}{c.termos_aditivos ? ` · ${c.termos_aditivos}º termo aditivo` : ""}</> },
    { id: "vigencia", titulo: "Vigência (meses)", numero: true, detalhe: true, valor: (c) => c.vigencia_meses ?? null, celula: (c) => c.vigencia_meses ?? "—" },
    { id: "sitreaj", titulo: "Situação do reajuste", detalhe: true, valor: (c) => c.situacao_reajuste ?? "", celula: (c) => c.situacao_reajuste ?? "—" },
  ];
  const navigate = useNavigate();
  const ufs = Array.from(new Set(contracts.map((c) => c.uf).filter(Boolean))) as string[];

  return (
    <PaginaInterna titulo="Contratos" icone={FileText} descricao={<>Empresas, contratos e vigências · {contracts.length} cadastrados</>} acoes={<>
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
                <Field name="cnpj" label="CNPJ da empresa" mascara={mascaraCnpj} />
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
      </>}>

      <FilterBar busca={{ value: busca, onChange: setBusca, placeholder: "Buscar empresa, nº do contrato ou CNPJ" }}
        status={{ value: situacao, onChange: setSituacao, rotulo: "Situação", opcoes: [{ value: "todos", label: "Todas as situações" }, { value: "vencido", label: "Vencidos" }, { value: "proximo", label: `Vencem em até ${DIAS_ALERTA_VENCIMENTO} dias` }, { value: "vigente", label: "Vigentes" }] }}
        responsavel={{ value: uf, onChange: setUf, rotulo: "Estado", opcoes: [{ value: "todos", label: "Todos os estados" }, ...ufs.map((u) => ({ value: u, label: UF_NOME[u] ?? u }))] }}
        ativos={(busca ? 1 : 0) + (uf !== "todos" ? 1 : 0) + (situacao !== "todos" ? 1 : 0)} onLimpar={() => { setBusca(""); setUf("todos"); setSituacao("todos"); }} />

      {(() => {
        const venc = contracts.filter((c) => vigenciaContrato(c) === "vencido").length;
        const prox = contracts.filter((c) => vigenciaContrato(c) === "proximo").length;
        if (!venc && !prox) return null;
        return (
          <div className="flex flex-col gap-2 sm:flex-row">
            {venc > 0 && (
              <button type="button" onClick={() => setSituacao("vencido")} className="flex flex-1 items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-left text-sm text-destructive">
                <AlertTriangle className="h-4 w-4 shrink-0" /> <span><strong>{venc}</strong> contrato(s) vencido(s). Clique para ver.</span>
              </button>
            )}
            {prox > 0 && (
              <button type="button" onClick={() => setSituacao("proximo")} className="flex flex-1 items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-left text-sm">
                <AlertTriangle className="h-4 w-4 shrink-0 text-warning" /> <span><strong>{prox}</strong> contrato(s) vencem em até {DIAS_ALERTA_VENCIMENTO} dias. Clique para ver.</span>
              </button>
            )}
          </div>
        );
      })()}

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
          })
          .sort((a, b) => a.end.getTime() - b.end.getTime());
        return (
          <GanttChart
            title="Vigência dos contratos"
            subtitle="Linha do tempo com prazo decorrido e alertas de vencimento"
            items={items}
            today={today}
          />
        );
      })()}

      <DataTable linhas={filtered} colunas={colunas} chave={(c) => c.id} ordemInicial={{ coluna: "termino", direcao: "asc" }}
        exportar={{ arquivo: "contratos_lista", titulo: "Contratos" }} tituloDetalhe={(c) => `${c.contratada} · ${c.numero_contrato}`}
        visoes={{ id: "contratos.lista", estado: { busca, uf, situacao }, aplicar: (e) => { setBusca((e.busca as string) ?? ""); setUf((e.uf as string) ?? "todos"); setSituacao((e.situacao as string) ?? "todos"); } }}
        acoesLinha={(c) => [{ id: "abrir", rotulo: "Abrir", onClick: () => void navigate({ to: "/contratos/$id", params: { id: c.id } }) }]}
        textoVazio="Nenhum contrato encontrado." />
    </PaginaInterna>
  );
}


function Field({ name, label, type = "text", required, colSpan, mascara }: { name: string; label: string; type?: string; required?: boolean; colSpan?: boolean; mascara?: (v: string) => string }) {
  return (
    <div className={colSpan ? "col-span-2" : ""}>
      <Label>{label}</Label>
      <Input name={name} type={type} required={required} onInput={mascara ? (e) => { e.currentTarget.value = mascara(e.currentTarget.value); } : undefined} />
    </div>
  );
}
