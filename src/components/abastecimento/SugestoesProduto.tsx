import { produtoPadrao } from "@/lib/produto-padrao";
import { atualizarTotaisAbastecimento } from "@/components/abastecimento/atualizar-totais";
import { Fragment, useState } from "react";
import { Input } from "@/components/ui/input";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listarSugestoesProduto, preencherProdutosAgora } from "@/lib/abastecimento-precos.functions";
import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { formatNumber } from "@/lib/format";
import { NativeSelect } from "@/components/ui/native-select";
import { categoriaMotivo } from "@/lib/combustivel-incompativel";

const MOTIVOS = { tanque: "Litros acima do tanque", preco_fora: "Preço fora do padrão", ambiguo: "Preço serve para mais de um", historico: "Só pelo histórico da placa", ok: "Tipo e preço batem" } as const;
const PRODUTOS_CORRECAO = ["DIESEL S10", "DIESEL S500", "GASOLINA", "ETANOL", "ARLA"];

/** Abastecimentos sem produto: o sistema preenche sozinho os de alta confiança; os demais ficam aqui para uma pessoa aplicar. */
export function SugestoesProduto({ filialInicial }: { filialInicial?: string | undefined } = {}) {
  const qc = useQueryClient();
  const listar = useServerFn(listarSugestoesProduto), aplicarAuto = useServerFn(preencherProdutosAgora);
  const q = useQuery({ queryKey: ["sugestoes-produto"], queryFn: () => listar() });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const filiaisQ = useQuery({ queryKey: ["filiais-nomes"], queryFn: async () => { const { data, error } = await supabase.from("filiais").select("id,nome").order("nome"); if (error) throw error; return data ?? []; } });
  const [busca, setBusca] = useState(""), [aberto, setAberto] = useState<string | null>(null);
  const [fMotivo, setFMotivo] = useState(""), [corrigir, setCorrigir] = useState<Record<string, string>>({});
  const [fFilial, setFFilial] = useState(filialInicial ?? ""), [fProduto, setFProduto] = useState(""), [fConf, setFConf] = useState(filialInicial ? "" : "media");
  const todas = q.data?.sugestoes ?? [];
  const pendentes = todas.filter((s) => s.confianca === "media");
  const altas = todas.length - pendentes.length;
  const nomeFilial = (id: string | null) => (id && filiaisQ.data?.find((f) => f.id === id)?.nome) || "Sem filial";
  const produtos = [...new Set(todas.map((s) => s.produto))].sort();
  const termo = busca.trim().toUpperCase().replace(/-/g, "");
  const filtradas = todas.filter((s) => (!termo || s.placa.toUpperCase().replace(/-/g, "").includes(termo) || (s.posto ?? "").toUpperCase().includes(busca.trim().toUpperCase())) && (!fConf || s.confianca === fConf) && (!fProduto || s.produto === fProduto) && (!fMotivo || categoriaMotivo(s.motivo) === fMotivo) && (!fFilial || (fFilial === "_sem" ? !s.filial_id : s.filial_id === fFilial)));
  const pag = usePaginacao(filtradas);
  const recarregar = () => { atualizarTotaisAbastecimento(qc); };
  const auto = async () => {
    setOcupado("auto");
    try { const r = await aplicarAuto(); toast.success(`${r.aplicados} produto(s) preenchido(s) automaticamente.`); recarregar(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao preencher."); } finally { setOcupado(null); }
  };
  const aplicar = async (id: string, produto: string, motivo: string) => {
    setOcupado(id);
    const { error } = await supabase.rpc("abastecimento_ajustar", { _id: id, _litros: null as unknown as number, _valor: null as unknown as number, _combustivel: produto, _excluir: false, _regra: "produto_pelo_veiculo", _motivo: motivo, _confianca: "media" });
    setOcupado(null);
    if (error) toast.error(error.message); else { toast.success("Produto aplicado."); recarregar(); }
  };
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="max-w-3xl">
          <div className="font-semibold">Produto não informado</div>
          <p className="text-sm text-muted-foreground">O sistema cruza o combustível do veículo (cadastro, ficha aprovada do modelo ou histórico da placa) com o preço por litro. Quando bate em um só produto, preenche sozinho a cada hora — com registro e desfazer em "Correções feitas". O valor em R$ nunca é alterado.</p>
        </div>
        <Button size="sm" variant="outline" disabled={ocupado === "auto" || !altas} onClick={auto}>{ocupado === "auto" ? "Preenchendo…" : `Preencher ${altas} com alta confiança`}</Button>
      </div>
      <div className="text-sm">{q.isLoading ? "Analisando…" : q.error ? <span className="text-destructive">{(q.error as Error).message}</span> : <>Sem produto: <b>{q.data?.semProduto ?? 0}</b> · alta confiança: <b>{altas}</b> · para conferir: <b>{pendentes.length}</b></>}</div>
      {todas.length > 0 && <div className="flex flex-wrap gap-2">
        <Input className="h-9 w-56" placeholder="Buscar placa ou posto" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <NativeSelect aria-label="Filial" value={fFilial} onChange={(e) => setFFilial(e.target.value)}><option value="">Todas as filiais</option>{(filiaisQ.data ?? []).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}<option value="_sem">Sem filial</option></NativeSelect>
        <NativeSelect aria-label="Combustível" value={fProduto} onChange={(e) => setFProduto(e.target.value)}><option value="">Todos os combustíveis</option>{produtos.map((p) => <option key={p} value={p}>{p}</option>)}</NativeSelect>
        <NativeSelect aria-label="Motivo" value={fMotivo} onChange={(e) => setFMotivo(e.target.value)}><option value="">Todos os motivos</option>{Object.entries(MOTIVOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect>
        <NativeSelect aria-label="Confiança" value={fConf} onChange={(e) => setFConf(e.target.value)}><option value="media">Para conferir (média)</option><option value="alta">Alta confiança</option><option value="">Todas</option></NativeSelect>
        <span className="self-center text-sm text-muted-foreground">{filtradas.length} na lista</span>
      </div>}
      {filtradas.length > 0 && <>
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Filial</TableHead><TableHead>Veículo</TableHead><TableHead>Posto</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">R$/L</TableHead><TableHead>Sugestão</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{pag.itens.map((s) => (<Fragment key={s.id}>
            <TableRow>
              <TableCell>{s.data}</TableCell><TableCell className="font-medium">{s.placa}</TableCell><TableCell className="text-xs">{nomeFilial(s.filial_id)}</TableCell><TableCell className="text-xs">{s.tipo ?? "Tipo não cadastrado"}<div className="text-muted-foreground">Tanque {s.tanque != null ? `${formatNumber(s.tanque, 0)} L` : "—"}</div></TableCell><TableCell className="text-xs">{s.posto ?? "—"}</TableCell>
              <TableCell className="text-right">{s.litros != null ? formatNumber(s.litros, 2) : "—"}</TableCell>
              <TableCell className="text-right">{s.litros && s.valor_total != null ? formatNumber(s.valor_total / s.litros, 3) : "—"}</TableCell>
              <TableCell className="text-xs"><Badge variant="outline">{s.produto}</Badge> <Badge variant={s.confianca === "alta" ? "default" : "secondary"}>{s.confianca === "alta" ? "alta" : "média"}</Badge><div className="text-muted-foreground">{s.motivo}</div></TableCell>
              <TableCell><div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" disabled={ocupado === s.id} onClick={() => aplicar(s.id, s.produto, s.motivo)}>Confirmar {s.produto}</Button><NativeSelect aria-label="Corrigir para" className="h-8 text-xs" value={corrigir[s.id] ?? ""} onChange={(e) => setCorrigir({ ...corrigir, [s.id]: e.target.value })}><option value="">Corrigir para…</option>{PRODUTOS_CORRECAO.filter((p) => p !== s.produto).map((p) => <option key={p} value={p}>{p}</option>)}</NativeSelect>{corrigir[s.id] && <Button size="sm" disabled={ocupado === s.id} onClick={() => aplicar(s.id, corrigir[s.id]!, `Corrigido por uma pessoa (sugestão era ${s.produto})`)}>Aplicar {corrigir[s.id]}</Button>}</div> <Button size="sm" variant="ghost" onClick={() => setAberto(aberto === s.id ? null : s.id)}>{aberto === s.id ? "Fechar" : "Histórico"}</Button></TableCell>
            </TableRow>
            {aberto === s.id && <TableRow><TableCell colSpan={9} className="bg-muted/40"><HistoricoPlaca placa={s.placa} atual={s.id} /></TableCell></TableRow>}
          </Fragment>))}</TableBody>
        </Table></div>
        <Paginacao {...(pag as ReturnType<typeof usePaginacao<unknown>>)} />
      </>}
    </Card>
  );
}

/** Alerta: combustível lançado incompatível com o tipo do veículo, conferido com R$/L e histórico (últimos 180 dias). Só sinaliza. */
export function AlertasCombustivelIncompativel() {
  const listar = useServerFn(listarSugestoesProduto);
  const q = useQuery({ queryKey: ["sugestoes-produto"], queryFn: () => listar() });
  const [fGrav, setFGrav] = useState(""), [aberto, setAberto] = useState<string | null>(null);
  const lista = (q.data?.incompativeis ?? []).filter((a) => !fGrav || a.gravidade === fGrav).sort((a, b) => (a.gravidade === b.gravidade ? b.data.localeCompare(a.data) : a.gravidade === "alta" ? -1 : 1));
  const pag = usePaginacao(lista);
  return (
    <Card className="space-y-3 p-4">
      <div><div className="font-semibold">Combustível incompatível com o veículo</div>
        <p className="text-sm text-muted-foreground">Últimos 180 dias. Alta = o lançamento não combina com o tipo cadastrado e o preço por litro ou o histórico da placa confirmam. Média = só uma evidência. Nada é alterado — confira e, se precisar, corrija em "Revisão de preços".</p></div>
      <div className="flex flex-wrap items-center gap-2 text-sm">{q.isLoading ? "Analisando…" : q.error ? <span className="text-destructive">{(q.error as Error).message}</span> : <>Alta: <b>{(q.data?.incompativeis ?? []).filter((a) => a.gravidade === "alta").length}</b> · média: <b>{(q.data?.incompativeis ?? []).filter((a) => a.gravidade === "media").length}</b></>}
        <NativeSelect aria-label="Gravidade" value={fGrav} onChange={(e) => setFGrav(e.target.value)}><option value="">Todas</option><option value="alta">Alta</option><option value="media">Média</option></NativeSelect></div>
      {lista.length > 0 && <>
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Veículo</TableHead><TableHead>Lançado</TableHead><TableHead className="text-right">R$/L</TableHead><TableHead>Por quê</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{pag.itens.map((a) => (<Fragment key={a.id}>
            <TableRow>
              <TableCell>{a.data}</TableCell><TableCell className="font-medium">{a.placa}</TableCell><TableCell className="text-xs">{a.tipo ?? "Tipo não cadastrado"}</TableCell>
              <TableCell className="text-xs"><Badge variant="outline">{a.produto}</Badge> <Badge variant={a.gravidade === "alta" ? "destructive" : "secondary"}>{a.gravidade === "alta" ? "alta" : "média"}</Badge></TableCell>
              <TableCell className="text-right">{a.litros && a.valor_total != null ? formatNumber(a.valor_total / a.litros, 3) : "—"}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{a.motivos.join(" · ")}</TableCell>
              <TableCell><Button size="sm" variant="ghost" onClick={() => setAberto(aberto === a.id ? null : a.id)}>{aberto === a.id ? "Fechar" : "Histórico"}</Button></TableCell>
            </TableRow>
            {aberto === a.id && <TableRow><TableCell colSpan={7} className="bg-muted/40"><HistoricoPlaca placa={a.placa} atual={a.id} /></TableCell></TableRow>}
          </Fragment>))}</TableBody>
        </Table></div>
        <Paginacao {...(pag as ReturnType<typeof usePaginacao<unknown>>)} />
      </>}
    </Card>
  );
}

/** Últimos abastecimentos da placa, para conferir o combustível sugerido. */
function HistoricoPlaca({ placa, atual }: { placa: string; atual: string }) {
  const q = useQuery({ queryKey: ["historico-placa-produto", placa], queryFn: async () => {
    const { data, error } = await supabase.from("frota_abastecimentos").select("id,data,combustivel,litros,valor_total,posto,km").eq("placa", placa).order("data", { ascending: false }).limit(12);
    if (error) throw error; return data ?? [];
  } });
  if (q.isLoading) return <div className="text-sm text-muted-foreground">Carregando histórico…</div>;
  if (q.error) return <div className="text-sm text-destructive">{(q.error as Error).message}</div>;
  const contagem = new Map<string, number>();
  for (const r of q.data ?? []) if (r.combustivel) contagem.set(r.combustivel, (contagem.get(r.combustivel) ?? 0) + 1);
  return (
    <div className="space-y-2">
      <div className="text-xs text-muted-foreground">Últimos {q.data?.length ?? 0} de {placa}: {[...contagem].map(([c, n]) => `${c} ${n}×`).join(" · ") || "nenhum com produto"}</div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Produto</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">R$/L</TableHead><TableHead className="text-right">Km</TableHead><TableHead>Posto</TableHead></TableRow></TableHeader>
        <TableBody>{(q.data ?? []).map((r) => (
          <TableRow key={r.id} className={r.id === atual ? "font-semibold" : undefined}>
            <TableCell>{r.data}{r.id === atual ? " (este)" : ""}</TableCell><TableCell>{produtoPadrao(r.combustivel) ?? "—"}</TableCell>
            <TableCell className="text-right">{formatNumber(r.litros, 2)}</TableCell>
            <TableCell className="text-right">{r.litros ? formatNumber(r.valor_total / r.litros, 3) : "—"}</TableCell>
            <TableCell className="text-right">{r.km != null ? formatNumber(r.km, 0) : "—"}</TableCell><TableCell className="text-xs">{r.posto ?? "—"}</TableCell>
          </TableRow>))}</TableBody>
      </Table></div>
    </div>
  );
}
