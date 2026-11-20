import { createFileRoute } from "@tanstack/react-router";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Printer } from "lucide-react";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { usePodeEditar } from "@/components/frota/shared";
import { usePlanos, useVeiculos, type PlanoRow } from "@/components/manutencao/shared";
import { useManuais } from "@/components/manutencao/ManuaisVeiculos";
import { Link } from "@tanstack/react-router";
import { CONDICAO_LABEL, GRUPO_LABEL, aplicacaoLabel, intervaloLabel, modeloPadrao, planosPorModelo, type Condicao, type GrupoVeiculo } from "@/lib/manutencao";

export const Route = createFileRoute("/_app/manutencao/planos")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Planos de manutenção | Norauto" },
      { name: "description", content: "Planos preventivos MA, M1, M2, LUB, LA, ZF e específicos, com intervalos e checklist." },
      { property: "og:title", content: "Planos de manutenção | Norauto" },
      { property: "og:description", content: "Intervalos de quilometragem e itens de cada plano preventivo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  const planos = usePlanos();
  const podeEditar = usePodeEditar();
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [editar, setEditar] = useState<PlanoRow | null>(null);
  const veiculos = useVeiculos();
  const porModelo = useMemo(() => planosPorModelo(planos.data ?? [], (veiculos.data ?? []).filter((v) => v.ativo)), [planos.data, veiculos.data]);
  const manualDoModelo = useMemo(() => {
    const m = new Map<string, { nome: string; aprovado: boolean }>();
    for (const v of veiculos.data ?? []) if (v.ativo && v.manual?.nome && !v.manual.escolhido) m.set(modeloPadrao(v.modelo), { nome: v.manual.nome, aprovado: v.manual.aprovado });
    return m;
  }, [veiculos.data]);
  const [soAtivos, setSoAtivos] = useState(false);
  const [soPlano, setSoPlano] = useState<string | null>(null);
  const manuais = useManuais();
  const manualPorId = useMemo(() => new Map((manuais.data ?? []).map((m) => [m.id, m])), [manuais.data]);
  const [mostrar, setMostrar] = useState<"todos" | "gerais" | "manuais">("gerais");
  const visiveis = (planos.data ?? []).filter((p) => mostrar === "todos" || (mostrar === "manuais" ? !!p.manual_id : !p.manual_id));
  const imprimir = (id: string | null, ativos = false) => {
    setSoPlano(id); setSoAtivos(ativos);
    setTimeout(() => { window.print(); setSoPlano(null); setSoAtivos(false); }, 50);
  };
  if (planos.error) return <QueryErrorCard error={planos.error} onRetry={() => planos.refetch()} />;

  const toggle = async (id: string, ativo: boolean) => {
    const { error } = await supabase.from("manut_planos").update({ ativo }).eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["manut-planos"] });
  };

  return (
    <div className="space-y-3">
      <ReportLogosHeader titulo="Planos de manutenção preventiva"
        subtitulo={`Emitido em ${new Date().toLocaleDateString("pt-BR")}${soAtivos ? " · somente planos ativos" : ""}`} />
      <Card className="p-4 text-sm text-muted-foreground print:border-0 print:p-0">
        Uso severo misto (plano geral Norauto): MA uma única vez aos 10.000 km no veículo 0 km; M1 a cada 25.000 km; M2 a cada 75.000 km,
        executado na mesma visita do M1. Cada plano vale só para os tipos de veículo marcados nele (leves, vans, micro-ônibus,
        ônibus, motos) e, quando indicado, para uma marca/modelo (ex.: IVECO); o tipo vem do modelo do veículo. Os planos podem vencer por quilometragem,
        por tempo (6 ou 12 meses) ou pelos dois — vale o que ocorrer primeiro. A lavagem completa (LAV) vence a cada 30 dias.
        Ao concluir uma O.S. preventiva, a próxima de cada plano é agendada automaticamente.
      </Card>
      <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
        <Select value={mostrar} onValueChange={(v) => setMostrar(v as typeof mostrar)}>
          <SelectTrigger className="w-full sm:w-56" aria-label="Quais planos mostrar"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="gerais">Planos gerais Norauto</SelectItem>
            <SelectItem value="manuais">Planos dos manuais</SelectItem>
            <SelectItem value="todos">Todos os planos</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" asChild><Link to="/manutencao/manuais">Manuais e plano por veículo</Link></Button>
        <Button variant="outline" onClick={() => imprimir(null)}><Printer className="mr-1 h-4 w-4" />Imprimir todos</Button>
        <Button variant="outline" onClick={() => imprimir(null, true)}><Printer className="mr-1 h-4 w-4" />Imprimir ativos</Button>
        {podeEditar && <Button onClick={() => setNovo(true)}><Plus className="mr-1 h-4 w-4" />Novo plano</Button>}
      </div>
      <Card className="p-4 print:hidden">
        <h3 className="mb-1 font-semibold">Planos por modelo</h3>
        <p className="mb-2 text-xs text-muted-foreground">Planos que valem hoje para cada modelo (gerais + manual aprovado). O tipo (leve, van, micro-ônibus, ônibus, moto) vem do modelo, mesmo quando o cadastro está com o tipo em branco ou diferente. Ajustes de uma placa só aparecem em "Manuais e plano por veículo".</p>
        <div className="max-h-96 overflow-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Modelo</TableHead><TableHead>Tipo</TableHead><TableHead>Manual</TableHead><TableHead className="text-right">Veículos</TableHead><TableHead>Planos ativos que se aplicam</TableHead></TableRow></TableHeader>
            <TableBody>
              {porModelo.map((m) => (
                <TableRow key={m.modelo}>
                  <TableCell className="text-xs">{m.modelo}</TableCell>
                  <TableCell className="text-xs">{GRUPO_LABEL[m.grupo]}{m.tiposCadastro.length > 1 ? <span className="block text-warning">cadastro: {m.tiposCadastro.join(" / ")}</span> : null}</TableCell>
                  <TableCell className="text-xs">{manualDoModelo.get(m.modelo) ? <>{manualDoModelo.get(m.modelo)!.nome}<span className={`block ${manualDoModelo.get(m.modelo)!.aprovado ? "text-muted-foreground" : "text-warning"}`}>{manualDoModelo.get(m.modelo)!.aprovado ? "aprovado" : "rascunho"}</span></> : <span className="text-muted-foreground">sem manual</span>}</TableCell>
                  <TableCell className="text-right text-xs">{m.veiculos}</TableCell>
                  <TableCell className="text-xs">{m.planos.join(", ") || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>
      <div className="grid gap-3 lg:grid-cols-2 print:block print:space-y-3">
        {visiveis.map((p) => (
          <Card key={p.id} className={`p-4 space-y-2 print:break-inside-avoid print:shadow-none ${(soPlano && soPlano !== p.id) || (soAtivos && !p.ativo) ? "print:hidden" : ""}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-bold">{p.codigo} — {p.nome}</div>
                <div className="text-xs text-muted-foreground">
                  {p.numero_plano ? `Plano ${p.numero_plano} · ` : ""}{intervaloLabel(p)} · {p.manual_id ? "só veículos deste manual" : aplicacaoLabel(p)}{p.condicao !== "todos" ? ` · ${CONDICAO_LABEL[p.condicao]}` : ""}
                  {p.abre_junto_com ? ` · na mesma O.S. do ${p.abre_junto_com}` : ""}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {!p.ativo && <Badge variant="outline">Inativo</Badge>}
                {podeEditar && !p.manual_id && <Button size="icon" variant="ghost" className="h-8 w-8 print:hidden" aria-label={`Tipos de veículo do plano ${p.codigo}`} onClick={() => setEditar(p)}><Pencil className="h-4 w-4" /></Button>}
                <Button size="icon" variant="ghost" className="h-8 w-8 print:hidden" aria-label={`Imprimir plano ${p.codigo}`} onClick={() => imprimir(p.id)}><Printer className="h-4 w-4" /></Button>
                {podeEditar && <Switch className="print:hidden" aria-label={`Ativar plano ${p.codigo}`} checked={p.ativo} onCheckedChange={(v) => toggle(p.id, v)} />}
              </div>
            </div>
            {p.manual_id && manualPorId.get(p.manual_id) && (
              <p className="text-xs"><Badge variant={manualPorId.get(p.manual_id)!.status === "aprovado" ? "default" : "outline"} className="mr-1">{manualPorId.get(p.manual_id)!.status === "aprovado" ? "Manual aprovado" : "Manual em rascunho"}</Badge>{manualPorId.get(p.manual_id)!.nome}</p>
            )}
            {!p.manual_id && p.substituido_por_manual && <p className="text-xs text-muted-foreground">Deixa de valer para veículos cujo manual aprovado cobre toda a mecânica.</p>}
            {p.fonte && <p className="break-words text-xs text-muted-foreground">Origem: {p.fonte}</p>}
            {p.observacoes && <p className="text-sm text-warning">{p.observacoes}</p>}
            <ol className="space-y-1 text-sm">
              {p.itens.map((i) => (
                <li key={i.id} className="flex gap-2">
                  <span className="w-8 shrink-0 text-muted-foreground">{i.codigo}</span>
                  <span className="flex-1">{i.descricao}</span>
                  {i.acao === "substituir" && <Badge variant="secondary" className="h-5 shrink-0">Troca</Badge>}
                </li>
              ))}
            </ol>
          </Card>
        ))}
      </div>
      <NovoPlano open={novo} onOpenChange={setNovo} />
      <AplicacaoPlano plano={editar} onClose={() => setEditar(null)} />
    </div>
  );
}

type TipoIntervalo = "km" | "tempo" | "ambos";

function NovoPlano({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const manuais = useManuais();
  const [manualId, setManualId] = useState("nenhum");
  const [f, setF] = useState({ codigo: "", nome: "", numero: "", km: "", unica: false, condicao: "todos" as Condicao, junto: "", itens: "", tipo: "km" as TipoIntervalo, meses: "6", mesesOutro: "", grupos: [] as GrupoVeiculo[], modelos: "" });
  const mesesNum = f.meses === "outro" || f.meses === "dias" ? Number(f.mesesOutro) : Number(f.meses);
  const emDias = f.meses === "dias";
  const salvar = async () => {
    const linhas = f.itens.split("\n").map((l) => l.replace(/^\s*\[\s*\]\s*/, "").trim()).filter(Boolean);
    const precisaKm = f.tipo !== "tempo";
    const precisaTempo = f.tipo !== "km";
    if (!f.codigo || !f.nome || !linhas.length) return toast.error("Preencha código, nome e ao menos um item.");
    if (precisaKm && !Number(f.km)) return toast.error("Informe o intervalo em km.");
    if (precisaTempo && !mesesNum) return toast.error(emDias ? "Informe o intervalo em dias." : "Informe o intervalo em meses.");
    const { data, error } = await supabase.from("manut_planos").insert({
      codigo: f.codigo.trim().toUpperCase(), nome: f.nome, numero_plano: Number(f.numero) || null,
      intervalo_km: precisaKm ? Number(f.km) : null,
      intervalo_meses: precisaTempo && !emDias ? mesesNum : null,
      intervalo_dias: precisaTempo && emDias ? mesesNum : null,
      unica_vez: f.unica, condicao: f.condicao, abre_junto_com: f.junto.trim().toUpperCase() || null, ordem: 100,
      grupos: f.grupos.length ? f.grupos : null, modelos: listaModelos(f.modelos),
      manual_id: manualId === "nenhum" ? null : manualId,
    }).select("id").single();
    if (error || !data) return toast.error(error?.message.includes("duplicate") ? "Já existe um plano com esse código." : error?.message);
    const itens = linhas.map((l, idx) => {
      const m = l.match(/^([\d.]+)\s*-\s*(.*)$/);
      const desc = m ? m[2] : l;
      return { plano_id: data.id, ordem: idx, codigo: m ? m[1] : String(idx + 1), descricao: desc, acao: /SUBSTITU|TROCA/i.test(desc) ? "substituir" : "verificar" };
    });
    const r = await supabase.from("manut_plano_itens").insert(itens);
    if (r.error) return toast.error(r.error.message);
    toast.success("Plano cadastrado.");
    qc.invalidateQueries({ queryKey: ["manut-planos"] });
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>Novo plano de manutenção</DialogTitle>
          <DialogDescription>Cole os itens do plano, um por linha (ex.: "1.1 - Substituir filtro…").</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Código</Label><Input value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} placeholder="OT" /></div>
          <div><Label>Nº do plano</Label><Input value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} /></div>
          <div className="col-span-2"><Label>Nome</Label><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></div>
          <div className="col-span-2"><Label>Controle do vencimento</Label>
            <Select value={f.tipo} onValueChange={(v) => setF({ ...f, tipo: v as TipoIntervalo })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="km">Por quilometragem</SelectItem>
                <SelectItem value="tempo">Por tempo (dias ou meses)</SelectItem>
                <SelectItem value="ambos">Km ou tempo — o que ocorrer primeiro</SelectItem>
              </SelectContent></Select></div>
          {f.tipo !== "tempo" && <div><Label>Intervalo (km)</Label><Input type="number" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} /></div>}
          {f.tipo !== "km" && (
            <div><Label>Intervalo de tempo</Label>
              <Select value={f.meses} onValueChange={(v) => setF({ ...f, meses: v })}><SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="6">6 meses</SelectItem>
                  <SelectItem value="12">12 meses</SelectItem>
                  <SelectItem value="outro">Outro período em meses…</SelectItem>
                  <SelectItem value="dias">Em dias (ex.: 30 dias)…</SelectItem>
                </SelectContent></Select>
              {(f.meses === "outro" || f.meses === "dias") && <Input className="mt-1" type="number" min={1} value={f.mesesOutro} onChange={(e) => setF({ ...f, mesesOutro: e.target.value })} placeholder={emDias ? "Dias" : "Meses"} />}
            </div>
          )}
          <div><Label>Condição</Label>
            <Select value={f.condicao} onValueChange={(v) => setF({ ...f, condicao: v as Condicao })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(CONDICAO_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
          <div className="col-span-2"><Label>Manual do veículo (opcional)</Label>
            <Select value={manualId} onValueChange={setManualId}><SelectTrigger aria-label="Manual do plano"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="nenhum">Plano geral (sem manual)</SelectItem>
                {(manuais.data ?? []).map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
              </SelectContent></Select>
            {manualId !== "nenhum" && <p className="mt-1 text-xs text-muted-foreground">Vale só para os veículos desse manual, depois que o manual for aprovado (tipos e modelos abaixo são ignorados).</p>}</div>
          <div className="col-span-2"><GruposCampo grupos={f.grupos} onChange={(g) => setF({ ...f, grupos: g })} modelos={f.modelos} onModelos={(m) => setF({ ...f, modelos: m })} /></div>
          <div><Label>Abrir junto com (código)</Label><Input value={f.junto} onChange={(e) => setF({ ...f, junto: e.target.value })} placeholder="M1" /></div>
          <label className="flex items-center gap-2 pt-6 text-sm"><Switch checked={f.unica} onCheckedChange={(v) => setF({ ...f, unica: v })} />Executa uma única vez</label>
          <div className="col-span-2"><Label>Itens</Label><Textarea rows={8} value={f.itens} onChange={(e) => setF({ ...f, itens: e.target.value })} /></div>
        </div>
        <DialogFooter><Button onClick={salvar}>Salvar plano</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const listaModelos = (t: string) => { const l = t.split(/[,;\n]/).map((x) => x.trim().toUpperCase()).filter(Boolean); return l.length ? l : null; };

function GruposCampo({ grupos, onChange, modelos, onModelos }: { grupos: GrupoVeiculo[]; onChange: (g: GrupoVeiculo[]) => void; modelos: string; onModelos: (m: string) => void }) {
  return (
    <div className="space-y-2">
      <Label>Tipos de veículo (nenhum marcado = todos)</Label>
      <div className="flex flex-wrap gap-3">
        {(Object.keys(GRUPO_LABEL) as GrupoVeiculo[]).map((g) => (
          <label key={g} className="flex items-center gap-1.5 text-sm">
            <Checkbox checked={grupos.includes(g)} onCheckedChange={(v) => onChange(v ? [...grupos, g] : grupos.filter((x) => x !== g))} />{GRUPO_LABEL[g]}
          </label>
        ))}
      </div>
      <div><Label>Só para modelos/marcas com (opcional, separe por vírgula)</Label><Input value={modelos} onChange={(e) => onModelos(e.target.value)} placeholder="Ex.: IVECO" /></div>
    </div>
  );
}

function AplicacaoPlano({ plano, onClose }: { plano: PlanoRow | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [g, setG] = useState<GrupoVeiculo[]>([]);
  const [m, setM] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  if (plano && aberto !== plano.id) { setAberto(plano.id); setG((plano.grupos ?? []) as GrupoVeiculo[]); setM((plano.modelos ?? []).join(", ")); }
  const salvar = async () => {
    if (!plano) return;
    const { error } = await supabase.from("manut_planos").update({ grupos: g.length ? g : null, modelos: listaModelos(m) }).eq("id", plano.id);
    if (error) return toast.error(error.message);
    toast.success(`Plano ${plano.codigo} atualizado. A agenda de cada veículo já usa a nova regra.`);
    qc.invalidateQueries({ queryKey: ["manut-planos"] });
    setAberto(null); onClose();
  };
  return (
    <Dialog open={!!plano} onOpenChange={(o) => { if (!o) { setAberto(null); onClose(); } }}>
      <PainelLateralContent className="max-w-lg">
        <DialogHeader><DialogTitle>A que veículos o plano {plano?.codigo} se aplica</DialogTitle>
          <DialogDescription>Vale para a agenda, para a abertura de O.S. e para o plano impresso na O.S. O.S. já abertas não mudam.</DialogDescription></DialogHeader>
        <GruposCampo grupos={g} onChange={setG} modelos={m} onModelos={setM} />
        <DialogFooter><Button onClick={salvar}>Salvar</Button></DialogFooter>
      </PainelLateralContent>
    </Dialog>
  );
}
