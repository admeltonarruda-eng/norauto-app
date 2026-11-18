import { EMPRESA_LABEL, useEmpresa, type EmpresaSel } from "./dados";

/** NRT · LOG · Consolidado — mesma escolha (e mesma memória) em todo o grupo Financeiro. */
export function SeletorEmpresa() {
  const { empresa, setEmpresa } = useEmpresa();
  return (
    <div role="radiogroup" aria-label="Empresa" className="inline-flex rounded-lg border bg-muted/50 p-1">
      {(["NRT", "LOG", "TODAS"] as EmpresaSel[]).map((e) => (
        <button key={e} type="button" role="radio" aria-checked={empresa === e} onClick={() => setEmpresa(e)}
          className={`rounded-md px-3 py-1 text-sm font-medium ${empresa === e ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          {EMPRESA_LABEL[e]}
        </button>
      ))}
    </div>
  );
}
