// Botão "Preencher com IA" dos campos de texto da O.S.: redige um rascunho com base no histórico da O.S.
// e do veículo; o texto vai para o campo e só é gravado quando o usuário salva normalmente.
import { useState } from "react";
import { Loader2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { redigirTextoOs } from "@/lib/os-ia.functions";
import type { CampoIa } from "@/lib/os-ia";

export function BotaoIaOs({ osId, campo, atual, extra, onTexto, disabled, className }: {
  osId: string; campo: CampoIa; atual: string; extra?: string; onTexto: (texto: string) => void; disabled?: boolean; className?: string;
}) {
  const redigir = useServerFn(redigirTextoOs);
  const [gerando, setGerando] = useState(false);
  if (disabled) return null;
  const gerar = async () => {
    setGerando(true);
    try {
      const r = await redigir({ data: { osId, campo, atual, extra: extra ?? "" } });
      onTexto(r.texto);
      toast.success("Texto preenchido com IA — revise antes de salvar.", r.conferir.length ? { description: `Confira: ${r.conferir.join(" · ")}`, duration: 12000 } : undefined);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar o texto.");
    } finally { setGerando(false); }
  };
  return (
    <Button type="button" size="sm" variant="ghost" className={`h-6 gap-1 px-2 text-xs text-primary print:hidden ${className ?? ""}`} disabled={gerando} onClick={gerar}
      title="Redige o texto com base no histórico da O.S. e do veículo">
      {gerando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}{gerando ? "Gerando…" : "Preencher com IA"}
    </Button>
  );
}
