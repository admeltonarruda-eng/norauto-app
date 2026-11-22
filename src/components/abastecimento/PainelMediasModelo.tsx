import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { brl, num } from "@/components/frota/data";
import { linhaDoTempoPlaca, rankingPorModelo } from "@/lib/ranking-modelos";
import { buscaTemPlaca } from "@/lib/placa";
const dataBR = (d: string) => new Date(d + "T12:00").toLocaleDateString("pt-BR");

type Lanc = { id: string; placa: string; veiculo_id: string | null; data: string; litros: number; valor_total: number; km: number | null; combustivel: string | null; posto: string | null; motorista: string | null };
type Veic = { id: string; placa: string; modelo: string | null };

const medalha = ["🥇", "🥈", "🥉"];

export function PainelMediasModelo({ lancs, veiculos, periodo }: { lancs: Lanc[]; veiculos: Veic[]; periodo: string }) {
  const veic = useMemo(() => new Map(veiculos.map((v) => [v.id, v])), [veiculos]);
  const modeloDe = (id: string | null) => (id && veic.get(id)?.modelo?.trim()) || "Sem modelo";
  const rank = useMemo(() => rankingPorModelo(lancs, modeloDe), [lancs, veic]); // eslint-disable-line react-hooks/exhaustive-deps
  const comKml = rank.filter((r) => r.kml != null);
  const melhor = comKml[0]?.kml ?? 0;
  const maxLitrosMes = Math.max(1, ...rank.map((r) => r.litrosMes));
  const geral = comKml.length ? comKml.reduce((s, r) => s + r.km, 0) / comKml.reduce((s, r) => s + r.km / (r.kml as number), 0) : null;
  const corVs = (k: number | null, ref: number | null) => (k == null || ref == null ? "bg-muted" : k >= ref * 1.05 ? "bg-success" : k >= ref * 0.85 ? "bg-warning" : "bg-destructive");
  const cor = (k: number | null) => corVs(k, geral);

  const placas = useMemo(() => [...new Set(lancs.map((a) => a.placa))].sort(), [lancs]);
  const [busca, setBusca] = useState("");
  const filtradas = placas.filter((p) => !busca || buscaTemPlaca(p, busca));
  const [placa, setPlaca] = useState("");
  const sel = placa && placas.includes(placa) ? placa : (filtradas[0] ?? "");
  const linha = useMemo(() => linhaDoTempoPlaca(lancs.filter((a) => a.placa === sel)), [lancs, sel]);
  const kmls = linha.map((l) => l.kml).filter((k): k is number => k != null);
  const mediaPlaca = (() => { const r = linha.filter((l) => l.kml != null); const km = r.reduce((s, l) => s + (l.rodado ?? 0), 0); const lt = r.reduce((s, l) => s + Number(l.litros), 0); return lt ? km / lt : null; })();
  const maxK = Math.max(1, ...kmls);
  const modeloSel = linha[0] ? modeloDe(linha[0].veiculo_id) : "—";
  const mediaModelo = rank.find((r) => r.modelo === modeloSel)?.kml ?? null;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div>
          <div className="font-semibold">Ranking por modelo — da melhor para a pior média</div>
          <p className="text-xs text-muted-foreground">{periodo}. Verde: acima da média geral{geral ? ` (${num(geral, 2)} km/l)` : ""}; amarelo: até 15% abaixo; vermelho: mais de 15% abaixo.</p>
        </div>
        {!rank.length && <p className="text-sm text-muted-foreground">Sem abastecimentos no período.</p>}
        <div className="space-y-2">
          {rank.map((r, i) => (
            <div key={r.modelo} className="rounded-md border p-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <span className="w-8 text-center">{r.kml != null && i < 3 ? medalha[i] : `${i + 1}º`}</span>
                  <span>{r.modelo}</span>
                  <Badge variant="outline">{r.veiculos} veículo(s)</Badge>
                </div>
                <div className="text-lg font-bold">{r.kml == null ? "—" : `${num(r.kml, 2)} km/l`}</div>
              </div>
              <div className="mt-1 h-2 rounded bg-muted"><div className={`h-2 rounded ${cor(r.kml)}`} style={{ width: `${r.kml && melhor ? (r.kml / melhor) * 100 : 0}%` }} /></div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div><span className="text-muted-foreground">Volume total</span><br /><b>{num(r.litros, 0)} L</b></div>
                <div><span className="text-muted-foreground">Média por mês</span><br /><b>{num(r.litrosMes, 0)} L</b> <span className="text-muted-foreground">({r.meses} mês/meses)</span>
                  <div className="mt-1 h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${(r.litrosMes / maxLitrosMes) * 100}%` }} /></div></div>
                <div><span className="text-muted-foreground">Km rodado</span><br /><b>{r.km ? num(r.km) : "—"}</b></div>
                <div><span className="text-muted-foreground">Gasto</span><br /><b>{brl(r.valor)}</b> · {r.abastecimentos} abast.</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <div className="font-semibold">Média por veículo — todos os abastecimentos do período</div>
        <div className="flex flex-wrap gap-2">
          <Input className="w-40" placeholder="Buscar placa" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <NativeSelect className="w-48" value={sel} onChange={(e) => setPlaca(e.target.value)} aria-label="Placa">
            {filtradas.map((p) => <option key={p} value={p}>{p}</option>)}
          </NativeSelect>
        </div>
        {sel && (
          <>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Mini l="Modelo" v={modeloSel} />
              <Mini l="Média do veículo" v={mediaPlaca == null ? "—" : `${num(mediaPlaca, 2)} km/l`} />
              <Mini l="Média do modelo" v={mediaModelo == null ? "—" : `${num(mediaModelo, 2)} km/l`} />
              <Mini l="Abastecimentos" v={`${linha.length} · ${num(linha.reduce((s, l) => s + Number(l.litros), 0), 0)} L`} />
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Produto</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Km</TableHead><TableHead className="text-right">Rodado</TableHead><TableHead className="w-40">km/l</TableHead><TableHead>Posto</TableHead></TableRow></TableHeader>
                <TableBody>
                  {[...linha].reverse().map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="text-xs">{dataBR(l.data)}</TableCell>
                      <TableCell className="text-xs">{l.combustivel ?? "—"}</TableCell>
                      <TableCell className="text-right text-xs">{num(Number(l.litros), 1)}</TableCell>
                      <TableCell className="text-right text-xs">{brl(Number(l.valor_total))}</TableCell>
                      <TableCell className="text-right text-xs">{l.km == null ? "—" : num(l.km)}</TableCell>
                      <TableCell className="text-right text-xs">{l.rodado == null ? "—" : num(l.rodado)}</TableCell>
                      <TableCell className="text-xs">
                        {l.kml == null ? "—" : (
                          <div className="flex items-center gap-2"><b className="w-10">{num(l.kml, 2)}</b>
                            <div className="h-2 flex-1 rounded bg-muted"><div className={`h-2 rounded ${corVs(l.kml, mediaModelo)}`} style={{ width: `${(l.kml / maxK) * 100}%` }} /></div></div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{l.posto ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-muted-foreground">O km/l de cada abastecimento é o km rodado desde o anterior ÷ litros colocados. Cor da barra compara com a média do modelo. Arla e aditivos não entram no km/l.</p>
          </>
        )}
      </Card>
    </div>
  );
}

function Mini({ l, v }: { l: string; v: string }) {
  return <div className="rounded-md border p-2"><div className="text-xs text-muted-foreground">{l}</div><div className="font-semibold">{v}</div></div>;
}
