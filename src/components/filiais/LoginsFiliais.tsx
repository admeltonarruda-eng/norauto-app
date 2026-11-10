import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MailPlus, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useFiliais } from "@/hooks/use-filial";
import { convidarUsuarioFilial, situacaoLogins, PERFIS_CONVITE } from "@/lib/filial-usuarios.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";

const NOME_PERFIL: Record<string, string> = { gestor: "Gestor", fiscal: "Fiscal", analista: "Analista", motorista: "Motorista (lança abastecimento e pede manutenção pelo QR code)" };
type Perfil = (typeof PERFIS_CONVITE)[number];

export function LoginsFiliais() {
  const qc = useQueryClient();
  const filiais = useFiliais();
  const convidar = useServerFn(convidarUsuarioFilial);
  const situacao = useServerFn(situacaoLogins);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [perfil, setPerfil] = useState<Perfil>("gestor");
  const [sel, setSel] = useState<string[]>([]);
  const [enviando, setEnviando] = useState<string | null>(null);

  const dados = useQuery({
    queryKey: ["logins-filiais"],
    queryFn: async () => {
      const [p, r, a, s] = await Promise.all([
        supabase.from("profiles").select("id,full_name,email"),
        supabase.from("user_roles").select("user_id,role"),
        supabase.from("filial_acessos").select("user_id,filial_id"),
        situacao(),
      ]);
      for (const x of [p, r, a]) if (x.error) throw x.error;
      const st = new Map(s.map((x) => [x.id, x]));
      const ids = new Set((a.data ?? []).map((x) => x.user_id));
      return (p.data ?? [])
        .filter((u) => ids.has(u.id))
        .map((u) => ({
          ...u,
          roles: (r.data ?? []).filter((x) => x.user_id === u.id).map((x) => x.role as string),
          filiais: (a.data ?? []).filter((x) => x.user_id === u.id).map((x) => x.filial_id),
          ultimoAcesso: st.get(u.id)?.ultimoAcesso ?? null,
          convidadoEm: st.get(u.id)?.convidadoEm ?? null,
        }))
        .sort((x, y) => (x.full_name ?? "").localeCompare(y.full_name ?? ""));
    },
  });

  const ativas = (filiais.data ?? []).filter((f) => f.ativo);
  const nomeFilial = (id: string) => ativas.find((f) => f.id === id)?.nome ?? "—";

  async function enviar(payload: { nome: string; email: string; perfil: Perfil; filialIds: string[] }) {
    setEnviando(payload.email);
    try {
      const r = await convidar({ data: { ...payload, origem: window.location.origin } });
      toast.success(
        r.acao === "convidado" ? `Convite enviado para ${payload.email}.`
          : r.acao === "reenviado" ? `Link de acesso reenviado para ${payload.email}.`
          : `Perfil e filiais de ${payload.email} atualizados.`,
      );
      qc.invalidateQueries({ queryKey: ["logins-filiais"] });
      qc.invalidateQueries({ queryKey: ["filial-acessos-admin"] });
      qc.invalidateQueries({ queryKey: ["filiais-contagem"] });
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível criar o login.");
      return false;
    } finally { setEnviando(null); }
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (!sel.length) { toast.error("Escolha ao menos uma filial."); return; }
    if (await enviar({ nome, email, perfil, filialIds: sel })) { setNome(""); setEmail(""); setSel([]); }
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><MailPlus className="h-5 w-5 text-primary" />Novo login de filial</h2>
        <p className="mb-4 text-xs text-muted-foreground">A pessoa recebe um e-mail para criar a própria senha e passa a ver só os contratos, medições, faturamento e SGG das filiais marcadas.</p>
        <form onSubmit={criar} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div><Label htmlFor="lf-nome">Nome</Label><Input id="lf-nome" required minLength={2} value={nome} onChange={(e) => setNome(e.target.value)} /></div>
            <div><Label htmlFor="lf-email">E-mail</Label><Input id="lf-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div>
              <Label>Perfil</Label>
              <Select value={perfil} onValueChange={(v) => setPerfil(v as Perfil)}>
                <SelectTrigger aria-label="Perfil"><SelectValue /></SelectTrigger>
                <SelectContent>{PERFIS_CONVITE.map((p) => <SelectItem key={p} value={p}>{NOME_PERFIL[p]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Filiais que pode ver</Label>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ativas.map((f) => (
                <label key={f.id} className="flex items-center gap-2 rounded-md border p-2 text-sm">
                  <Checkbox checked={sel.includes(f.id)} onCheckedChange={(v) => setSel((s) => (v === true ? [...s, f.id] : s.filter((x) => x !== f.id)))} />
                  <span>{f.nome}{f.is_matriz && <span className="ml-1 text-xs text-muted-foreground">(vê todas)</span>}</span>
                </label>
              ))}
            </div>
          </div>
          <Button type="submit" disabled={!!enviando}><Send className="mr-2 h-4 w-4" />{enviando ? "Enviando…" : "Enviar convite"}</Button>
        </form>
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 font-display text-lg font-semibold">Logins das filiais</h2>
        {dados.error ? <QueryErrorCard error={dados.error} onRetry={() => dados.refetch()} /> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Usuário</TableHead><TableHead>Perfil</TableHead><TableHead>Filiais</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {(dados.data ?? []).map((u) => {
                  const p = u.roles.find((r) => (PERFIS_CONVITE as readonly string[]).includes(r)) as Perfil | undefined;
                  return (
                    <TableRow key={u.id}>
                      <TableCell><div className="font-medium">{u.full_name}</div><div className="text-xs text-muted-foreground">{u.email}</div></TableCell>
                      <TableCell className="text-xs">{u.roles.map((r) => NOME_PERFIL[r] ?? r).join(", ")}</TableCell>
                      <TableCell className="text-xs">{u.filiais.map(nomeFilial).join(", ")}</TableCell>
                      <TableCell>
                        {u.ultimoAcesso
                          ? <Badge variant="secondary">Ativo · {new Date(u.ultimoAcesso).toLocaleDateString("pt-BR")}</Badge>
                          : <Badge variant="outline">Convite pendente</Badge>}
                      </TableCell>
                      <TableCell className="text-right">
                        {!u.ultimoAcesso && p && u.email && (
                          <Button size="sm" variant="outline" disabled={enviando === u.email}
                            onClick={() => enviar({ nome: u.full_name ?? u.email!, email: u.email!, perfil: p, filialIds: u.filiais })}>
                            Reenviar
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!dados.isLoading && !(dados.data ?? []).length && (
                  <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground">Nenhum login de filial criado ainda.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}
