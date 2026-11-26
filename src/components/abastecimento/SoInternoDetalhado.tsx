import { NativeSelect } from "@/components/ui/native-select";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { linhaDoTempoPlaca } from "@/lib/ranking-modelos";
import { ORIGEM_LABEL, type Lancamento } from "@/lib/aprovacao-posto";
import { produtoPadrao } from "@/lib/produto-padrao";
import { nomeRh } from "@/lib/nome-rh";
import { normPlaca } from "@/lib/placa";
import { SolicitarExclusao } from "@/components/abastecimento/ConferenciaAcoes";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const num = (n: number | null | undefined, c = 0) => (n == null ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c }));
const mediana = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

/** Só leitura: mostra, para cada lançamento interno não faturado, o km no abastecimento, o km/l dele e a média do veículo — apoio para decidir excluir ou validar. */
export function SoInternoDetalhado({ itens, faturaId }: { itens: (Lancamento & { motivo: string })[]; faturaId?: string }) {
  const placas = [...new Set(itens.map((x) => normPlaca(x.placa ?? "")).filter(Boolean))];
  const q = useQuery({
    queryKey: ["so-interno-historico", placas.join(",")],
    enabled: placas.length > 0,
    queryFn: async () => {
      const [{ data: ab, error }, { data: ve, error: e2 }] = await Promise.all([
        supabase.from("frota_abastecimentos").select("id,placa,veiculo_id,data,litros,valor_total,km,combustivel,posto,km_suspeito").in("placa", placas).order("data", { ascending: false }).limit(3000),
        supabase.from("manut_veiculos").select("placa,km_atual,modelo").in("placa", placas),
      ]);
      if (error) throw error;
      if (e2) throw e2;
      return { ab: ab ?? [], ve: ve ?? [] };
    },
  });

  const info = (x: Lancamento) => {
    const p = normPlaca(x.placa ?? "");
    const lista = (q.data?.ab ?? []).filter((a) => normPlaca(a.placa) === p).map((a) => ({ ...a, placa: p, litros: Number(a.litros), valor_total: Number(a.valor_total), data: String(a.data) }));
    const tl = linhaDoTempoPlaca(lista);
    const este = tl.find((a) => a.id === x.id);
    const outros = tl.filter((a) => a.id !== x.id && a.kml != null && a.kml > 0 && a.kml < 50).map((a) => a.kml!);
    const media = mediana(outros);
    const v = q.data?.ve.find((y) => normPlaca(y.placa) === p);
    const pct = este?.kml != null && media ? ((este.kml - media) / media) * 100 : null;
    const kmAtual = v?.km_atual ?? null;
    const suspeito = !!(q.data?.ab.find((a) => a.id === x.id) as { km_suspeito?: boolean } | undefined)?.km_suspeito;
    const acima = x.km != null && kmAtual != null && x.km > kmAtual;
    return { este, media, pct, kmAtual, modelo: v?.modelo ?? null, qtd: lista.length, suspeito, acima, fora: pct != null && Math.abs(pct) > 20 };
  };

  const [filtro, setFiltro] = useState<"todos" | "suspeito" | "fora" | "acima" | "qualquer">("todos");
  const [ordem, setOrdem] = useState<"data" | "desvio" | "km" | "valor">("data");
  const linhas = itens.map((x) => ({ x, i: info(x) }))
    .filter(({ i }) => filtro === "todos" ? true : filtro === "suspeito" ? i.suspeito : filtro === "fora" ? i.fora : filtro === "acima" ? i.acima : i.suspeito || i.fora || i.acima)
    .sort((a, b) => ordem === "desvio" ? Math.abs(b.i.pct ?? 0) - Math.abs(a.i.pct ?? 0)
      : ordem === "km" ? ((b.x.km ?? 0) - (b.i.kmAtual ?? 0)) - ((a.x.km ?? 0) - (a.i.kmAtual ?? 0))
      : ordem === "valor" ? b.x.valor_total - a.x.valor_total : b.x.data.localeCompare(a.x.data));
  const cont = (f: (i: ReturnType<typeof info>) => boolean) => itens.filter((x) => f(info(x))).length;
  return (
    <div className="overflow-x-auto">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">Mostrar:</span>
        {([["todos", `Todos (${itens.length})`], ["qualquer", `Com algum alerta (${cont((i) => i.suspeito || i.fora || i.acima)})`], ["suspeito", `Km suspeito (${cont((i) => i.suspeito)})`], ["fora", `Média fora do padrão (${cont((i) => i.fora)})`], ["acima", `Km acima do atual (${cont((i) => i.acima)})`]] as const).map(([k, r]) => (
          <button key={k} type="button" onClick={() => setFiltro(k)} className={`rounded-full border px-2 py-0.5 ${filtro === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{r}</button>
        ))}
        <span className="ml-auto text-muted-foreground">Ordenar por:</span>
        <NativeSelect className="h-8 w-auto" value={ordem} onChange={(e) => setOrdem(e.target.value as typeof ordem)}>
          <option value="data">Data (mais recente)</option><option value="desvio">Maior desvio da média</option><option value="km">Km mais acima do atual</option><option value="valor">Maior valor</option>
        </NativeSelect>
      </div>
      <Table>
        <TableHeader><TableRow>
          <TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Produto</TableHead><TableHead>Origem</TableHead>
          <TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">R$/L</TableHead>
          <TableHead className="text-right">Km no abast.</TableHead><TableHead className="text-right">Km rodado</TableHead>
          <TableHead className="text-right">Km/L deste</TableHead><TableHead className="text-right">Média do veículo</TableHead>
          <TableHead className="text-right">Km atual veículo</TableHead><TableHead>Motorista / posto</TableHead>
          {faturaId && <TableHead>Exclusão</TableHead>}
        </TableRow></TableHeader>
        <TableBody>{linhas.map(({ x, i }) => {
          const fora = i.fora;
          return (
            <TableRow key={x.id}>
              <TableCell className="text-xs">{fd(x.data)}</TableCell>
              <TableCell className="font-semibold">{x.placa}{i.modelo && <div className="text-xs font-normal text-muted-foreground">{i.modelo}</div>}</TableCell>
              <TableCell className="text-xs">{produtoPadrao(x.combustivel) ?? x.combustivel ?? "—"}</TableCell>
              <TableCell className="text-xs">{ORIGEM_LABEL[x.origem] ?? x.origem}</TableCell>
              <TableCell className="text-right text-xs">{num(x.litros, 2)}</TableCell>
              <TableCell className="text-right text-xs">{brl(x.valor_total)}</TableCell>
              <TableCell className="text-right text-xs">{x.litros > 0 ? brl(x.valor_total / x.litros) : "—"}</TableCell>
              <TableCell className="text-right text-xs">{num(x.km)}{i.suspeito && <div><Badge variant="destructive">km suspeito</Badge></div>}</TableCell>
              <TableCell className="text-right text-xs">{q.isLoading ? "…" : num(i.este?.rodado)}</TableCell>
              <TableCell className="text-right text-xs">{q.isLoading ? "…" : num(i.este?.kml, 2)}{fora && <div><Badge variant="destructive">{i.pct! > 0 ? "+" : ""}{num(i.pct, 0)}% da média</Badge></div>}</TableCell>
              <TableCell className="text-right text-xs">{q.isLoading ? "…" : i.media != null ? `${num(i.media, 2)} km/L` : "—"}<div className="text-muted-foreground">{i.qtd} abast.</div></TableCell>
              <TableCell className="text-right text-xs">{num(i.kmAtual)}{x.km != null && i.kmAtual != null && x.km > i.kmAtual && <div className="text-destructive">acima do atual</div>}</TableCell>
              <TableCell className="text-xs">{nomeRh(x.motorista)}<div className="text-muted-foreground">{x.posto ?? "—"}{x.nf_numero ? ` · cupom ${x.nf_numero}` : ""}</div></TableCell>
              {faturaId && <TableCell><SolicitarExclusao faturaId={faturaId} abastecimentoId={x.id} /></TableCell>}
            </TableRow>
          );
        })}{!linhas.length && <TableRow><TableCell colSpan={13} className="text-xs text-muted-foreground">Nenhum lançamento com esse filtro.</TableCell></TableRow>}</TableBody>
      </Table>
      {q.isError && <p className="text-xs text-destructive">Não foi possível carregar o histórico do veículo.</p>}
    </div>
  );
}
