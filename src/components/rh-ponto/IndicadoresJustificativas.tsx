import { Card } from "@/components/ui/card";
import { indicadoresJustificativas, type LinhaInd } from "@/lib/rh-ponto/justificativa-indicadores";
import { TIPO_JUSTIFICATIVA_LABEL, type TipoJustificativa } from "@/lib/rh-ponto/justificativa";

const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const h = (v: number | null) => (v == null ? "—" : v < 48 ? `${v.toFixed(1)} h` : `${(v / 24).toFixed(1)} dias`);

/** Controles e indicadores das justificativas de ponto visíveis para quem está aprovando. */
export function IndicadoresJustificativas({ linhas }: { linhas: LinhaInd[] }) {
  const r = indicadoresJustificativas(linhas);
  const kpis: [string, string][] = [["Total", String(r.total)], ["Pendentes", String(r.pendentes)], ["Atestados", String(r.atestados)], ["Dias de afastamento", String(r.diasAfastamento)],
    ["Atestado sem arquivo", String(r.atestadosSemArquivo)], ["Atestados com CID", pct(r.pctComCid)], ["Tempo do gestor", h(r.horasGestor)], ["Tempo do RH", h(r.horasRh)],
    ["Validadas (das concluídas)", pct(r.taxaValidacao)], ["Enviadas no prazo", pct(r.enviadasNoPrazo)]];
  return (
    <Card className="space-y-3 p-3 text-sm">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{kpis.map(([k, v]) => <div key={k} className="rounded-md border p-2"><p className="text-xs text-muted-foreground">{k}</p><p className="text-lg font-semibold">{v}</p></div>)}</div>
      <div className="grid gap-3 text-xs sm:grid-cols-3">
        <div><p className="font-medium">Por tipo</p>{Object.entries(r.porTipo).sort((a, b) => b[1] - a[1]).map(([t, n]) => <p key={t}>{TIPO_JUSTIFICATIVA_LABEL[t as TipoJustificativa]}: {n}</p>)}</div>
        <div><p className="font-medium">CID por grupo (letra)</p>{Object.keys(r.cidPorLetra).length ? Object.entries(r.cidPorLetra).sort((a, b) => b[1] - a[1]).map(([l, n]) => <p key={l}>{l}: {n}</p>) : <p className="text-muted-foreground">Sem CID autorizado.</p>}</div>
        <div><p className="font-medium">3 ou mais justificativas</p>{r.reincidentes.length ? r.reincidentes.slice(0, 8).map((x) => <p key={x.nome}>{x.nome}: {x.n}</p>) : <p className="text-muted-foreground">Ninguém.</p>}</div>
      </div>
    </Card>
  );
}
