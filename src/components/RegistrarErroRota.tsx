import { useEffect } from "react";
import { registrarErro } from "@/lib/registro-erro";

/** Registra no log técnico o erro que a tela mostrou no aviso padrão. */
export function RegistrarErroRota({ error }: { error: unknown }) {
  useEffect(() => { registrarErro("tela", error); }, [error]);
  return null;
}

/** Erros soltos (fora de qualquer tela) também vão para o log técnico. */
export function RegistrarErrosGlobais() {
  useEffect(() => {
    const aoErro = (e: ErrorEvent) => registrarErro("global", e.error ?? e.message);
    const aoRejeitar = (e: PromiseRejectionEvent) => registrarErro("promessa", e.reason);
    window.addEventListener("error", aoErro);
    window.addEventListener("unhandledrejection", aoRejeitar);
    return () => { window.removeEventListener("error", aoErro); window.removeEventListener("unhandledrejection", aoRejeitar); };
  }, []);
  return null;
}
