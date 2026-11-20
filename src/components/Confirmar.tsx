import { useEffect, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";

type Pedido = { mensagem: string; resolver: (ok: boolean) => void };
let ouvinte: ((p: Pedido) => void) | null = null;

/** Substitui window.confirm: mesma mensagem, devolve true (Confirmar) ou false (Cancelar/fechar). */
export function confirmar(mensagem: string): Promise<boolean> {
  if (!ouvinte) return Promise.resolve(typeof window !== "undefined" ? window.confirm(mensagem) : false);
  return new Promise((resolver) => ouvinte!({ mensagem, resolver }));
}

const DESTRUTIVO = /^(excluir|apagar|remover|retirar|cancelar)/i;

/** Montado uma vez em __root. */
export function ConfirmarHost() {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  useEffect(() => { ouvinte = setPedido; return () => { ouvinte = null; }; }, []);
  const fechar = (ok: boolean) => { pedido?.resolver(ok); setPedido(null); };
  const [titulo, ...resto] = (pedido?.mensagem ?? "").split("\n\n");
  const destrutivo = DESTRUTIVO.test(pedido?.mensagem.trim() ?? "");
  return (
    <AlertDialog open={!!pedido} onOpenChange={(o) => { if (!o) fechar(false); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-base">{titulo}</AlertDialogTitle>
          {resto.length > 0 && <AlertDialogDescription className="whitespace-pre-line">{resto.join("\n\n")}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => fechar(false)}>Cancelar</AlertDialogCancel>
          <AlertDialogAction className={destrutivo ? buttonVariants({ variant: "destructive" }) : undefined} onClick={() => fechar(true)}>Confirmar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
