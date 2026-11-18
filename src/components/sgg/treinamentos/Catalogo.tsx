import { useMemo, useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { normTexto, TODAS_FUNCOES } from "@/lib/treinamentos";
import { fmtHoras, fmtValidade, useInvalidarTreinamentos, type Treino, type useTreinamentos } from "./dados";

type D = ReturnType<typeof useTreinamentos>;

export function Catalogo({ d }: { d: D }) {
  const [editar, setEditar] = useState<Treino | "novo" | null>(null);
  const invalidar = useInvalidarTreinamentos();
  const funcoes = useMemo(() => {
    const m = new Map<string, { nome: string; n: number }>();
    for (const c of d.colabs) if (c.ativo && c.funcao) { const k = normTexto(c.funcao); const x = m.get(k) ?? { nome: c.funcao, n: 0 }; x.n++; m.set(k, x); }
    return [...m.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome));
  }, [d.colabs]);

  async function adicionar(treino: string, funcao: string) {
    const { error } = await supabase.from("sgg_treinamento_exigencias").insert({ treinamento_id: treino, funcao });
    if (error) toast.error(error.code === "23505" ? "Essa função já exige este treinamento." : error.message); else invalidar();
  }
  async function remover(id: string) {
    const { error } = await supabase.from("sgg_treinamento_exigencias").delete().eq("id", id);
    if (error) toast.error(error.message); else invalidar();
  }

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="mr-auto">
            <h3 className="font-semibold">Catálogo de treinamentos e funções que exigem</h3>
            <p className="text-xs text-muted-foreground">A validade conta em meses a partir da conclusão. Cada colaborador precisa só dos treinamentos da sua função principal (a do cadastro).</p>
          </div>
          <Button onClick={() => setEditar("novo")}><Plus className="mr-1 h-4 w-4" />Novo treinamento</Button>
        </div>
        <ul className="divide-y rounded border">
          {d.treinos.map((t) => {
            const ex = d.exigencias.filter((e) => e.treinamento_id === t.id);
            const usadas = new Set(ex.map((e) => normTexto(e.funcao)));
            return (
              <li key={t.id} className={`space-y-2 p-3 ${t.ativo ? "" : "opacity-60"}`}>
                <div className="flex flex-wrap items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{t.nome}{!t.ativo && <Badge variant="outline" className="ml-2">Inativo</Badge>}</div>
                    <div className="text-xs text-muted-foreground">{t.norma ?? "Sem norma"} · {fmtHoras(t.carga_horaria_h)} · validade {fmtValidade(t.validade_meses).toLowerCase()} · aviso {t.aviso_dias} dias antes · {t.modalidade}</div>
                    {t.observacoes && <div className="text-xs text-muted-foreground">{t.observacoes}</div>}
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setEditar(t)}><Pencil className="mr-1 h-3.5 w-3.5" />Editar</Button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Exigido para:</span>
                  {ex.length === 0 && <span className="text-xs text-muted-foreground">nenhuma função</span>}
                  {ex.map((e) => (
                    <Badge key={e.id} variant="secondary" className="gap-1">
                      {e.funcao === TODAS_FUNCOES ? "Todas as funções" : e.funcao}
                      <button aria-label={`Tirar ${e.funcao}`} onClick={() => remover(e.id)}><X className="h-3 w-3" /></button>
                    </Badge>
                  ))}
                  {t.ativo && (
                    <Select value="" onValueChange={(v) => adicionar(t.id, v)}>
                      <SelectTrigger className="h-7 w-48 text-xs"><SelectValue placeholder="+ adicionar função" /></SelectTrigger>
                      <SelectContent>
                        {!usadas.has(normTexto(TODAS_FUNCOES)) && <SelectItem value={TODAS_FUNCOES}>Todas as funções</SelectItem>}
                        {funcoes.filter((f) => !usadas.has(normTexto(f.nome))).map((f) => <SelectItem key={f.nome} value={f.nome}>{f.nome} ({f.n})</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      {editar && <TreinoDialog treino={editar === "novo" ? null : editar} onClose={() => setEditar(null)} />}
    </div>
  );
}

function TreinoDialog({ treino, onClose }: { treino: Treino | null; onClose: () => void }) {
  const invalidar = useInvalidarTreinamentos();
  const [f, setF] = useState({
    nome: treino?.nome ?? "", norma: treino?.norma ?? "", carga: treino?.carga_horaria_h?.toString() ?? "",
    validade: treino?.validade_meses?.toString() ?? "", vence: treino ? treino.validade_meses != null : true,
    aviso: String(treino?.aviso_dias ?? 30), modalidade: treino?.modalidade ?? "interno", ativo: treino?.ativo ?? true, obs: treino?.observacoes ?? "",
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((o) => ({ ...o, [k]: v }));
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (f.nome.trim().length < 3) { toast.error("Informe o nome do treinamento."); return; }
    const meses = f.vence ? Number(f.validade) : null;
    if (f.vence && (!meses || meses < 1)) { toast.error("Informe a validade em meses."); return; }
    setSalvando(true);
    const row = {
      nome: f.nome.trim(), norma: f.norma.trim() || null, carga_horaria_h: f.carga ? Number(f.carga.replace(",", ".")) : null,
      validade_meses: meses, aviso_dias: Number(f.aviso) || 30, modalidade: f.modalidade, ativo: f.ativo, observacoes: f.obs || null,
    };
    const { error } = treino ? await supabase.from("sgg_treinamentos").update(row).eq("id", treino.id) : await supabase.from("sgg_treinamentos").insert(row);
    setSalvando(false);
    if (error) { toast.error(error.code === "23505" ? "Já existe um treinamento com esse nome." : error.message); return; }
    toast.success("Treinamento salvo. Os vencimentos foram recalculados.");
    invalidar();
    onClose();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{treino ? "Editar treinamento" : "Novo treinamento"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 grid gap-1.5"><Label>Nome</Label><Input value={f.nome} onChange={(e) => set("nome", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Norma</Label><Input value={f.norma} onChange={(e) => set("norma", e.target.value)} placeholder="NR-35" /></div>
          <div className="grid gap-1.5"><Label>Carga horária (h)</Label><Input inputMode="decimal" value={f.carga} onChange={(e) => set("carga", e.target.value)} /></div>
          <label className="col-span-2 flex items-center gap-2 text-sm"><Switch checked={f.vence} onCheckedChange={(v) => set("vence", v)} />Tem validade (precisa reciclar)</label>
          {f.vence && <div className="grid gap-1.5"><Label>Validade (meses)</Label><Input inputMode="numeric" value={f.validade} onChange={(e) => set("validade", e.target.value.replace(/\D/g, ""))} placeholder="24 = bienal" /></div>}
          <div className="grid gap-1.5"><Label>Avisar com (dias)</Label><Input inputMode="numeric" value={f.aviso} onChange={(e) => set("aviso", e.target.value.replace(/\D/g, ""))} /></div>
          <div className="grid gap-1.5">
            <Label>Modalidade</Label>
            <Select value={f.modalidade} onValueChange={(v) => set("modalidade", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="interno">Interno</SelectItem><SelectItem value="externo">Externo</SelectItem></SelectContent>
            </Select>
          </div>
          <label className="flex items-end gap-2 pb-2 text-sm"><Switch checked={f.ativo} onCheckedChange={(v) => set("ativo", v)} />Ativo</label>
          <div className="col-span-2 grid gap-1.5"><Label>Observações</Label><Textarea rows={2} value={f.obs} onChange={(e) => set("obs", e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={salvando}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
