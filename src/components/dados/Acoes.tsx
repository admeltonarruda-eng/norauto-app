import type { LucideIcon } from "lucide-react";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { confirmar } from "@/components/Confirmar";
import { usePermissoes } from "@/hooks/use-permissoes";
import type { Acao } from "@/lib/permissoes";

/** Ação do template. A permissão vem só das regras existentes (`usePermissoes`/`podeFazer`);
 *  o banco continua sendo a barreira real — isto só reflete na tela e impede o clique. */
export type AcaoModulo = {
  id: string; rotulo: string; icone?: LucideIcon; onClick: () => void | Promise<void>;
  /** Módulo e ação exigidos (ex.: "frota", "editar"). Sem `modulo` = sem restrição extra. */
  modulo?: string; acao?: Acao; primaria?: boolean; destrutiva?: boolean;
  /** Mensagem de confirmação (destrutivas sempre confirmam). */
  confirmacao?: string;
  /** "ocultar" (padrão para editar/excluir) ou "bloquear" (padrão para aprovar: aparece com cadeado). */
  semPermissao?: "ocultar" | "bloquear";
};

const MSG = "Seu perfil não tem permissão para esta ação. Peça ao administrador para revisar o seu acesso.";

export function useAcoesPermitidas() {
  const { pode, ready } = usePermissoes();
  const permitido = (a: Pick<AcaoModulo, "modulo" | "acao">) => !a.modulo || pode(a.modulo, a.acao ?? "editar");
  const modo = (a: AcaoModulo) => a.semPermissao ?? (a.acao === "aprovar" ? "bloquear" : "ocultar");
  /** Executa só se permitido no momento do clique (perfil pode ter mudado). */
  const executar = async (a: AcaoModulo) => {
    if (!permitido(a)) { toast.error(MSG); return; }
    if (a.destrutiva || a.confirmacao) {
      const ok = await confirmar(a.confirmacao ?? `${a.rotulo}: esta ação não pode ser desfeita. Deseja continuar?`);
      if (!ok) return;
    }
    await a.onClick();
  };
  return { ready, permitido, modo, executar };
}

export function BotaoAcao({ acao, size = "sm" }: { acao: AcaoModulo; size?: "sm" | "default" | "icon" }) {
  const { ready, permitido, modo, executar } = useAcoesPermitidas();
  const ok = permitido(acao);
  if (!ok && (!ready || modo(acao) === "ocultar")) return null;
  const Icone = ok ? acao.icone : Lock;
  return (
    <Button size={size} variant={acao.destrutiva ? "destructive" : acao.primaria ? "default" : "outline"}
      aria-disabled={!ok || undefined} title={ok ? undefined : MSG}
      className={ok ? undefined : "cursor-not-allowed opacity-60"} onClick={() => void executar(acao)}>
      {Icone && <Icone className="mr-1 h-4 w-4" aria-hidden />}{acao.rotulo}
    </Button>
  );
}

/** Grupo de ações: secundárias antes, primária por último (sempre à direita). */
export function GrupoAcoes({ acoes }: { acoes: AcaoModulo[] }) {
  const ord = [...acoes.filter((a) => !a.primaria), ...acoes.filter((a) => a.primaria)];
  return <>{ord.map((a) => <BotaoAcao key={a.id} acao={a} />)}</>;
}
