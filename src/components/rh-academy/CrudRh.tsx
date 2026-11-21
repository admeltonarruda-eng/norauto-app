import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { confirmar } from "@/components/Confirmar";
import { useFilial } from "@/hooks/use-filial";
import { tabela, useColaboradoresRh, useRegistrosRh, type RegistroRh, type TabelaRh } from "./dados";

export type CampoRh = {
  key: string; label: string;
  tipo?: "texto" | "numero" | "data" | "mes" | "email" | "select" | "area";
  obrigatorio?: boolean;
  min?: number;
  max?: number;
  opcoes?: string[];
  /** Mostrar na tabela. */
  lista?: boolean;
};

export type ConfigCrud = {
  tabela: TabelaRh;
  nome: string;
  tituloLabel: string;
  status: string[];
  dataLabel?: string;
  colaborador?: boolean;
  campos: CampoRh[];
  /** Campos calculados a partir dos outros (somente leitura no formulário). */
  calcular?: (dados: Record<string, unknown>) => Record<string, unknown>;
  /** Indicadores acima da tabela. */
  topo?: (lista: RegistroRh[]) => { label: string; valor: number | string; dica?: string; tom?: "good" | "bad" }[];
};

type Form = { id?: string; filial_id: string; colaborador_id: string; titulo: string; status: string; data: string; dados: Record<string, string> };

const fmtData = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

export function CrudRh({ cfg }: { cfg: ConfigCrud }) {
  const q = useRegistrosRh(cfg.tabela);
  const colabs = useColaboradoresRh();
  const { ativa, permitidas, todas } = useFilial();
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [salvando, setSalvando] = useState(false);

  const nomeColab = useMemo(() => new Map((colabs.data ?? []).map((c) => [c.id, c.nome])), [colabs.data]);
  const nomeFilial = useMemo(() => new Map(todas.map((f) => [f.id, f.nome])), [todas]);

  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return (q.data ?? []).filter((r) => {
      if (fStatus && r.status !== fStatus) return false;
      if (!b) return true;
      const txt = [r.titulo, nomeColab.get(r.colaborador_id ?? "") ?? "", ...Object.values(r.dados ?? {}).map(String)].join(" ").toLowerCase();
      return txt.includes(b);
    });
  }, [q.data, busca, fStatus, nomeColab]);
  const pag = usePaginacao(lista);
  const camposLista = cfg.campos.filter((c) => c.lista);

  function novo() {
    setForm({ filial_id: ativa?.id ?? permitidas[0]?.id ?? "", colaborador_id: "", titulo: "", status: cfg.status[0] ?? "aberto", data: "", dados: {} });
  }
  function editar(r: RegistroRh) {
    const dados: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.dados ?? {})) dados[k] = v == null ? "" : String(v);
    setForm({ id: r.id, filial_id: r.filial_id ?? "", colaborador_id: r.colaborador_id ?? "", titulo: r.titulo, status: r.status, data: r.data ?? "", dados });
  }

  async function salvar() {
    if (!form) return;
    if (!form.titulo.trim()) { toast.error(`Preencha "${cfg.tituloLabel}".`); return; }
    if (!form.filial_id) { toast.error("Escolha a filial."); return; }
    const dados: Record<string, unknown> = {};
    for (const c of cfg.campos) {
      const v = form.dados[c.key] ?? "";
      if (v === "") { if (c.obrigatorio) { toast.error(`Preencha "${c.label}".`); return; } continue; }
      if (c.tipo === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { toast.error(`"${c.label}" não é um e-mail válido.`); return; }
      if (c.tipo === "numero") {
        const n = Number(v.replace(",", "."));
        if (!Number.isFinite(n)) { toast.error(`"${c.label}" precisa ser um número.`); return; }
        if ((c.min != null && n < c.min) || (c.max != null && n > c.max)) { toast.error(`"${c.label}" deve ficar entre ${c.min ?? "—"} e ${c.max ?? "—"}.`); return; }
        dados[c.key] = n;
      } else dados[c.key] = v;
    }
    if (cfg.calcular) Object.assign(dados, cfg.calcular(dados));
    const linha = { filial_id: form.filial_id, colaborador_id: form.colaborador_id || null, titulo: form.titulo.trim(), status: form.status, data: form.data || null, dados };
    setSalvando(true);
    const { error } = form.id ? await tabela(cfg.tabela).update(linha).eq("id", form.id) : await tabela(cfg.tabela).insert(linha);
    setSalvando(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Salvo.");
    setForm(null);
    await qc.invalidateQueries({ queryKey: ["rh-academy"] });
  }

  async function excluir(r: RegistroRh) {
    if (!(await confirmar(`Excluir "${r.titulo}"? O histórico guarda uma cópia.`))) return;
    const { error } = await tabela(cfg.tabela).delete().eq("id", r.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Excluído.");
    await qc.invalidateQueries({ queryKey: ["rh-academy"] });
  }

  const setDado = (k: string, v: string) => setForm((f) => (f ? { ...f, dados: { ...f.dados, [k]: v } } : f));

  const indicadores = cfg.topo && q.data ? cfg.topo(q.data) : [];
  const calculados = form && cfg.calcular ? cfg.calcular(Object.fromEntries(cfg.campos.map((c) => [c.key, c.tipo === "numero" ? (form.dados[c.key] ? Number(form.dados[c.key].replace(",", ".")) : null) : form.dados[c.key]]))) : {};

  return (
    <div className="space-y-4">
    {indicadores.length > 0 && (
      <div className={`grid gap-3 sm:grid-cols-2 ${indicadores.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {indicadores.map((k) => (
          <Card key={k.label} className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{k.label}</p>
            <p className={`mt-2 text-2xl font-semibold tabular-nums ${k.tom === "bad" && k.valor && k.valor !== "—" ? "text-destructive" : k.tom === "good" ? "text-success" : "text-foreground"}`}>{typeof k.valor === "number" ? k.valor.toLocaleString("pt-BR") : k.valor}</p>
            {k.dica && <p className="mt-1 text-xs text-muted-foreground">{k.dica}</p>}
          </Card>
        ))}
      </div>
    )}
    <Card className="space-y-4 p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input aria-label="Buscar" placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-8" />
        </div>
        <NativeSelect aria-label="Status" value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
          <option value="">Todos os status</option>
          {cfg.status.map((s) => <option key={s} value={s}>{s}</option>)}
        </NativeSelect>
        <Button onClick={novo}><Plus className="h-4 w-4" /> Novo</Button>
      </div>

      {q.isLoading ? <Carregando /> : q.error ? <QueryErrorCard error={q.error} onRetry={() => void q.refetch()} /> : lista.length === 0 ? (
        <EstadoVazio texto={`Nenhum registro em ${cfg.nome}.`} />
      ) : (
        <>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{cfg.tituloLabel}</TableHead>
                  {cfg.colaborador && <TableHead>Colaborador</TableHead>}
                  {camposLista.map((c) => <TableHead key={c.key}>{c.label}</TableHead>)}
                  {cfg.dataLabel && <TableHead>{cfg.dataLabel}</TableHead>}
                  <TableHead>Status</TableHead>
                  <TableHead>Filial</TableHead>
                  <TableHead className="w-20"><span className="sr-only">Ações</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pag.itens.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.titulo}</TableCell>
                    {cfg.colaborador && <TableCell>{nomeColab.get(r.colaborador_id ?? "") ?? "—"}</TableCell>}
                    {camposLista.map((c) => {
                      const v = r.dados?.[c.key];
                      return <TableCell key={c.key}>{v == null || v === "" ? "—" : c.tipo === "data" ? fmtData(String(v)) : c.tipo === "numero" ? Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 }) : String(v)}</TableCell>;
                    })}
                    {cfg.dataLabel && <TableCell>{fmtData(r.data)}</TableCell>}
                    <TableCell><Badge variant="secondary">{r.status}</Badge></TableCell>
                    <TableCell className="text-xs text-muted-foreground">{nomeFilial.get(r.filial_id ?? "") ?? "—"}</TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => editar(r)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => void excluir(r)}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Paginacao {...pag} />
        </>
      )}

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{form?.id ? "Editar" : "Novo"} — {cfg.nome}</DialogTitle></DialogHeader>
          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="rh-titulo">{cfg.tituloLabel}</Label>
                <Input id="rh-titulo" value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rh-filial">Filial</Label>
                <NativeSelect id="rh-filial" className="w-full" value={form.filial_id} onChange={(e) => setForm({ ...form, filial_id: e.target.value })}>
                  <option value="">Escolha…</option>
                  {permitidas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="rh-status">Status</Label>
                <NativeSelect id="rh-status" className="w-full" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {cfg.status.map((s) => <option key={s} value={s}>{s}</option>)}
                </NativeSelect>
              </div>
              {cfg.colaborador && (
                <div className="space-y-1">
                  <Label htmlFor="rh-colab">Colaborador</Label>
                  <NativeSelect id="rh-colab" className="w-full" value={form.colaborador_id} onChange={(e) => setForm({ ...form, colaborador_id: e.target.value })}>
                    <option value="">—</option>
                    {(colabs.data ?? []).filter((c) => !form.filial_id || c.filial_id === form.filial_id || c.id === form.colaborador_id).map((c) => <option key={c.id} value={c.id}>{c.nome}{c.funcao ? ` · ${c.funcao}` : ""}</option>)}
                  </NativeSelect>
                </div>
              )}
              {cfg.dataLabel && (
                <div className="space-y-1">
                  <Label htmlFor="rh-data">{cfg.dataLabel}</Label>
                  <Input id="rh-data" type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} />
                </div>
              )}
              {cfg.campos.map((c) => {
                const id = `rh-${c.key}`;
                const calc = calculados[c.key];
                const v = calc !== undefined ? (calc == null ? "" : String(calc)) : form.dados[c.key] ?? "";
                if (calc !== undefined) return (
                  <div key={c.key} className="space-y-1">
                    <Label htmlFor={id}>{c.label} <span className="text-xs text-muted-foreground">(automático)</span></Label>
                    <Input id={id} value={v || "—"} readOnly className="bg-muted" />
                  </div>
                );
                return (
                  <div key={c.key} className={c.tipo === "area" ? "space-y-1 sm:col-span-2" : "space-y-1"}>
                    <Label htmlFor={id}>{c.label}{c.obrigatorio && <span className="text-destructive"> *</span>}</Label>
                    {c.tipo === "area" ? <Textarea id={id} value={v} onChange={(e) => setDado(c.key, e.target.value)} />
                      : c.tipo === "select" ? (
                        <NativeSelect id={id} className="w-full" value={v} onChange={(e) => setDado(c.key, e.target.value)}>
                          <option value="">—</option>
                          {(c.opcoes ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                        </NativeSelect>
                      ) : <Input id={id} type={c.tipo === "data" ? "date" : c.tipo === "mes" ? "month" : c.tipo === "email" ? "email" : "text"} inputMode={c.tipo === "numero" ? "decimal" : undefined} value={v} onChange={(e) => setDado(c.key, e.target.value)} />}
                  </div>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={() => void salvar()} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
    </div>
  );
}
