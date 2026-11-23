import { NOME_ROTULO, ROTULOS, type Rotulo } from "@/lib/revisao-preco/decisao";
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bot, Download, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { brlValor } from "@/lib/format";
import { CATALOGO_PADRAO } from "@/lib/revisao-preco/avaliacao";
import { filaCsv, filtrarFila, ordenarFila, situacao, slaRestanteHoras, type FiltrosFila, type ItemFila } from "@/lib/revisao-preco/fila";
import { autorizarAgora, decidirEmLote, desfazerCalibracao, listarCalibracoes, listarFilaRevisao } from "@/lib/revisao-preco/fila.functions";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const ROT: Record<string, string> = { aprovado: "Aprovado", ressalva: "Ressalva", retido: "Retido", bloqueado: "Bloqueado" };
const SIT: Record<string, string> = { sem_intervencao: "Automático", aguardando_revisao: "Aguardando", encaminhado_gestor: "Com gestor", aguardando_segundo_aprovador: "2º aprovador", ajuste_solicitado: "Ajuste solicitado", liberado: "Liberado", rejeitado: "Rejeitado" };
const corDec = (d: string) => d === "bloqueado" ? "bg-destructive-subtle text-destructive" : d === "retido" ? "bg-warning-subtle text-warning-foreground" : d === "ressalva" ? "bg-muted text-foreground" : "bg-success-subtle text-success";
export const fmtSla = (h: number | null) => h == null ? "—" : h < 0 ? `Vencido há ${Math.abs(h).toFixed(1).replace(".", ",")} h` : `${h.toFixed(1).replace(".", ",")} h`;

export function FilaRevisao() {
  const hoje = new Date();
  const [f, setF] = useState<FiltrosFila>({ de: iso(new Date(hoje.getTime() - 30 * 86_400_000)), ate: iso(hoje), abertos: true });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [lote, setLote] = useState<null | "aprovar_com_ressalva" | "encaminhar_gestor">(null);
  const [motivo, setMotivo] = useState(""); const [rotulo, setRotulo] = useState<Rotulo | "">(""); const [coment, setComent] = useState(""); const [ocupado, setOcupado] = useState(false);
  const qc = useQueryClient();
  const fnListar = useServerFn(listarFilaRevisao), fnLote = useServerFn(decidirEmLote), fnAuto = useServerFn(autorizarAgora), fnCal = useServerFn(listarCalibracoes), fnDesfazer = useServerFn(desfazerCalibracao);
  const filiais = useQuery({ queryKey: ["rp-fila-filiais"], queryFn: async () => (await supabase.from("filiais").select("id,nome").order("nome")).data ?? [] });
  const motivos = useQuery({ queryKey: ["rp-motivos"], queryFn: async () => (await supabase.from("rp_motivos_taxonomia").select("codigo,descricao").eq("ativo", true).order("codigo")).data ?? [] });
  const fila = useQuery({ queryKey: ["rp-fila", f.de, f.ate, f.filial], queryFn: async () => JSON.parse(await fnListar({ data: { de: f.de!, ate: f.ate!, filial_id: f.filial || null } })) as ItemFila[] });
  const cal = useQuery({ queryKey: ["rp-calibracoes"], queryFn: () => fnCal() });
  const lista = useMemo(() => ordenarFila(filtrarFila(fila.data ?? [], f)), [fila.data, f]);
  const pag = usePaginacao(lista);
  const vencidos = lista.filter((i) => (slaRestanteHoras(i.avaliado_em, i.prazo_sla_horas) ?? 1) < 0).length;
  const set = (k: keyof FiltrosFila) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: k === "scoreMin" || k === "scoreMax" ? (e.target.value === "" ? undefined : Number(e.target.value)) : e.target.value || undefined }));

  const exportar = () => {
    const alvo = sel.size ? lista.filter((i) => sel.has(i.avaliacao_id)) : lista;
    const url = URL.createObjectURL(new Blob(["\ufeff" + filaCsv(alvo)], { type: "text/csv;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: `relatorio-desvios-${f.de}-a-${f.ate}.csv` }).click(); URL.revokeObjectURL(url);
  };
  const executarLote = async () => {
    if (!lote || !motivo) return toast.error("Escolha o motivo.");
    setOcupado(true);
    try { const r = await fnLote({ data: { ids: [...sel], acao: lote, motivo_codigo: motivo, rotulo: rotulo as Rotulo, comentario: coment } }); toast.success(`${r.ok} itens registrados.`); r.falhas.slice(0, 3).forEach((x) => toast.error(x.erro)); setSel(new Set()); setLote(null); qc.invalidateQueries({ queryKey: ["rp-fila"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setOcupado(false); }
  };
  const autorizar = async () => {
    setOcupado(true);
    try { const r = await fnAuto({ data: { filial_id: f.filial || null } }); toast.success(`IA avaliou ${r.processados}: ${r.aprovado} aprovados sozinhos, ${r.ressalva} com ressalva, ${r.retido} retidos, ${r.bloqueado} bloqueados.`); qc.invalidateQueries({ queryKey: ["rp-fila"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setOcupado(false); }
  };

  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="space-y-1"><Label htmlFor="de">De</Label><Input id="de" type="date" value={f.de ?? ""} onChange={set("de")} /></div>
        <div className="space-y-1"><Label htmlFor="ate">Até</Label><Input id="ate" type="date" value={f.ate ?? ""} onChange={set("ate")} /></div>
        <div className="space-y-1"><Label htmlFor="filial">Filial</Label><NativeSelect id="filial" className="w-full" value={f.filial ?? ""} onChange={set("filial")}><option value="">Todas</option>{(filiais.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="decisao">Decisão</Label><NativeSelect id="decisao" className="w-full" value={f.decisao ?? ""} onChange={set("decisao")}><option value="">Todas</option>{Object.entries(ROT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="sev">Severidade</Label><NativeSelect id="sev" className="w-full" value={f.severidade ?? ""} onChange={set("severidade")}><option value="">Todas</option>{["critica", "alta", "media", "baixa"].map((s) => <option key={s} value={s}>{s}</option>)}</NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="codigo">Achado</Label><NativeSelect id="codigo" className="w-full" value={f.codigo ?? ""} onChange={set("codigo")}><option value="">Todos</option>{CATALOGO_PADRAO.map((c) => <option key={c.codigo} value={c.codigo}>{c.nome}</option>)}</NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="veiculo">Veículo</Label><Input id="veiculo" placeholder="Placa" value={f.veiculo ?? ""} onChange={set("veiculo")} /></div>
        <div className="space-y-1"><Label htmlFor="posto">Posto</Label><Input id="posto" value={f.posto ?? ""} onChange={set("posto")} /></div>
        <div className="space-y-1"><Label htmlFor="motorista">Motorista</Label><Input id="motorista" value={f.motorista ?? ""} onChange={set("motorista")} /></div>
        <div className="space-y-1"><Label htmlFor="smin">Score mín.</Label><Input id="smin" type="number" min={0} max={100} value={f.scoreMin ?? ""} onChange={set("scoreMin")} /></div>
        <div className="space-y-1"><Label htmlFor="smax">Score máx.</Label><Input id="smax" type="number" min={0} max={100} value={f.scoreMax ?? ""} onChange={set("scoreMax")} /></div>
        <label className="flex items-end gap-2 pb-2 text-sm text-foreground"><Checkbox checked={!!f.abertos} onCheckedChange={(v) => setF({ ...f, abertos: !!v })} />Só aguardando intervenção</label>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{lista.length} itens{vencidos ? <> · <span className="font-medium text-destructive">{vencidos} com SLA vencido</span></> : null}{sel.size ? ` · ${sel.size} selecionados` : ""}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={autorizar} disabled={ocupado}><Bot className="mr-1 h-4 w-4" />Rodar autorizador IA</Button>
          <Button variant="outline" size="sm" disabled={!sel.size} onClick={() => setLote("aprovar_com_ressalva")}>Aprovar com ressalva</Button>
          <Button variant="outline" size="sm" disabled={!sel.size} onClick={() => setLote("encaminhar_gestor")}>Encaminhar para gestor</Button>
          <Button variant="outline" size="sm" onClick={exportar} disabled={!lista.length}><Download className="mr-1 h-4 w-4" />Exportar</Button>
        </div>
      </div>

      <Card className="overflow-x-auto p-0">
        {fila.isLoading ? <p className="p-6 text-sm text-muted-foreground">Carregando…</p> : fila.error ? <p className="p-6 text-sm text-destructive">{(fila.error as Error).message}</p> : !lista.length ? <p className="p-6 text-sm text-muted-foreground">Nenhum item com esses filtros.</p> : (
          <Table>
            <TableHeader><TableRow>
              <TableHead className="w-8"><Checkbox aria-label="Selecionar todos da página" checked={pag.itens.every((i) => sel.has(i.avaliacao_id))} onCheckedChange={(v) => { const s = new Set(sel); pag.itens.forEach((i) => (v ? s.add(i.avaliacao_id) : s.delete(i.avaliacao_id))); setSel(s); }} /></TableHead>
              {["Data", "Veículo", "Motorista", "Posto", "Litros", "Preço", "Referência", "Desvio", "Score", "Risco", "Decisão", "Situação", "SLA restante"].map((h) => <TableHead key={h}>{h}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>{pag.itens.map((i) => {
              const sla = slaRestanteHoras(i.avaliado_em, i.prazo_sla_horas), venc = sla != null && sla < 0 && situacao(i) !== "liberado" && situacao(i) !== "rejeitado";
              return (
                <TableRow key={i.avaliacao_id} className={venc ? "bg-destructive-subtle" : ""}>
                  <TableCell><Checkbox aria-label={`Selecionar ${i.placa}`} checked={sel.has(i.avaliacao_id)} onCheckedChange={(v) => { const s = new Set(sel); v ? s.add(i.avaliacao_id) : s.delete(i.avaliacao_id); setSel(s); }} /></TableCell>
                  <TableCell><Link to="/revisao-preco/$id" params={{ id: i.avaliacao_id }} className="text-primary underline-offset-2 hover:underline">{i.data.split("-").reverse().join("/")}</Link></TableCell>
                  <TableCell>{i.placa}</TableCell><TableCell>{i.motorista ?? "—"}</TableCell><TableCell className="max-w-48 truncate">{i.posto ?? "—"}{i.posto && <span className="block text-xs text-muted-foreground">{(filiais.data ?? []).find((fl) => fl.id === i.filial_id)?.nome ?? "sem filial"}</span>}</TableCell>
                  <TableCell>{i.litros.toLocaleString("pt-BR")}</TableCell><TableCell>{brlValor(i.preco_litro)}</TableCell>
                  <TableCell title={i.referencia_nivel ?? ""}>{brlValor(i.referencia)}</TableCell>
                  <TableCell>{i.desvio_pct == null ? "—" : `${i.desvio_pct.toFixed(2).replace(".", ",")}%`}</TableCell>
                  <TableCell className="font-medium">{i.score}</TableCell><TableCell>{i.classe_risco}</TableCell>
                  <TableCell><span className={`rounded px-2 py-0.5 text-xs ${corDec(i.decisao)}`}>{ROT[i.decisao]}</span></TableCell>
                  <TableCell className="text-xs">{SIT[situacao(i)] ?? situacao(i)}</TableCell>
                  <TableCell className={venc ? "font-medium text-destructive" : ""}>{fmtSla(sla)}</TableCell>
                </TableRow>
              );
            })}</TableBody>
          </Table>
        )}
      </Card>
      <Paginacao {...pag} />

      <Card className="p-4">
        <h2 className="mb-2 text-base font-medium text-foreground">Aprendizado da IA</h2>
        <p className="mb-3 text-sm text-muted-foreground">Todo dia a IA revê as decisões dos analistas: alerta aprovado em ≥ 90% de 20+ casos perde peso; reprovado em ≥ 70% ganha peso. Bloqueios duros nunca mudam.</p>
        {!(cal.data ?? []).length ? <p className="text-sm text-muted-foreground">Nenhum ajuste ainda — faltam decisões humanas suficientes.</p> : (
          <ul className="divide-y divide-border text-sm">{cal.data!.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-foreground">{c.codigo}: {c.pontos_antes} → {c.pontos_depois} pts <span className="text-muted-foreground">({c.motivo})</span></span>
              {c.desfeito_em ? <span className="text-xs text-muted-foreground">Desfeito</span> : <Button size="sm" variant="ghost" onClick={async () => { try { await fnDesfazer({ data: { id: c.id } }); toast.success("Ajuste desfeito."); cal.refetch(); } catch (e) { toast.error((e as Error).message); } }}>Desfazer</Button>}
            </li>
          ))}</ul>
        )}
      </Card>

      <Dialog open={!!lote} onOpenChange={(o) => !o && setLote(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{lote === "encaminhar_gestor" ? "Encaminhar para gestor" : "Aprovar com ressalva"} — {sel.size} itens</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label htmlFor="lmotivo">Motivo</Label><NativeSelect id="lmotivo" className="w-full" value={motivo} onChange={(e) => setMotivo(e.target.value)}><option value="">Escolha…</option>{(motivos.data ?? []).map((m) => <option key={m.codigo} value={m.codigo}>{m.descricao}</option>)}</NativeSelect></div>
            <div className="space-y-1"><Label htmlFor="lrot">Rótulo</Label><NativeSelect id="lrot" className="w-full" value={rotulo} onChange={(e) => setRotulo(e.target.value as Rotulo)}><option value="">Escolha…</option>{ROTULOS.map((r) => <option key={r} value={r}>{NOME_ROTULO[r]}</option>)}</NativeSelect></div>
            <div className="space-y-1"><Label htmlFor="lcom">Comentário (opcional)</Label><Input id="lcom" value={coment} onChange={(e) => setComent(e.target.value)} maxLength={2000} /></div>
            <p className="text-xs text-muted-foreground">Cada item é revalidado: alçada, quem lançou e anexo exigido. Itens recusados aparecem como aviso.</p>
          </div>
          <DialogFooter><Button onClick={executarLote} disabled={ocupado || !motivo || !rotulo}>{ocupado && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
