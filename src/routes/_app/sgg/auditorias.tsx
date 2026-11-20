import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { FileUp, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { fmtData, RESULTADO_CLS, useContratos } from "@/components/sgg/shared";
import { RESULTADO_LABEL, type ResultadoAud } from "@/lib/sgg-requisitos";
import { hojeIso } from "@/lib/billing-status";
import { ImportarAuditoria } from "@/components/sgg/ImportarAuditoria";

export const Route = createFileRoute("/_app/sgg/auditorias")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Auditorias de clientes — SGG | Norauto" },
      { name: "description", content: "Auditorias de segurança por cliente com checklist obrigatório, nota e plano de ação." },
      { property: "og:title", content: "Auditorias — SGG Norauto" },
      { property: "og:description", content: "Registro e resultado das auditorias de clientes e internas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  const aud = useQuery({
    queryKey: ["sgg-auditorias"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_auditorias")
        .select("id,data,auditor,tipo,status,nota,nota_recebida,resultado,modelo_nome,contracts(contratada,numero_contrato),sgg_acoes(status)")
        .order("data", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const [nova, setNova] = useState(false);
  const [importar, setImportar] = useState(false);
  if (aud.error) return <QueryErrorCard error={aud.error} onRetry={() => aud.refetch()} />;
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-semibold">Auditorias</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setImportar(true)}><FileUp className="mr-1 h-4 w-4" />Importar auditoria (PDF)</Button>
          <Button onClick={() => setNova(true)}><Plus className="mr-1 h-4 w-4" />Nova auditoria</Button>
        </div>
      </div>
      {aud.isLoading ? <Carregando /> : (aud.data ?? []).length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nenhuma auditoria registrada. Crie o checklist do cliente em <Link to="/sgg/checklists" className="text-primary hover:underline">Checklists por cliente</Link> e depois clique em <b>Nova auditoria</b>, ou use <b>Importar auditoria (PDF)</b> para lançar o relatório do cliente.</div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Cliente / contrato</TableHead><TableHead>Checklist</TableHead><TableHead>Tipo</TableHead><TableHead>Nota recebida</TableHead><TableHead>Nota</TableHead><TableHead>Resultado</TableHead><TableHead>Ações abertas</TableHead></TableRow></TableHeader>
            <TableBody>
              {(aud.data ?? []).map((a) => (
                <TableRow key={a.id}>
                  <TableCell>{fmtData(a.data)}</TableCell>
                  <TableCell><Link to="/sgg/auditorias/$id" params={{ id: a.id }} className="font-medium hover:text-primary">{a.contracts?.contratada} · {a.contracts?.numero_contrato}</Link></TableCell>
                  <TableCell className="max-w-48 truncate">{a.modelo_nome ?? "—"}</TableCell>
                  <TableCell>{a.tipo === "cliente" ? "Do cliente" : "Interna"}</TableCell>
                  <TableCell>{a.nota_recebida == null ? "—" : Number(a.nota_recebida).toLocaleString("pt-BR")}</TableCell><TableCell>{a.nota == null ? "—" : Number(a.nota).toLocaleString("pt-BR")}</TableCell>
                  <TableCell>{a.status === "concluida" && a.resultado ? <Badge className={RESULTADO_CLS[a.resultado as ResultadoAud]}>{RESULTADO_LABEL[a.resultado as ResultadoAud]}</Badge> : <Badge variant="secondary">Em andamento</Badge>}</TableCell>
                  <TableCell>{(a.sgg_acoes ?? []).filter((x) => x.status !== "concluida").length}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {nova && <NovaAuditoria onClose={() => setNova(false)} />}
      {importar && <ImportarAuditoria onClose={() => setImportar(false)} />}
    </Card>
  );
}

function NovaAuditoria({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const contratos = useContratos();
  const modelos = useQuery({
    queryKey: ["sgg-modelos-ativos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_checklist_modelos").select("id,nome,cliente").eq("ativo", true).order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });
  const [contrato, setContrato] = useState("");
  const [modelo, setModelo] = useState("");
  const [data, setData] = useState(hojeIso());
  const [auditor, setAuditor] = useState("");
  const [tipo, setTipo] = useState("cliente");
  const [salvando, setSalvando] = useState(false);
  const cliente = (contratos.data ?? []).find((c) => c.id === contrato)?.contratada;
  const opcoes = useMemo(() => (modelos.data ?? []).filter((m) => !m.cliente || m.cliente === cliente)
    .sort((a, b) => Number(!!b.cliente) - Number(!!a.cliente)), [modelos.data, cliente]);

  async function criar() {
    if (!contrato || !modelo) { toast.error("Escolha o contrato e o checklist."); return; }
    setSalvando(true);
    try {
      const { data: itens, error: e1 } = await supabase.from("sgg_checklist_itens").select("*").eq("modelo_id", modelo).order("ordem");
      if (e1) throw e1;
      if (!itens?.length) throw new Error("Esse checklist não tem itens.");
      const { data: u } = await supabase.auth.getUser();
      const { data: a, error } = await supabase.from("sgg_auditorias").insert({
        contract_id: contrato, modelo_id: modelo, modelo_nome: opcoes.find((m) => m.id === modelo)?.nome ?? null,
        data, auditor: auditor || null, tipo, created_by: u.user?.id ?? null,
      }).select("id").single();
      if (error) throw error;
      const { error: e2 } = await supabase.from("sgg_auditoria_respostas").insert(itens.map((i) => ({
        auditoria_id: a.id, item_id: i.id, ordem: i.ordem, categoria: i.categoria, pergunta: i.pergunta, obrigatorio: i.obrigatorio, peso: i.peso, referencia: i.referencia,
      })));
      if (e2) { await supabase.from("sgg_auditorias").delete().eq("id", a.id); throw e2; }
      navigate({ to: "/sgg/auditorias/$id", params: { id: a.id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao criar auditoria.");
      setSalvando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nova auditoria</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Contrato</Label>
            <Select value={contrato} onValueChange={(v) => { setContrato(v); setModelo(""); }}>
              <SelectTrigger><SelectValue placeholder="Escolha…" /></SelectTrigger>
              <SelectContent>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>Checklist</Label>
            <Select value={modelo} onValueChange={setModelo} disabled={!contrato}>
              <SelectTrigger><SelectValue placeholder={contrato && !opcoes.length ? "Nenhum checklist para esse cliente" : "Escolha…"} /></SelectTrigger>
              <SelectContent>{opcoes.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}{m.cliente ? "" : " (geral)"}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label>Data</Label><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
            <div className="grid gap-1.5">
              <Label>Tipo</Label>
              <Select value={tipo} onValueChange={setTipo}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="cliente">Do cliente</SelectItem><SelectItem value="interna">Interna</SelectItem></SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5"><Label>Auditor</Label><Input value={auditor} onChange={(e) => setAuditor(e.target.value)} placeholder="Nome de quem audita" /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={criar} disabled={salvando}>Iniciar auditoria</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
