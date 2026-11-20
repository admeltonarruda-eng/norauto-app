import { createFileRoute } from "@tanstack/react-router";
import { confirmar } from "@/components/Confirmar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Building2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useFiliais, type Filial } from "@/hooks/use-filial";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { LoginsFiliais } from "@/components/filiais/LoginsFiliais";

export const Route = createFileRoute("/_app/filiais")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Matriz e filiais | Norauto" },
      { name: "description", content: "CNPJs da matriz e filiais, quem acessa cada uma e a filial de cada contrato." },
      { property: "og:title", content: "Matriz e filiais | Norauto" },
      { property: "og:description", content: "Gestão dos CNPJs Norauto e dos acessos individuais por filial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const fmtCnpj = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 14);
  if (d.length !== 14) return v.trim();
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
};

function Page() {
  const { hasRole } = useAuth();
  if (!hasRole("admin")) return <Card className="m-6 p-6 text-sm text-muted-foreground">Somente o administrador da matriz gerencia filiais e acessos.</Card>;
  return (
    <div className="space-y-4 p-4 sm:p-6 lg:p-8">
      <header>
        <h1 className="flex items-center gap-2 font-display text-2xl font-semibold"><Building2 className="h-6 w-6 text-primary" />Matriz e filiais</h1>
        <p className="text-sm text-muted-foreground">Quem tem acesso à matriz vê e gerencia todos os CNPJs. Quem tem acesso a uma filial vê só os contratos, medições, faturamento e SGG dela.</p>
      </header>
      <Tabs defaultValue="filiais">
        <TabsList>
          <TabsTrigger value="filiais">CNPJs</TabsTrigger>
          <TabsTrigger value="logins">Logins das filiais</TabsTrigger>
          <TabsTrigger value="acessos">Acessos dos usuários</TabsTrigger>
          <TabsTrigger value="contratos">Contratos por filial</TabsTrigger>
        </TabsList>
        <TabsContent value="filiais"><AbaFiliais /></TabsContent>
        <TabsContent value="logins"><LoginsFiliais /></TabsContent>
        <TabsContent value="acessos"><AbaAcessos /></TabsContent>
        <TabsContent value="contratos"><AbaContratos /></TabsContent>
      </Tabs>
    </div>
  );
}

function AbaFiliais() {
  const filiais = useFiliais();
  const [editar, setEditar] = useState<Filial | "nova" | null>(null);
  const contagem = useQuery({
    queryKey: ["filiais-contagem"],
    queryFn: async () => {
      const [c, a, s] = await Promise.all([
        supabase.from("contracts").select("filial_id"),
        supabase.from("filial_acessos").select("filial_id"),
        supabase.from("sgg_colaboradores").select("filial_id").eq("ativo", true),
      ]);
      const conta = (rows: { filial_id: string | null }[] | null) => (rows ?? []).reduce<Record<string, number>>((m, r) => { if (r.filial_id) m[r.filial_id] = (m[r.filial_id] ?? 0) + 1; return m; }, {});
      return { contratos: conta(c.data), acessos: conta(a.data), colab: conta(s.data) };
    },
  });
  const qc = useQueryClient();
  async function excluir(f: Filial) {
    if (f.is_matriz) { toast.error("A matriz não pode ser excluída. Marque outra filial como matriz antes."); return; }
    const uso = (contagem.data?.contratos[f.id] ?? 0) + (contagem.data?.acessos[f.id] ?? 0) + (contagem.data?.colab[f.id] ?? 0);
    if (uso > 0) { toast.error("Esta filial tem contratos, usuários ou colaboradores ligados. Edite e desmarque \"Ativa\" para desativá-la."); return; }
    if (!(await confirmar(`Excluir a filial "${f.nome}"? Esta ação não pode ser desfeita.`))) return;
    const { error } = await supabase.from("filiais").delete().eq("id", f.id);
    if (error) { toast.error(error.code === "23503" ? "Esta filial tem registros ligados (frota, pneus, documentos…). Desative-a em vez de excluir." : error.message); return; }
    toast.success("Filial excluída.");
    qc.invalidateQueries({ queryKey: ["filiais"] });
    qc.invalidateQueries({ queryKey: ["filiais-contagem"] });
    qc.invalidateQueries({ queryKey: ["minha-visao-filial"] });
  }
  if (filiais.error) return <QueryErrorCard error={filiais.error} onRetry={() => filiais.refetch()} />;
  return (
    <Card className="p-4">
      <div className="mb-3 flex justify-end"><Button onClick={() => setEditar("nova")}><Plus className="mr-1 h-4 w-4" />Nova filial</Button></div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Filial</TableHead><TableHead>Razão social</TableHead><TableHead>CNPJ</TableHead><TableHead>Cidade/UF</TableHead><TableHead>Contratos</TableHead><TableHead>Usuários</TableHead><TableHead>Colaboradores</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {(filiais.data ?? []).map((f) => (
              <TableRow key={f.id}>
                <TableCell className="font-medium">{f.nome}{f.is_matriz && <Badge className="ml-2">Matriz</Badge>}{!f.ativo && <Badge variant="outline" className="ml-2">Inativa</Badge>}</TableCell>
                <TableCell className="text-sm">{f.razao_social ?? "—"}</TableCell>
                <TableCell className="font-mono text-sm">{f.cnpj ?? <span className="font-sans text-destructive">Preencher</span>}</TableCell>
                <TableCell className="text-sm">{[f.cidade, f.uf].filter(Boolean).join("/") || "—"}</TableCell>
                <TableCell>{contagem.data?.contratos[f.id] ?? 0}</TableCell>
                <TableCell>{contagem.data?.acessos[f.id] ?? 0}</TableCell>
                <TableCell>{contagem.data?.colab[f.id] ?? 0}</TableCell>
                <TableCell><Button size="icon" variant="ghost" aria-label="Editar filial" onClick={() => setEditar(f)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label="Excluir filial" onClick={() => excluir(f)}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {editar && <FilialDialog filial={editar === "nova" ? null : editar} onClose={() => setEditar(null)} />}
    </Card>
  );
}

function FilialDialog({ filial, onClose }: { filial: Filial | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    nome: filial?.nome ?? "", razao_social: filial?.razao_social ?? "", cnpj: filial?.cnpj ?? "", uf: filial?.uf ?? "",
    cidade: filial?.cidade ?? "", codigo: filial?.codigo ?? "", is_matriz: filial?.is_matriz ?? false, ativo: filial?.ativo ?? true,
  });
  const set = (k: keyof typeof f, v: string | boolean) => setF((o) => ({ ...o, [k]: v }));
  async function salvar() {
    if (!f.nome.trim()) { toast.error("Informe o nome da filial."); return; }
    const cnpj = f.cnpj.trim() ? fmtCnpj(f.cnpj) : "";
    if (cnpj && cnpj.replace(/\D/g, "").length !== 14) { toast.error("CNPJ deve ter 14 dígitos."); return; }
    if (filial?.is_matriz && !f.is_matriz) { toast.error("Marque outra filial como matriz em vez de desmarcar esta."); return; }
    if (f.is_matriz && !filial?.is_matriz) {
      const { error } = await supabase.from("filiais").update({ is_matriz: false }).eq("is_matriz", true);
      if (error) { toast.error(error.message); return; }
    }
    const row = { nome: f.nome.trim(), razao_social: f.razao_social || null, cnpj: cnpj || null, uf: f.uf.toUpperCase() || null, cidade: f.cidade || null, codigo: f.codigo || null, is_matriz: f.is_matriz, ativo: f.ativo };
    const { error } = filial ? await supabase.from("filiais").update(row).eq("id", filial.id) : await supabase.from("filiais").insert(row);
    if (error) { toast.error(error.code === "23505" ? "CNPJ já cadastrado em outra filial." : error.message); return; }
    toast.success("Filial salva.");
    qc.invalidateQueries({ queryKey: ["filiais"] });
    qc.invalidateQueries({ queryKey: ["minha-visao-filial"] });
    onClose();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{filial ? "Editar filial" : "Nova filial"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 grid gap-1.5"><Label>Nome de exibição</Label><Input value={f.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Rent a Car — Manaus" /></div>
          <div className="col-span-2 grid gap-1.5"><Label>Razão social</Label><Input value={f.razao_social} onChange={(e) => set("razao_social", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>CNPJ</Label><Input value={f.cnpj} onChange={(e) => set("cnpj", e.target.value)} onBlur={(e) => set("cnpj", e.target.value ? fmtCnpj(e.target.value) : "")} placeholder="00.000.000/0000-00" /></div>
          <div className="grid gap-1.5"><Label>Código</Label><Input value={f.codigo} onChange={(e) => set("codigo", e.target.value)} placeholder="NRT" /></div>
          <div className="grid gap-1.5"><Label>Cidade</Label><Input value={f.cidade} onChange={(e) => set("cidade", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>UF</Label><Input value={f.uf} maxLength={2} onChange={(e) => set("uf", e.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.is_matriz} onCheckedChange={(v) => set("is_matriz", v)} />Matriz</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.ativo} onCheckedChange={(v) => set("ativo", v)} />Ativa</label>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AbaAcessos() {
  const qc = useQueryClient();
  const filiais = useFiliais();
  const [busca, setBusca] = useState("");
  const dados = useQuery({
    queryKey: ["filial-acessos-admin"],
    queryFn: async () => {
      const [p, r, a] = await Promise.all([
        supabase.from("profiles").select("id,full_name,email").order("full_name"),
        supabase.from("user_roles").select("user_id,role"),
        supabase.from("filial_acessos").select("user_id,filial_id"),
      ]);
      for (const x of [p, r, a]) if (x.error) throw x.error;
      return { users: p.data ?? [], roles: r.data ?? [], acessos: a.data ?? [] };
    },
  });
  async function alternar(user_id: string, filial_id: string, marcar: boolean) {
    const { error } = marcar
      ? await supabase.from("filial_acessos").insert({ user_id, filial_id })
      : await supabase.from("filial_acessos").delete().eq("user_id", user_id).eq("filial_id", filial_id);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["filial-acessos-admin"] });
    qc.invalidateQueries({ queryKey: ["filiais-contagem"] });
  }
  if (dados.error) return <QueryErrorCard error={dados.error} onRetry={() => dados.refetch()} />;
  const ativas = (filiais.data ?? []).filter((f) => f.ativo);
  const q = busca.toLowerCase();
  const users = (dados.data?.users ?? []).filter((u) => !q || `${u.full_name} ${u.email}`.toLowerCase().includes(q));
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar usuário" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <p className="text-xs text-muted-foreground">Marcar a matriz libera todos os CNPJs. Administradores já veem tudo. O perfil (gestor, fiscal…) continua definido em Usuários.</p>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Usuário</TableHead><TableHead>Perfil</TableHead>{ativas.map((f) => <TableHead key={f.id} className="text-center text-xs">{f.nome}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {users.map((u) => {
              const roles = (dados.data?.roles ?? []).filter((r) => r.user_id === u.id).map((r) => r.role);
              const admin = roles.includes("admin");
              return (
                <TableRow key={u.id}>
                  <TableCell><div className="font-medium">{u.full_name}</div><div className="text-xs text-muted-foreground">{u.email}</div></TableCell>
                  <TableCell className="text-xs">{roles.join(", ") || "—"}</TableCell>
                  {ativas.map((f) => {
                    const tem = (dados.data?.acessos ?? []).some((a) => a.user_id === u.id && a.filial_id === f.id);
                    return (
                      <TableCell key={f.id} className="text-center">
                        {admin ? <span className="text-xs text-muted-foreground">todas</span> : (
                          <Checkbox checked={tem} aria-label={`${u.full_name} — ${f.nome}`} onCheckedChange={(v) => alternar(u.id, f.id, v === true)} />
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

function AbaContratos() {
  const qc = useQueryClient();
  const filiais = useFiliais();
  const [busca, setBusca] = useState("");
  const dados = useQuery({
    queryKey: ["contratos-filiais-admin"],
    queryFn: async () => {
      const [c, x] = await Promise.all([
        supabase.from("contracts").select("id,numero_contrato,contratada,uf,empresa_norauto,filial_id").order("contratada"),
        supabase.from("contract_filiais").select("contract_id,filial_id"),
      ]);
      if (c.error) throw c.error;
      if (x.error) throw x.error;
      return { contratos: c.data ?? [], extras: x.data ?? [] };
    },
  });
  const invalidar = () => { qc.invalidateQueries({ queryKey: ["contratos-filiais-admin"] }); qc.invalidateQueries({ queryKey: ["filiais-contagem"] }); };
  async function principal(id: string, filial_id: string) {
    const { error } = await supabase.from("contracts").update({ filial_id }).eq("id", id);
    if (error) toast.error(error.message); else { await supabase.from("contract_filiais").delete().eq("contract_id", id).eq("filial_id", filial_id); invalidar(); }
  }
  async function extra(contract_id: string, filial_id: string, marcar: boolean) {
    const { error } = marcar
      ? await supabase.from("contract_filiais").insert({ contract_id, filial_id })
      : await supabase.from("contract_filiais").delete().eq("contract_id", contract_id).eq("filial_id", filial_id);
    if (error) toast.error(error.message); else invalidar();
  }
  const ativas = (filiais.data ?? []).filter((f) => f.ativo);
  const q = busca.toLowerCase();
  const lista = useMemo(() => (dados.data?.contratos ?? []).filter((c) => !q || `${c.contratada} ${c.numero_contrato}`.toLowerCase().includes(q)), [dados.data, q]);
  if (dados.error) return <QueryErrorCard error={dados.error} onRetry={() => dados.refetch()} />;
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar contrato ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <p className="text-xs text-muted-foreground">Filial principal = CNPJ que assina. Marque outras filiais quando o contrato for conjunto.</p>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Contrato</TableHead><TableHead>Empresa / UF</TableHead><TableHead className="w-60">Filial principal</TableHead><TableHead>Também visível para</TableHead></TableRow></TableHeader>
          <TableBody>
            {lista.map((c) => (
              <TableRow key={c.id}>
                <TableCell><div className="font-medium">{c.contratada}</div><div className="text-xs text-muted-foreground">{c.numero_contrato}</div></TableCell>
                <TableCell className="text-xs">{c.empresa_norauto ?? "—"} · {c.uf ?? "—"}</TableCell>
                <TableCell>
                  <Select value={c.filial_id ?? ""} onValueChange={(v) => principal(c.id, v)}>
                    <SelectTrigger className="h-8"><SelectValue placeholder="Escolha…" /></SelectTrigger>
                    <SelectContent>{ativas.map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}</SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-3">
                    {ativas.filter((f) => f.id !== c.filial_id).map((f) => (
                      <label key={f.id} className="flex items-center gap-1.5 text-xs">
                        <Checkbox checked={(dados.data?.extras ?? []).some((x) => x.contract_id === c.id && x.filial_id === f.id)} onCheckedChange={(v) => extra(c.id, f.id, v === true)} />
                        {f.nome}
                      </label>
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
