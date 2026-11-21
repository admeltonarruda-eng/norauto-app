import { useEffect, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type Pedido = { mensagem: string; resolver: (ok: boolean) => void; motivo?: (texto: string | null) => void; rotulo?: string; inicial?: string };
let ouvinte: ((p: Pedido) => void) | null = null;

/** Substitui window.confirm: mesma mensagem, devolve true (Confirmar) ou false (Cancelar/fechar). */
export function confirmar(mensagem: string): Promise<boolean> {
  if (!ouvinte) return Promise.resolve(typeof window !== "undefined" ? window.confirm(mensagem) : false);
  return new Promise((resolver) => ouvinte!({ mensagem, resolver }));
}

/** Substitui window.prompt para motivos: devolve o texto informado (sem espaços nas pontas) ou null ao cancelar. */
export function pedirMotivo(mensagem: string, opcoes: { rotulo?: string; inicial?: string } = {}): Promise<string | null> {
  if (!ouvinte) return Promise.resolve(typeof window !== "undefined" ? window.prompt(mensagem, opcoes.inicial)?.trim() || null : null);
  return new Promise((r) => ouvinte!({ mensagem, resolver: () => {}, motivo: r, ...opcoes }));
}

const DESTRUTIVO = /^(excluir|apagar|remover|retirar|cancelar)/i;

/** Montado uma vez em __root. */
export function ConfirmarHost() {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [texto, setTexto] = useState("");
  useEffect(() => { ouvinte = (p) => { setTexto(p.inicial ?? ""); setPedido(p); }; return () => { ouvinte = null; }; }, []);
  const fechar = (ok: boolean) => {
    if (pedido?.motivo) pedido.motivo(ok && texto.trim() ? texto.trim() : null); else pedido?.resolver(ok);
    setPedido(null); setTexto("");
  };
  const [titulo, ...resto] = (pedido?.mensagem ?? "").split("\n\n");
  const destrutivo = DESTRUTIVO.test(pedido?.mensagem.trim() ?? "");
  return (
    <AlertDialog open={!!pedido} onOpenChange={(o) => { if (!o) fechar(false); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-base">{titulo}</AlertDialogTitle>
          {resto.length > 0 && <AlertDialogDescription className="whitespace-pre-line">{resto.join("\n\n")}</AlertDialogDescription>}
        </AlertDialogHeader>
        {pedido?.motivo && (
          <div className="space-y-1">
            <label htmlFor="confirmar-motivo" className="text-sm font-medium">{pedido.rotulo ?? "Motivo (obrigatório)"}</label>
            <Textarea id="confirmar-motivo" autoFocus rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} />
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => fechar(false)}>Cancelar</AlertDialogCancel>
          <AlertDialogAction className={destrutivo ? buttonVariants({ variant: "destructive" }) : undefined} disabled={!!pedido?.motivo && !texto.trim()} onClick={() => fechar(true)}>Confirmar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
