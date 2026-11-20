import { createFileRoute } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { useState } from "react";
import { toast } from "sonner";
import { FileDown, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { ClientLogo } from "@/components/ClientLogo";
import { custoPorTomador, nomeDocumento, funcsDoComprovante } from "@/lib/folha-tomador";
import { fmtBRL, fmtMes, type Tomador } from "@/components/folha/dados";
import { useFolhaMes } from "@/components/folha/shared";

export const Route = createFileRoute("/_app/folha/extratos")({
  component: Extratos,
  head: () => ({ meta: [
    { title: "Extratos da folha por tomador | Norauto" },
    { name: "description", content: "Extrato analítico ou sintético da folha de cada tomador, com os comprovantes de pagamento anexados." },
    { property: "og:title", content: "Extratos da folha por tomador | Norauto" },
    { property: "og:description", content: "PDF da folha por cliente com comprovantes." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

function Extratos() {
  const f = useFolhaMes();
  const [gerando, setGerando] = useState<string | null>(null);
  const d = f.dados.data;
  if (f.erro) return <QueryErrorCard error={f.erro} onRetry={() => f.comp.refetch()} />;
  if (f.carregando) return <Carregando cartao />;
  if (!d || !f.atuais.length) return <Card className="p-6 text-sm">Nenhuma folha de {fmtMes(f.mes)} importada.</Card>;
  const custo = custoPorTomador({ funcionarios: d.funcionarios, lancamentos: d.lancamentos, classes: f.classes, rateios: d.rateios });
  async function gerar(t: Tomador, tipo: "analitico" | "sintetico") {
    setGerando(`${t.id}${tipo}`);
    try {
      const { gerarExtratoTomador } = await import("@/components/folha/extrato-pdf");
      const comp = f.atuais.find((c) => c.empresa === t.empresa);
      const ids = new Set(d!.funcionarios.filter((x) => x.competencia_id === comp?.id).map((x) => x.id));
      const bytes = await gerarExtratoTomador({ empresa: t.empresa, mes: f.mes, tomador: t, funcionarios: d!.funcionarios.filter((x) => ids.has(x.id)), lancamentos: d!.lancamentos.filter((l) => ids.has(l.funcionario_id)),
        comprovantes: d!.comprovantes.filter((c) => funcsDoComprovante(c).some((x) => ids.has(x))), rateios: d!.rateios.filter((r) => ids.has(r.funcionario_id)), classes: f.classes, tipo, comComprovantes: true });
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" })); a.download = nomeDocumento(t.nome, f.mes, tipo === "analitico" ? "extrato analitico" : "extrato sintetico"); a.click();
    } catch (e) { toast.error((e as Error).message); } finally { setGerando(null); }
  }
  return (
    <Card className="p-0">
      <div className="border-b px-4 py-2"><p className="text-sm font-semibold">Extratos de {fmtMes(f.mes)}</p><p className="text-xs text-muted-foreground">PDF com logos, resumo de custo, colaboradores e os comprovantes de pagamento anexados.</p></div>
      <Table>
        <TableHeader><TableRow><TableHead>Tomador</TableHead><TableHead>Empresa</TableHead><TableHead className="text-right">Pessoas</TableHead><TableHead className="text-right">Custo</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>{custo.filter((x) => x.tomador_id !== "sem").map((x) => {
          const t = f.tomPor.get(x.tomador_id); if (!t) return null;
          return (
            <TableRow key={x.tomador_id}>
              <TableCell><div className="flex items-center gap-2"><ClientLogo cnpj={t.cnpj} nome={t.nome} className="h-6 w-6" />{t.nome}</div></TableCell>
              <TableCell>{t.empresa}</TableCell><TableCell className="text-right">{String(x.headcount).replace(".", ",")}</TableCell><TableCell className="text-right">{fmtBRL(x.custo)}</TableCell>
              <TableCell className="space-x-1 text-right">{(["analitico", "sintetico"] as const).map((tp) => (
                <Button key={tp} size="sm" variant="outline" disabled={!!gerando} onClick={() => gerar(t, tp)}>{gerando === `${t.id}${tp}` ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}{tp === "analitico" ? "Analítico" : "Sintético"}</Button>
              ))}</TableCell>
            </TableRow>
          );
        })}</TableBody>
      </Table>
    </Card>
  );
}
