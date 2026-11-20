import { clicavel } from "@/lib/clicavel";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useMemo, useState } from "react";
import { EstadoVazio } from "@/components/EstadosLista";
import { Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cobrancaPorGestor, conformidade, indicadoresAno, repeticoesProximas, textoCobranca } from "@/lib/treinamentos";
import { PctBadge } from "@/components/sgg/shared";
import { StatusTreinoBadge, diasTexto } from "./StatusBadge";
import { fmtData, fmtHoras, type useTreinamentos } from "./dados";

type D = ReturnType<typeof useTreinamentos>;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Kpi({ titulo, valor, detalhe, tom }: { titulo: string; valor: React.ReactNode; detalhe?: string; tom?: "ruim" | "aviso" }) {
  return (
    <Card className="p-3">
      <div className="text-xs text-muted-foreground">{titulo}</div>
      <div className={`text-2xl font-semibold tabular-nums ${tom === "ruim" ? "text-destructive" : tom === "aviso" ? "text-warning-foreground" : ""}`}>{valor}</div>
      {detalhe && <div className="text-xs text-muted-foreground">{detalhe}</div>}
    </Card>
  );
}

export function Painel({ d, onAbrir }: { d: D; onAbrir: (colabId: string) => void }) {
  const anoAtual = Number(d.hoje.slice(0, 4));
  const [ano, setAno] = useState(anoAtual);
  const geral = useMemo(() => conformidade(d.linhas.flatMap((l) => l.avaliacoes)), [d.linhas]);
  const ind = useMemo(() => indicadoresAno(d.parts, d.turmas.map((t) => ({ ...t, custo: t.custo == null ? null : Number(t.custo), carga_horaria_h: t.carga_horaria_h == null ? null : Number(t.carga_horaria_h) })), d.treinos.map((t) => ({ ...t, carga_horaria_h: t.carga_horaria_h == null ? null : Number(t.carga_horaria_h) })), ano, d.hoje), [d.parts, d.turmas, d.treinos, ano, d.hoje]);
  const cobranca = useMemo(() => cobrancaPorGestor(d.linhas), [d.linhas]);
  const proximos = useMemo(() => d.linhas.flatMap(({ c, avaliacoes }) => avaliacoes.filter((a) => a.exigido && a.dias != null && a.dias >= 0 && a.dias <= 90).map((a) => ({ c, a })))
    .sort((x, y) => (x.a.dias ?? 0) - (y.a.dias ?? 0)), [d.linhas]);
  const nomeColab = useMemo(() => new Map(d.colabs.map((c) => [c.id, c.nome])), [d.colabs]);
  const nomeTreino = useMemo(() => new Map(d.treinos.map((t) => [t.id, t.nome])), [d.treinos]);
  const repet = useMemo(() => repeticoesProximas(d.parts), [d.parts]);
  const anos = Array.from(new Set([anoAtual, anoAtual - 1, ...d.turmas.map((t) => Number(t.data_inicio.slice(0, 4))), ...d.parts.map((p) => Number(p.data_conclusao.slice(0, 4)))])).sort((a, b) => b - a);

  const copiar = async (texto: string) => { await navigator.clipboard.writeText(texto); toast.success("Mensagem copiada."); };

  return (
    <div className="space-y-4">
      {d.exigencias.length === 0 && (
        <Card className="border-dashed p-4 text-sm text-muted-foreground">
          Nenhuma função tem treinamento obrigatório ainda. Em <b>Catálogo e funções</b>, diga quais treinamentos cada função precisa — a conformidade e a cobrança aos gestores partem disso.
        </Card>
      )}
      <FaixaKpis id="components-sgg-treinamentos-painel-tsx-50">
        <Kpi titulo="Conformidade" valor={geral.exigencias ? <PctBadge pct={geral.pct} /> : "—"} detalhe={geral.exigencias ? `${geral.exigencias} exigências de ${d.linhas.length} ativos` : "Nenhuma exigência definida"} />
        <Kpi titulo="Vencidos" valor={geral.vencidos} tom={geral.vencidos ? "ruim" : undefined} />
        <Kpi titulo="Não realizados" valor={geral.naoRealizados} tom={geral.naoRealizados ? "ruim" : undefined} />
        <Kpi titulo="A vencer (aviso)" valor={geral.aVencer} tom={geral.aVencer ? "aviso" : undefined} />
        <Kpi titulo="Dispensados" valor={geral.dispensados} />
        <Kpi titulo="Em dia" valor={geral.emDia} />
      </FaixaKpis>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Execução do ano</h3>
          <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
            <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
            <SelectContent>{anos.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <FaixaKpis id="components-sgg-treinamentos-painel-tsx-67">
          <Kpi titulo="Horas de treinamento" valor={fmtHoras(ind.horas)} detalhe={`${ind.participacoes} participações`} />
          <Kpi titulo="Presença" valor={ind.presencaPct == null ? "—" : `${ind.presencaPct.toLocaleString("pt-BR")}%`} />
          <Kpi titulo="Aderência ao plano" valor={ind.aderenciaPlanoPct == null ? "—" : `${ind.aderenciaPlanoPct.toLocaleString("pt-BR")}%`} detalhe="Turmas realizadas ÷ previstas até hoje" />
          <Kpi titulo="Turmas no plano" valor={ind.turmasPrevistas} detalhe={`${ind.turmasRealizadas} realizadas`} />
          <Kpi titulo="Turmas atrasadas" valor={ind.turmasAtrasadas} tom={ind.turmasAtrasadas ? "aviso" : undefined} detalhe="Data passou e não foi realizada" />
          <Kpi titulo="Custo das turmas" valor={<span className="text-lg">{brl(ind.custo)}</span>} />
        </FaixaKpis>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h3 className="font-semibold">Cobrança por gestor</h3>
          <p className="mb-3 text-xs text-muted-foreground">Vencido não bloqueia ninguém: o sistema avisa antes de vencer e cobra o gestor (responsável no cadastro) depois.</p>
          {cobranca.length === 0 ? <p className="text-sm text-muted-foreground">Nada a cobrar.</p> : (
            <ul className="space-y-2">
              {cobranca.map((c) => {
                const texto = textoCobranca(c, d.hoje);
                return (
                  <li key={c.gestor} className="rounded border p-2 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1 font-medium">{c.gestor}</span>
                      {c.vencidos > 0 && <Badge className="bg-destructive text-destructive-foreground">{c.vencidos} vencido(s)</Badge>}
                      {c.naoRealizados > 0 && <Badge variant="outline" className="border-destructive/40 text-destructive">{c.naoRealizados} não realizado(s)</Badge>}
                      {c.aVencer > 0 && <Badge className="bg-warning text-warning-foreground">{c.aVencer} a vencer</Badge>}
                    </div>
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => copiar(texto)}><Copy className="mr-1 h-3.5 w-3.5" />Copiar cobrança</Button>
                      <Button size="sm" variant="outline" asChild><a href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer"><MessageCircle className="mr-1 h-3.5 w-3.5" />WhatsApp</a></Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <h3 className="mb-3 font-semibold">Vencem nos próximos 90 dias</h3>
          {proximos.length === 0 ? <EstadoVazio texto="Nenhum vencimento nos próximos 90 dias." /> : (
            <ul className="divide-y rounded border text-sm">
              {proximos.slice(0, 40).map(({ c, a }) => (
                <li key={`${c.id}-${a.treinamento.id}`} className="flex cursor-pointer flex-wrap items-center gap-2 p-2 hover:bg-muted/50" {...clicavel(() => onAbrir(c.id))}>
                  <span className="min-w-0 flex-1"><span className="font-medium">{c.nome}</span><span className="block text-xs text-muted-foreground">{a.treinamento.nome} · vence {fmtData(a.vencimento)} · {diasTexto(a.dias)}</span></span>
                  <StatusTreinoBadge s={a.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {repet.length > 0 && (
        <Card className="p-4">
          <h3 className="font-semibold">Mesmo treinamento em datas próximas</h3>
          <p className="mb-2 text-xs text-muted-foreground">Pode ser curso de mais de um dia ou lançamento repetido. Confira e apague o que estiver duplicado.</p>
          <ul className="space-y-1 text-sm">
            {repet.map((r) => <li key={`${r.a.id}-${r.b.id}`} className="cursor-pointer hover:underline" {...clicavel(() => onAbrir(r.a.colaborador_id))}>{nomeColab.get(r.a.colaborador_id)} · {nomeTreino.get(r.a.treinamento_id)} · {fmtData(r.a.data_conclusao)} e {fmtData(r.b.data_conclusao)} ({r.dias} dias)</li>)}
          </ul>
        </Card>
      )}
    </div>
  );
}
