import { useState } from "react";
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

/** Abastecimentos sem produto: o sistema preenche sozinho os de alta confiança; os demais ficam aqui para uma pessoa aplicar. */
export function SugestoesProduto() {
  const qc = useQueryClient();
  const listar = useServerFn(listarSugestoesProduto), aplicarAuto = useServerFn(preencherProdutosAgora);
  const q = useQuery({ queryKey: ["sugestoes-produto"], queryFn: () => listar() });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const filiaisQ = useQuery({ queryKey: ["filiais-nomes"], queryFn: async () => { const { data, error } = await supabase.from("filiais").select("id,nome").order("nome"); if (error) throw error; return data ?? []; } });
  const [fFilial, setFFilial] = useState(""), [fProduto, setFProduto] = useState(""), [fConf, setFConf] = useState("media");
  const todas = q.data?.sugestoes ?? [];
  const pendentes = todas.filter((s) => s.confianca === "media");
  const altas = todas.length - pendentes.length;
  const nomeFilial = (id: string | null) => (id && filiaisQ.data?.find((f) => f.id === id)?.nome) || "Sem filial";
  const produtos = [...new Set(todas.map((s) => s.produto))].sort();
  const filtradas = todas.filter((s) => (!fConf || s.confianca === fConf) && (!fProduto || s.produto === fProduto) && (!fFilial || (fFilial === "_sem" ? !s.filial_id : s.filial_id === fFilial)));
  const pag = usePaginacao(filtradas);
  const recarregar = () => { qc.invalidateQueries({ queryKey: ["sugestoes-produto"] }); qc.invalidateQueries({ queryKey: ["frota-abastecimentos"] }); };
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
        <NativeSelect aria-label="Filial" value={fFilial} onChange={(e) => setFFilial(e.target.value)}><option value="">Todas as filiais</option>{(filiaisQ.data ?? []).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}<option value="_sem">Sem filial</option></NativeSelect>
        <NativeSelect aria-label="Combustível" value={fProduto} onChange={(e) => setFProduto(e.target.value)}><option value="">Todos os combustíveis</option>{produtos.map((p) => <option key={p} value={p}>{p}</option>)}</NativeSelect>
        <NativeSelect aria-label="Confiança" value={fConf} onChange={(e) => setFConf(e.target.value)}><option value="media">Para conferir (média)</option><option value="alta">Alta confiança</option><option value="">Todas</option></NativeSelect>
        <span className="self-center text-sm text-muted-foreground">{filtradas.length} na lista</span>
      </div>}
      {filtradas.length > 0 && <>
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Filial</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">R$/L</TableHead><TableHead>Sugestão</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{pag.itens.map((s) => (
            <TableRow key={s.id}>
              <TableCell>{s.data}</TableCell><TableCell className="font-medium">{s.placa}</TableCell><TableCell className="text-xs">{nomeFilial(s.filial_id)}</TableCell>
              <TableCell className="text-right">{s.litros != null ? formatNumber(s.litros, 2) : "—"}</TableCell>
              <TableCell className="text-right">{s.litros && s.valor_total != null ? formatNumber(s.valor_total / s.litros, 3) : "—"}</TableCell>
              <TableCell className="text-xs"><Badge variant="outline">{s.produto}</Badge> <Badge variant={s.confianca === "alta" ? "default" : "secondary"}>{s.confianca === "alta" ? "alta" : "média"}</Badge><div className="text-muted-foreground">{s.motivo}</div></TableCell>
              <TableCell><Button size="sm" variant="outline" disabled={ocupado === s.id} onClick={() => aplicar(s.id, s.produto, s.motivo)}>Aplicar</Button></TableCell>
            </TableRow>))}</TableBody>
        </Table></div>
        <Paginacao {...(pag as ReturnType<typeof usePaginacao<unknown>>)} />
      </>}
    </Card>
  );
}
