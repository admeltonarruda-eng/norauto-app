import { useState } from "react";
import { CarregandoInline } from "@/components/EstadosLista";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gauge } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/use-auth";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { buscaTemPlaca } from "@/lib/placa";

const n = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR"));
const fd = (d: string) => new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString("pt-BR");

type Acao =
  | { tipo: "confirmar"; id: string; placa: string; km: number; kmAtual: number }
  | { tipo: "salto"; id: string; placa: string; km: number; kmAtual: number }
  | { tipo: "corrigir"; id: string; placa: string; kmAtual: number };

/** Ações administrativas do hodômetro: confirmar km suspeito, decidir saltos ignorados e corrigir hodômetro. */
export function HodometroPendencias() {
  const { isAnyRole } = useAuth();
  const pode = isAnyRole(["admin", "gerente_geral"]);
  const qc = useQueryClient();
  const [acao, setAcao] = useState<Acao | null>(null);
  const [motivo, setMotivo] = useState("");
  const [kmNovo, setKmNovo] = useState("");
  const [placa, setPlaca] = useState("");
  const [salvando, setSalvando] = useState(false);

  const dados = useQuery({
    queryKey: ["hodometro-pendencias"],
    queryFn: async () => {
      const [s, j, v] = await Promise.all([
        supabase.from("frota_abastecimentos").select("id,veiculo_id,placa,data,km,litros,origem").eq("km_suspeito", true).order("data", { ascending: false }).limit(500),
        supabase.from("frota_km_saltos_ignorados").select("id,veiculo_id,km_tentado,km_mantido,origem,created_at").is("decisao", null).order("created_at", { ascending: false }).limit(500),
        supabase.from("manut_veiculos").select("id,placa,km_atual,km_atual_origem").order("placa").limit(5000),
      ]);
      const e = s.error ?? j.error ?? v.error;
      if (e) throw new Error(e.message);
      return { suspeitos: s.data ?? [], saltos: j.data ?? [], veiculos: v.data ?? [] };
    },
  });
  const veic = new Map((dados.data?.veiculos ?? []).map((x) => [x.id, x]));
  const achados = placa.trim().length >= 3 ? (dados.data?.veiculos ?? []).filter((x) => buscaTemPlaca(x.placa, placa)).slice(0, 8) : [];

  const abrir = (a: Acao) => { setAcao(a); setMotivo(""); setKmNovo(a.tipo === "corrigir" ? "" : String(a.km)); };
  const executar = async (aplicar = true) => {
    if (!acao) return;
    if (motivo.trim().length < 5) return toast.error("Informe o motivo (mínimo 5 letras).");
    setSalvando(true);
    let error: { message: string } | null = null;
    if (acao.tipo === "confirmar") ({ error } = await supabase.rpc("confirmar_km_abastecimento", { _abastecimento: acao.id, _motivo: motivo }));
    else if (acao.tipo === "salto") ({ error } = await supabase.rpc("decidir_salto_km", { _salto: acao.id, _aplicar: aplicar, _motivo: motivo }));
    else {
      const km = Number(kmNovo);
      if (!Number.isFinite(km) || km < 0 || kmNovo === "") { setSalvando(false); return toast.error("Informe o km novo."); }
      ({ error } = await supabase.rpc("corrigir_km_veiculo", { _veiculo: acao.id, _km: Math.round(km), _motivo: motivo }));
    }
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(`${acao.placa}: registrado.`);
    setAcao(null);
    qc.invalidateQueries({ queryKey: ["hodometro-pendencias"] });
    invalidarVeiculos(qc);
  };

  const sus = dados.data?.suspeitos ?? [];
  const sal = dados.data?.saltos ?? [];
  return (
    <Card className="space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold"><Gauge className="h-4 w-4 text-primary" />Hodômetro: lançamentos suspeitos e saltos ignorados</div>
        {pode && (
          <div className="relative flex items-center gap-2">
            <Input className="h-8 w-48" placeholder="Placa para corrigir hodômetro" value={placa} onChange={(e) => setPlaca(e.target.value)} />
            {achados.length > 0 && (
              <div className="absolute right-0 top-9 z-10 w-64 rounded border bg-popover p-1 shadow">
                {achados.map((x) => (
                  <button key={x.id} type="button" className="flex w-full justify-between rounded px-2 py-1 text-left text-xs hover:bg-muted"
                    onClick={() => { setPlaca(""); abrir({ tipo: "corrigir", id: x.id, placa: x.placa, kmAtual: x.km_atual }); }}>
                    <span className="font-semibold">{x.placa}</span><span>{n(x.km_atual)} km · Corrigir hodômetro</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {dados.error && <p className="text-xs text-destructive">{(dados.error as Error).message}</p>}
      {!pode && <p className="text-xs text-muted-foreground">Só admin ou gerente geral pode confirmar, decidir ou corrigir o hodômetro.</p>}

      <div>
        <div className="mb-1 text-xs font-semibold">Lançamentos com km suspeito ({sus.length})</div>
        {sus.length ? (
          <Table><TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Data</TableHead><TableHead className="text-right">km lançado</TableHead><TableHead className="text-right">km do veículo</TableHead><TableHead>Origem</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{sus.map((a) => { const v = a.veiculo_id ? veic.get(a.veiculo_id) : undefined; return (
              <TableRow key={a.id}><TableCell className="font-semibold">{a.placa}</TableCell><TableCell>{fd(a.data)}</TableCell><TableCell className="text-right">{n(a.km)}</TableCell><TableCell className="text-right">{n(v?.km_atual)}</TableCell><TableCell className="text-xs">{a.origem}</TableCell>
                <TableCell className="text-right">{pode && a.veiculo_id && a.km != null && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => abrir({ tipo: "confirmar", id: a.id, placa: a.placa, km: a.km!, kmAtual: v?.km_atual ?? 0 })}>Confirmar km</Button>}</TableCell></TableRow>); })}</TableBody></Table>
        ) : <p className="text-xs text-muted-foreground">{dados.isLoading ? <CarregandoInline /> : "Nenhum."}</p>}
      </div>

      <div>
        <div className="mb-1 text-xs font-semibold">Saltos ignorados (O.S., transferência, relatório de locação) ({sal.length})</div>
        {sal.length ? (
          <Table><TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Data</TableHead><TableHead className="text-right">km tentado</TableHead><TableHead className="text-right">km mantido</TableHead><TableHead>Origem</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{sal.map((s) => { const v = veic.get(s.veiculo_id); return (
              <TableRow key={s.id}><TableCell className="font-semibold">{v?.placa ?? "—"}</TableCell><TableCell>{fd(s.created_at)}</TableCell><TableCell className="text-right">{n(s.km_tentado)}</TableCell><TableCell className="text-right">{n(s.km_mantido)}</TableCell><TableCell className="text-xs">{s.origem}</TableCell>
                <TableCell className="text-right">{pode && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => abrir({ tipo: "salto", id: s.id, placa: v?.placa ?? "", km: s.km_tentado, kmAtual: v?.km_atual ?? 0 })}>Decidir</Button>}</TableCell></TableRow>); })}</TableBody></Table>
        ) : <p className="text-xs text-muted-foreground">{dados.isLoading ? <CarregandoInline /> : "Nenhum."}</p>}
      </div>

      <Dialog open={!!acao} onOpenChange={(o) => !o && setAcao(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{acao?.tipo === "confirmar" ? "Confirmar km do lançamento" : acao?.tipo === "salto" ? "Decidir salto de km" : "Corrigir hodômetro"} · {acao?.placa}</DialogTitle></DialogHeader>
          {acao && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded border p-2"><div className="text-xs text-muted-foreground">km atual do veículo</div><div className="text-lg font-bold">{n(acao.kmAtual)}</div></div>
                <div className="rounded border p-2"><div className="text-xs text-muted-foreground">km novo</div>
                  {acao.tipo === "corrigir"
                    ? <Input type="number" min={0} value={kmNovo} onChange={(e) => setKmNovo(e.target.value)} />
                    : <div className="text-lg font-bold">{n(acao.tipo === "confirmar" ? Math.max(acao.kmAtual, acao.km) : acao.km)}</div>}
                </div>
              </div>
              {acao.tipo === "confirmar" && <p className="text-xs text-muted-foreground">Tira a marca de km suspeito deste lançamento e sobe o km do veículo até ele. Fica registrado.</p>}
              {acao.tipo === "corrigir" && <p className="text-xs text-muted-foreground">Única forma de reduzir o km do veículo. Fica registrado o valor anterior, o novo, quem fez e quando.</p>}
              <div className="space-y-1"><Label>Motivo (obrigatório)</Label><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: conferido na foto do hodômetro" /></div>
            </div>
          )}
          <DialogFooter>
            {acao?.tipo === "salto" ? (<>
              <Button variant="outline" disabled={salvando} onClick={() => executar(false)}>Manter km atual</Button>
              <Button disabled={salvando} onClick={() => executar(true)}>Aplicar km tentado</Button>
            </>) : <Button disabled={salvando} onClick={() => executar()}>{acao?.tipo === "corrigir" ? "Corrigir hodômetro" : "Confirmar km"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
