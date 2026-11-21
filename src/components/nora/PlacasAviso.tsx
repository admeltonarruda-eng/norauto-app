import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { placasAvisoQr, salvarPlacasAvisoQr } from "@/lib/area-cliente.functions";

type Dados = Extract<Awaited<ReturnType<typeof placasAvisoQr>>, { ok: true }>;

/** O cliente verificado escolhe uma, algumas ou todas as placas da empresa para receber avisos por e-mail. */
export function PlacasAviso({ token, sessao }: { token: string; sessao: string }) {
  const ler = useServerFn(placasAvisoQr), salvarFn = useServerFn(salvarPlacasAvisoQr);
  const [d, setD] = useState<Dados | null>(null), [falhou, setFalhou] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set()), [salvando, setSalvando] = useState(false);
  const carregar = () => { setFalhou(false); ler({ data: { token, sessao } }).then((r) => { if (!r.ok) return setFalhou(true); setD(r); setSel(new Set(r.selecionadas)); }).catch(() => setFalhou(true)); };
  useEffect(carregar, [token, sessao]); // eslint-disable-line react-hooks/exhaustive-deps
  const salvar = async () => {
    setSalvando(true);
    try { const r = await salvarFn({ data: { token, sessao, ids: [...sel] } }); if (r.ok) { toast.success(r.total ? `Avisos ativos para ${r.total} placa(s).` : "Avisos desligados para todas as placas."); carregar(); } else toast.error(r.mensagem); }
    catch { toast.error("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  };
  const alternar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <Card className="space-y-2 p-4">
      <b>Minhas placas (avisos por e-mail)</b>
      {falhou ? <div role="alert" className="text-sm text-destructive">Não foi possível carregar suas placas. <button type="button" className="underline" onClick={carregar}>Tentar de novo</button></div>
        : !d ? <p className="text-sm text-muted-foreground"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Carregando…</p>
        : <>
          <p className="text-xs text-muted-foreground">Escolha as placas da sua empresa para receber em <b>{d.email}</b> o aviso quando uma manutenção ficar próxima ou vencer (por km ou por tempo).</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setSel(new Set(d.placas.map((p) => p.id)))}>Todas</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setSel(new Set())}>Nenhuma</Button>
          </div>
          <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
            {d.placas.map((p) => (
              <label key={p.id} className="flex min-h-11 items-center gap-2 rounded-md border p-2 text-sm">
                <Checkbox checked={sel.has(p.id)} onCheckedChange={() => alternar(p.id)} aria-label={`Placa ${p.placa}`} />
                <span><b>{p.placa}</b>{p.modelo ? <span className="block text-xs text-muted-foreground">{p.modelo}</span> : null}</span>
              </label>))}
          </div>
          <Button type="button" onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : `Salvar (${sel.size} placa${sel.size === 1 ? "" : "s"})`}</Button>
        </>}
    </Card>
  );
}
