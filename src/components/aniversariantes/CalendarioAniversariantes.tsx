import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Cake, ChevronDown, Download, PartyPopper, AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { csvMes, ddmm, type Aniversariante, type Pendencia, type Data } from "@/lib/aniversariantes/regras";

export const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function CalendarioAniversariantes({ lista, pendencias, hoje, mes, ano, carregando }: { lista: Aniversariante[]; pendencias: Pendencia[]; hoje: Data | null; mes: number; ano: number; carregando: boolean }) {
  const [busca, setBusca] = useState("");
  const [abrirPend, setAbrirPend] = useState(false);
  const filtrada = useMemo(() => { const b = busca.trim().toLocaleLowerCase("pt-BR"); return b ? lista.filter((a) => a.nome.toLocaleLowerCase("pt-BR").includes(b)) : lista; }, [lista, busca]);
  const nomeMes = `${MESES[mes - 1]}/${ano}`;
  const exportar = () => {
    const blob = new Blob(["\ufeff" + csvMes(lista)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `aniversariantes-${String(mes).padStart(2, "0")}-${ano}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  if (carregando) return <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground flex-1">{lista.length} aniversariante{lista.length === 1 ? "" : "s"} em {nomeMes}</p>
        <Input aria-label="Buscar por nome" placeholder="Buscar por nome" value={busca} onChange={(e) => setBusca(e.target.value)} className="w-full sm:w-60" />
        <Button variant="outline" size="sm" onClick={exportar} disabled={!lista.length}><Download className="h-4 w-4 mr-1" />Exportar lista do mês</Button>
      </div>
      {filtrada.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground"><Cake className="mx-auto mb-2 h-6 w-6" />{busca ? `Nenhum nome encontrado em ${nomeMes}` : `Nenhum aniversariante em ${nomeMes}`}</div>
      ) : (
        <ul className="divide-y rounded-lg border">
          {filtrada.map((a) => {
            const ehHoje = !!hoje && hoje.ano === ano && hoje.mes === a.mes && hoje.dia === a.dia;
            return (
              <li key={a.id} tabIndex={0} className={`flex items-center gap-3 px-4 py-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${ehHoje ? "bg-primary/10" : ""}`}>
                <span className="w-24 shrink-0 font-semibold tabular-nums text-primary">Dia {String(a.dia).padStart(2, "0")}</span>
                <span className="flex-1">{a.nome}</span>
                {ehHoje && <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground"><PartyPopper className="h-3 w-3" />Hoje</span>}
                <span className="text-xs text-muted-foreground">{ddmm(a.dia, a.mes)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <ColaboradorSemData pendencias={pendencias} aberto={abrirPend} onToggle={() => setAbrirPend((v) => !v)} />
    </div>
  );
}

export function ColaboradorSemData({ pendencias, aberto, onToggle }: { pendencias: Pendencia[]; aberto: boolean; onToggle: () => void }) {
  return (
    <section className="rounded-lg border">
      <button type="button" onClick={onToggle} aria-expanded={aberto} className="flex w-full items-center gap-2 px-4 py-3 text-left font-medium">
        <AlertTriangle className="h-4 w-4 text-warning" />Cadastros a conferir ({pendencias.length})
        <ChevronDown className={`ml-auto h-4 w-4 transition-transform ${aberto ? "rotate-180" : ""}`} />
      </button>
      {aberto && (pendencias.length === 0 ? <p className="px-4 pb-3 text-sm text-muted-foreground">Todos os colaboradores ativos têm data de nascimento válida.</p> : (
        <ul className="divide-y border-t">
          {pendencias.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
              <span className="flex-1">{p.nome}</span>
              <span className="text-muted-foreground">{p.motivo === "sem_data" ? "Sem data de nascimento" : "Data inválida"}</span>
              <Link to="/sgg/colaboradores" className="text-primary underline">Abrir cadastro</Link>
            </li>
          ))}
        </ul>
      ))}
    </section>
  );
}
