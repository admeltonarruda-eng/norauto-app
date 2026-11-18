import { Check, X } from "lucide-react";
import { regrasSenha } from "@/lib/senha";

/** Lista ao vivo do que falta na senha. */
export function SenhaRegras({ senha, email, nome }: { senha: string; email?: string; nome?: string }) {
  return (
    <ul className="mt-1.5 space-y-0.5 text-xs" aria-live="polite">
      {regrasSenha(senha, { email, nome }).map((r) => (
        <li key={r.texto} className={`flex items-center gap-1.5 ${r.ok ? "text-success" : "text-muted-foreground"}`}>
          {r.ok ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0" />}{r.texto}
        </li>
      ))}
    </ul>
  );
}
