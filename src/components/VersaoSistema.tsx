import { Link } from "@tanstack/react-router";
import identificacao from "@/generated/system-version.json";
import { validarVersao } from "@/lib/system-version";
/** Selo de identificação, não afirma sincronização sem comparar as duas evidências. */
export function VersaoSistema() {
  let rotulo = "Versão não identificada";
  try { const v = validarVersao(identificacao); rotulo = `v${v.releaseVersion} · ${v.sourceHash.slice(0, 8)}`; } catch { /* estado explícito */ }
  return <Link to="/versoes" title="Conferir versões local e publicada" className="inline-flex min-h-9 items-center rounded-md border border-border px-2 text-xs text-muted-foreground hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">{rotulo}</Link>;
}
