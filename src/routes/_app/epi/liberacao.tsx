import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Camera, CalendarClock, ShieldAlert, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useAlertasEpi } from "@/components/epi/alertas";
import { AVISO_CA_DIAS, type GrupoNaoLiberado } from "@/lib/epi-itens-lote";
import { fmtData } from "@/components/sgg/shared";

export const Route = createFileRoute("/_app/epi/liberacao")({
  component: Liberacao,
  head: () => ({
    meta: [
      { title: "EPIs não liberados e CA a vencer | Norauto" },
      { name: "description", content: "Acompanhe EPIs não liberados por falta de foto, CA inválido ou aprovação pendente, e CAs próximos do vencimento." },
      { property: "og:title", content: "EPIs não liberados e CA a vencer | Norauto" },
      { property: "og:description", content: "Pendências de liberação de EPI agrupadas e alertas de vencimento do CA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const GRUPOS: { k: GrupoNaoLiberado; titulo: string; dica: string; Icon: typeof Camera }[] = [
  { k: "foto", titulo: "Falta de foto", dica: "Envie a foto em Itens e prazos.", Icon: Camera },
  { k: "ca", titulo: "CA inválido", dica: "Sem nº, fora da base oficial, sem validade ou vencido.", Icon: ShieldAlert },
  { k: "aprovacao", titulo: "Aprovação pendente", dica: "Tudo certo — falta alguém liberar.", Icon: ShieldCheck },
];

function Liberacao() {
  const { itens, linhas, vencendo } = useAlertasEpi();
  if (itens.error) return <QueryErrorCard error={itens.error} onRetry={() => itens.refetch()} />;
  return (
    <div className="space-y-4">
      <Card className="p-0">
        <div className="flex items-center gap-2 border-b px-4 py-2">
          <CalendarClock className="h-4 w-4 text-warning-foreground" />
          <div>
            <p className="text-sm font-semibold">CA próximo do vencimento ({vencendo.length})</p>
            <p className="text-xs text-muted-foreground">CAs que vencem nos próximos {AVISO_CA_DIAS} dias. Os vencidos aparecem em "CA inválido".</p>
          </div>
        </div>
        {vencendo.length ? (
          <Table>
            <TableHeader><TableRow><TableHead>Item</TableHead><TableHead>CA</TableHead><TableHead>Validade</TableHead><TableHead className="text-right">Faltam</TableHead></TableRow></TableHeader>
            <TableBody>{vencendo.map(({ i, dias }) => (
              <TableRow key={i.id}><TableCell>{i.nome}</TableCell><TableCell>{i.ca_numero}</TableCell><TableCell>{fmtData(i.ca_validade)}</TableCell>
                <TableCell className="text-right"><Badge variant={dias! <= 15 ? "destructive" : "secondary"}>{dias} dia(s)</Badge></TableCell></TableRow>
            ))}</TableBody>
          </Table>
        ) : <p className="px-4 py-3 text-sm text-muted-foreground">Nenhum CA vence nos próximos {AVISO_CA_DIAS} dias.</p>}
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        {GRUPOS.map(({ k, titulo, dica, Icon }) => {
          const g = linhas.filter((l) => l.grupos.includes(k));
          return (
            <Card key={k} className="p-0">
              <div className="flex items-center gap-2 border-b px-4 py-2">
                <Icon className="h-4 w-4 text-primary" />
                <div className="flex-1"><p className="text-sm font-semibold">{titulo}</p><p className="text-xs text-muted-foreground">{dica}</p></div>
                <span className="text-2xl font-bold">{g.length}</span>
              </div>
              <ul className="max-h-96 divide-y overflow-y-auto text-sm">
                {g.map(({ i, pend }) => (
                  <li key={i.id} className="px-4 py-2"><p className="font-medium">{i.nome}</p>
                    <p className="text-xs text-muted-foreground">{i.categoria === "epi" ? `CA ${i.ca_numero ?? "—"}` : "Uniforme"}{pend.length ? ` · ${pend.join(", ")}` : ""}</p></li>
                ))}
                {!g.length && <li className="px-4 py-3 text-muted-foreground">Nenhum item.</li>}
              </ul>
            </Card>
          );
        })}
      </div>
      <p className="flex items-center gap-1 text-xs text-muted-foreground"><AlertTriangle className="h-3 w-3" /> EPI não liberado ainda pode ser entregue — o sistema só avisa. Resolva as pendências em <Link to="/epi/itens" className="underline">Itens e prazos</Link>.</p>
    </div>
  );
}
