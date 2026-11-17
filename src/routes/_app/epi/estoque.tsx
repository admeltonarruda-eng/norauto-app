import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ClipboardCheck, Download, PackagePlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { hojeIso } from "@/lib/billing-status";
import { HORIZONTE_REPOSICAO_DIAS, TAMANHOS_SUGERIDOS, ajusteInventario, chaveEstoque, saldoEstoque, sugestaoReposicao, type Categoria } from "@/lib/epi";
import { useFiliaisVisiveis } from "@/components/sgg/shared";
import { useColabsEpi, useEntregasEpi, useInvalidarEpi, useItensEpi, useMovimentosEpi, useTamanhosEpi } from "@/components/epi/dados";

export const Route = createFileRoute("/_app/epi/estoque")({
  component: Estoque,
  head: () => ({
    meta: [
      { title: "Estoque e reposição de EPI e uniformes | Norauto" },
      { name: "description", content: "Saldo por filial com baixa automática nas entregas, consumo médio e sugestão de compra para os próximos 90 dias." },
      { property: "og:title", content: "Estoque e reposição de EPI e uniformes | Norauto" },
      { property: "og:description", content: "Quanto comprar de cada EPI e uniforme, por tamanho e filial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const TIPO_LABEL = { entrada: "Entrada", ajuste: "Ajuste de inventário", entrega: "Entrega", estorno: "Estorno (entrega apagada)" } as const;

function Estoque() {
  const hoje = hojeIso();
  const { filiais } = useFiliaisVisiveis();
  const itens = useItensEpi();
  const entregas = useEntregasEpi();
  const colabs = useColabsEpi();
  const tamanhos = useTamanhosEpi();
  const movs = useMovimentosEpi();
  const [filial, setFilial] = useState("todas");
  const [cat, setCat] = useState<Categoria>("epi");
  const [lancar, setLancar] = useState<"entrada" | "ajuste" | null>(null);
  const ids = filial === "todas" ? filiais.map((f) => f.id) : [filial];
  const nomeFilial = new Map(filiais.map((f) => [f.id, f.nome]));

  const linhas = useMemo(() => sugestaoReposicao({
    itens: (itens.data ?? []).filter((i) => i.categoria === cat), entregas: entregas.data ?? [], colaboradores: colabs.data ?? [],
    tamanhos: tamanhos.data ?? new Map(), movimentos: movs.data ?? [], filiais: ids, hoje,
  }), [itens.data, entregas.data, colabs.data, tamanhos.data, movs.data, cat, ids.join(","), hoje]);
  const historico = (movs.data ?? []).filter((m) => ids.includes(m.filial_id)).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 60);
  const nomeItem = new Map((itens.data ?? []).map((i) => [i.id, i.nome]));

  const exportar = async () => {
    const { exportToExcel } = await import("@/lib/export-report");
    await exportToExcel(`reposicao-${cat}-${hoje}`, [
      { header: "Item", key: "item" }, { header: "Tamanho", key: "tamanho" }, { header: "Saldo", key: "saldo", align: "right" },
      { header: "Mínimo", key: "minimo", align: "right" }, { header: "Trocas 90 dias", key: "trocas", align: "right" },
      { header: "Média/mês", key: "media_mensal", align: "right" }, { header: "Necessidade 90 dias", key: "necessidade", align: "right" },
      { header: "Comprar", key: "comprar", align: "right" }, { header: "Por quê", key: "motivo" },
    ], linhas.map((l) => ({ ...l, tamanho: l.tamanho || "único" })));
  };

  const erro = itens.error ?? entregas.error ?? colabs.error ?? movs.error;
  if (erro) return <QueryErrorCard error={erro} onRetry={() => { itens.refetch(); entregas.refetch(); colabs.refetch(); movs.refetch(); }} />;

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-2 p-3">
        <div className="w-64">
          <Label className="text-xs">Filial</Label>
          <Select value={filial} onValueChange={setFilial}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas as filiais visíveis</SelectItem>
              {filiais.map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <Label className="text-xs">Tipo</Label>
          <Select value={cat} onValueChange={(v) => setCat(v as Categoria)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="epi">EPI</SelectItem><SelectItem value="uniforme">Uniformes</SelectItem></SelectContent>
          </Select>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setLancar("entrada")}><PackagePlus className="mr-1 h-4 w-4" />Lançar entrada</Button>
          <Button size="sm" variant="outline" onClick={() => setLancar("ajuste")}><ClipboardCheck className="mr-1 h-4 w-4" />Contagem de inventário</Button>
          <Button size="sm" variant="outline" onClick={exportar} disabled={!linhas.length}><Download className="mr-1 h-4 w-4" />Excel</Button>
        </div>
      </Card>

      <Card className="p-0">
        <div className="border-b px-4 py-2">
          <p className="text-sm font-semibold">Saldo e sugestão de compra — próximos {HORIZONTE_REPOSICAO_DIAS} dias</p>
          <p className="text-xs text-muted-foreground">Necessidade = maior entre as trocas previstas da equipe ativa e o consumo médio dos últimos 12 meses. Comprar = necessidade + estoque mínimo − saldo. Cada entrega já dá baixa no saldo.</p>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead><TableHead>Tam.</TableHead><TableHead className="text-right">Saldo</TableHead><TableHead className="text-right">Mínimo</TableHead>
                <TableHead className="text-right">Trocas 90 d</TableHead><TableHead className="text-right">Média/mês</TableHead><TableHead className="text-right">Necessidade</TableHead>
                <TableHead className="text-right">Comprar</TableHead><TableHead>Por quê</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map((l) => (
                <TableRow key={`${l.item_id}|${l.tamanho}`}>
                  <TableCell className="font-medium">{l.item}</TableCell>
                  <TableCell>{l.tamanho || "único"}</TableCell>
                  <TableCell className={`text-right ${l.saldo < 0 ? "text-destructive" : ""}`}>{l.saldo}</TableCell>
                  <TableCell className="text-right">{l.minimo}</TableCell>
                  <TableCell className="text-right">{l.trocas}</TableCell>
                  <TableCell className="text-right">{l.media_mensal.toLocaleString("pt-BR")}</TableCell>
                  <TableCell className="text-right">{l.necessidade}</TableCell>
                  <TableCell className={`text-right font-bold ${l.comprar ? "text-primary" : "text-muted-foreground"}`}>{l.comprar}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{l.motivo}</TableCell>
                </TableRow>
              ))}
              {!linhas.length && <TableRow><TableCell colSpan={9} className="py-6 text-center text-sm text-muted-foreground">Sem saldo, trocas previstas ou consumo para esta seleção. Lance a entrada do estoque para começar.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Card className="p-0">
        <div className="border-b px-4 py-2 text-sm font-semibold">Últimos movimentos</div>
        <div className="max-h-96 overflow-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Filial</TableHead><TableHead>Item</TableHead><TableHead>Tam.</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Qtd</TableHead><TableHead>Documento / motivo</TableHead></TableRow></TableHeader>
            <TableBody>
              {historico.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="whitespace-nowrap">{new Date(m.created_at).toLocaleString("pt-BR")}</TableCell>
                  <TableCell>{nomeFilial.get(m.filial_id) ?? "—"}</TableCell>
                  <TableCell>{nomeItem.get(m.item_id) ?? "—"}</TableCell>
                  <TableCell>{m.tamanho || "—"}</TableCell>
                  <TableCell>{TIPO_LABEL[m.tipo]}</TableCell>
                  <TableCell className={`text-right ${m.quantidade < 0 ? "text-destructive" : "text-success"}`}>{m.quantidade > 0 ? `+${m.quantidade}` : m.quantidade}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{[m.documento, m.motivo].filter(Boolean).join(" · ") || "—"}</TableCell>
                </TableRow>
              ))}
              {!historico.length && <TableRow><TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">Nenhum movimento.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      {lancar && <LancarEstoque tipo={lancar} categoria={cat} filialInicial={filial === "todas" ? (filiais[0]?.id ?? "") : filial} onClose={() => setLancar(null)} />}
    </div>
  );
}

function LancarEstoque({ tipo, categoria, filialInicial, onClose }: { tipo: "entrada" | "ajuste"; categoria: Categoria; filialInicial: string; onClose: () => void }) {
  const { filiais } = useFiliaisVisiveis();
  const itens = (useItensEpi().data ?? []).filter((i) => i.ativo && i.categoria === categoria);
  const movs = useMovimentosEpi();
  const invalidar = useInvalidarEpi();
  const [filial, setFilial] = useState(filialInicial);
  const [itemId, setItemId] = useState("");
  const [tamanho, setTamanho] = useState("");
  const [qtd, setQtd] = useState("");
  const [documento, setDocumento] = useState("");
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const item = itens.find((i) => i.id === itemId);
  const saldo = useMemo(() => saldoEstoque(movs.data ?? []), [movs.data]);
  const atual = filial && itemId ? saldo.get(chaveEstoque(filial, itemId, tamanho)) ?? 0 : 0;
  const n = Number(qtd);
  const quantidade = tipo === "entrada" ? Math.round(n) : ajusteInventario(n, atual);

  const salvar = async () => {
    if (!filial || !item) return toast.error("Escolha a filial e o item.");
    if (item.tamanho_tipo !== "unico" && !tamanho) return toast.error("Escolha o tamanho.");
    if (qtd === "" || !Number.isFinite(n) || n < 0 || (tipo === "entrada" && n < 1)) return toast.error(tipo === "entrada" ? "Informe a quantidade recebida." : "Informe a quantidade contada.");
    if (quantidade === 0) { toast.info("A contagem bate com o saldo do sistema — nada a ajustar."); return onClose(); }
    setSalvando(true);
    const { error } = await supabase.from("epi_estoque_movimentos").insert({
      filial_id: filial, item_id: item.id, tamanho, tipo, quantidade, documento: documento.trim() || null,
      motivo: (tipo === "ajuste" ? `Contagem: ${Math.round(n)} (sistema ${atual})${motivo.trim() ? ` — ${motivo.trim()}` : ""}` : motivo.trim()) || null,
    });
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(tipo === "entrada" ? `Entrada de ${quantidade} lançada.` : `Saldo ajustado em ${quantidade > 0 ? "+" : ""}${quantidade}.`);
    invalidar();
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tipo === "entrada" ? "Lançar entrada no estoque" : "Contagem de inventário"}</DialogTitle>
          <DialogDescription>{tipo === "entrada" ? "Compras ou transferências recebidas pela filial." : "Informe quanto há fisicamente; o sistema lança a diferença como ajuste."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label>Filial</Label>
            <Select value={filial} onValueChange={setFilial}>
              <SelectTrigger><SelectValue placeholder="Escolha a filial" /></SelectTrigger>
              <SelectContent>{filiais.map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <div>
              <Label>Item</Label>
              <Select value={itemId} onValueChange={(v) => { setItemId(v); setTamanho(""); }}>
                <SelectTrigger><SelectValue placeholder="Escolha o item" /></SelectTrigger>
                <SelectContent>{itens.map((i) => <SelectItem key={i.id} value={i.id}>{i.nome}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {item && item.tamanho_tipo !== "unico" && (
              <div>
                <Label>Tamanho</Label>
                <Select value={tamanho} onValueChange={setTamanho}>
                  <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                  <SelectContent>{TAMANHOS_SUGERIDOS[item.tamanho_tipo].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>{tipo === "entrada" ? "Quantidade recebida" : "Quantidade contada"}</Label>
              <Input type="number" min={0} value={qtd} onChange={(e) => setQtd(e.target.value)} />
              {item && <p className="mt-1 text-xs text-muted-foreground">Saldo no sistema: {atual}{tipo === "ajuste" && qtd !== "" ? ` → ajuste ${quantidade > 0 ? "+" : ""}${quantidade}` : ""}</p>}
            </div>
            {tipo === "entrada" && <div><Label>NF / documento</Label><Input value={documento} onChange={(e) => setDocumento(e.target.value)} /></div>}
          </div>
          <div><Label>Observação</Label><Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={tipo === "entrada" ? "Fornecedor, OC…" : "Motivo da diferença"} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={salvando}>Lançar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
