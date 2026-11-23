import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Paperclip } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { linkAtestado } from "@/lib/rh-ponto/justificativa.functions";

/** Abre o atestado por link temporário; o acesso é conferido no servidor e fica registrado no histórico. */
export function VerAtestado({ id }: { id: string }) {
  const abrir = useServerFn(linkAtestado), [busy, setBusy] = useState(false);
  return <Button size="sm" variant="outline" disabled={busy} onClick={async () => {
    const w = window.open("", "_blank"); setBusy(true);
    try { const { url } = await abrir({ data: { id } }); if (w) w.location.href = url; else window.location.href = url; }
    catch (e) { w?.close(); toast.error(e instanceof Error ? e.message : "Falha ao abrir."); }
    setBusy(false);
  }}><Paperclip className="h-4 w-4" />Ver atestado</Button>;
}
