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
import { DataTable, FilterBar, type Coluna } from "@/components/dados";
import { useAuth } from "@/hooks/use-auth";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { buscaTemPlaca } from "@/lib/placa";

const n = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR"));
const fd = (d: string) => new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString("pt-BR");

const VAZIO = { busca: "", de: "", ate: "", origem: "" };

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
  const [fs, setFs] = useState(VAZIO); const [fj, setFj] = useState(VAZIO);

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
  const ok = (f: typeof VAZIO, placaX: string, data: string, origem: string | null) =>
    (!f.busca || buscaTemPlaca(placaX, f.busca)) && (!f.de || data.slice(0, 10) >= f.de) && (!f.ate || data.slice(0, 10) <= f.ate) && (!f.origem || origem === f.origem);
  const susVis = sus.filter((a) => ok(fs, a.placa, a.data, a.origem));
  const salVis = sal.filter((x) => ok(fj, veic.get(x.veiculo_id)?.placa ?? "", x.created_at, x.origem));
  const colSus: Coluna<(typeof sus)[number]>[] = [
    { id: "placa", titulo: "Placa", valor: (a) => a.placa, celula: (a) => <span className="font-semibold">{a.placa}</span> },
    { id: "data", titulo: "Data", valor: (a) => a.data, celula: (a) => fd(a.data) },
    { id: "km", titulo: "km lançado", numero: true, valor: (a) => a.km, celula: (a) => n(a.km) },
    { id: "kmv", titulo: "km do veículo", numero: true, valor: (a) => (a.veiculo_id ? veic.get(a.veiculo_id)?.km_atual : null), celula: (a) => n(a.veiculo_id ? veic.get(a.veiculo_id)?.km_atual : null) },
    { id: "origem", titulo: "Origem", valor: (a) => a.origem, celula: (a) => <span className="text-xs">{a.origem}</span> },
  ];
  const colSal: Coluna<(typeof sal)[number]>[] = [
    { id: "placa", titulo: "Placa", valor: (x) => veic.get(x.veiculo_id)?.placa ?? "", celula: (x) => <span className="font-semibold">{veic.get(x.veiculo_id)?.placa ?? "—"}</span> },
    { id: "data", titulo: "Data", valor: (x) => x.created_at, celula: (x) => fd(x.created_at) },
    { id: "kmt", titulo: "km tentado", numero: true, valor: (x) => x.km_tentado, celula: (x) => n(x.km_tentado) },
    { id: "kmm", titulo: "km mantido", numero: true, valor: (x) => x.km_mantido, celula: (x) => n(x.km_mantido) },
    { id: "origem", titulo: "Origem", valor: (x) => x.origem, celula: (x) => <span className="text-xs">{x.origem}</span> },
  ];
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
        <FilterBar busca={{ value: fs.busca, onChange: (busca) => setFs((f) => ({ ...f, busca })), placeholder: "Buscar placa" }}
          periodo={{ de: fs.de, ate: fs.ate, onChange: (de, ate) => setFs((f) => ({ ...f, de, ate })) }}
          status={{ value: fs.origem, onChange: (origem) => setFs((f) => ({ ...f, origem })), rotulo: "Origem", opcoes: [...new Set(sus.map((a) => a.origem ?? ""))].filter(Boolean).map((o) => ({ value: o, label: o })) }}
          ativos={[fs.busca, fs.de || fs.ate, fs.origem].filter(Boolean).length} onLimpar={() => setFs(VAZIO)} />
        <DataTable className="mt-2" linhas={susVis} colunas={colSus} chave={(a) => a.id} carregando={dados.isLoading}
          exportar={{ arquivo: "frota_km_suspeito", titulo: "Lançamentos com km suspeito" }}
          visoes={{ id: "frota.hodometro.suspeitos", estado: fs, aplicar: (e) => setFs({ ...VAZIO, ...(e as typeof VAZIO) }) }}
          acoesLinha={(a) => { const v = a.veiculo_id ? veic.get(a.veiculo_id) : undefined; return pode && a.veiculo_id && a.km != null ? [{ id: "confirmar", rotulo: "Confirmar km", onClick: () => abrir({ tipo: "confirmar", id: a.id, placa: a.placa, km: a.km!, kmAtual: v?.km_atual ?? 0 }) }] : []; }}
          textoVazio="Nenhum." />
      </div>

      <div>
        <div className="mb-1 text-xs font-semibold">Saltos ignorados (O.S., transferência, relatório de locação) ({sal.length})</div>
        <FilterBar busca={{ value: fj.busca, onChange: (busca) => setFj((f) => ({ ...f, busca })), placeholder: "Buscar placa" }}
          periodo={{ de: fj.de, ate: fj.ate, onChange: (de, ate) => setFj((f) => ({ ...f, de, ate })) }}
          status={{ value: fj.origem, onChange: (origem) => setFj((f) => ({ ...f, origem })), rotulo: "Origem", opcoes: [...new Set(sal.map((x) => x.origem ?? ""))].filter(Boolean).map((o) => ({ value: o, label: o })) }}
          ativos={[fj.busca, fj.de || fj.ate, fj.origem].filter(Boolean).length} onLimpar={() => setFj(VAZIO)} />
        <DataTable className="mt-2" linhas={salVis} colunas={colSal} chave={(x) => x.id} carregando={dados.isLoading}
          exportar={{ arquivo: "frota_saltos_km_ignorados", titulo: "Saltos de km ignorados" }}
          visoes={{ id: "frota.hodometro.saltos", estado: fj, aplicar: (e) => setFj({ ...VAZIO, ...(e as typeof VAZIO) }) }}
          acoesLinha={(x) => { const v = veic.get(x.veiculo_id); return pode ? [{ id: "decidir", rotulo: "Decidir", onClick: () => abrir({ tipo: "salto", id: x.id, placa: v?.placa ?? "", km: x.km_tentado, kmAtual: v?.km_atual ?? 0 }) }] : []; }}
          textoVazio="Nenhum." />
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
