import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { linhaDoTempoPlaca } from "@/lib/ranking-modelos";
import { ORIGEM_LABEL, type Lancamento } from "@/lib/aprovacao-posto";
import { produtoPadrao } from "@/lib/produto-padrao";
import { nomeRh } from "@/lib/nome-rh";
import { normPlaca } from "@/lib/placa";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const num = (n: number | null | undefined, c = 0) => (n == null ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c }));
const mediana = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

/** Só leitura: mostra, para cada lançamento interno não faturado, o km no abastecimento, o km/l dele e a média do veículo — apoio para decidir excluir ou validar. */
export function SoInternoDetalhado({ itens }: { itens: (Lancamento & { motivo: string })[] }) {
  const placas = [...new Set(itens.map((x) => normPlaca(x.placa ?? "")).filter(Boolean))];
  const q = useQuery({
    queryKey: ["so-interno-historico", placas.join(",")],
    enabled: placas.length > 0,
    queryFn: async () => {
      const [{ data: ab, error }, { data: ve, error: e2 }] = await Promise.all([
        supabase.from("frota_abastecimentos").select("id,placa,veiculo_id,data,litros,valor_total,km,combustivel,posto").in("placa", placas).order("data", { ascending: false }).limit(3000),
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
    return { este, media, pct, kmAtual: v?.km_atual ?? null, modelo: v?.modelo ?? null, qtd: lista.length };
  };

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader><TableRow>
          <TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Produto</TableHead><TableHead>Origem</TableHead>
          <TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">R$/L</TableHead>
          <TableHead className="text-right">Km no abast.</TableHead><TableHead className="text-right">Km rodado</TableHead>
          <TableHead className="text-right">Km/L deste</TableHead><TableHead className="text-right">Média do veículo</TableHead>
          <TableHead className="text-right">Km atual veículo</TableHead><TableHead>Motorista / posto</TableHead>
        </TableRow></TableHeader>
        <TableBody>{itens.map((x) => {
          const i = info(x);
          const fora = i.pct != null && Math.abs(i.pct) > 20;
          return (
            <TableRow key={x.id}>
              <TableCell className="text-xs">{fd(x.data)}</TableCell>
              <TableCell className="font-semibold">{x.placa}{i.modelo && <div className="text-xs font-normal text-muted-foreground">{i.modelo}</div>}</TableCell>
              <TableCell className="text-xs">{produtoPadrao(x.combustivel) ?? x.combustivel ?? "—"}</TableCell>
              <TableCell className="text-xs">{ORIGEM_LABEL[x.origem] ?? x.origem}</TableCell>
              <TableCell className="text-right text-xs">{num(x.litros, 2)}</TableCell>
              <TableCell className="text-right text-xs">{brl(x.valor_total)}</TableCell>
              <TableCell className="text-right text-xs">{x.litros > 0 ? brl(x.valor_total / x.litros) : "—"}</TableCell>
              <TableCell className="text-right text-xs">{num(x.km)}</TableCell>
              <TableCell className="text-right text-xs">{q.isLoading ? "…" : num(i.este?.rodado)}</TableCell>
              <TableCell className="text-right text-xs">{q.isLoading ? "…" : num(i.este?.kml, 2)}{fora && <div><Badge variant="destructive">{i.pct! > 0 ? "+" : ""}{num(i.pct, 0)}% da média</Badge></div>}</TableCell>
              <TableCell className="text-right text-xs">{q.isLoading ? "…" : i.media != null ? `${num(i.media, 2)} km/L` : "—"}<div className="text-muted-foreground">{i.qtd} abast.</div></TableCell>
              <TableCell className="text-right text-xs">{num(i.kmAtual)}{x.km != null && i.kmAtual != null && x.km > i.kmAtual && <div className="text-destructive">acima do atual</div>}</TableCell>
              <TableCell className="text-xs">{nomeRh(x.motorista)}<div className="text-muted-foreground">{x.posto ?? "—"}{x.nf_numero ? ` · cupom ${x.nf_numero}` : ""}</div></TableCell>
            </TableRow>
          );
        })}</TableBody>
      </Table>
      {q.isError && <p className="text-xs text-destructive">Não foi possível carregar o histórico do veículo.</p>}
    </div>
  );
}
