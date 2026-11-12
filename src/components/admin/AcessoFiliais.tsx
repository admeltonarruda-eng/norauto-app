import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Filial } from "@/hooks/use-filial";

/** Perfis que sempre veem todas as filiais (não precisam de acesso por filial). */
export const PERFIS_VE_TUDO = ["admin", "gerente_geral"];

/** Resumo do acesso por filial de um usuário, como aparece na lista de Usuários. */
export function resumoAcesso(roles: string[], ids: string[], filiais: Filial[]) {
  if (roles.some((r) => PERFIS_VE_TUDO.includes(r))) return { texto: "Todas as filiais (perfil)", tipo: "todas" as const };
  const lista = filiais.filter((f) => f.ativo && ids.includes(f.id));
  if (lista.some((f) => f.is_matriz)) return { texto: "Matriz — todas as filiais", tipo: "todas" as const };
  if (lista.length === 0) return { texto: "Sem filial liberada", tipo: "nenhuma" as const };
  if (lista.length === 1) return { texto: `Só ${lista[0].nome}`, tipo: "uma" as const };
  return { texto: `${lista.length} filiais`, tipo: "varias" as const };
}

export function EditarAcessoFiliais({ usuario, filiais, atuais, onClose }: {
  usuario: { id: string; nome: string };
  filiais: Filial[];
  atuais: string[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const ativas = filiais.filter((f) => f.ativo);
  const matriz = ativas.find((f) => f.is_matriz);
  const [sel, setSel] = useState<string[]>(atuais);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => setSel(atuais), [atuais]);
  const temMatriz = !!matriz && sel.includes(matriz.id);

  function alternar(id: string, marcar: boolean) {
    setSel((s) => (marcar ? [...new Set([...s, id])] : s.filter((x) => x !== id)));
  }

  async function salvar() {
    setSalvando(true);
    // Com a matriz marcada o usuário já vê tudo: grava só a matriz.
    const final = temMatriz ? [matriz!.id] : sel;
    const remover = atuais.filter((id) => !final.includes(id));
    const incluir = final.filter((id) => !atuais.includes(id));
    if (remover.length) {
      const { error } = await supabase.from("filial_acessos").delete().eq("user_id", usuario.id).in("filial_id", remover);
      if (error) { setSalvando(false); toast.error(error.message); return; }
    }
    if (incluir.length) {
      const { error } = await supabase.from("filial_acessos").insert(incluir.map((filial_id) => ({ user_id: usuario.id, filial_id })));
      if (error) { setSalvando(false); toast.error(error.message); return; }
    }
    setSalvando(false);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["users"] }),
      qc.invalidateQueries({ queryKey: ["filial-acessos-admin"] }),
      qc.invalidateQueries({ queryKey: ["filiais-contagem"] }),
    ]);
    toast.success(final.length === 0 ? "Usuário ficou sem filial liberada" : temMatriz ? "Acesso à matriz: vê todas as filiais" : "Acesso às filiais atualizado");
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Acesso às filiais</DialogTitle>
          <DialogDescription>{usuario.nome} — quem tem a matriz vê todas as filiais; quem tem uma filial vê só a sua.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[50vh] space-y-1 overflow-y-auto">
          {matriz && (
            <label className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 p-2 text-sm">
              <Checkbox checked={temMatriz} onCheckedChange={(v) => alternar(matriz.id, v === true)} />
              <Building2 className="h-4 w-4 text-primary" />
              <span className="font-medium">{matriz.nome}</span>
              <span className="ml-auto text-xs text-muted-foreground">vê todas</span>
            </label>
          )}
          {ativas.filter((f) => !f.is_matriz).map((f) => (
            <label key={f.id} className={`flex items-center gap-2 rounded-md p-2 text-sm ${temMatriz ? "opacity-50" : "hover:bg-muted"}`}>
              <Checkbox disabled={temMatriz} checked={temMatriz || sel.includes(f.id)} onCheckedChange={(v) => alternar(f.id, v === true)} />
              <span>{f.nome}</span>
              {f.cidade && <span className="ml-auto text-xs text-muted-foreground">{f.cidade}{f.uf ? `/${f.uf}` : ""}</span>}
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
