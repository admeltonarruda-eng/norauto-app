import type { LucideIcon } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";

/** Tela reservada do módulo Revisão de Preço por Litro: só estrutura, sem dados nem regras. */
export function EmConstrucao({ titulo, descricao, icone }: { titulo: string; descricao: string; icone: LucideIcon }) {
  return (
    <PaginaInterna titulo={titulo} descricao={descricao} icone={icone}>
      <Card className="p-6 text-sm text-muted-foreground">Tela reservada. O conteúdo será construído na próxima etapa.</Card>
    </PaginaInterna>
  );
}
