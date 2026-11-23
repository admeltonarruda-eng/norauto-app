// Histórico de avarias por veículo: todas as vistorias, com foto da posição, data, km e contrato.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { historicoAvarias, type Avaria } from "@/lib/vistoria";
import { normPlaca } from "@/lib/multas";

type V = { id: string; placa: string };
type Vist = { id: string; veiculo_id: string; tipo: string; realizada_em: string; km: number | null; contract_id: string | null; fotos: Record<string, string>; avarias: Avaria[] };
const dt = (s: string) => new Date(s).toLocaleDateString("pt-BR");

export function HistoricoAvarias({ veiculos, vistorias, ctrNome }: { veiculos: V[]; vistorias: Vist[]; ctrNome: (id: string | null) => string }) {
  const [placa, setPlaca] = useState("");
  const v = veiculos.find((x) => normPlaca(x.placa) === normPlaca(placa));
  const linhas = useMemo(() => (v ? historicoAvarias(vistorias.filter((x) => x.veiculo_id === v.id)) : []), [v, vistorias]);
  const pag = usePaginacao(linhas);
  const caminhos = pag.itens.map((l) => l.foto).filter((p): p is string => !!p);
  const fotos = useQuery({ queryKey: ["hist-avarias-fotos", caminhos], enabled: caminhos.length > 0, queryFn: async () => {
    const { data } = await supabase.storage.from("frota-documentos").createSignedUrls(caminhos, 3600);
    return Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path!, d.signedUrl]));
  } });
  const nVist = v ? vistorias.filter((x) => x.veiculo_id === v.id).length : 0;
  const unicas = linhas.filter((l) => l.primeiraVez).length;

  return (
    <Card className="space-y-3 p-4">
      <h3 className="font-semibold">Histórico de avarias por veículo</h3>
      <div className="max-w-xs space-y-1"><Label htmlFor="ha-placa">Placa</Label><Input id="ha-placa" list="vs-placas" value={placa} onChange={(e) => setPlaca(e.target.value)} placeholder="Digite a placa" /></div>
      {!v ? <p className="text-sm text-muted-foreground">Escolha uma placa da frota para ver o histórico.</p> : !linhas.length ? <p className="text-sm text-muted-foreground">{nVist ? `${nVist} vistoria(s) sem avarias.` : "Nenhuma vistoria deste veículo."}</p> : (<>
        <p className="text-sm text-muted-foreground">{nVist} vistoria(s) · {unicas} avaria(s) diferentes · {linhas.length} registro(s)</p>
        <div className="space-y-2">
          {pag.itens.map((l, i) => {
            const url = l.foto ? fotos.data?.[l.foto] : undefined;
            return (
              <div key={`${l.vistoriaId}-${i}`} className="flex flex-wrap gap-3 rounded border p-2 text-sm">
                <div className="h-24 w-32 shrink-0 overflow-hidden rounded bg-muted">{url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Foto ${l.avaria.local}`} className="h-full w-full object-cover" /></a> : <div className="flex h-full items-center justify-center text-xs text-muted-foreground">sem foto</div>}</div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div><b>{l.avaria.local}:</b> {l.avaria.descricao} {l.primeiraVez ? <Badge variant="destructive" className="ml-1">nova</Badge> : <Badge variant="secondary" className="ml-1">já existia desde {dt(l.primeiraEm)}</Badge>}</div>
                  <div className="text-xs text-muted-foreground">{l.tipo === "entrega" ? "Entrega" : "Retorno"} em {dt(l.realizada_em)} · km {l.km ?? "—"}</div>
                  <div className="text-xs">Contrato: {ctrNome(l.contract_id)}</div>
                </div>
              </div>
            );
          })}
        </div>
        <Paginacao {...pag} />
      </>)}
    </Card>
  );
}
