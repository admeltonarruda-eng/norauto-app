import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fuel, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SemPermissao } from "@/components/sgg/shared";
import { PODE_VER } from "@/components/manutencao/shared";
import { useAuth } from "@/hooks/use-auth";
import { useFilial } from "@/hooks/use-filial";
import { brl, hojeISO, inicioMes, num, useAbastecimentos, useFrotaVeiculos } from "@/components/frota/data";
import { compararMedicao, conciliarTurno, consumoForaDaMedia, mediasPorVeiculo, prepararImportacaoFatura } from "@/lib/abastecimento";
import { useServerFn } from "@tanstack/react-start";
import { lerFaturaPosto, type FaturaPosto } from "@/lib/fatura-posto.functions";
import { readBmFile } from "@/lib/bm-file-reader";
import { analisarAbastecimentos, explicarAlertaAbastecimento, type ExplicacaoAlerta, type ResultadoAuditoria } from "@/lib/abastecimento-auditoria.functions";
import type { Achado } from "@/lib/abastecimento-auditoria";

export const Route = createFileRoute("/_app/abastecimento")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Gestão de abastecimento | Norauto" },
      { name: "description", content: "Postos internos com abertura e fechamento diário, postos externos com contrato e medição mensal, e médias de consumo por veículo." },
      { property: "og:title", content: "Gestão de abastecimento | Norauto" },
      { property: "og:description", content: "Controle diário do posto interno, medição dos postos externos e consumo por veículo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Posto = {
  id: string; nome: string; tipo: string; filial_id: string | null; combustivel: string; capacidade_litros: number | null;
  fornecedor: string | null; cnpj: string | null; contrato_numero: string | null; preco_litro: number | null;
  vigencia_inicio: string | null; vigencia_fim: string | null; dia_fechamento: number | null; ativo: boolean;
};
type Turno = {
  id: string; posto_id: string; data: string; estoque_abertura: number; encerrante_abertura: number | null; entradas_litros: number;
  nota_entrada: string | null; estoque_fechamento: number | null; encerrante_fechamento: number | null; status: string; filial_id: string | null; observacoes: string | null;
};

function usePostos() {
  return useQuery({ queryKey: ["frota-postos"], queryFn: async () => {
    const { data, error } = await supabase.from("frota_postos").select("*").order("nome");
    if (error) throw error; return (data ?? []) as Posto[];
  } });
}
function useTurnos(desde: string) {
  return useQuery({ queryKey: ["frota-turnos", desde], queryFn: async () => {
    const { data, error } = await supabase.from("frota_posto_turnos").select("*").gte("data", desde).order("data", { ascending: false });
    if (error) throw error; return (data ?? []) as Turno[];
  } });
}
async function uid() { return (await supabase.auth.getUser()).data.user?.id ?? null; }

function Page() {
  const { isAnyRole, rolesLoading } = useAuth();
  const postos = usePostos();
  const veiculos = useFrotaVeiculos();
  const d60 = new Date(Date.now() - 62 * 864e5).toISOString().slice(0, 10);
  const abast = useAbastecimentos(d60);
  const turnos = useTurnos(d60);
  const [mes, setMes] = useState(hojeISO().slice(0, 7));
  const [novoPosto, setNovoPosto] = useState<"interno" | "externo" | null>(null);
  const veic = useMemo(() => new Map((veiculos.data ?? []).map((v) => [v.id, v])), [veiculos.data]);
  if (!rolesLoading && !isAnyRole([...PODE_VER])) return <SemPermissao />;

  const doMes = (abast.data ?? []).filter((a) => a.data.startsWith(mes));
  const litros = doMes.reduce((s, a) => s + Number(a.litros), 0);
  const valor = doMes.reduce((s, a) => s + Number(a.valor_total), 0);
  const medias = mediasPorVeiculo(doMes.map((a) => ({ ...a, litros: Number(a.litros), valor_total: Number(a.valor_total) })));
  const comKml = medias.filter((m) => m.kml);
  const kmlMedio = comKml.length ? comKml.reduce((s, m) => s + (m.kml as number), 0) / comKml.length : null;
  const fora = consumoForaDaMedia(medias.map((m) => ({ placa: m.placa, kml: m.kml, modelo: veic.get(m.veiculo_id ?? "")?.modelo ?? "?" })));
  const internos = (postos.data ?? []).filter((p) => p.tipo === "interno");
  const externos = (postos.data ?? []).filter((p) => p.tipo === "externo");
  const turnosAbertosAtrasados = (turnos.data ?? []).filter((t) => t.status === "aberto" && t.data < hojeISO());

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Fuel className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-bold">Gestão de abastecimento</h1>
            <p className="text-sm text-muted-foreground">Posto interno com abertura e fechamento diário, postos externos com contrato e medição mensal.</p>
          </div>
        </div>
        <Input type="month" className="w-40" value={mes} onChange={(e) => setMes(e.target.value)} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi l="Litros no mês" v={num(litros)} />
        <Kpi l="Valor no mês" v={brl(valor)} />
        <Kpi l="Preço médio / litro" v={litros ? `R$ ${(valor / litros).toFixed(3)}` : "—"} />
        <Kpi l="Média geral km/l" v={kmlMedio == null ? "—" : num(kmlMedio, 2)} />
        <Kpi l="Turnos sem fechamento" v={num(turnosAbertosAtrasados.length)} alerta={turnosAbertosAtrasados.length > 0} />
      </div>

      <Tabs defaultValue="interno">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="interno">Posto interno (diário)</TabsTrigger>
          <TabsTrigger value="externo">Postos externos (medição)</TabsTrigger>
          <TabsTrigger value="medias">Médias por veículo</TabsTrigger>
          <TabsTrigger value="lancamentos">Lançamentos</TabsTrigger>
        </TabsList>

        <TabsContent value="interno" className="space-y-3">
          <div className="flex justify-end"><Button variant="outline" onClick={() => setNovoPosto("interno")}><Plus className="mr-1 h-4 w-4" />Cadastrar posto interno</Button></div>
          {internos.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Nenhum posto interno cadastrado. Cadastre o tanque de cada filial para começar a abertura e o fechamento diário.</Card>}
          {internos.map((p) => <PostoInterno key={p.id} posto={p} turnos={(turnos.data ?? []).filter((t) => t.posto_id === p.id)} abast={abast.data ?? []} veiculos={veiculos.data ?? []} />)}
        </TabsContent>

        <TabsContent value="externo" className="space-y-3">
          <div className="flex justify-end"><Button variant="outline" onClick={() => setNovoPosto("externo")}><Plus className="mr-1 h-4 w-4" />Cadastrar posto externo</Button></div>
          {externos.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Nenhum posto externo cadastrado. Cadastre o posto com o contrato, preço por litro e dia de fechamento.</Card>}
          {externos.map((p) => <PostoExterno key={p.id} posto={p} mes={mes} abast={(abast.data ?? []).filter((a) => a.posto_id === p.id)} veiculos={veiculos.data ?? []} />)}
        </TabsContent>

        <TabsContent value="medias" className="space-y-3">
          {fora.length > 0 && (
            <Card className="border-2 border-destructive p-3 text-sm">
              <b>Consumo acima do normal ({fora.length}):</b> {fora.map((f) => `${f.placa} (${num(f.kml as number, 2)} km/l)`).join(", ")}. Mais de 15% pior que veículos do mesmo modelo — verificar condução, vazamento, manutenção ou desvio.
            </Card>
          )}
          <Card className="overflow-x-auto p-3">
            <Table>
              <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Km rodado</TableHead><TableHead className="text-right">km/l</TableHead><TableHead className="text-right">R$/km</TableHead></TableRow></TableHeader>
              <TableBody>
                {medias.map((m) => (
                  <TableRow key={m.placa}>
                    <TableCell className="font-semibold">{m.placa}</TableCell>
                    <TableCell className="text-xs">{veic.get(m.veiculo_id ?? "")?.modelo ?? "—"}</TableCell>
                    <TableCell className="text-right text-xs">{num(m.litros, 1)}</TableCell>
                    <TableCell className="text-right text-xs">{brl(m.valor)}</TableCell>
                    <TableCell className="text-right text-xs">{m.km == null ? "—" : num(m.km)}</TableCell>
                    <TableCell className="text-right text-xs font-semibold">{m.kml == null ? "—" : num(m.kml, 2)}</TableCell>
                    <TableCell className="text-right text-xs">{m.custoKm == null ? "—" : `R$ ${m.custoKm.toFixed(2)}`}</TableCell>
                  </TableRow>
                ))}
                {!medias.length && <TableRow><TableCell colSpan={7} className="text-sm text-muted-foreground">Sem abastecimentos no mês.</TableCell></TableRow>}
              </TableBody>
            </Table>
            <p className="mt-2 text-xs text-muted-foreground">A média km/l precisa de pelo menos dois abastecimentos com km no mês; o primeiro abastecimento serve de base.</p>
          </Card>
        </TabsContent>

        <TabsContent value="lancamentos">
          <Lancamentos itens={doMes} postos={postos.data ?? []} />
        </TabsContent>
      </Tabs>

      <PostoDialog tipo={novoPosto} onClose={() => setNovoPosto(null)} />
    </div>
  );
}

function Lancamentos({ itens, postos }: { itens: { id: string; data: string; placa: string | null; posto_id: string | null; litros: number | string; valor_total: number | string; km: number | null; motorista: string | null }[]; postos: Posto[] }) {
  const analisar = useServerFn(analisarAbastecimentos);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [res, setRes] = useState<ResultadoAuditoria | null>(null);
  const [rodando, setRodando] = useState(false);
  const explicar = useServerFn(explicarAlertaAbastecimento);
  const [alerta, setAlerta] = useState<(Achado & { fonte: string }) | null>(null);
  const [expl, setExpl] = useState<ExplicacaoAlerta | null>(null);
  const [explicando, setExplicando] = useState(false);
  const abrirAlerta = async (a: Achado & { fonte: string }) => {
    setAlerta(a); setExpl(null); setExplicando(true);
    try { setExpl(await explicar({ data: { id: a.id, tipo: a.tipo, motivo: a.motivo } })); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao explicar o alerta."); }
    finally { setExplicando(false); }
  };
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const todos = itens.length > 0 && itens.every((a) => sel.has(a.id));
  const rodar = async () => {
    if (!sel.size) return toast.error("Selecione ao menos um abastecimento.");
    if (sel.size > 200) return toast.error("Selecione no máximo 200 por análise.");
    setRodando(true); setRes(null);
    try { setRes(await analisar({ data: { ids: [...sel] } })); } catch (e) { toast.error(e instanceof Error ? e.message : "Falha na análise."); }
    finally { setRodando(false); }
  };
  const achados = res ? [...res.regras.map((a) => ({ ...a, fonte: "Regra" })), ...res.ia.map((a) => ({ ...a, fonte: "IA" }))] : [];
  const porId = new Map<string, number>(); achados.forEach((a) => porId.set(a.id, (porId.get(a.id) ?? 0) + 1));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{sel.size} selecionado(s)</span>
        <Button size="sm" onClick={rodar} disabled={rodando || !sel.size}>{rodando ? "Analisando…" : "Verificar duplicidades e valores (IA)"}</Button>
        {sel.size > 0 && <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Limpar seleção</Button>}
      </div>
      {res && (
        <Card className="space-y-2 p-3">
          {res.iaErro && <p className="text-sm text-destructive">{res.iaErro}</p>}
          {res.resumo && <p className="text-sm">{res.resumo}</p>}
          {!achados.length ? <p className="text-sm text-muted-foreground">Nenhuma duplicidade ou inconsistência encontrada.</p> : (
            <ul className="space-y-1 text-sm">{achados.map((a, i) => { const r = itens.find((x) => x.id === a.id); return (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <Badge variant={a.severidade === "alta" ? "destructive" : "secondary"}>{a.tipo}</Badge>
                <Badge variant="outline">{a.fonte}</Badge>
                <span className="font-semibold">{r?.placa ?? "—"} {r ? new Date(r.data + "T12:00").toLocaleDateString("pt-BR") : ""}</span>
                <span>{a.motivo}</span>
                <Button size="sm" variant="outline" className="h-7" onClick={() => abrirAlerta(a)}>Explicar e sugerir verificação</Button>
              </li>); })}</ul>
          )}
          <p className="text-xs text-muted-foreground">A análise só aponta; nenhum lançamento é alterado.</p>
        </Card>
      )}
      <Dialog open={!!alerta} onOpenChange={(o) => { if (!o) { setAlerta(null); setExpl(null); } }}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>Alerta: {alerta?.tipo} — {itens.find((x) => x.id === alerta?.id)?.placa ?? ""}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{alerta?.motivo}</p>
          {explicando && <p className="text-sm">Analisando os dados do veículo…</p>}
          {expl && (
            <div className="space-y-3 text-sm">
              <p>{expl.explicacao}</p>
              <div><div className="font-semibold">Dados que sustentam a suspeita</div>
                <ul className="list-disc pl-5">{expl.dados.map((d, i) => <li key={i}>{d}</li>)}</ul></div>
              <div><div className="font-semibold">Como verificar</div>
                <ol className="list-decimal pl-5">{expl.verificacao.map((d, i) => <li key={i}>{d}</li>)}</ol></div>
              <p className="text-xs text-muted-foreground">Explicação gerada por IA a partir do lançamento e dos últimos 180 dias do veículo; confira antes de agir.</p>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setAlerta(null)}>Fechar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Card className="overflow-x-auto p-3">
        <Table>
          <TableHeader><TableRow><TableHead><input type="checkbox" aria-label="Selecionar todos" checked={todos} onChange={() => setSel(todos ? new Set() : new Set(itens.map((a) => a.id)))} /></TableHead><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Posto</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Km</TableHead><TableHead>Motorista</TableHead></TableRow></TableHeader>
          <TableBody>
            {itens.map((a) => (
              <TableRow key={a.id} className={porId.has(a.id) ? "bg-destructive/10" : ""}>
                <TableCell><input type="checkbox" aria-label={`Selecionar ${a.placa}`} checked={sel.has(a.id)} onChange={() => toggle(a.id)} /></TableCell>
                <TableCell className="text-xs">{new Date(a.data + "T12:00").toLocaleDateString("pt-BR")}</TableCell>
                <TableCell className="font-semibold">{a.placa}</TableCell>
                <TableCell className="text-xs">{postos.find((p) => p.id === a.posto_id)?.nome ?? "—"}</TableCell>
                <TableCell className="text-right text-xs">{num(Number(a.litros), 1)}</TableCell>
                <TableCell className="text-right text-xs">{brl(Number(a.valor_total))}</TableCell>
                <TableCell className="text-right text-xs">{a.km == null ? "—" : num(a.km)}</TableCell>
                <TableCell className="text-xs">{a.motorista ?? "—"}</TableCell>
              </TableRow>
            ))}
            {!itens.length && <TableRow><TableCell colSpan={8} className="text-sm text-muted-foreground">Sem lançamentos no mês.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

function Kpi({ l, v, alerta }: { l: string; v: string; alerta?: boolean }) {
  return <Card className={`p-3 ${alerta ? "border-2 border-destructive" : ""}`}><div className="text-xs text-muted-foreground">{l}</div><div className="text-xl font-bold text-primary">{v}</div></Card>;
}

function PostoDialog({ tipo, onClose }: { tipo: "interno" | "externo" | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { permitidas, ativa } = useFilial();
  const vazio = { nome: "", filial_id: "", combustivel: "Diesel S10", capacidade: "", fornecedor: "", cnpj: "", contrato: "", preco: "", inicio: "", fim: "", dia: "" };
  const [f, setF] = useState(vazio);
  if (!tipo) return null;
  const salvar = async () => {
    if (f.nome.trim().length < 2) return toast.error("Informe o nome do posto.");
    const filial = f.filial_id || ativa?.id || permitidas[0]?.id;
    if (!filial) return toast.error("Escolha a filial.");
    if (tipo === "externo" && !f.preco) return toast.error("Informe o preço por litro do contrato.");
    const { error } = await supabase.from("frota_postos").insert({
      nome: f.nome.trim(), tipo, filial_id: filial, combustivel: f.combustivel,
      capacidade_litros: f.capacidade ? Number(f.capacidade) : null, fornecedor: f.fornecedor || null, cnpj: f.cnpj || null,
      contrato_numero: f.contrato || null, preco_litro: f.preco ? Number(f.preco) : null,
      vigencia_inicio: f.inicio || null, vigencia_fim: f.fim || null, dia_fechamento: f.dia ? Number(f.dia) : null,
    });
    if (error) return toast.error(error.message);
    toast.success("Posto cadastrado.");
    qc.invalidateQueries({ queryKey: ["frota-postos"] });
    setF(vazio); onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{tipo === "interno" ? "Posto interno (tanque da filial)" : "Posto externo com contrato"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><Label>Nome</Label><Input value={f.nome} maxLength={120} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder={tipo === "interno" ? "Tanque Barcarena" : "Posto Ipiranga BR-316"} /></div>
          <div><Label>Filial</Label>
            <Select value={f.filial_id} onValueChange={(v) => setF({ ...f, filial_id: v })}><SelectTrigger><SelectValue placeholder={ativa?.nome ?? "Escolha"} /></SelectTrigger>
              <SelectContent>{permitidas.map((p) => <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Combustível</Label><Input value={f.combustivel} onChange={(e) => setF({ ...f, combustivel: e.target.value })} /></div>
          {tipo === "interno" ? (
            <div><Label>Capacidade do tanque (L)</Label><Input type="number" value={f.capacidade} onChange={(e) => setF({ ...f, capacidade: e.target.value })} /></div>
          ) : (
            <>
              <div><Label>Fornecedor</Label><Input value={f.fornecedor} onChange={(e) => setF({ ...f, fornecedor: e.target.value })} /></div>
              <div><Label>CNPJ</Label><Input value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: e.target.value })} /></div>
              <div><Label>Nº do contrato</Label><Input value={f.contrato} onChange={(e) => setF({ ...f, contrato: e.target.value })} /></div>
              <div><Label>Preço por litro (R$)</Label><Input type="number" step="0.001" value={f.preco} onChange={(e) => setF({ ...f, preco: e.target.value })} /></div>
              <div><Label>Dia de fechamento</Label><Input type="number" min={1} max={31} value={f.dia} onChange={(e) => setF({ ...f, dia: e.target.value })} /></div>
              <div><Label>Vigência início</Label><Input type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></div>
              <div><Label>Vigência fim</Label><Input type="date" value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} /></div>
            </>
          )}
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LancarAbastecimento({ posto, turnoId, veiculos, precoPadrao }: { posto: Posto; turnoId?: string; veiculos: { id: string; placa: string; km_atual: number; ativo: boolean }[]; precoPadrao?: number | null }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ placa: "", litros: "", km: "", valor: "", motorista: "", data: hojeISO() });
  const lancar = async () => {
    const v = veiculos.find((x) => x.placa === f.placa.trim().toUpperCase().replace("-", ""));
    const litros = Number(f.litros);
    if (!v) return toast.error("Placa não encontrada na frota.");
    if (!(litros > 0)) return toast.error("Informe os litros.");
    const km = f.km ? Number(f.km) : null;
    if (km != null && km < v.km_atual - 50) return toast.error(`Km menor que o último registrado (${num(v.km_atual)}).`);
    const valor = f.valor ? Number(f.valor) : litros * Number(precoPadrao ?? 0);
    const { error } = await supabase.from("frota_abastecimentos").insert({
      veiculo_id: v.id, placa: v.placa, data: turnoId ? hojeISO() : f.data, litros, valor_total: valor, km,
      combustivel: posto.combustivel, posto: posto.nome, posto_id: posto.id, turno_id: turnoId ?? null,
      motorista: f.motorista || null, origem: posto.tipo, filial_id: posto.filial_id,
    });
    if (error) return toast.error(error.message);
    if (km != null && km > v.km_atual) await supabase.from("manut_veiculos").update({ km_atual: km, km_atualizado_em: hojeISO() }).eq("id", v.id);
    toast.success(`${v.placa}: ${num(litros, 1)} L lançados.`);
    setF({ ...f, placa: "", litros: "", km: "", valor: "", motorista: "" });
    qc.invalidateQueries({ queryKey: ["frota-abastecimentos"] });
    qc.invalidateQueries({ queryKey: ["frota-veiculos"] });
  };
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-7">
      <Input placeholder="Placa" list="placas-frota" value={f.placa} onChange={(e) => setF({ ...f, placa: e.target.value })} />
      <datalist id="placas-frota">{veiculos.filter((v) => v.ativo).map((v) => <option key={v.id} value={v.placa} />)}</datalist>
      <Input type="number" placeholder="Litros" value={f.litros} onChange={(e) => setF({ ...f, litros: e.target.value })} />
      <Input type="number" placeholder="Km (hodômetro)" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} />
      <Input type="number" placeholder={precoPadrao ? `Valor (padrão R$ ${precoPadrao}/L)` : "Valor R$"} value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />
      <Input placeholder="Motorista" value={f.motorista} onChange={(e) => setF({ ...f, motorista: e.target.value })} />
      {!turnoId && <Input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />}
      <Button onClick={lancar}>Lançar</Button>
    </div>
  );
}

function PostoInterno({ posto, turnos, abast, veiculos }: { posto: Posto; turnos: Turno[]; abast: { turno_id: string | null; litros: number; valor_total: number; data: string }[]; veiculos: { id: string; placa: string; km_atual: number; ativo: boolean }[] }) {
  const qc = useQueryClient();
  const hoje = hojeISO();
  const turnoHoje = turnos.find((t) => t.data === hoje);
  const ultimoFechado = turnos.find((t) => t.status === "fechado");
  const [ab, setAb] = useState({ estoque: "", encerrante: "" });
  const [fe, setFe] = useState({ entradas: "", nota: "", estoque: "", encerrante: "", obs: "" });
  const saidas = (t: Turno) => abast.filter((a) => a.turno_id === t.id).reduce((s, a) => s + Number(a.litros), 0);
  const custoMedio = (() => {
    const l = abast.filter((a) => a.turno_id && turnos.some((t) => t.id === a.turno_id));
    const lt = l.reduce((s, a) => s + Number(a.litros), 0);
    return lt ? l.reduce((s, a) => s + Number(a.valor_total), 0) / lt : null;
  })();

  const abrir = async () => {
    const estoque = ab.estoque ? Number(ab.estoque) : Number(ultimoFechado?.estoque_fechamento ?? NaN);
    if (!(estoque >= 0)) return toast.error("Informe o estoque medido na abertura.");
    const { error } = await supabase.from("frota_posto_turnos").insert({
      posto_id: posto.id, data: hoje, estoque_abertura: estoque,
      encerrante_abertura: ab.encerrante ? Number(ab.encerrante) : ultimoFechado?.encerrante_fechamento ?? null,
      aberto_por: await uid(), filial_id: posto.filial_id,
    });
    if (error) return toast.error(error.message.includes("duplicate") ? "O turno de hoje já foi aberto." : error.message);
    toast.success("Turno do dia aberto.");
    qc.invalidateQueries({ queryKey: ["frota-turnos"] });
  };
  const fechar = async (t: Turno) => {
    if (!fe.estoque) return toast.error("Informe o estoque medido no fechamento.");
    const entradas = Number(t.entradas_litros) + (Number(fe.entradas) || 0);
    const c = conciliarTurno({ ...t, entradas_litros: entradas, estoque_fechamento: Number(fe.estoque), encerrante_fechamento: fe.encerrante ? Number(fe.encerrante) : null }, saidas(t));
    if (c.ok === false && !fe.obs.trim()) return toast.error(`Diferença de ${num(c.diferenca ?? 0, 1)} L fora da tolerância. Justifique na observação para fechar.`);
    const { error } = await supabase.from("frota_posto_turnos").update({
      entradas_litros: entradas, nota_entrada: fe.nota || t.nota_entrada, estoque_fechamento: Number(fe.estoque),
      encerrante_fechamento: fe.encerrante ? Number(fe.encerrante) : null, status: "fechado", fechado_por: await uid(),
      fechado_em: new Date().toISOString(), observacoes: fe.obs || null,
    }).eq("id", t.id);
    if (error) return toast.error(error.message);
    toast.success("Turno fechado.");
    setFe({ entradas: "", nota: "", estoque: "", encerrante: "", obs: "" });
    qc.invalidateQueries({ queryKey: ["frota-turnos"] });
  };

  const abertoAtrasado = turnos.find((t) => t.status === "aberto" && t.data < hoje);
  const turnoAtivo = turnoHoje?.status === "aberto" ? turnoHoje : abertoAtrasado;
  const mesTurnos = turnos.filter((t) => t.data >= inicioMes());
  const difMes = mesTurnos.filter((t) => t.status === "fechado").reduce((s, t) => s + (conciliarTurno(t, saidas(t)).diferenca ?? 0), 0);

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><span className="font-semibold">{posto.nome}</span> <span className="text-xs text-muted-foreground">{posto.combustivel}{posto.capacidade_litros ? ` · tanque ${num(posto.capacidade_litros)} L` : ""}</span></div>
        <div className="flex gap-2 text-xs">
          <Badge variant="secondary">Diferença no mês: {num(difMes, 1)} L</Badge>
          {custoMedio != null && <Badge variant="secondary">Custo médio R$ {custoMedio.toFixed(3)}/L</Badge>}
        </div>
      </div>

      {!turnoAtivo && !turnoHoje && (
        <div className="grid grid-cols-2 gap-2 rounded border p-3 md:grid-cols-4">
          <div className="col-span-2 text-sm font-medium md:col-span-4">Abrir o dia {new Date().toLocaleDateString("pt-BR")}</div>
          <Input type="number" placeholder={ultimoFechado ? `Estoque (último fechamento ${num(Number(ultimoFechado.estoque_fechamento))} L)` : "Estoque medido (L)"} value={ab.estoque} onChange={(e) => setAb({ ...ab, estoque: e.target.value })} />
          <Input type="number" placeholder="Encerrante da bomba" value={ab.encerrante} onChange={(e) => setAb({ ...ab, encerrante: e.target.value })} />
          <Button onClick={abrir}>Abrir turno</Button>
        </div>
      )}
      {turnoHoje?.status === "fechado" && <p className="text-sm text-muted-foreground">O turno de hoje já foi fechado.</p>}

      {turnoAtivo && (() => {
        const s = saidas(turnoAtivo);
        const teorico = Number(turnoAtivo.estoque_abertura) + Number(turnoAtivo.entradas_litros) + (Number(fe.entradas) || 0) - s;
        return (
          <div className="space-y-3 rounded border p-3">
            {turnoAtivo.data < hoje && <p className="text-sm font-semibold text-destructive">Turno de {new Date(turnoAtivo.data + "T12:00").toLocaleDateString("pt-BR")} ainda aberto — feche antes de abrir o dia.</p>}
            <div className="text-sm">Abertura: <b>{num(Number(turnoAtivo.estoque_abertura))} L</b> · Saídas lançadas: <b>{num(s, 1)} L</b> · Estoque teórico: <b>{num(teorico, 1)} L</b></div>
            {turnoAtivo.data === hoje && <LancarAbastecimento posto={posto} turnoId={turnoAtivo.id} veiculos={veiculos} precoPadrao={custoMedio ? Number(custoMedio.toFixed(3)) : posto.preco_litro} />}
            <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
              <div className="col-span-2 text-sm font-medium md:col-span-6">Fechamento</div>
              <Input type="number" placeholder="Entrada de combustível (L)" value={fe.entradas} onChange={(e) => setFe({ ...fe, entradas: e.target.value })} />
              <Input placeholder="NF da entrada" value={fe.nota} onChange={(e) => setFe({ ...fe, nota: e.target.value })} />
              <Input type="number" placeholder="Estoque medido (L)" value={fe.estoque} onChange={(e) => setFe({ ...fe, estoque: e.target.value })} />
              <Input type="number" placeholder="Encerrante final" value={fe.encerrante} onChange={(e) => setFe({ ...fe, encerrante: e.target.value })} />
              <Input placeholder="Observação / justificativa" value={fe.obs} onChange={(e) => setFe({ ...fe, obs: e.target.value })} />
              <Button onClick={() => fechar(turnoAtivo)}>Fechar turno</Button>
            </div>
          </div>
        );
      })()}

      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead className="text-right">Abertura</TableHead><TableHead className="text-right">Entradas</TableHead><TableHead className="text-right">Saídas</TableHead><TableHead className="text-right">Teórico</TableHead><TableHead className="text-right">Medido</TableHead><TableHead className="text-right">Diferença</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
          <TableBody>
            {turnos.slice(0, 31).map((t) => {
              const c = conciliarTurno(t, saidas(t));
              return (
                <TableRow key={t.id}>
                  <TableCell className="text-xs">{new Date(t.data + "T12:00").toLocaleDateString("pt-BR")}</TableCell>
                  <TableCell className="text-right text-xs">{num(Number(t.estoque_abertura))}</TableCell>
                  <TableCell className="text-right text-xs">{num(Number(t.entradas_litros))}</TableCell>
                  <TableCell className="text-right text-xs">{num(saidas(t), 1)}</TableCell>
                  <TableCell className="text-right text-xs">{num(c.teorico, 1)}</TableCell>
                  <TableCell className="text-right text-xs">{t.estoque_fechamento == null ? "—" : num(Number(t.estoque_fechamento))}</TableCell>
                  <TableCell className={`text-right text-xs font-semibold ${c.ok === false ? "text-destructive" : ""}`}>{c.diferenca == null ? "—" : num(c.diferenca, 1)}</TableCell>
                  <TableCell>{t.status === "aberto" ? <Badge variant="secondary">Aberto</Badge> : c.ok ? <Badge variant="outline">Confere</Badge> : <Badge variant="destructive" title={t.observacoes ?? ""}>Divergente</Badge>}</TableCell>
                </TableRow>
              );
            })}
            {!turnos.length && <TableRow><TableCell colSpan={8} className="text-sm text-muted-foreground">Nenhum turno registrado.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

function PostoExterno({ posto, mes, abast, veiculos }: { posto: Posto; mes: string; abast: { data: string; litros: number; valor_total: number }[]; veiculos: { id: string; placa: string; km_atual: number; ativo: boolean }[] }) {
  const qc = useQueryClient();
  const competencia = mes + "-01";
  const med = useQuery({ queryKey: ["frota-posto-medicao", posto.id, competencia], queryFn: async () => {
    const { data } = await supabase.from("frota_posto_medicoes").select("*").eq("posto_id", posto.id).eq("competencia", competencia).maybeSingle();
    return data;
  } });
  const [forn, setForn] = useState({ litros: "", valor: "", nf: "", obs: "" });
  const [lancar, setLancar] = useState(false);
  const doMes = abast.filter((a) => a.data.startsWith(mes));
  const sistema = { litros: doMes.reduce((s, a) => s + Number(a.litros), 0), valor: doMes.reduce((s, a) => s + Number(a.valor_total), 0) };
  const m = med.data;
  const comp = compararMedicao(sistema, { litros: m?.litros_fornecedor ?? (forn.litros ? Number(forn.litros) : null), valor: m?.valor_fornecedor ?? (forn.valor ? Number(forn.valor) : null) });
  const vencido = posto.vigencia_fim && posto.vigencia_fim < hojeISO();

  const salvar = async (status: "conferida" | "aprovada" | "contestada") => {
    const valorF = forn.valor ? Number(forn.valor) : m?.valor_fornecedor;
    if (valorF == null) return toast.error("Informe o valor da fatura do posto.");
    if (status === "aprovada" && comp.status === "divergente" && !forn.obs.trim() && !m?.observacoes) return toast.error("Valor divergente: justifique antes de aprovar ou conteste.");
    const payload = {
      posto_id: posto.id, competencia, litros_sistema: sistema.litros, valor_sistema: sistema.valor,
      litros_fornecedor: forn.litros ? Number(forn.litros) : m?.litros_fornecedor ?? null, valor_fornecedor: valorF,
      nota_fiscal: forn.nf || m?.nota_fiscal || null, status, observacoes: forn.obs || m?.observacoes || null,
      conferido_por: await uid(), conferido_em: new Date().toISOString(), filial_id: posto.filial_id,
    };
    const { error } = await supabase.from("frota_posto_medicoes").upsert(payload, { onConflict: "posto_id,competencia" });
    if (error) return toast.error(error.message);
    toast.success(`Medição ${status}.`);
    qc.invalidateQueries({ queryKey: ["frota-posto-medicao", posto.id, competencia] });
  };

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold">{posto.nome}</span>{" "}
          <span className="text-xs text-muted-foreground">{posto.fornecedor ?? ""} {posto.contrato_numero ? `· contrato ${posto.contrato_numero}` : ""} · R$ {Number(posto.preco_litro ?? 0).toFixed(3)}/L{posto.dia_fechamento ? ` · fecha dia ${posto.dia_fechamento}` : ""}</span>
        </div>
        <div className="flex gap-2">
          {vencido && <Badge variant="destructive">Contrato vencido</Badge>}
          <Badge variant={m?.status === "aprovada" ? "outline" : m?.status === "contestada" ? "destructive" : "secondary"}>Medição {m?.status ?? "aberta"}</Badge>
          <Button size="sm" variant="outline" onClick={() => setLancar(!lancar)}>Lançar abastecimento</Button>
          <ImportarFatura posto={posto} veiculos={veiculos} onTotais={(t) => setForn((f) => ({ ...f, litros: t.litros != null ? String(t.litros) : f.litros, valor: t.valor != null ? String(t.valor) : f.valor, nf: t.nf ?? f.nf }))} />
        </div>
      </div>
      {lancar && <LancarAbastecimento posto={posto} veiculos={veiculos} precoPadrao={posto.preco_litro} />}
      <div className="grid gap-2 text-sm md:grid-cols-3">
        <div className="rounded border p-2">Sistema: <b>{num(sistema.litros, 1)} L · {brl(sistema.valor)}</b><div className="text-xs text-muted-foreground">{doMes.length} abastecimento(s) lançados no mês</div></div>
        <div className="rounded border p-2">Fatura do posto: <b>{m?.valor_fornecedor != null ? `${num(Number(m.litros_fornecedor ?? 0), 1)} L · ${brl(Number(m.valor_fornecedor))}` : "não informada"}</b>{m?.nota_fiscal && <div className="text-xs text-muted-foreground">NF {m.nota_fiscal}</div>}</div>
        <div className={`rounded border p-2 ${comp.status === "divergente" ? "border-destructive" : ""}`}>Diferença: <b>{comp.difValor == null ? "—" : brl(comp.difValor)}</b> {comp.status === "confere" ? <Badge variant="outline">Confere</Badge> : comp.status === "divergente" ? <Badge variant="destructive">Divergente</Badge> : null}</div>
      </div>
      {m?.status !== "aprovada" && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-7">
          <Input type="number" placeholder="Litros na fatura" value={forn.litros} onChange={(e) => setForn({ ...forn, litros: e.target.value })} />
          <Input type="number" placeholder="Valor da fatura (R$)" value={forn.valor} onChange={(e) => setForn({ ...forn, valor: e.target.value })} />
          <Input placeholder="Nº NF" value={forn.nf} onChange={(e) => setForn({ ...forn, nf: e.target.value })} />
          <Input placeholder="Observação" value={forn.obs} onChange={(e) => setForn({ ...forn, obs: e.target.value })} />
          <Button variant="outline" onClick={() => salvar("conferida")}>Conferir</Button>
          <Button onClick={() => salvar("aprovada")}>Aprovar</Button>
          <Button variant="destructive" onClick={() => salvar("contestada")}>Contestar</Button>
        </div>
      )}
    </Card>
  );
}

const SITUACAO_FATURA = { ok: "Lançar", duplicada: "Já lançado", sem_veiculo: "Placa fora da frota", incompleta: "Incompleta" } as const;

/** Importa a fatura do posto (PDF ou Excel): a IA lê, o usuário confere e só então os abastecimentos são lançados. */
function ImportarFatura({ posto, veiculos, onTotais }: { posto: Posto; veiculos: { id: string; placa: string; km_atual: number; ativo: boolean }[]; onTotais: (t: { litros: number | null; valor: number | null; nf: string | null }) => void }) {
  const qc = useQueryClient();
  const ler = useServerFn(lerFaturaPosto);
  const [aberto, setAberto] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [fat, setFat] = useState<FaturaPosto | null>(null);
  const [linhas, setLinhas] = useState<ReturnType<typeof prepararImportacaoFatura>>([]);

  const arquivo = async (file?: File) => {
    if (!file) return;
    setLendo(true); setFat(null); setLinhas([]);
    try {
      const c = await readBmFile(file);
      const r = await ler({ data: { fileName: file.name, text: c.text, images: c.images } });
      const datas = r.linhas.map((l) => l.data).filter(Boolean) as string[];
      let existentes: { placa: string; data: string; litros: number }[] = [];
      if (datas.length) {
        const min = datas.reduce((a, b) => (a < b ? a : b)), max = datas.reduce((a, b) => (a > b ? a : b));
        const { data } = await supabase.from("frota_abastecimentos").select("placa,data,litros").gte("data", min).lte("data", max).limit(10000);
        existentes = (data ?? []).map((x) => ({ placa: x.placa ?? "", data: x.data, litros: Number(x.litros) }));
      }
      setFat(r); setLinhas(prepararImportacaoFatura(r.linhas, veiculos, existentes));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao ler a fatura.");
    } finally { setLendo(false); }
  };

  const ok = linhas.filter((l) => l.situacao === "ok");
  const confirmar = async () => {
    if (!fat) return;
    setSalvando(true);
    const rows = ok.map((l) => ({
      veiculo_id: l.veiculo_id!, placa: l.placaFrota!, data: l.data!, litros: Number(l.litros),
      valor_total: l.valor != null ? Number(l.valor) : Number(l.litros) * Number(posto.preco_litro ?? 0), km: l.km,
      combustivel: posto.combustivel, posto: posto.nome, posto_id: posto.id, turno_id: null,
      motorista: l.motorista, origem: posto.tipo, filial_id: posto.filial_id,
    }));
    if (rows.length) {
      const { error } = await supabase.from("frota_abastecimentos").insert(rows);
      if (error) { setSalvando(false); return toast.error(error.message); }
      for (const l of ok) {
        const v = veiculos.find((x) => x.id === l.veiculo_id);
        if (v && l.km != null && l.km > v.km_atual) await supabase.from("manut_veiculos").update({ km_atual: l.km, km_atualizado_em: hojeISO() }).eq("id", v.id);
      }
    }
    onTotais({ litros: fat.total_litros, valor: fat.total_valor, nf: fat.nota_fiscal });
    toast.success(`${rows.length} abastecimento(s) lançados. Totais da fatura preenchidos para conferência.`);
    qc.invalidateQueries({ queryKey: ["frota-abastecimentos"] });
    qc.invalidateQueries({ queryKey: ["frota-veiculos"] });
    setSalvando(false); setAberto(false); setFat(null); setLinhas([]);
  };

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setAberto(true)}>Importar fatura (PDF/Excel)</Button>
      <Dialog open={aberto} onOpenChange={(o) => !lendo && !salvando && setAberto(o)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader><DialogTitle>Importar fatura — {posto.nome}</DialogTitle></DialogHeader>
          <Input type="file" accept=".pdf,.xlsx,.xlsm,.csv,image/*" disabled={lendo} onChange={(e) => arquivo(e.target.files?.[0])} />
          {lendo && <p className="text-sm text-muted-foreground">Lendo a fatura… pode levar até um minuto.</p>}
          {fat && (
            <div className="space-y-2">
              <div className="text-sm">NF <b>{fat.nota_fiscal ?? "—"}</b> · Total da fatura <b>{fat.total_litros != null ? `${num(fat.total_litros, 1)} L` : "—"} · {fat.total_valor != null ? brl(fat.total_valor) : "—"}</b> · {ok.length} de {linhas.length} linha(s) para lançar</div>
              <div className="max-h-96 overflow-auto rounded border">
                <Table>
                  <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Km</TableHead><TableHead>Motorista</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
                  <TableBody>{linhas.map((l, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-xs">{l.data ?? "—"}</TableCell><TableCell className="text-xs">{l.placa ?? "—"}</TableCell>
                      <TableCell className="text-right text-xs">{l.litros != null ? num(l.litros, 1) : "—"}</TableCell>
                      <TableCell className="text-right text-xs">{l.valor != null ? brl(l.valor) : "—"}</TableCell>
                      <TableCell className="text-right text-xs">{l.km != null ? num(l.km) : "—"}</TableCell>
                      <TableCell className="text-xs">{l.motorista ?? ""}</TableCell>
                      <TableCell><Badge variant={l.situacao === "ok" ? "secondary" : l.situacao === "duplicada" ? "outline" : "destructive"}>{SITUACAO_FATURA[l.situacao]}</Badge></TableCell>
                    </TableRow>
                  ))}</TableBody>
                </Table>
              </div>
              <p className="text-xs text-muted-foreground">Só as linhas "Lançar" entram no sistema. Placas fora da frota e linhas incompletas ficam de fora; os totais da fatura vão para a medição do mês para conferência.</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)} disabled={lendo || salvando}>Cancelar</Button>
            <Button onClick={confirmar} disabled={!fat || salvando}>{salvando ? "Lançando…" : `Confirmar (${ok.length})`}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
