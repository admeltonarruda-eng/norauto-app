import { createFileRoute, Link } from "@tanstack/react-router";
import { CarregandoInline } from "@/components/EstadosLista";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Mail, RefreshCw, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { listEmailEvents } from "@/lib/email-logs.functions";

export const Route = createFileRoute("/_app/medicoes/emails")({
  component: Page,
  head: () => ({
    meta: [
      { title: "E-mails enviados | Norauto" },
      { name: "description", content: "Acompanhe os e-mails de fechamento do BM: data, destinatário e status de entrega." },
      { property: "og:title", content: "E-mails enviados | Norauto" },
      { property: "og:description", content: "Data, destinatário e status de cada e-mail de BM enviado ao cliente." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const PADRAO = "ggom@norautorentacar.com.br";
const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

const ENVIO: Record<string, { label: string; cls: string }> = {
  enviado: { label: "Enviado", cls: "bg-success text-success-foreground" },
  aguardando_email: { label: "Aguardando domínio de e-mail", cls: "bg-warning text-warning-foreground" },
  falhou: { label: "Falhou", cls: "bg-destructive text-destructive-foreground" },
  retido: { label: "Retido", cls: "bg-warning text-warning-foreground" },
  aguardando_liberacao: { label: "Aguardando gerente geral", cls: "bg-warning text-warning-foreground" },
  sem_destinatario: { label: "Sem e-mail do cliente", cls: "bg-destructive text-destructive-foreground" },
};
const EVENTO: Record<string, { label: string; cls: string }> = {
  sent: { label: "Enviado ao provedor", cls: "bg-success text-success-foreground" },
  rejected: { label: "Recusado", cls: "bg-destructive text-destructive-foreground" },
  bounced: { label: "Devolvido", cls: "bg-destructive text-destructive-foreground" },
  complained: { label: "Marcado como spam", cls: "bg-destructive text-destructive-foreground" },
  unsubscribed: { label: "Descadastrado", cls: "bg-warning text-warning-foreground" },
  suppressed: { label: "Bloqueado (descadastro/devolução)", cls: "bg-warning text-warning-foreground" },
  rate_limited: { label: "Limite de envio, tentar depois", cls: "bg-warning text-warning-foreground" },
};

function Page() {
  const { isAnyRole } = useAuth();
  const pode = isAnyRole(["admin", "gestor", "gerente_geral"]);
  const [filtro, setFiltro] = useState(PADRAO);
  const [destinatario, setDestinatario] = useState(PADRAO);
  const eventosFn = useServerFn(listEmailEvents);

  const envios = useQuery({
    queryKey: ["emails-envios"],
    enabled: pode,
    queryFn: async () => {
      const { data, error } = await supabase.from("measurement_dispatches")
        .select("id,status,motivo,destinatarios,enviado_em,updated_at,tentativas,measurement_id,contracts(numero_contrato,contratada),measurements(competencia)")
        .order("updated_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const eventos = useQuery({
    queryKey: ["emails-eventos", destinatario],
    enabled: pode,
    queryFn: () => eventosFn({ data: { recipient: destinatario, dias: 30 } }),
  });

  if (!pode) return <Card className="p-6 text-sm text-muted-foreground">Somente administrador, gestor ou gerente geral podem ver os e-mails enviados.</Card>;

  const alvo = destinatario.trim().toLowerCase();
  const enviosFiltrados = (envios.data ?? []).filter((e) => !alvo || (e.destinatarios ?? []).some((d: string) => d.toLowerCase() === alvo));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-primary"><Mail className="h-6 w-6" />E-mails enviados</h1>
          <p className="text-sm text-muted-foreground">Envios do BM de fechamento ao cliente e o que o provedor de e-mail registrou para cada destinatário.</p>
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setDestinatario(filtro.trim()); }}>
          <Input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Destinatário (vazio = todos)" className="w-72" type="email" />
          <Button type="submit" variant="outline"><Search className="mr-1.5 h-4 w-4" />Filtrar</Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Atualizar" onClick={() => { void envios.refetch(); void eventos.refetch(); }}>
            <RefreshCw className={`h-4 w-4 ${envios.isFetching || eventos.isFetching ? "animate-spin" : ""}`} />
          </Button>
        </form>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b p-4">
          <div className="font-semibold">Envios de BM</div>
          <div className="text-xs text-muted-foreground">Cada tentativa de envio do fechamento (automática ou “Enviar agora”).</div>
        </div>
        {envios.isError ? <div className="p-4"><QueryErrorCard error={envios.error} onRetry={() => envios.refetch()} /></div> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Contrato</TableHead>
                  <TableHead>Mês</TableHead>
                  <TableHead>Destinatários</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Detalhe</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {envios.isLoading && <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground"><CarregandoInline /></TableCell></TableRow>}
                {!envios.isLoading && enviosFiltrados.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">Nenhum envio de BM{alvo ? ` para ${alvo}` : ""}.</TableCell></TableRow>
                )}
                {enviosFiltrados.map((e) => {
                  const st = ENVIO[e.status] ?? { label: e.status, cls: "bg-muted text-muted-foreground" };
                  const c = e.contracts as { numero_contrato: string | null; contratada: string | null } | null;
                  const m = e.measurements as { competencia: string | null } | null;
                  return (
                    <TableRow key={e.id}>
                      <TableCell className="whitespace-nowrap text-xs">{dataHora(e.enviado_em ?? e.updated_at)}</TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium">{c?.contratada ?? "—"}</div>
                        <div className="text-muted-foreground">{c?.numero_contrato ?? ""}</div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {e.measurement_id
                          ? <Link to="/medicoes/$id" params={{ id: e.measurement_id }} className="underline">{m?.competencia ?? "abrir"}</Link>
                          : m?.competencia ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs">{(e.destinatarios ?? []).join(", ") || "—"}</TableCell>
                      <TableCell><Badge className={st.cls}>{st.label}</Badge></TableCell>
                      <TableCell className="max-w-[280px] text-xs text-muted-foreground">
                        {e.motivo ?? ""}{e.tentativas > 1 ? ` · ${e.tentativas} tentativas` : ""}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b p-4">
          <div className="font-semibold">Registro do provedor de e-mail (últimos 30 dias)</div>
          <div className="text-xs text-muted-foreground">
            Confirmação de saída, recusas, devoluções e bloqueios{alvo ? ` para ${alvo}` : ""}. A abertura do e-mail pelo destinatário não é registrada.
          </div>
        </div>
        {eventos.isError ? <div className="p-4"><QueryErrorCard error={eventos.error} onRetry={() => eventos.refetch()} /></div> : (
          <div className="overflow-x-auto">
            {eventos.data?.erro && <div className="border-b bg-warning/10 p-3 text-xs">{eventos.data.erro}</div>}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Destinatário</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Detalhe</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {eventos.isLoading && <TableRow><TableCell colSpan={4} className="text-center text-sm text-muted-foreground"><CarregandoInline /></TableCell></TableRow>}
                {!eventos.isLoading && (eventos.data?.eventos.length ?? 0) === 0 && !eventos.data?.erro && (
                  <TableRow><TableCell colSpan={4} className="text-center text-sm text-muted-foreground">Nenhum e-mail registrado pelo provedor neste período.</TableCell></TableRow>
                )}
                {(eventos.data?.eventos ?? []).map((ev, i) => {
                  const st = EVENTO[ev.event_type] ?? { label: ev.event_type, cls: "bg-muted text-muted-foreground" };
                  return (
                    <TableRow key={`${ev.message_id ?? ""}-${ev.timestamp}-${i}`}>
                      <TableCell className="whitespace-nowrap text-xs">{dataHora(ev.timestamp)}</TableCell>
                      <TableCell className="text-xs">{ev.recipient}</TableCell>
                      <TableCell><Badge className={st.cls}>{st.label}</Badge></TableCell>
                      <TableCell className="text-xs text-muted-foreground">{ev.status ?? ""}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}
