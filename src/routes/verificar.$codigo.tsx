import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, BadgeCheck, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { verificarAnexo } from "@/lib/frota-anexo.functions";

export const Route = createFileRoute("/verificar/$codigo")({
  ssr: false,
  component: Verificar,
  head: () => ({
    meta: [
      { title: "Verificar anexo assinado | Norauto Rent a Car" },
      { name: "description", content: "Confira a autenticidade de um anexo técnico assinado eletronicamente pela Norauto Rent a Car." },
      { property: "og:title", content: "Verificar anexo assinado | Norauto Rent a Car" },
      { property: "og:description", content: "Consulta pública de autenticidade pelo código de verificação do documento." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Verificar() {
  const { codigo } = Route.useParams();
  const fn = useServerFn(verificarAnexo);
  const q = useQuery({ queryKey: ["verificar", codigo], queryFn: () => fn({ data: { codigo } }), retry: false });
  const r = q.data;

  return (
    <div className="flex min-h-screen items-start justify-center bg-muted/40 p-4 pt-12">
      <Card className="w-full max-w-xl p-6">
        <img src={logoNorauto.url} alt="Norauto Rent a Car" className="mb-4 h-12" />
        <h1 className="text-xl font-bold">Verificação de documento</h1>
        <p className="mb-4 font-mono text-sm text-muted-foreground">Código {codigo.toUpperCase()}</p>

        {q.isLoading && <p className="text-sm text-muted-foreground">Consultando…</p>}
        {(q.isError || (r && !r.encontrado)) && (
          <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            <XCircle className="mt-0.5 h-5 w-5 text-destructive" />
            <span>Nenhum documento oficial encontrado com este código. Confira se foi digitado corretamente.</span>
          </div>
        )}
        {r?.encontrado && (
          <div className="space-y-3">
            {r.substituidoPor ? (
              <div className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning/15 p-3 text-sm">
                <AlertTriangle className="mt-0.5 h-5 w-5" />
                <span>Documento autêntico, mas <b>substituído</b> pela versão {r.substituidoPor.numero}.</span>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-md border border-success/40 bg-success/10 p-3 text-sm">
                <BadgeCheck className="mt-0.5 h-5 w-5 text-success" />
                <span><b>Documento autêntico e vigente</b>, assinado eletronicamente pela Norauto.</span>
              </div>
            )}
            <dl className="grid grid-cols-[140px_1fr] gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Documento</dt><dd className="font-mono">{r.numero}</dd>
              <dt className="text-muted-foreground">Contrato</dt><dd>{r.contrato}</dd>
              <dt className="text-muted-foreground">Contratante</dt><dd>{r.cliente}</dd>
              {r.modelo && <><dt className="text-muted-foreground">Modelo</dt><dd>{r.modelo}</dd></>}
              <dt className="text-muted-foreground">Assinado por</dt><dd>{r.signatario}{r.cargo ? ` — ${r.cargo}` : ""}</dd>
              <dt className="text-muted-foreground">Data</dt>
              <dd>{r.assinadoEm ? new Date(r.assinadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}</dd>
              <dt className="text-muted-foreground">SHA-256</dt><dd className="break-all font-mono text-xs">{r.hash}</dd>
            </dl>
            <p className="text-xs text-muted-foreground">O código SHA-256 acima deve ser igual ao impresso no quadro de assinatura do PDF.</p>
          </div>
        )}
      </Card>
    </div>
  );
}
