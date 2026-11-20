import { useState } from "react";
import { EstadoVazio } from "@/components/EstadosLista";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { usePermissoes } from "@/hooks/use-permissoes";
import { SEVERIDADE_LABEL, type Alerta } from "@/lib/financiamento";
import { dataBr, SEVERIDADE_TOM, useInvalidarFinan } from "./dados";

const ORDEM = { critica: 0, alta: 1, media: 2, info: 3 } as const;

export function useTratativas() {
  return useQuery({
    queryKey: ["finan-alertas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("fin_financ_alertas").select("*");
      if (error) throw error;
      return new Map((data ?? []).map((a) => [a.chave, a]));
    },
  });
}

export function AlertasLista({ alertas, limite }: { alertas: Alerta[]; limite?: number }) {
  const trat = useTratativas();
  const { pode } = usePermissoes();
  const [sel, setSel] = useState<Alerta | null>(null);
  const [mostrarResolvidos, setMostrar] = useState(false);
  const lista = [...alertas]
    .filter((a) => mostrarResolvidos || trat.data?.get(a.chave)?.status !== "resolvido")
    .sort((a, b) => ORDEM[a.severidade] - ORDEM[b.severidade] || (a.prazo ?? "9").localeCompare(b.prazo ?? "9"));
  const vis = limite ? lista.slice(0, limite) : lista;
  return (
    <div className="space-y-2">
      {vis.length === 0 && <EstadoVazio texto="Nenhum alerta em aberto." />}
      {vis.map((a) => {
        const t = trat.data?.get(a.chave);
        return (
          <div key={a.chave} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-2 text-sm">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className={SEVERIDADE_TOM[a.severidade]}>{SEVERIDADE_LABEL[a.severidade]}</Badge>
                <Link to="/financiamento/contrato/$id" params={{ id: a.contratoId }} className="font-medium text-primary hover:underline">Contrato {a.numero}</Link>
                {a.prazo && <span className="text-xs text-muted-foreground">até {dataBr(a.prazo)}</span>}
                {t && <Badge variant="outline">{t.status === "resolvido" ? "Resolvido" : `Em tratativa${t.responsavel ? ` · ${t.responsavel}` : ""}${t.prazo ? ` · ${dataBr(t.prazo)}` : ""}`}</Badge>}
              </div>
              <p className="text-muted-foreground">{a.mensagem}</p>
            </div>
            {pode("financiamento", "editar") && <Button size="sm" variant="outline" onClick={() => setSel(a)}>Tratar</Button>}
          </div>
        );
      })}
      {limite && lista.length > limite && <p className="text-xs text-muted-foreground">+ {lista.length - limite} alerta(s). Veja em cada contrato.</p>}
      <button className="text-xs text-muted-foreground underline" onClick={() => setMostrar((v) => !v)}>{mostrarResolvidos ? "Esconder resolvidos" : "Mostrar resolvidos"}</button>
      {sel && <TratarDialog alerta={sel} atual={trat.data?.get(sel.chave) ?? null} onClose={() => setSel(null)} />}
    </div>
  );
}

function TratarDialog({ alerta, atual, onClose }: { alerta: Alerta; atual: { responsavel: string | null; prazo: string | null; nota: string | null } | null; onClose: () => void }) {
  const [resp, setResp] = useState(atual?.responsavel ?? "");
  const [prazo, setPrazo] = useState(atual?.prazo ?? alerta.prazo ?? "");
  const [nota, setNota] = useState(atual?.nota ?? "");
  const inval = useInvalidarFinan();
  const salvar = async (status: "em_tratativa" | "resolvido") => {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("fin_financ_alertas").upsert({
      chave: alerta.chave, contrato_id: alerta.contratoId, regra: alerta.regra, responsavel: resp || null, prazo: prazo || null, nota: nota || null, status,
      atualizado_por: u.user?.id ?? null, atualizado_em: new Date().toISOString(),
    });
    if (error) return toast.error(error.message);
    toast.success(status === "resolvido" ? "Alerta marcado como resolvido." : "Tratativa registrada.");
    await inval(); onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Tratar alerta — contrato {alerta.numero}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">{alerta.mensagem}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label>Responsável</Label><Input value={resp} onChange={(e) => setResp(e.target.value)} placeholder="Nome" /></div>
          <div><Label>Prazo</Label><Input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} /></div>
        </div>
        <div><Label>Observação</Label><Textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} /></div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => salvar("em_tratativa")}>Salvar tratativa</Button>
          <Button onClick={() => salvar("resolvido")}>Marcar como resolvido</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
