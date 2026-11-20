import { useState } from "react";
import { mascaraDocumento } from "@/lib/mascaras";
import { EstadoVazio } from "@/components/EstadosLista";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, Plus, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { usePermissoes } from "@/hooks/use-permissoes";
import { conciliarParcela, r2 } from "@/lib/financiamento";
import { brl, dataBr, Pendencia, TIPO_ATIVO_LABEL, useInvalidarFinan, type AtivoRow, type ContratoVM, type ParcelaRow } from "./dados";

const BUCKET = "financiamento-docs";

// ───────────── Bens financiados ─────────────
export function BensFinanciados({ c }: { c: ContratoVM }) {
  const { pode } = usePermissoes();
  const inval = useInvalidarFinan();
  const [edit, setEdit] = useState<Partial<AtivoRow> | null>(null);
  const salvar = async () => {
    if (!edit) return;
    // O banco liga o bem ao veículo da frota pelo chassi (placa cadastrada prevalece) ou, sem chassi, pela placa.
    const veiculo_id = null;
    const row = { contrato_id: c.id, tipo: edit.tipo ?? null, descricao: edit.descricao ?? null, marca: edit.marca ?? null, modelo: edit.modelo ?? null, ano_fabricacao: edit.ano_fabricacao ?? null, ano_modelo: edit.ano_modelo ?? null,
      chassi: edit.chassi ?? null, placa: edit.placa ?? null, renavam: edit.renavam ?? null, nota_fiscal: edit.nota_fiscal ?? null, valor_unitario: edit.valor_unitario ?? null, carroceria: edit.carroceria ?? null,
      alienacao_fiduciaria: edit.alienacao_fiduciaria ?? true, gravame: edit.gravame ?? false, crv_status: edit.crv_status ?? null, veiculo_id };
    const { data: salvo, error } = edit.id ? await supabase.from("fin_financ_ativos").update(row).eq("id", edit.id).select("veiculo_id, placa").single() : await supabase.from("fin_financ_ativos").insert(row).select("veiculo_id, placa").single();
    if (error) return toast.error(error.message);
    toast.success(salvo?.veiculo_id ? `Bem salvo e ligado ao veículo ${salvo.placa ?? ""} da frota.` : row.chassi ? "Bem salvo. Chassi ainda não cadastrado na frota — liga sozinho quando for cadastrado." : "Bem salvo.");
    setEdit(null); await inval();
  };
  const campo = (k: keyof AtivoRow, label: string, tipo = "text") => (
    <div><Label>{label}</Label><Input type={tipo} value={(edit?.[k] as string | number | null) ?? ""} onChange={(e) => setEdit((o) => ({ ...o, [k]: tipo === "number" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value }))} /></div>
  );
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Bens financiados</h3>
        {pode("financiamento", "editar") && <Button size="sm" variant="outline" onClick={() => setEdit({ alienacao_fiduciaria: true })}><Plus className="mr-1 h-4 w-4" />Adicionar bem</Button>}
      </div>
      {!c.ativoCompleto && <p className="mb-2 text-sm text-destructive">Todo contrato precisa do bem com nota fiscal, chassi e placa. Complete os campos em vermelho.</p>}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Bem</TableHead><TableHead>Placa</TableHead><TableHead>Chassi</TableHead><TableHead>Nota fiscal</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Garantia</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {c.ativos.length === 0 && <TableRow><TableCell colSpan={7} className="text-center"><Pendencia>Nenhum bem vinculado</Pendencia></TableCell></TableRow>}
            {c.ativos.map((a) => (
              <TableRow key={a.id}>
                <TableCell><div className="font-medium">{a.descricao ?? a.modelo ?? "—"}</div><div className="text-xs text-muted-foreground">{[a.tipo && TIPO_ATIVO_LABEL[a.tipo], a.marca, a.ano_fabricacao && `${a.ano_fabricacao}/${a.ano_modelo ?? ""}`].filter(Boolean).join(" · ")}</div></TableCell>
                <TableCell>{a.placa ?? <Pendencia>falta</Pendencia>}{a.veiculo_id && <div className="text-xs text-success">na frota</div>}</TableCell>
                <TableCell>{a.chassi ? <span className="font-mono text-xs">{a.chassi}</span> : <Pendencia>falta</Pendencia>}</TableCell>
                <TableCell>{a.nota_fiscal ?? <Pendencia>falta</Pendencia>}</TableCell>
                <TableCell className="text-right tabular-nums">{brl(a.valor_unitario == null ? null : Number(a.valor_unitario))}</TableCell>
                <TableCell className="text-xs">{a.alienacao_fiduciaria ? "Alienação fiduciária" : "—"}{a.gravame ? " · gravame" : ""}{a.crv_status ? ` · CRV ${a.crv_status}` : ""}</TableCell>
                <TableCell>{pode("financiamento", "editar") && <Button size="sm" variant="ghost" onClick={() => setEdit(a)}>Editar</Button>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {edit && (
        <Dialog open onOpenChange={(o) => !o && setEdit(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader><DialogTitle>{edit.id ? "Editar bem" : "Novo bem"}</DialogTitle></DialogHeader>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><Label>Tipo</Label>
                <Select value={edit.tipo ?? "_"} onValueChange={(v) => setEdit((o) => ({ ...o, tipo: v === "_" ? null : v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="_">—</SelectItem>{Object.entries(TIPO_ATIVO_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {campo("descricao", "Descrição")}{campo("marca", "Marca")}{campo("modelo", "Modelo")}{campo("carroceria", "Carroceria")}
              {campo("ano_fabricacao", "Ano fabricação")}{campo("ano_modelo", "Ano modelo")}{campo("placa", "Placa")}{campo("chassi", "Chassi / VIN")}
              {campo("renavam", "RENAVAM")}{campo("nota_fiscal", "Nota fiscal")}{campo("valor_unitario", "Valor unitário (R$)", "number")}{campo("crv_status", "Status do CRV")}
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><Checkbox checked={!!edit.alienacao_fiduciaria} onCheckedChange={(v) => setEdit((o) => ({ ...o, alienacao_fiduciaria: !!v }))} />Alienação fiduciária</label>
              <label className="flex items-center gap-2"><Checkbox checked={!!edit.gravame} onCheckedChange={(v) => setEdit((o) => ({ ...o, gravame: !!v }))} />Gravame no CRV/DETRAN</label>
            </div>
            <DialogFooter><Button onClick={salvar}>Salvar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}

// ───────────── Garantias e avalistas ─────────────
const GARANTIA_LABEL: Record<string, string> = { alienacao_fiduciaria: "Alienação fiduciária", aval: "Aval", coobrigado: "Coobrigado", outra: "Outra" };
export function Garantias({ contratoId }: { contratoId: string }) {
  const { pode } = usePermissoes();
  const q = useQuery({ queryKey: ["finan-garantias", contratoId], queryFn: async () => { const { data, error } = await supabase.from("fin_financ_garantias").select("*").eq("contrato_id", contratoId).order("created_at"); if (error) throw error; return data ?? []; } });
  const [nova, setNova] = useState<{ tipo: string; nome: string; documento: string; descricao: string } | null>(null);
  const salvar = async () => {
    if (!nova) return;
    const { error } = await supabase.from("fin_financ_garantias").insert({ contrato_id: contratoId, tipo: nova.tipo, nome: nova.nome || null, documento: nova.documento || null, descricao: nova.descricao || null });
    if (error) return toast.error(error.message);
    setNova(null); q.refetch();
  };
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">Garantias, avalistas e coobrigados</h3>
        {pode("financiamento", "editar") && <Button size="sm" variant="outline" onClick={() => setNova({ tipo: "aval", nome: "", documento: "", descricao: "" })}><Plus className="mr-1 h-4 w-4" />Adicionar</Button>}</div>
      {(q.data ?? []).length === 0 && <EstadoVazio texto="Nenhuma garantia registrada." />}
      <div className="space-y-2">
        {(q.data ?? []).map((g) => (
          <div key={g.id} className="rounded-md border p-2 text-sm"><Badge variant="outline">{GARANTIA_LABEL[g.tipo] ?? g.tipo}</Badge> <span className="font-medium">{g.nome ?? ""}</span> <span className="text-muted-foreground">{g.documento ?? ""}</span>{g.descricao && <p className="mt-1 text-muted-foreground">{g.descricao}</p>}</div>
        ))}
      </div>
      {nova && (
        <Dialog open onOpenChange={(o) => !o && setNova(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Nova garantia</DialogTitle></DialogHeader>
            <Select value={nova.tipo} onValueChange={(v) => setNova({ ...nova, tipo: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(GARANTIA_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label>Nome</Label><Input value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} /></div>
              <div><Label>CPF/CNPJ</Label><Input value={nova.documento} onChange={(e) => setNova({ ...nova, documento: mascaraDocumento(e.target.value) })} /></div>
            </div>
            <div><Label>Descrição / bem em garantia</Label><Textarea value={nova.descricao} onChange={(e) => setNova({ ...nova, descricao: e.target.value })} /></div>
            <DialogFooter><Button onClick={salvar}>Salvar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}

// ───────────── Documentos ─────────────
const DOC_LABEL: Record<string, string> = { contrato: "Contrato", extrato: "Extrato", nota_fiscal: "Nota fiscal", apolice: "Apólice de seguro", crv: "CRV", outro: "Outro" };
export function Documentos({ contratoId }: { contratoId: string }) {
  const { pode } = usePermissoes();
  const q = useQuery({ queryKey: ["finan-docs", contratoId], queryFn: async () => { const { data, error } = await supabase.from("fin_financ_documentos").select("*").eq("contrato_id", contratoId).order("created_at", { ascending: false }); if (error) throw error; return data ?? []; } });
  const [tipo, setTipo] = useState("nota_fiscal");
  const [enviando, setEnviando] = useState(false);
  const abrir = async (path: string) => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600);
    if (error || !data) return toast.error("Não foi possível abrir o arquivo.");
    window.open(data.signedUrl, "_blank", "noopener");
  };
  const enviar = async (file: File) => {
    setEnviando(true);
    try {
      const path = `contratos/${contratoId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
      if (up.error) throw up.error;
      const versao = (q.data ?? []).filter((d) => d.tipo === tipo).length + 1;
      const { error } = await supabase.from("fin_financ_documentos").insert({ contrato_id: contratoId, tipo, nome: file.name, arquivo_path: path, versao });
      if (error) throw error;
      toast.success("Documento anexado."); q.refetch();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha no envio."); }
    finally { setEnviando(false); }
  };
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Documentos</h3>
        {pode("financiamento", "editar") && (
          <div className="flex items-center gap-2">
            <Select value={tipo} onValueChange={setTipo}><SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(DOC_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
            <Button size="sm" variant="outline" asChild disabled={enviando}><label className="cursor-pointer"><Upload className="mr-1 h-4 w-4" />{enviando ? "Enviando…" : "Anexar"}<input type="file" className="hidden" accept=".pdf,.xlsx,.xml,image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) enviar(f); e.target.value = ""; }} /></label></Button>
          </div>
        )}
      </div>
      {(q.data ?? []).length === 0 && <EstadoVazio texto="Nenhum documento." />}
      <div className="space-y-1">
        {(q.data ?? []).map((d) => (
          <div key={d.id} className="flex items-center justify-between gap-2 rounded-md border p-2 text-sm">
            <div className="min-w-0"><Badge variant="outline">{DOC_LABEL[d.tipo] ?? d.tipo} v{d.versao}</Badge> <span className="truncate">{d.nome}</span> <span className="text-xs text-muted-foreground">{dataBr(d.created_at)}</span></div>
            <Button size="sm" variant="ghost" onClick={() => abrir(d.arquivo_path)}><Download className="h-4 w-4" /></Button>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ───────────── Pagamentos ─────────────
const ORIGEM_LABEL: Record<string, string> = { extrato: "Extrato", debito_automatico: "Débito automático", boleto: "Boleto", transferencia: "Transferência", manual: "Manual" };
const TIPO_PAG_LABEL: Record<string, string> = { parcela: "Parcela", amortizacao_extra: "Amortização extraordinária", tarifa: "Tarifa", quitacao: "Quitação" };
export function Pagamentos({ c, parcelas, tol }: { c: ContratoVM; parcelas: ParcelaRow[]; tol: Parameters<typeof conciliarParcela>[2] }) {
  const { pode } = usePermissoes();
  const inval = useInvalidarFinan();
  const q = useQuery({ queryKey: ["finan-pagamentos", c.id], queryFn: async () => { const { data, error } = await supabase.from("fin_financ_pagamentos").select("*").eq("contrato_id", c.id).order("data", { ascending: false }); if (error) throw error; return data ?? []; } });
  const [novo, setNovo] = useState<{ parcela: string; tipo: string; data: string; valor: string; origem: string; conta: string; observacao: string } | null>(null);
  const salvar = async () => {
    if (!novo) return;
    const valor = Number(novo.valor.replace(/\./g, "").replace(",", "."));
    if (!(valor > 0) || !novo.data) return toast.error("Informe data e valor.");
    const parc = parcelas.find((p) => p.id === novo.parcela) ?? null;
    const { error } = await supabase.from("fin_financ_pagamentos").insert({ contrato_id: c.id, parcela_id: parc?.id ?? null, tipo: novo.tipo, data: novo.data, valor, origem: novo.origem, conta: novo.conta || null, observacao: novo.observacao || null });
    if (error) return toast.error(error.message);
    if (parc) {
      const pags = [...(q.data ?? []).filter((g) => g.parcela_id === parc.id).map((g) => ({ data: g.data, valor: Number(g.valor) })), { data: novo.data, valor }];
      const r = conciliarParcela({ total: Number(parc.total), vencimento: parc.vencimento }, pags, tol);
      const pago = r2(pags.reduce((s, x) => s + x.valor, 0));
      const status = pago >= Number(parc.total) - Math.max(0.01, tol?.valor ?? 1) ? "paga" : "parcial";
      const up = await supabase.from("fin_financ_parcelas").update({ valor_liquidado: pago, data_pagamento: novo.data, status, conciliacao: r.faixa, multiplas_amortizacoes: pags.length > 1 }).eq("id", parc.id);
      if (up.error) return toast.error(up.error.message);
      toast.success(`Pagamento registrado — ${r.faixa === "conciliado" ? "conciliado" : r.faixa === "ajuste" ? "conciliado com ajuste" : "divergente"}: ${r.motivo}`);
    } else toast.success("Pagamento registrado.");
    setNovo(null); q.refetch(); await inval();
  };
  const abertas = parcelas.filter((p) => p.status !== "paga").sort((a, b) => a.numero - b.numero);
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Pagamentos e liquidações</h3>
        {pode("financiamento", "editar") && <Button size="sm" variant="outline" onClick={() => setNovo({ parcela: abertas[0]?.id ?? "", tipo: "parcela", data: new Date().toISOString().slice(0, 10), valor: abertas[0] ? String(abertas[0].total).replace(".", ",") : "", origem: "debito_automatico", conta: c.row.conta_debito ?? "", observacao: "" })}><Plus className="mr-1 h-4 w-4" />Registrar pagamento</Button>}
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Tipo</TableHead><TableHead>Parcela</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Origem</TableHead><TableHead>Obs.</TableHead></TableRow></TableHeader>
          <TableBody>
            {(q.data ?? []).length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Nenhum pagamento.</TableCell></TableRow>}
            {(q.data ?? []).map((g) => (
              <TableRow key={g.id}>
                <TableCell>{dataBr(g.data)}</TableCell><TableCell>{TIPO_PAG_LABEL[g.tipo] ?? g.tipo}</TableCell>
                <TableCell>{parcelas.find((p) => p.id === g.parcela_id)?.numero ?? "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{brl(Number(g.valor))}</TableCell><TableCell>{ORIGEM_LABEL[g.origem] ?? g.origem}</TableCell>
                <TableCell className="max-w-56 truncate text-xs text-muted-foreground">{g.observacao}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {novo && (
        <Dialog open onOpenChange={(o) => !o && setNovo(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Registrar pagamento</DialogTitle></DialogHeader>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label>Tipo</Label><Select value={novo.tipo} onValueChange={(v) => setNovo({ ...novo, tipo: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(TIPO_PAG_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
              <div><Label>Parcela</Label><Select value={novo.parcela || "_"} onValueChange={(v) => setNovo({ ...novo, parcela: v === "_" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="_">Sem parcela</SelectItem>{abertas.map((p) => <SelectItem key={p.id} value={p.id}>{p.numero} · {dataBr(p.vencimento)} · {brl(Number(p.total))}</SelectItem>)}</SelectContent></Select></div>
              <div><Label>Data</Label><Input type="date" value={novo.data} onChange={(e) => setNovo({ ...novo, data: e.target.value })} /></div>
              <div><Label>Valor (R$)</Label><Input inputMode="decimal" value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} /></div>
              <div><Label>Origem</Label><Select value={novo.origem} onValueChange={(v) => setNovo({ ...novo, origem: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(ORIGEM_LABEL).filter(([k]) => k !== "extrato").map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
              <div><Label>Conta</Label><Input value={novo.conta} onChange={(e) => setNovo({ ...novo, conta: e.target.value })} /></div>
            </div>
            <div><Label>Observação</Label><Textarea value={novo.observacao} onChange={(e) => setNovo({ ...novo, observacao: e.target.value })} /></div>
            <DialogFooter><Button onClick={salvar}>Registrar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}

// ───────────── Linha do tempo ─────────────
export function LinhaDoTempo({ contratoId }: { contratoId: string }) {
  const q = useQuery({ queryKey: ["finan-eventos", contratoId], queryFn: async () => { const { data, error } = await supabase.from("fin_financ_eventos").select("*").eq("contrato_id", contratoId).order("criado_em", { ascending: false }).limit(200); if (error) throw error; return data ?? []; } });
  return (
    <Card className="p-4">
      <h3 className="mb-3 text-sm font-semibold">Linha do tempo</h3>
      {(q.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Sem eventos.</p>}
      <ol className="space-y-2 border-l pl-4">
        {(q.data ?? []).map((e) => (
          <li key={e.id} className="text-sm"><span className="text-xs text-muted-foreground">{new Date(e.criado_em).toLocaleString("pt-BR")}</span><p>{e.descricao}</p></li>
        ))}
      </ol>
    </Card>
  );
}
