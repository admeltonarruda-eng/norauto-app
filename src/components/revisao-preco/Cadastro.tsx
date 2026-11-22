import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { confirmar } from "@/components/Confirmar";
import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { useAuth } from "@/hooks/use-auth";

export type Campo = {
  nome: string; rotulo: string; tipo?: "texto" | "numero" | "data" | "select" | "bool" | "area";
  opcoes?: { valor: string; rotulo: string }[]; obrigatorio?: boolean; ajuda?: string; passo?: string; travadoAoEditar?: boolean;
};
export type Coluna<T> = { titulo: string; celula: (l: T) => ReactNode; className?: string };
type Valores = Record<string, string | boolean>;

/** Tela de cadastro padrão: lista paginada (leitura com as regras de acesso do banco) e formulário que grava pelo servidor. */
export function Cadastro<T extends { id: string }>({ titulo, descricao, icone, chave, carregar, colunas, campos, inicial, paraForm, salvar, excluir, podeNovo = true, rotuloNovo = "Novo", aviso, embutida, rotuloEditar = "Editar" }: {
  titulo: string; descricao: string; icone: LucideIcon; chave: QueryKey; carregar: () => Promise<T[]>;
  colunas: Coluna<T>[]; campos: Campo[]; inicial: () => Valores; paraForm: (l: T) => Valores;
  salvar: (v: Valores, editando: T | null) => Promise<unknown>; excluir?: (l: T) => Promise<unknown>;
  podeNovo?: boolean; rotuloNovo?: string; aviso?: ReactNode; embutida?: boolean; rotuloEditar?: string;
}) {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const gestor = isAnyRole(["admin", "gerente_geral"]);
  const q = useQuery({ queryKey: chave, queryFn: carregar });
  const pag = usePaginacao(q.data ?? []);
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<T | null>(null);
  const [v, setV] = useState<Valores>({});
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const abrir = (l: T | null) => { setEditando(l); setV(l ? paraForm(l) : inicial()); setErro(null); setAberto(true); };
  async function enviar() {
    const falta = campos.find((c) => c.obrigatorio && c.tipo !== "bool" && !String(v[c.nome] ?? "").trim());
    if (falta) { setErro(`Preencha: ${falta.rotulo}`); return; }
    setBusy(true); setErro(null);
    try { await salvar(v, editando); toast.success("Salvo e registrado na auditoria"); setAberto(false); await qc.invalidateQueries({ queryKey: chave }); }
    catch (e) { setErro(e instanceof Error ? e.message : "Falha ao salvar"); }
    finally { setBusy(false); }
  }
  async function remover(l: T) {
    if (!excluir || !(await confirmar("Excluir este registro? A exclusão fica na auditoria."))) return;
    try { await excluir(l); toast.success("Excluído"); await qc.invalidateQueries({ queryKey: chave }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao excluir"); }
  }

  return (
    <PaginaInterna embutida={embutida} titulo={titulo} descricao={descricao} icone={icone}
      acoes={gestor && podeNovo ? <Button onClick={() => abrir(null)}><Plus className="mr-1 h-4 w-4" />{rotuloNovo}</Button> : undefined}>
      {!gestor && <p className="text-sm text-muted-foreground">Somente admin e gerente geral alteram este cadastro; você pode consultar.</p>}
      {aviso}
      <Card className="overflow-x-auto">
        {q.isLoading ? <Carregando /> : q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? <EstadoVazio texto="Nenhum registro cadastrado." /> : (
          <Table>
            <TableHeader><TableRow>{colunas.map((c) => <TableHead key={c.titulo} className={c.className}>{c.titulo}</TableHead>)}{gestor && <TableHead className="w-24 text-right">Ações</TableHead>}</TableRow></TableHeader>
            <TableBody>{pag.itens.map((l) => (
              <TableRow key={l.id}>
                {colunas.map((c) => <TableCell key={c.titulo} className={c.className}>{c.celula(l)}</TableCell>)}
                {gestor && <TableCell className="text-right whitespace-nowrap">
                  <Button size="icon" variant="ghost" aria-label={rotuloEditar} title={rotuloEditar} onClick={() => abrir(l)}><Pencil className="h-4 w-4" /></Button>
                  {excluir && <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remover(l)}><Trash2 className="h-4 w-4" /></Button>}
                </TableCell>}
              </TableRow>))}</TableBody>
          </Table>)}
      </Card>
      <Paginacao {...pag} />
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{editando ? rotuloEditar : rotuloNovo}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {campos.map((c) => {
              const id = `rp-${c.nome}`, val = v[c.nome], travado = !!editando && c.travadoAoEditar;
              const set = (x: string | boolean) => setV((s) => ({ ...s, [c.nome]: x }));
              return (
                <div key={c.nome} className={c.tipo === "area" || c.tipo === "select" ? "space-y-1 sm:col-span-2" : "space-y-1"}>
                  <Label htmlFor={id}>{c.rotulo}{c.obrigatorio && " *"}</Label>
                  {c.tipo === "bool" ? <div><Switch id={id} checked={val === true} onCheckedChange={set} /></div>
                    : c.tipo === "select" ? <NativeSelect id={id} className="w-full" disabled={travado} value={String(val ?? "")} onChange={(e) => set(e.target.value)}>
                      <option value="">Selecione…</option>{c.opcoes?.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}</NativeSelect>
                    : <Input id={id} disabled={travado} type={c.tipo === "numero" ? "number" : c.tipo === "data" ? "date" : "text"} step={c.passo} inputMode={c.tipo === "numero" ? "decimal" : undefined}
                        value={String(val ?? "")} onChange={(e) => set(e.target.value)} />}
                  {c.ajuda && <p className="text-xs text-muted-foreground">{c.ajuda}</p>}
                </div>);
            })}
          </div>
          {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
          <DialogFooter><Button variant="outline" onClick={() => setAberto(false)}>Cancelar</Button><Button onClick={enviar} disabled={busy}>{busy ? "Salvando…" : "Salvar"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </PaginaInterna>
  );
}

export const num = (v: string | boolean | undefined) => (v === "" || v == null ? null : Number(v));
export const txt = (v: string | boolean | undefined) => (typeof v === "string" ? v : "");
