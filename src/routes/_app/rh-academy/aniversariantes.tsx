import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useAuth } from "@/hooks/use-auth";
import { SemPermissao } from "@/components/sgg/shared";
import { CalendarioAniversariantes, MESES } from "@/components/aniversariantes/CalendarioAniversariantes";
import { LembretesAniversariantes } from "@/components/aniversariantes/LembretesAniversariantes";
import { listarAniversariantes } from "@/lib/aniversariantes/aniversariantes.functions";
import { hojeNoFuso } from "@/lib/aniversariantes/regras";

const RH = ["admin", "gerente_geral", "gestor", "analista"] as const;

export const Route = createFileRoute("/_app/rh-academy/aniversariantes")({
  validateSearch: (s: Record<string, unknown>): { mes?: number; ano?: number } => {
    const mes = Number(s["mes"]), ano = Number(s["ano"]);
    return { ...(mes >= 1 && mes <= 12 ? { mes } : {}), ...(ano >= 1900 && ano <= 2200 ? { ano } : {}) };
  },
  component: TelaAniversariantes,
  head: () => ({
    meta: [
      { title: "Aniversariantes do mês — RH Academy | Norauto" },
      { name: "description", content: "Aniversariantes do mês por dia, cadastros a conferir e lembretes automáticos para o RH." },
      { property: "og:title", content: "Aniversariantes do mês — RH Academy | Norauto" },
      { property: "og:description", content: "Lista mensal de aniversariantes e lembretes automáticos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TelaAniversariantes() {
  const { isAnyRole, rolesLoading } = useAuth();
  const pode = isAnyRole([...RH]);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const h = hojeNoFuso("America/Sao_Paulo");
  const mes = search.mes ?? h.mes, ano = search.ano ?? h.ano;
  const [aba, setAba] = useState<"lista" | "lembretes">("lista");
  const listar = useServerFn(listarAniversariantes);
  const q = useQuery({ queryKey: ["aniversariantes", mes, ano], enabled: pode, queryFn: () => listar({ data: { mes, ano } }) });
  if (!rolesLoading && !pode) return <SemPermissao />;
  const ir = (m: number, a: number) => { if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; } navigate({ search: { mes: m, ano: a } }); };
  const anos = Array.from({ length: 7 }, (_, i) => h.ano - 3 + i);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold flex-1">Aniversariantes do mês</h2>
        <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => ir(mes - 1, ano)}><ChevronLeft className="h-4 w-4" /></Button>
        <NativeSelect aria-label="Mês" value={String(mes)} onChange={(e) => ir(Number(e.target.value), ano)} className="w-36">
          {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </NativeSelect>
        <NativeSelect aria-label="Ano" value={String(ano)} onChange={(e) => ir(mes, Number(e.target.value))} className="w-24">
          {anos.map((a) => <option key={a} value={a}>{a}</option>)}
        </NativeSelect>
        <Button variant="outline" size="icon" aria-label="Mês seguinte" onClick={() => ir(mes + 1, ano)}><ChevronRight className="h-4 w-4" /></Button>
        <Button variant="secondary" onClick={() => ir(h.mes, h.ano)}>Hoje</Button>
      </div>
      <div role="tablist" className="flex gap-2 border-b">
        {(["lista", "lembretes"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={aba === t} onClick={() => setAba(t)} className={`px-3 py-2 text-sm ${aba === t ? "border-b-2 border-primary font-semibold" : "text-muted-foreground"}`}>{t === "lista" ? "Lista do mês" : "Lembretes"}</button>
        ))}
      </div>
      {aba === "lembretes" ? <LembretesAniversariantes /> : q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : (
        <CalendarioAniversariantes lista={q.data?.lista ?? []} pendencias={q.data?.pendencias ?? []} hoje={q.data?.hoje ?? null} mes={mes} ano={ano} carregando={q.isLoading || rolesLoading} />
      )}
    </div>
  );
}
