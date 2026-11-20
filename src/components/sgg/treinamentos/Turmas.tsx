import { clicavel } from "@/lib/clicavel";
import { useMemo, useState } from "react";
import { confirmar } from "@/components/Confirmar";
import { CalendarPlus, Pencil, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useFilial } from "@/hooks/use-filial";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { normTexto } from "@/lib/treinamentos";
import { StatusTreinoBadge } from "./StatusBadge";
import { fmtData, fmtHoras, useInvalidarTreinamentos, type Turma, type useTreinamentos } from "./dados";

type D = ReturnType<typeof useTreinamentos>;
const STATUS_TURMA: Record<string, { label: string; cls: string }> = {
  planejada: { label: "Planejada", cls: "bg-muted text-muted-foreground border border-border" },
  realizada: { label: "Realizada", cls: "bg-success text-success-foreground" },
  cancelada: { label: "Cancelada", cls: "bg-destructive/15 text-destructive border border-destructive/30" },
};
const brl = (v: number | string | null) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

export function Turmas({ d }: { d: D }) {
  const anoAtual = Number(d.hoje.slice(0, 4));
  const [ano, setAno] = useState(String(anoAtual));
  const [status, setStatus] = useState("todas");
  const [editar, setEditar] = useState<Turma | "nova" | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const nomeTreino = useMemo(() => new Map(d.treinos.map((t) => [t.id, t])), [d.treinos]);
  const qtd = useMemo(() => {
    const m = new Map<string, { p: number; a: number }>();
    for (const p of d.parts) if (p.turma_id) { const x = m.get(p.turma_id) ?? { p: 0, a: 0 }; if (p.presenca === "presente") x.p++; else x.a++; m.set(p.turma_id, x); }
    return m;
  }, [d.parts]);
  const anos = Array.from(new Set([anoAtual + 1, anoAtual, anoAtual - 1, ...d.turmas.map((t) => Number(t.data_inicio.slice(0, 4)))])).sort((a, b) => b - a);
  const lista = d.turmas.filter((t) => (ano === "todos" || t.data_inicio.startsWith(ano)) && (status === "todas" || t.status === status))
    .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio));
  const atual = d.turmas.find((t) => t.id === sel) ?? null;

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="mr-auto font-semibold">Plano anual e turmas</h3>
        <Select value={ano} onValueChange={setAno}>
          <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="todos">Todos</SelectItem>{anos.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="todas">Todas</SelectItem><SelectItem value="planejada">Planejadas</SelectItem><SelectItem value="realizada">Realizadas</SelectItem><SelectItem value="cancelada">Canceladas</SelectItem></SelectContent>
        </Select>
        <Button onClick={() => setEditar("nova")}><CalendarPlus className="mr-1 h-4 w-4" />Nova turma</Button>
      </div>
      {lista.length === 0 ? <p className="rounded border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhuma turma neste filtro. Use <b>Nova turma</b> para montar o plano do ano.</p> : (
        <>
        <ul className="divide-y rounded border sm:hidden">
          {lista.map((t) => {
            const atrasada = t.status === "planejada" && t.data_inicio < d.hoje;
            const n = qtd.get(t.id);
            return (
              <li key={t.id} className="cursor-pointer space-y-1 p-2.5 text-sm" {...clicavel(() => setSel(t.id))}>
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 font-medium">{nomeTreino.get(t.treinamento_id)?.nome}{t.codigo && ` — ${t.codigo}`}</span>
                  <Badge className={`shrink-0 ${STATUS_TURMA[t.status].cls}`}>{STATUS_TURMA[t.status].label}</Badge>
                </div>
                <div className="text-xs text-muted-foreground">{fmtData(t.data_inicio)}{t.data_fim && t.data_fim !== t.data_inicio && ` a ${fmtData(t.data_fim)}`} · {t.entidade ?? "fornecedor não definido"}{n && ` · ${n.p} presentes${n.a ? `, ${n.a} faltas` : ""}`}{t.custo != null && ` · ${brl(t.custo)}`}</div>
                {atrasada && <div className="text-xs text-destructive">Data passou e a turma não foi realizada</div>}
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto sm:block">
          <Table>
            <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Treinamento</TableHead><TableHead>Turma</TableHead><TableHead>Fornecedor / local</TableHead><TableHead>Participantes</TableHead><TableHead>Custo</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
            <TableBody>
              {lista.map((t) => {
                const atrasada = t.status === "planejada" && t.data_inicio < d.hoje;
                const n = qtd.get(t.id);
                return (
                  <TableRow key={t.id} className="cursor-pointer" {...clicavel(() => setSel(t.id))}>
                    <TableCell className="whitespace-nowrap">{fmtData(t.data_inicio)}{t.data_fim && t.data_fim !== t.data_inicio && ` a ${fmtData(t.data_fim)}`}{t.horario && <span className="block text-xs text-muted-foreground">{t.horario}</span>}</TableCell>
                    <TableCell className="font-medium">{nomeTreino.get(t.treinamento_id)?.nome}<span className="block text-xs font-normal text-muted-foreground">{nomeTreino.get(t.treinamento_id)?.norma ?? ""}</span></TableCell>
                    <TableCell>{t.codigo ?? "—"}</TableCell>
                    <TableCell className="text-sm">{t.entidade ?? <span className="text-destructive">fornecedor não definido</span>}{t.local && <span className="block text-xs text-muted-foreground">{t.local}</span>}</TableCell>
                    <TableCell className="text-sm">{n ? `${n.p} presentes${n.a ? ` · ${n.a} faltas` : ""}` : "—"}</TableCell>
                    <TableCell className="text-sm">{brl(t.custo)}</TableCell>
                    <TableCell><Badge className={STATUS_TURMA[t.status].cls}>{STATUS_TURMA[t.status].label}</Badge>{atrasada && <span className="block text-xs text-destructive">data passou</span>}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        </>
      )}
      {editar && <TurmaDialog d={d} turma={editar === "nova" ? null : editar} onClose={() => setEditar(null)} />}
      <Sheet open={!!atual} onOpenChange={(v) => !v && setSel(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">{atual && <FichaTurma d={d} turma={atual} onEditar={() => setEditar(atual)} onFechar={() => setSel(null)} />}</SheetContent>
      </Sheet>
    </Card>
  );
}

function TurmaDialog({ d, turma, onClose }: { d: D; turma: Turma | null; onClose: () => void }) {
  const invalidar = useInvalidarTreinamentos();
  const { permitidas, ativa } = useFilial();
  const [f, setF] = useState({
    treinamento_id: turma?.treinamento_id ?? "", filial_id: turma?.filial_id ?? ativa?.id ?? "", codigo: turma?.codigo ?? "",
    data_inicio: turma?.data_inicio ?? "", data_fim: turma?.data_fim ?? "", horario: turma?.horario ?? "",
    carga_horaria_h: turma?.carga_horaria_h?.toString() ?? "", entidade: turma?.entidade ?? "", instrutor: turma?.instrutor ?? "", local: turma?.local ?? "",
    status: turma?.status ?? "planejada", custo: turma?.custo?.toString() ?? "", nf_numero: turma?.nf_numero ?? "", observacoes: turma?.observacoes ?? "",
  });
  const set = (k: keyof typeof f, v: string) => setF((o) => ({ ...o, [k]: v }));
  const [salvando, setSalvando] = useState(false);
  const num = (s: string) => (s.trim() ? Number(s.replace(/\./g, "").replace(",", ".")) : null);
  async function salvar() {
    if (!f.treinamento_id || !f.data_inicio) { toast.error("Escolha o treinamento e a data."); return; }
    if (f.data_fim && f.data_fim < f.data_inicio) { toast.error("O fim não pode ser antes do início."); return; }
    setSalvando(true);
    const row = {
      treinamento_id: f.treinamento_id, codigo: f.codigo || null, data_inicio: f.data_inicio, data_fim: f.data_fim || null, horario: f.horario || null,
      carga_horaria_h: f.carga_horaria_h ? Number(f.carga_horaria_h.replace(",", ".")) : null, entidade: f.entidade || null, instrutor: f.instrutor || null,
      local: f.local || null, status: f.status, custo: num(f.custo), nf_numero: f.nf_numero || null, observacoes: f.observacoes || null,
      ...(f.filial_id ? { filial_id: f.filial_id } : {}),
    };
    const { error } = turma ? await supabase.from("sgg_treinamento_turmas").update(row).eq("id", turma.id) : await supabase.from("sgg_treinamento_turmas").insert(row);
    setSalvando(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Turma salva.");
    invalidar();
    onClose();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>{turma ? "Editar turma" : "Nova turma"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 grid gap-1.5">
            <Label>Treinamento</Label>
            <Select value={f.treinamento_id} onValueChange={(v) => set("treinamento_id", v)}>
              <SelectTrigger><SelectValue placeholder="Escolha…" /></SelectTrigger>
              <SelectContent>{d.treinos.filter((t) => t.ativo || t.id === f.treinamento_id).map((t) => <SelectItem key={t.id} value={t.id}>{t.nome}{t.norma ? ` · ${t.norma}` : ""}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label>Turma</Label><Input value={f.codigo} onChange={(e) => set("codigo", e.target.value)} placeholder="T01" /></div>
          <div className="grid gap-1.5">
            <Label>Filial</Label>
            <Select value={f.filial_id} onValueChange={(v) => set("filial_id", v)}>
              <SelectTrigger><SelectValue placeholder="Filial padrão" /></SelectTrigger>
              <SelectContent>{permitidas.map((x) => <SelectItem key={x.id} value={x.id}>{x.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label>Início</Label><Input type="date" value={f.data_inicio} onChange={(e) => set("data_inicio", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Fim (se mais de um dia)</Label><Input type="date" value={f.data_fim} onChange={(e) => set("data_fim", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Horário</Label><Input value={f.horario} onChange={(e) => set("horario", e.target.value)} placeholder="08:00 às 17:00" /></div>
          <div className="grid gap-1.5"><Label>Carga horária (h)</Label><Input inputMode="decimal" value={f.carga_horaria_h} onChange={(e) => set("carga_horaria_h", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Fornecedor / entidade</Label><Input value={f.entidade} onChange={(e) => set("entidade", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Instrutor</Label><Input value={f.instrutor} onChange={(e) => set("instrutor", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Local</Label><Input value={f.local} onChange={(e) => set("local", e.target.value)} placeholder="Sala de treinamentos" /></div>
          <div className="grid gap-1.5">
            <Label>Situação</Label>
            <Select value={f.status} onValueChange={(v) => set("status", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="planejada">Planejada</SelectItem><SelectItem value="realizada">Realizada</SelectItem><SelectItem value="cancelada">Cancelada</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label>Custo (R$)</Label><Input inputMode="decimal" value={f.custo} onChange={(e) => set("custo", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Nº da nota fiscal</Label><Input value={f.nf_numero} onChange={(e) => set("nf_numero", e.target.value)} /></div>
          <div className="col-span-2 grid gap-1.5"><Label>Público-alvo / observações</Label><Textarea rows={2} value={f.observacoes} onChange={(e) => set("observacoes", e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={salvando}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FichaTurma({ d, turma, onEditar, onFechar }: { d: D; turma: Turma; onEditar: () => void; onFechar: () => void }) {
  const invalidar = useInvalidarTreinamentos();
  const [presenca, setPresenca] = useState(false);
  const t = d.treinos.find((x) => x.id === turma.treinamento_id);
  const participantes = d.parts.filter((p) => p.turma_id === turma.id);
  const nome = new Map(d.colabs.map((c) => [c.id, c.nome]));
  async function excluirTurma() {
    if (participantes.length) { toast.error("Apague os participantes antes de excluir a turma, ou marque como cancelada."); return; }
    if (!(await confirmar("Excluir esta turma?"))) return;
    const { error } = await supabase.from("sgg_treinamento_turmas").delete().eq("id", turma.id);
    if (error) toast.error(error.message); else { toast.success("Turma excluída."); invalidar(); onFechar(); }
  }
  async function tirar(id: string) {
    if (!(await confirmar("Tirar esta pessoa da turma?"))) return;
    const { error } = await supabase.from("sgg_treinamento_participacoes").delete().eq("id", id);
    if (error) toast.error(error.message); else invalidar();
  }
  return (
    <>
      <SheetHeader>
        <SheetTitle>{t?.nome}{turma.codigo && ` — ${turma.codigo}`}</SheetTitle>
        <p className="text-sm text-muted-foreground">
          {fmtData(turma.data_inicio)}{turma.data_fim && turma.data_fim !== turma.data_inicio && ` a ${fmtData(turma.data_fim)}`}{turma.horario && ` · ${turma.horario}`} · {fmtHoras(turma.carga_horaria_h ?? t?.carga_horaria_h)}
          {turma.entidade && ` · ${turma.entidade}`}{turma.instrutor && ` · instrutor ${turma.instrutor}`}{turma.local && ` · ${turma.local}`}
          {turma.custo != null && ` · ${brl(turma.custo)}`}{turma.nf_numero && ` · NF ${turma.nf_numero}`}
        </p>
        {turma.observacoes && <p className="text-sm">{turma.observacoes}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setPresenca(true)} disabled={turma.status === "cancelada" || turma.data_inicio > d.hoje}><Users className="mr-1 h-3.5 w-3.5" />Registrar presença</Button>
          <Button size="sm" variant="outline" onClick={onEditar}><Pencil className="mr-1 h-3.5 w-3.5" />Editar</Button>
          <Button size="sm" variant="ghost" onClick={excluirTurma}><Trash2 className="mr-1 h-3.5 w-3.5" />Excluir</Button>
        </div>
        {turma.data_inicio > d.hoje && <p className="text-xs text-muted-foreground">A presença é registrada a partir da data da turma.</p>}
      </SheetHeader>
      <h4 className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Participantes ({participantes.length})</h4>
      {participantes.length === 0 ? <p className="text-sm text-muted-foreground">Ninguém registrado.</p> : (
        <ul className="divide-y rounded-md border text-sm">
          {participantes.map((p) => (
            <li key={p.id} className="flex items-center gap-2 p-2">
              <span className="min-w-0 flex-1">{nome.get(p.colaborador_id) ?? "—"}{p.presenca === "ausente" && <span className="block text-xs text-muted-foreground">Falta — {p.justificativa}</span>}</span>
              <Badge variant={p.presenca === "presente" ? "default" : "outline"}>{p.presenca === "presente" ? "Presente" : "Ausente"}</Badge>
              <Button size="icon" variant="ghost" aria-label="Tirar da turma" onClick={() => tirar(p.id)}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      )}
      {presenca && <PresencaDialog d={d} turma={turma} onClose={() => setPresenca(false)} />}
    </>
  );
}

type Marca = { presenca: "presente" | "ausente"; justificativa: string };

function PresencaDialog({ d, turma, onClose }: { d: D; turma: Turma; onClose: () => void }) {
  const invalidar = useInvalidarTreinamentos();
  const [busca, setBusca] = useState("");
  const [soQuemPrecisa, setSoQuemPrecisa] = useState(true);
  const [marcas, setMarcas] = useState<Record<string, Marca>>({});
  const [salvando, setSalvando] = useState(false);
  const data = turma.data_fim ?? turma.data_inicio;
  const ja = new Set(d.parts.filter((p) => p.treinamento_id === turma.treinamento_id && p.data_conclusao === data).map((p) => p.colaborador_id));
  const qn = normTexto(busca);
  const candidatos = d.linhas.filter(({ c, avaliacoes }) => {
    if (ja.has(c.id)) return false;
    if (qn && !normTexto(`${c.nome} ${c.funcao ?? ""} ${c.matricula ?? ""}`).includes(qn)) return false;
    if (soQuemPrecisa && !marcas[c.id]) return avaliacoes.some((a) => a.treinamento.id === turma.treinamento_id && a.exigido && a.status !== "em_dia" && a.status !== "dispensado");
    return true;
  });
  const marcar = (id: string, m: Marca | null) => setMarcas((o) => { const n = { ...o }; if (m) n[id] = m; else delete n[id]; return n; });
  const escolhidos = Object.entries(marcas);

  async function salvar() {
    if (!escolhidos.length) { toast.error("Marque ao menos um participante."); return; }
    const semJust = escolhidos.filter(([, m]) => m.presenca === "ausente" && m.justificativa.trim().length < 3);
    if (semJust.length) { toast.error("Toda falta precisa de justificativa."); return; }
    setSalvando(true);
    const rows = escolhidos.map(([id, m]) => ({
      colaborador_id: id, treinamento_id: turma.treinamento_id, turma_id: turma.id, data_conclusao: data, presenca: m.presenca,
      justificativa: m.presenca === "ausente" ? m.justificativa.trim() : null, carga_horaria_h: turma.carga_horaria_h,
    }));
    const { error } = await supabase.from("sgg_treinamento_participacoes").insert(rows);
    if (!error && turma.status !== "realizada") await supabase.from("sgg_treinamento_turmas").update({ status: "realizada" }).eq("id", turma.id);
    setSalvando(false);
    if (error) { toast.error(error.code === "23505" ? "Alguém já tem este treinamento lançado nesta data." : error.message); return; }
    toast.success(`${rows.length} participante(s) registrados. Turma marcada como realizada.`);
    invalidar();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Registrar presença — {fmtData(data)}</DialogTitle></DialogHeader>
        <div className="flex flex-wrap items-center gap-3">
          <Input className="min-w-48 flex-1" placeholder="Buscar colaborador" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <label className="flex items-center gap-2 text-sm"><Switch checked={soQuemPrecisa} onCheckedChange={setSoQuemPrecisa} />Só quem precisa deste treinamento</label>
        </div>
        <div className="max-h-96 overflow-y-auto rounded border">
          {candidatos.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{soQuemPrecisa ? "Ninguém com este treinamento pendente. Desligue o filtro para ver todos." : "Nenhum colaborador encontrado."}</p> : (
            <ul className="divide-y text-sm">
              {candidatos.slice(0, 200).map(({ c, avaliacoes }) => {
                const m = marcas[c.id];
                const a = avaliacoes.find((x) => x.treinamento.id === turma.treinamento_id);
                return (
                  <li key={c.id} className="space-y-1 p-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1">{c.nome}<span className="block text-xs text-muted-foreground">{c.funcao ?? "—"}</span></span>
                      {a && <StatusTreinoBadge s={a.status} exigido={a.exigido} />}
                      <Button size="sm" variant={m?.presenca === "presente" ? "default" : "outline"} onClick={() => marcar(c.id, m?.presenca === "presente" ? null : { presenca: "presente", justificativa: "" })}>Presente</Button>
                      <Button size="sm" variant={m?.presenca === "ausente" ? "destructive" : "outline"} onClick={() => marcar(c.id, m?.presenca === "ausente" ? null : { presenca: "ausente", justificativa: "" })}>Ausente</Button>
                    </div>
                    {m?.presenca === "ausente" && <Input placeholder="Justificativa da falta" value={m.justificativa} onChange={(e) => marcar(c.id, { ...m, justificativa: e.target.value })} />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <DialogFooter>
          <span className="mr-auto self-center text-sm text-muted-foreground">{escolhidos.filter(([, m]) => m.presenca === "presente").length} presentes · {escolhidos.filter(([, m]) => m.presenca === "ausente").length} faltas</span>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>Salvar presença</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
