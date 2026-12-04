import { atualizarTotaisAbastecimento } from "@/components/abastecimento/atualizar-totais";
import { useEffect, useMemo, useRef, useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { REGRA_LABEL, automaticos, revisarPrecos, type Achado, type Confianca, type LancRevisao } from "@/lib/abastecimento-precos";
import { autoAjustarPrecosAgora } from "@/lib/abastecimento-precos.functions";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { HistoricoCorrecoes } from "./HistoricoCorrecoes";
import { confirmar } from "@/components/Confirmar";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { numeroEdicao } from "@/lib/revisao-precos-edicao";

type Ajuste = {
  id: string; abastecimento_id: string | null; placa: string | null; data: string | null; litros_orig: number | null; valor_orig: number | null; combustivel_orig: string | null;
  litros_novo: number | null; valor_novo: number | null; combustivel_novo: string | null; excluido: boolean; regra: string; motivo: string; confianca: string | null;
  automatica: boolean; status: string; criado_em: string;
};
export const AJUSTES_KEY = ["abastecimento-ajustes"];

export function useAjustesPrecos() {
  return useQuery({
    queryKey: AJUSTES_KEY,
    queryFn: async () => {
      const out: Ajuste[] = [];
      for (let f = 0; ; f += 1000) {
        const { data, error } = await supabase.from("frota_abastecimento_ajustes")
          .select("id,abastecimento_id,placa,data,litros_orig,valor_orig,combustivel_orig,litros_novo,valor_novo,combustivel_novo,excluido,regra,motivo,confianca,automatica,status,criado_em")
          .order("criado_em", { ascending: false }).order("id").range(f, f + 999);
        if (error) throw error;
        out.push(...((data ?? []) as Ajuste[]));
        if (!data || data.length < 1000) return out;
      }
    },
  });
}

/** Achados de preço por litro (o que ainda falta revisar). Usado na aba e no contador da aba. */
export function usePrecosParaRevisar(abast: LancRevisao[]) {
  const aj = useAjustesPrecos();
  return useMemo(() => {
    const conferidos = new Set((aj.data ?? []).filter((a) => ["aplicada", "mantido", "desfeita"].includes(a.status)).map((a) => a.abastecimento_id).filter((x): x is string => !!x));
    return { achados: aj.data && !aj.error ? revisarPrecos(abast, conferidos) : [], ajustes: aj.data ?? [], carregando: aj.isLoading, erro: aj.error };
  }, [abast, aj.data, aj.isLoading, aj.error]);
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pl = (n: number | null) => (n == null ? "—" : `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`);
const lt = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} L`;
const fd = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const CONF: Record<Confianca, { l: string; v: "default" | "secondary" | "outline" }> = {
  alta: { l: "Alta", v: "default" }, media: { l: "Média", v: "secondary" }, baixa: { l: "Baixa — conferir cupom", v: "outline" },
};
const STATUS: Record<string, string> = { aplicada: "Corrigido", mantido: "Conferido — está certo", desfeita: "Desfeita — não repete", superada: "Planilha corrigida na origem", substituida: "Substituída" };

function sugestaoTexto(x: Achado, a: LancRevisao) {
  const s = x.sugestao;
  if (!s) return "Conferir no cupom";
  if (s.excluir) return "Conferir duplicidade na aprovação de pagamento; exclusão exige autorização";
  const partes: string[] = [];
  if (s.litros != null) partes.push(`litros ${lt(Number(a.litros))} → ${lt(s.litros)}`);
  if (s.valor_total != null) partes.push(`valor ${brl(Number(a.valor_total))} → ${brl(s.valor_total)}`);
  if (s.combustivel) partes.push(`produto ${a.combustivel ?? "vazio"} → ${s.combustivel}`);
  return partes.join(" · ");
}

export function RevisaoPrecos({ abast, carregandoFonte = false, erroFonte, recarregarFonte }: { abast: (LancRevisao & { motorista?: string | null })[]; carregandoFonte?: boolean; erroFonte?: unknown; recarregarFonte?: () => void }) {
  const qc = useQueryClient();
  const { achados, ajustes, carregando: carregandoAjustes, erro: erroAjustes } = usePrecosParaRevisar(abast);
  const carregando = carregandoFonte || carregandoAjustes;
  const erro = erroFonte || erroAjustes;
  const trava = useRef(false);
  const executar = async (id: string, acao: () => Promise<void>) => {
    if (trava.current || carregando || erro) return;
    trava.current = true; setOcupado(id);
    try { await acao(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "A operação falhou."); }
    finally { trava.current = false; setOcupado(null); }
  };
  const porId = useMemo(() => new Map(abast.map((a) => [a.id, a])), [abast]);
  const [filtro, setFiltro] = useState<Confianca | "todas">("todas");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [editar, setEditar] = useState<{ x: Achado; litros: string; valor: string; produto: string; motivo: string } | null>(null);
  const autoFn = useServerFn(autoAjustarPrecosAgora);

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: AJUSTES_KEY });
    qc.invalidateQueries({ queryKey: ["frota-abastecimentos"] });
    qc.invalidateQueries({ queryKey: ["aprovacao-posto"] });
    atualizarTotaisAbastecimento(qc);
    qc.invalidateQueries({ queryKey: ["historico-correcao-placas"] });
    invalidarVeiculos(qc);
  };
  const corrigirAuto = async (silencioso = false) => {
    if (trava.current || carregando || erro) return;
    trava.current = true;
    setOcupado("auto");
    try {
      const r = await autoFn({ data: { ids: automaticos(achados).map(x => x.id) } });
      const partes = [r.placas_corrigidas ? `${r.placas_corrigidas} placa(s) em ${r.placas_lancamentos} lançamento(s)` : "", r.corrigidos ? `${r.corrigidos} preço(s)/litro` : "", r.produtos_preenchidos ? `${r.produtos_preenchidos} produto(s) preenchido(s)` : ""].filter(Boolean);
      if (partes.length) { toast[r.falhas.length ? "warning" : "success"](`Correções confirmadas: ${partes.join(" · ")}. Veja o motivo de cada um em "Correções feitas".`); atualizar(); qc.invalidateQueries({ queryKey: ["sugestoes-produto"] }); }
      else if (!silencioso) toast.info(`Nada novo para corrigir sozinho. O que sobrou precisa da sua conferência${r.produtos_pendentes ? ` (inclui ${r.produtos_pendentes} produto(s) em "Produto não informado")` : ""}.`);
      if (r.falhas.length && !silencioso) toast.error(`Algumas correções falharam: ${r.falhas[0]}`);
    } catch (e) { if (!silencioso) toast.error(e instanceof Error ? e.message : "Falha na correção automática."); }
    finally { trava.current = false; setOcupado(null); }
  };
  // Abrir a revisão não modifica dados. O acionamento manual é explícito;
  // as automações agendadas continuam usando o mesmo núcleo de regras.

  const aplicar = async (x: Achado, s = x.sugestao, motivo = x.motivo, quieto = false) => {
    if (!s || s.excluir) return false;
    let resultado;
    try { resultado = await supabase.rpc("abastecimento_ajustar", {
      _id: x.id, _litros: (s.litros ?? null) as number, _valor: (s.valor_total ?? null) as number, _combustivel: (s.combustivel ?? null) as string,
      _excluir: !!s.excluir, _regra: x.regra, _motivo: motivo, _confianca: x.confianca,
    }); } catch (e) { if (!quieto) toast.error(e instanceof Error ? e.message : "Falha na correção."); return false; }
    const { error, data } = resultado;
    if (error || !data) { if (!quieto) toast.error(error?.message ?? "Correção não confirmada pelo servidor."); return false; }
    return true;
  };
  const aplicarUm = (x: Achado) => executar(x.id, async () => {
    if (!(await confirmar("Aplicar a sugestão conferida no cupom? Litros, valor e produto ficam registrados no histórico."))) return;
    if (await aplicar(x)) { toast.success("Correção aplicada e registrada."); atualizar(); }
  });
  const aplicarSelecionados = () => executar("lote", async () => {
    const alvo = achados.filter((x) => sel.has(x.id) && x.sugestao && !x.sugestao.excluir && (filtro === "todas" || x.confianca === filtro));
    if (!alvo.length || !(await confirmar(`Aplicar ${alvo.length} sugestões do filtro atual? Confira os valores no cupom antes de confirmar.`))) return;
    let ok = 0; const erros: string[] = [];
    for (const x of alvo) { if (await aplicar(x, x.sugestao, x.motivo, true)) ok++; else erros.push(porId.get(x.id)?.placa ?? x.id); }
    setSel(new Set());
    toast[erros.length ? "warning" : "success"](`${ok} correção(ões) aplicada(s)${erros.length ? `; ${erros.length} não puderam ser aplicadas (${erros.slice(0, 5).join(", ")})` : ""}.`);
    atualizar();
  });
  const manter = (x: Achado) => executar(x.id, async () => {
    if (!(await confirmar("Confirmar que conferiu o cupom e os valores estão corretos? O lançamento sairá da revisão."))) return;
    const { error, data } = await supabase.rpc("abastecimento_manter", { _id: x.id, _motivo: "Conferido no cupom: valores corretos" });
    if (error || !data) throw new Error(error?.message ?? "Conferência não confirmada.");
    toast.success("Marcado como conferido. Não aparece mais na revisão."); atualizar();
  });
  const salvarEdicao = async () => {
    if (!editar) return;
    const litros = numeroEdicao(editar.litros), valor = numeroEdicao(editar.valor);
    if (litros == null || litros <= 0) return toast.error("Informe os litros válidos.");
    if (valor == null || valor < 0) return toast.error("Informe o valor válido.");
    if (!editar.motivo.trim()) return toast.error("Informe o motivo (ex.: conferido no cupom).");
    await executar(editar.x.id, async () => {
      if (!(await confirmar("Salvar os dados conferidos no cupom? A correção ficará registrada no histórico."))) return;
      const ok = await aplicar(editar.x, { litros, valor_total: valor, combustivel: editar.produto.trim() || undefined }, editar.motivo);
      if (ok) { toast.success("Lançamento corrigido."); setEditar(null); atualizar(); }
    });
  };

  const exportar = async () => {
    if (carregando || erro || trava.current) return;
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Revisão de preços");
    ws.addRow(["Revisão de preço por litro dos abastecimentos", "", "", "", `Gerado em ${new Date().toLocaleString("pt-BR")}`]).font = { bold: true };
    ws.addRow([]);
    const cab = ["Data", "Placa", "Posto", "Produto", "Litros", "Valor (R$)", "R$/litro", "Problema", "Motivo", "Sugestão", "R$/litro com a sugestão", "Confiança", "Origem"];
    ws.addRow(cab).font = { bold: true };
    for (const x of achados) {
      const a = porId.get(x.id)!;
      ws.addRow([fd(a.data), a.placa, a.posto ?? "", a.combustivel ?? "", Number(a.litros), Number(a.valor_total), x.precoAtual, REGRA_LABEL[x.regra], x.motivo, sugestaoTexto(x, a), x.precoNovo, CONF[x.confianca].l, a.origem ?? ""]);
    }
    const ws2 = wb.addWorksheet("Correções feitas");
    ws2.addRow(["Data", "Placa", "Litros antes", "Litros depois", "Valor antes", "Valor depois", "Produto antes", "Produto depois", "Motivo", "Quem", "Situação", "Quando"]).font = { bold: true };
    for (const j of ajustes.filter((j) => j.status !== "substituida")) {
      ws2.addRow([fd(j.data), j.placa, j.litros_orig, j.excluido ? "excluído" : j.litros_novo, j.valor_orig, j.excluido ? "excluído" : j.valor_novo, j.combustivel_orig, j.combustivel_novo, j.motivo, j.automatica ? "Automática" : "Usuário", STATUS[j.status] ?? j.status, new Date(j.criado_em).toLocaleString("pt-BR")]);
    }
    [12, 11, 22, 12, 9, 11, 10, 30, 60, 40, 12, 18, 18].forEach((w, i) => (ws.getColumn(i + 1).width = w));
    [12, 11, 11, 11, 11, 11, 12, 12, 60, 12, 26, 18].forEach((w, i) => (ws2.getColumn(i + 1).width = w));
    { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Revisão de preços de combustível" }, rc.textosDoWorkbook(wb)); }
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const el = document.createElement("a"); el.href = url; el.download = `revisao-precos-abastecimento-${new Date().toISOString().slice(0, 10)}.xlsx`; el.click(); URL.revokeObjectURL(url);
  };

  const lista = achados.filter((x) => filtro === "todas" || x.confianca === filtro);
  const pag = usePaginacao(lista);
  const comSugestao = lista.filter((x) => x.sugestao && !x.sugestao.excluir);
  const selecionados = comSugestao.filter(x => sel.has(x.id)).length;
  useEffect(() => { setSel(new Set()); }, [filtro, abast]);
  const feitas = ajustes.filter((j) => j.status !== "substituida");
  const contagem = { alta: 0, media: 0, baixa: 0 } as Record<Confianca, number>;
  achados.forEach((x) => contagem[x.confianca]++);
  const ativas = feitas.filter((j) => j.status === "aplicada");

  if (erro) return <QueryErrorCard error={erro} onRetry={() => { void qc.invalidateQueries({ queryKey: AJUSTES_KEY }); recarregarFonte?.(); }} />;
  if (carregando) return <p className="p-4 text-sm">Analisando lançamentos e histórico…</p>;

  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="max-w-3xl">
            <div className="font-semibold">Revisão de preço por litro</div>
            <p className="text-sm text-muted-foreground">
              Lançamentos com preço por litro impossível para o produto (ex.: Diesel a R$ 0,075 ou Arla a R$ 250). O sistema explica o provável erro e sugere a correção.
              Sozinho, ele só corrige litros e nome do produto quando a evidência é forte (ex.: balde de Arla de 20 L lançado como 1 litro) — o valor em R$ e exclusões sempre passam por você.
              A planilha original não é alterada e as correções continuam valendo nas próximas sincronizações.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={ocupado !== null} onClick={() => corrigirAuto(false)}>{ocupado === "auto" ? "Corrigindo preços…" : "Corrigir automaticamente"}</Button>
            <Button variant="outline" size="sm" onClick={exportar} disabled={ocupado !== null || (!achados.length && !feitas.length)}>Exportar Excel</Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Mini l="Para revisar" v={achados.length} alerta={achados.length > 0} />
          <Mini l="Média confiança (sugestão pronta)" v={contagem.media} />
          <Mini l="Baixa — conferir cupom" v={contagem.baixa} />
          <Mini l="Correções ativas" v={ativas.length} s={`${ativas.filter((j) => j.automatica).length} automáticas`} />
        </div>
      </Card>

      <Card className="space-y-2 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-md border p-0.5" role="group" aria-label="Confiança">
            {(["todas", "alta", "media", "baixa"] as const).map((c) => (
              <Button key={c} size="sm" variant={filtro === c ? "default" : "ghost"} className="h-7 text-xs" disabled={ocupado !== null} onClick={() => setFiltro(c)}>
                {c === "todas" ? `Todas (${achados.length})` : `${CONF[c].l.split(" ")[0]} (${contagem[c]})`}
              </Button>
            ))}
          </div>
          <Button size="sm" disabled={!selecionados || ocupado !== null} onClick={aplicarSelecionados}>{ocupado === "lote" ? "Aplicando…" : `Aplicar sugestões selecionadas (${selecionados})`}</Button>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8"><Checkbox disabled={ocupado !== null} aria-label="Selecionar todas com sugestão no filtro, em todas as páginas" checked={comSugestao.length > 0 && comSugestao.every((x) => sel.has(x.id))} onCheckedChange={(v) => setSel(v ? new Set(comSugestao.map((x) => x.id)) : new Set())} /></TableHead>
                <TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Posto / produto</TableHead>
                <TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">R$/L</TableHead>
                <TableHead>O que parece errado</TableHead><TableHead>Sugestão</TableHead><TableHead>Confiança</TableHead><TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {pag.itens.map((x) => {
                const a = porId.get(x.id)!;
                return (
                  <TableRow key={x.id}>
                    <TableCell>{x.sugestao && !x.sugestao.excluir && <Checkbox disabled={ocupado !== null} aria-label={`Selecionar ${a.placa}`} checked={sel.has(x.id)} onCheckedChange={(v) => setSel((s) => { const n = new Set(s); if (v) n.add(x.id); else n.delete(x.id); return n; })} />}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{fd(a.data)}</TableCell>
                    <TableCell className="font-semibold">{a.placa}</TableCell>
                    <TableCell className="text-xs">{a.posto ?? "—"}<div className="text-muted-foreground">{a.combustivel ?? "produto vazio"}</div></TableCell>
                    <TableCell className="text-right text-xs">{lt(Number(a.litros))}</TableCell>
                    <TableCell className="text-right text-xs">{brl(Number(a.valor_total))}</TableCell>
                    <TableCell className="text-right text-xs font-semibold text-destructive">{pl(x.precoAtual)}</TableCell>
                    <TableCell className="min-w-[20rem] text-xs"><div className="font-medium">{REGRA_LABEL[x.regra]}</div><div className="text-muted-foreground">{x.motivo}</div></TableCell>
                    <TableCell className="min-w-[11rem] text-xs">{sugestaoTexto(x, a)}{x.precoNovo != null && <div className="text-muted-foreground">fica {pl(x.precoNovo)}/L</div>}</TableCell>
                    <TableCell><Badge variant={CONF[x.confianca].v}>{CONF[x.confianca].l}</Badge></TableCell>
                    <TableCell><div className="flex flex-col items-stretch gap-1">
                      {x.sugestao && !x.sugestao.excluir && <Button size="sm" className="h-7 px-2 text-xs" disabled={ocupado !== null} onClick={() => aplicarUm(x)}>{x.sugestao.excluir ? "Excluir" : "Aplicar"}</Button>}
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={ocupado !== null} onClick={() => setEditar({ x, litros: String(x.sugestao?.litros ?? a.litros), valor: String(x.sugestao?.valor_total ?? a.valor_total), produto: x.sugestao?.combustivel ?? a.combustivel ?? "", motivo: "Conferido no cupom" })}>Editar</Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={ocupado !== null} onClick={() => manter(x)}>Está certo</Button>
                    </div></TableCell>
                  </TableRow>
                );
              })}
              {!lista.length && <TableRow><TableCell colSpan={11} className="text-sm text-muted-foreground">{carregando ? "Analisando…" : "Nenhum preço por litro fora do padrão."}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
        <Paginacao {...pag} />
      </Card>

      <HistoricoCorrecoes ajustes={ajustes} carregando={carregando} atualizar={atualizar} pendentesPreco={achados.filter(x => !x.automatica).map(x => x.id)} />

      <Dialog open={!!editar} onOpenChange={(o) => !o && setEditar(null)}>
        <PainelLateralContent>
          <DialogHeader><DialogTitle>Corrigir lançamento {editar ? porId.get(editar.x.id)?.placa : ""}</DialogTitle></DialogHeader>
          {editar && (
            <div className="grid gap-3">
              <p className="text-xs text-muted-foreground">{editar.x.motivo}</p>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>Litros</Label><Input inputMode="decimal" value={editar.litros} onChange={(e) => setEditar({ ...editar, litros: e.target.value })} /></div>
                <div><Label>Valor (R$)</Label><Input inputMode="decimal" value={editar.valor} onChange={(e) => setEditar({ ...editar, valor: e.target.value })} /></div>
              </div>
              <div><Label>Produto</Label><Input value={editar.produto} onChange={(e) => setEditar({ ...editar, produto: e.target.value })} /></div>
              <div><Label>Motivo</Label><Input value={editar.motivo} onChange={(e) => setEditar({ ...editar, motivo: e.target.value })} /></div>
              {(numeroEdicao(editar.litros) ?? 0) > 0 && numeroEdicao(editar.valor) != null && <p className="text-sm">Preço por litro: <b>{pl(numeroEdicao(editar.valor)! / numeroEdicao(editar.litros)!)}</b></p>}
            </div>
          )}
          <DialogFooter><Button variant="ghost" onClick={() => setEditar(null)}>Cancelar</Button><Button disabled={ocupado !== null} onClick={salvarEdicao}>Salvar correção</Button></DialogFooter>
        </PainelLateralContent>
      </Dialog>
    </div>
  );
}

function Mini({ l, v, s, alerta }: { l: string; v: number; s?: string; alerta?: boolean }) {
  return (
    <div className={`rounded border p-2 ${alerta ? "border-destructive/50 bg-destructive/5" : ""}`}>
      <div className="text-xs text-muted-foreground">{l}</div>
      <div className="text-lg font-bold">{v.toLocaleString("pt-BR")}</div>
      {s && <div className="text-xs text-muted-foreground">{s}</div>}
    </div>
  );
}
