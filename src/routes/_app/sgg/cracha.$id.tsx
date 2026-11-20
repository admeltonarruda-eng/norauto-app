import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Carregando } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Status } from "@/components/dados/StatusPill";
import { ColaboradorNome } from "@/components/ColaboradorNome";
import { carregarSituacaoColaborador } from "@/components/sgg/Cracha";
import { hojeIso } from "@/lib/billing-status";
import { ASO_SITUACAO_LABEL, ASO_TIPO_LABEL, type AsoTipo } from "@/lib/sgg-aso";
import { fmtData } from "@/components/sgg/shared";

export const Route = createFileRoute("/_app/sgg/cracha/$id")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Consulta do crachá | SGG Norauto" },
      { name: "description", content: "Autorizações, ASO e validades atuais do colaborador, lidas pelo QR code do crachá." },
      { property: "og:title", content: "Consulta do crachá | SGG Norauto" },
      { property: "og:description", content: "Situação atual de ASO, treinamentos e autorizações do colaborador." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  const { id } = Route.useParams();
  const hoje = hojeIso();
  const q = useQuery({
    queryKey: ["cracha-consulta", id, hoje],
    queryFn: async () => {
      const { data: c, error } = await supabase.from("sgg_colaboradores").select("id,nome,funcao,matricula,ativo,cnh_numero,cnh_categoria,cnh_ear").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!c) return null;
      return { c, s: await carregarSituacaoColaborador({ ...c, cnh_ear: !!c.cnh_ear }, hoje) };
    },
  });
  // Auditoria: registra uma consulta por abertura da página (quem, qual colaborador, quando).
  const qc = useQueryClient();
  const registrado = useRef<string | null>(null);
  useEffect(() => {
    if (!q.data || registrado.current === id) return;
    registrado.current = id;
    supabase.from("sgg_cracha_consultas").insert({ colaborador_id: id, user_agent: navigator.userAgent.slice(0, 300) })
      .then(() => qc.invalidateQueries({ queryKey: ["cracha-hist", id] }));
  }, [q.data, id, qc]);
  const hist = useQuery({
    queryKey: ["cracha-hist", id],
    enabled: !!q.data,
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_cracha_consultas").select("id,user_id,consultado_em").eq("colaborador_id", id).order("consultado_em", { ascending: false }).limit(20);
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((x) => x.user_id))];
      const { data: perf } = ids.length ? await supabase.from("profiles").select("id,full_name,email").in("id", ids) : { data: [] };
      const nome = new Map((perf ?? []).map((p) => [p.id, p.full_name || p.email || "Usuário"]));
      return (data ?? []).map((x) => ({ ...x, nome: nome.get(x.user_id) ?? "Usuário" }));
    },
  });
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  if (q.isLoading) return <Carregando />;
  if (!q.data) return <Card className="p-6 text-sm text-muted-foreground">Colaborador não encontrado ou sem permissão para consultar.</Card>;
  const { c, s } = q.data;
  const linha = (a: string, b: string) => (
    <li key={a} className="flex items-center justify-between gap-3 py-2 text-sm">
      <span className="min-w-0">{a}</span>
      <span className={/VENCIDO/.test(b) ? "font-semibold text-destructive" : "font-medium"}>{b}</span>
    </li>
  );
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <Card className="p-4">
        <h1 className="text-xl font-semibold"><ColaboradorNome nome={c.nome} /></h1>
        <p className="text-sm text-muted-foreground">{c.funcao ?? "—"} · matrícula {c.matricula ?? "—"} {c.ativo ? "" : "· INATIVO"}</p>
        <p className="mt-1 text-2xs text-muted-foreground">Situação consultada em {fmtData(hoje)}</p>
      </Card>
      <Card className="p-4">
        <h2 className="mb-2 font-semibold">ASO</h2>
        <div className="flex items-center gap-2 text-sm">
          <Status dominio="documento" valor={s.aso.situacao === "inapto" ? "reprovado" : s.aso.situacao} rotulo={ASO_SITUACAO_LABEL[s.aso.situacao]} />
          {s.aso.ultimo && <span>{s.aso.ultimo.aso_tipo ? ASO_TIPO_LABEL[s.aso.ultimo.aso_tipo as AsoTipo] + " · " : ""}válido até {fmtData(s.aso.ultimo.validade)}</span>}
        </div>
        {s.aso.ultimo?.restricoes && <p className="mt-1 text-sm text-destructive">Restrições: {s.aso.ultimo.restricoes}</p>}
      </Card>
      <Card className="p-4">
        <h2 className="mb-1 font-semibold">Treinamentos e validades</h2>
        {s.linhasT.length ? <ul className="divide-y divide-border">{s.linhasT.map(([a, b]) => linha(a, b))}</ul> : <p className="text-sm text-muted-foreground">Nenhum treinamento registrado.</p>}
      </Card>
      <Card className="p-4">
        <h2 className="mb-1 font-semibold">Autorizações e documentos</h2>
        {s.autoriz.length ? <ul className="divide-y divide-border">{s.autoriz.map(([a, b]) => linha(a, b))}</ul> : <p className="text-sm text-muted-foreground">Nenhuma autorização registrada.</p>}
      </Card>
      <Card className="p-4">
        <h2 className="mb-1 font-semibold">Histórico de consultas do crachá</h2>
        {hist.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : hist.data?.length ? (
          <ul className="divide-y divide-border">{hist.data.map((h) => (
            <li key={h.id} className="flex justify-between gap-3 py-2 text-sm"><span className="min-w-0 truncate">{h.nome}</span><span className="text-muted-foreground">{new Date(h.consultado_em).toLocaleString("pt-BR")}</span></li>
          ))}</ul>
        ) : <p className="text-sm text-muted-foreground">Nenhuma consulta registrada.</p>}
        <p className="mt-1 text-2xs text-muted-foreground">Últimas 20 consultas · cada leitura do QR fica registrada para auditoria.</p>
      </Card>
      <Link to="/sgg/aso" className="text-sm text-primary hover:underline">Abrir controle de ASO</Link>
    </div>
  );
}
