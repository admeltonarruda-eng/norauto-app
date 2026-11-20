import { createFileRoute, Link } from "@tanstack/react-router";
import { PaginaInterna } from "@/components/PaginaInterna";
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
import { DataTable, FilterBar, type Coluna } from "@/components/dados";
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
  const [buscaEnv, setBuscaEnv] = useState(""); const [deEnv, setDeEnv] = useState(""); const [ateEnv, setAteEnv] = useState(""); const [stEnv, setStEnv] = useState(""); const [stEv, setStEv] = useState("");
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
  type Env = (typeof enviosFiltrados)[number];
  const ctr = (e: Env) => e.contracts as { numero_contrato: string | null; contratada: string | null } | null;
  const comp = (e: Env) => (e.measurements as { competencia: string | null } | null)?.competencia ?? null;
  const enviosVis = enviosFiltrados.filter((e) => {
    const d = (e.enviado_em ?? e.updated_at).slice(0, 10);
    if (deEnv && d < deEnv) return false; if (ateEnv && d > ateEnv) return false; if (stEnv && e.status !== stEnv) return false;
    const t = buscaEnv.trim().toLowerCase();
    return !t || `${ctr(e)?.contratada ?? ""} ${ctr(e)?.numero_contrato ?? ""} ${e.motivo ?? ""} ${comp(e) ?? ""}`.toLowerCase().includes(t);
  });
  const pill = (m: Record<string, { label: string; cls: string }>, k: string) => { const st = m[k] ?? { label: k, cls: "bg-muted text-muted-foreground" }; return <Badge className={`rounded-full ${st.cls}`}>{st.label}</Badge>; };
  const colEnvios: Coluna<Env>[] = [
    { id: "data", titulo: "Data", valor: (e) => e.enviado_em ?? e.updated_at, celula: (e) => <span className="whitespace-nowrap text-xs">{dataHora(e.enviado_em ?? e.updated_at)}</span> },
    { id: "contrato", titulo: "Contrato", valor: (e) => ctr(e)?.contratada ?? "", celula: (e) => <span className="text-xs"><div className="font-medium">{ctr(e)?.contratada ?? "—"}</div><div className="text-muted-foreground">{ctr(e)?.numero_contrato ?? ""}</div></span> },
    { id: "mes", titulo: "Mês", valor: (e) => comp(e), celula: (e) => <span className="text-xs">{e.measurement_id ? <Link to="/medicoes/$id" params={{ id: e.measurement_id }} className="underline">{comp(e) ?? "abrir"}</Link> : comp(e) ?? "—"}</span> },
    { id: "status", titulo: "Status", valor: (e) => ENVIO[e.status]?.label ?? e.status, celula: (e) => pill(ENVIO, e.status) },
    { id: "destinatarios", titulo: "Destinatários", detalhe: true, valor: (e) => (e.destinatarios ?? []).join(", "), celula: (e) => <span className="text-xs">{(e.destinatarios ?? []).join(", ") || "—"}</span> },
    { id: "motivo", titulo: "Detalhe", detalhe: true, valor: (e) => e.motivo ?? "", celula: (e) => <span className="text-xs text-muted-foreground">{e.motivo ?? ""}{e.tentativas > 1 ? ` · ${e.tentativas} tentativas` : ""}</span> },
    { id: "tentativas", titulo: "Tentativas", numero: true, detalhe: true, valor: (e) => e.tentativas, celula: (e) => e.tentativas },
  ];
  type Ev = NonNullable<typeof eventos.data>["eventos"][number];
  const colEventos: Coluna<Ev>[] = [
    { id: "data", titulo: "Data", valor: (ev) => ev.timestamp, celula: (ev) => <span className="whitespace-nowrap text-xs">{dataHora(ev.timestamp)}</span> },
    { id: "dest", titulo: "Destinatário", valor: (ev) => ev.recipient, celula: (ev) => <span className="text-xs">{ev.recipient}</span> },
    { id: "status", titulo: "Status", valor: (ev) => EVENTO[ev.event_type]?.label ?? ev.event_type, celula: (ev) => pill(EVENTO, ev.event_type) },
    { id: "det", titulo: "Detalhe", valor: (ev) => ev.status ?? "", celula: (ev) => <span className="text-xs text-muted-foreground">{ev.status ?? ""}</span> },
  ];

  return (
    <PaginaInterna
      embutida
      icone={Mail}
      titulo="E-mails enviados"
      descricao="Envios do BM de fechamento ao cliente e o que o provedor de e-mail registrou para cada destinatário."
      acoes={
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setDestinatario(filtro.trim()); }}>
          <Input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Destinatário (vazio = todos)" className="w-72" type="email" />
          <Button type="submit" variant="outline"><Search className="mr-1.5 h-4 w-4" />Filtrar</Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Atualizar" onClick={() => { void envios.refetch(); void eventos.refetch(); }}>
            <RefreshCw className={`h-4 w-4 ${envios.isFetching || eventos.isFetching ? "animate-spin" : ""}`} />
          </Button>
        </form>
      }
    >

      <Card className="overflow-hidden">
        <div className="border-b p-4">
          <div className="font-semibold">Envios de BM</div>
          <div className="text-xs text-muted-foreground">Cada tentativa de envio do fechamento (automática ou “Enviar agora”).</div>
        </div>
        {envios.isError ? <div className="p-4"><QueryErrorCard error={envios.error} onRetry={() => envios.refetch()} /></div> : (
          <div className="space-y-2 p-3">
            <FilterBar busca={{ value: buscaEnv, onChange: setBuscaEnv, placeholder: "Buscar cliente, contrato ou motivo" }}
              periodo={{ de: deEnv, ate: ateEnv, onChange: (d, a) => { setDeEnv(d); setAteEnv(a); } }}
              status={{ value: stEnv, onChange: setStEnv, opcoes: [{ value: "", label: "Todos os status" }, ...Object.entries(ENVIO).map(([k, v]) => ({ value: k, label: v.label }))] }}
              ativos={[buscaEnv, deEnv || ateEnv, stEnv].filter(Boolean).length} onLimpar={() => { setBuscaEnv(""); setDeEnv(""); setAteEnv(""); setStEnv(""); }} />
            <DataTable linhas={enviosVis} colunas={colEnvios} chave={(e) => e.id} carregando={envios.isLoading}
              exportar={{ arquivo: "medicoes_envios_bm", titulo: "Envios de BM" }} tituloDetalhe={(e) => `Envio de ${dataHora(e.enviado_em ?? e.updated_at)}`}
              visoes={{ id: "medicoes.emails.envios", estado: { buscaEnv, deEnv, ateEnv, stEnv, destinatario }, aplicar: (e) => { setBuscaEnv((e.buscaEnv as string) ?? ""); setDeEnv((e.deEnv as string) ?? ""); setAteEnv((e.ateEnv as string) ?? ""); setStEnv((e.stEnv as string) ?? ""); const d = (e.destinatario as string) ?? PADRAO; setFiltro(d); setDestinatario(d); } }}
              textoVazio={`Nenhum envio de BM${alvo ? ` para ${alvo}` : ""}.`} />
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
            <div className="space-y-2 p-3">
              <FilterBar status={{ value: stEv, onChange: setStEv, opcoes: [{ value: "", label: "Todos os status" }, ...Object.entries(EVENTO).map(([k, v]) => ({ value: k, label: v.label }))] }}
                ativos={stEv ? 1 : 0} onLimpar={() => setStEv("")} />
              <DataTable linhas={(eventos.data?.eventos ?? []).filter((ev) => !stEv || ev.event_type === stEv)} colunas={colEventos} chave={(ev) => `${ev.message_id ?? ""}-${ev.timestamp}-${ev.recipient}-${ev.event_type}`} carregando={eventos.isLoading}
                exportar={{ arquivo: "medicoes_eventos_email", titulo: "Registro do provedor de e-mail" }}
                visoes={{ id: "medicoes.emails.eventos", estado: { stEv }, aplicar: (e) => setStEv((e.stEv as string) ?? "") }}
                textoVazio="Nenhum e-mail registrado pelo provedor neste período." />
            </div>
          </div>
        )}
      </Card>
    </PaginaInterna>
  );
}
