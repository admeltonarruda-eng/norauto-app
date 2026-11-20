import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { NoraLayout, useNovaConversa } from "@/components/nora/NoraLayout";
import { NoraAvatar } from "@/components/nora/NoraAvatar";

export const Route = createFileRoute("/_app/assistente")({
  head: () => ({ meta: [{ title: "Nora · Atendimento de manutenção" }, { name: "description", content: "Converse com a Nora para consultar a operação, agendar preventivas, abrir corretivas e registrar lançamentos." }] }),
  component: NoraInicio,
});

function NoraInicio() {
  const nova = useNovaConversa();
  return (
    <NoraLayout>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <NoraAvatar className="h-14 w-14" />
        <p className="max-w-sm text-sm text-muted-foreground">Escolha uma conversa ao lado ou comece uma nova.</p>
        <Button onClick={() => nova.mutate()} disabled={nova.isPending}>Começar conversa com a Nora</Button>
      </div>
    </NoraLayout>
  );
}
