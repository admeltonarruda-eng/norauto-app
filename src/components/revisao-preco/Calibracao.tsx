import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando } from "@/components/EstadosLista";
import { AUSENTE } from "@/lib/format";
import type { EstatCodigo } from "@/lib/revisao-preco/aprendizado";
import { obterCalibracao, proporRegra } from "@/lib/revisao-preco/aprendizado.functions";

const pct = (v: number | null) => (v == null ? AUSENTE : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const dt = (s: string | null) => (s ? new Date(s).toLocaleDateString("pt-BR") : AUSENTE);

export function Calibracao() {
  const fn = useServerFn(obterCalibracao), fnPropor = useServerFn(proporRegra);
  const q = useQuery({ queryKey: ["rp-calibracao"], queryFn: async () => JSON.parse(await fn()) as { total_base: number; estatisticas: EstatCodigo[] } });
  const [alvo, setAlvo] = useState<EstatCodigo | null>(null); const [pontos, setPontos] = useState(""); const [motivo, setMotivo] = useState("");
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Carregando cartao />;
  const propor = async () => {
    try { await fnPropor({ data: { codigo: alvo!.codigo, pontos: Number(pontos), motivo } }); toast.success("Proposta criada. Rode a suíte de regressão para poder ativar."); setAlvo(null); }
    catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="space-y-4">
      <Card className="p-4 text-sm text-muted-foreground">Base: {q.data.total_base.toLocaleString("pt-BR")} avaliações (a mais recente de cada abastecimento). Precisão = rótulos “fraude confirmada” ou “erro de lançamento” ÷ disparos já rotulados. Mudanças de pontos só valem depois da <Link to="/revisao-preco/regressao" className="text-primary underline">suíte de regressão</Link>.</Card>
      <Card className="p-0">
        <Table>
          <TableHeader><TableRow><TableHead>Achado</TableHead><TableHead className="text-right">Disparos</TableHead><TableHead className="text-right">% da base</TableHead><TableHead className="text-right">Precisão</TableHead><TableHead className="text-right">Pontos médios</TableHead><TableHead className="text-right">Pontos atuais</TableHead><TableHead>Último disparo</TableHead><TableHead>Última alteração</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{q.data.estatisticas.map((e) => (
            <TableRow key={e.codigo} className={e.dispara_demais || e.sem_disparo_6m ? "bg-warning-subtle" : ""}>
              <TableCell><div className="font-medium">{e.nome}</div><div className="text-xs text-muted-foreground">{e.codigo}</div>
                <div className="mt-1 flex gap-1">{e.dispara_demais && <Badge variant="destructive">Dispara em mais de 15%</Badge>}{e.sem_disparo_6m && <Badge variant="secondary">Sem disparo há 6 meses</Badge>}{e.bloqueio_duro && <Badge variant="outline">Bloqueio duro</Badge>}</div></TableCell>
              <TableCell className="text-right tabular-nums">{e.disparos}</TableCell>
              <TableCell className="text-right tabular-nums">{pct(e.taxa_disparo)}</TableCell>
              <TableCell className="text-right tabular-nums">{pct(e.precisao)}{e.rotulados ? <div className="text-xs text-muted-foreground">{e.rotulados} rotulados</div> : null}</TableCell>
              <TableCell className="text-right tabular-nums">{e.pontos_medios ?? AUSENTE}</TableCell>
              <TableCell className="text-right tabular-nums">{e.pontos}</TableCell>
              <TableCell>{dt(e.ultimo_disparo)}</TableCell><TableCell>{dt(e.ultima_alteracao)}</TableCell>
              <TableCell><Button size="sm" variant="outline" onClick={() => { setAlvo(e); setPontos(String(e.pontos)); setMotivo(""); }}>Propor ajuste</Button></TableCell>
            </TableRow>))}</TableBody>
        </Table>
      </Card>
      <Dialog open={!!alvo} onOpenChange={(o) => !o && setAlvo(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Propor nova pontuação — {alvo?.nome}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label htmlFor="pts">Pontos (atual {alvo?.pontos})</Label><Input id="pts" type="number" min={0} max={100} value={pontos} onChange={(e) => setPontos(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="mot">Motivo</Label><Input id="mot" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} /></div>
            <p className="text-xs text-muted-foreground">Nada muda agora: a proposta precisa passar pela suíte de regressão e ser ativada por admin ou gerente geral.</p>
          </div>
          <DialogFooter><Button onClick={propor} disabled={motivo.trim().length < 5 || pontos === ""}>Criar proposta</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
