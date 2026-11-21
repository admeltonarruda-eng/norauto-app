import { createFileRoute } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Lightbulb, Loader2, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { validarCompetencia, type Pendencia } from "@/lib/folha-tomador";
import { auditoriasFolha, sugestoesAuditor } from "@/lib/folha-auditoria";
import { fmtBRL, fmtMes, useDadosCompetencias, useInvalidarFolha } from "@/components/folha/dados";
import { useFolhaMes } from "@/components/folha/shared";
import { conciliarCompetencia } from "@/components/folha/importar";
import { CoberturaConferencia } from "@/components/folha/CoberturaConferencia";
import { resumirCoberturaFolha, estadoLeituraCobertura } from "@/lib/folha-cobertura";
import { useFilial } from "@/hooks/use-filial";
import { FiltrosCobertura } from "@/components/folha/FiltrosCobertura";

export const Route = createFileRoute("/_app/folha/conferencia")({
  component: Conferencia,
  head: () => ({ meta: [
    { title: "Conferência e pendências da folha | Norauto" },
    { name: "description", content: "Validações de fechamento, auditorias automáticas e sugestões ao auditor da folha por tomador." },
    { property: "og:title", content: "Conferência e pendências da folha | Norauto" },
    { property: "og:description", content: "Pendências críticas, avisos e sugestões de auditoria da folha." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

const PRIO: Record<string, string> = { alta: "destructive", media: "secondary", baixa: "outline" };

function Conferencia() {
  const f = useFolhaMes();
  const inv = useInvalidarFolha();
  const ant = useDadosCompetencias(f.anteriores.map((c) => c.id));
  const filial = useFilial();
  const d = f.dados.data;
  const [ocupado, setOcupado] = useState(false);
  const [just, setJust] = useState<Record<string, string>>({});
  const porComp = useMemo(() => {
    if (!d) return [];
    return f.atuais.map((c) => {
      const funcionarios = d.funcionarios.filter((x) => x.competencia_id === c.id);
      const comprovantes = d.comprovantes.filter((x) => x.competencia_id === c.id);
      const tomadores = (f.tom.data ?? []).filter((t) => t.empresa === c.empresa);
      const usadas = new Set(d.lancamentos.filter((l) => l.competencia_id === c.id).map((l) => l.rubrica));
      const semClasse = [...usadas].filter((r) => !(f.rub.data ?? []).some((x) => x.empresa === c.empresa && x.descricao === r && x.classe));
      const anteriores = (ant.data?.funcionarios ?? []).filter((x) => f.anteriores.some((a) => a.id === x.competencia_id && a.empresa === c.empresa));
      const pend: Pendencia[] = [
        ...validarCompetencia({ funcionarios, tomadores, rateios: d.rateios.filter((r) => funcionarios.some((x) => x.id === r.funcionario_id)), rubricasSemClasse: semClasse, comprovantes }),
        ...auditoriasFolha({ funcionarios, comprovantes, tomadores, anteriores }),
      ];
      const usados = new Set(funcionarios.map((x) => x.tomador_id));
      const sug = sugestoesAuditor(pend, { funcionarios: funcionarios.length, comprovantes: comprovantes.length, tomadoresSemContrato: tomadores.filter((t) => usados.has(t.id) && !t.interno && !t.contract_id).length });
      const cobertura = resumirCoberturaFolha({ funcionarios, comprovantes, tomadores, anteriores, rateios: d.rateios.filter((r) => funcionarios.some((x) => x.id === r.funcionario_id)), rubricasUsadas: [...usadas], pendencias: pend });
      return { c, pend, sug, cobertura, ocorr: d.ocorrencias.filter((o) => o.competencia_id === c.id) };
    });
  }, [d, f.atuais, f.tom.data, f.rub.data, ant.data, f.anteriores]);

  /** Grava as pendências encontradas como ocorrências (sem reabrir as já tratadas) e encerra as que sumiram. */
  async function registrar() {
    setOcupado(true);
    try {
      for (const { c, pend, ocorr } of porComp) {
        const rows = pend.map((p) => ({ competencia_id: c.id, chave: p.chave, tipo: p.tipo, gravidade: p.gravidade, descricao: p.descricao, valor_esperado: p.esperado ?? null, valor_apurado: p.apurado ?? null }));
        for (let i = 0; i < rows.length; i += 200) {
          const { error } = await supabase.from("folha_ocorrencias").upsert(rows.slice(i, i + 200), { onConflict: "competencia_id,chave", ignoreDuplicates: true });
          if (error) throw error;
        }
        const sumiram = ocorr.filter((o) => o.status === "aberta" && !pend.some((p) => p.chave === o.chave)).map((o) => o.id);
        if (sumiram.length) {
          const { error } = await supabase.from("folha_ocorrencias").update({ status: "resolvida", justificativa: "Corrigido: não aparece mais na conferência." }).in("id", sumiram);
          if (error) throw error;
        }
      }
      await inv(); toast.success("Pendências registradas.");
    } catch (e) { toast.error((e as Error).message); } finally { setOcupado(false); }
  }
  /** Refaz o casamento dos comprovantes ainda soltos (inclui um comprovante pagando várias linhas da mesma pessoa). */
  async function reconciliar() {
    setOcupado(true);
    try {
      let n = 0;
      for (const c of f.atuais) n += await conciliarCompetencia(c.id);
      await inv(); toast.success(n ? `${n} vínculo(s) de comprovante feitos.` : "Nenhum comprovante novo para casar.");
    } catch (e) { toast.error((e as Error).message); } finally { setOcupado(false); }
  }
  async function tratar(id: string, status: "justificada" | "resolvida") {
    const j = (just[id] ?? "").trim();
    if (status === "justificada" && j.length < 5) return toast.error("Escreva a justificativa (mínimo 5 letras).");
    const { error } = await supabase.from("folha_ocorrencias").update({ status, justificativa: j || null }).eq("id", id);
    if (error) return toast.error(error.message);
    inv();
  }

  const leitura = estadoLeituraCobertura({ erroAtual: f.erro, erroAnterior: ant.error, carregandoAtual: f.carregando || f.dados.isFetching || f.tom.isFetching || f.rub.isFetching || f.comp.isFetching, carregandoAnterior: ant.isFetching, temAnterior: f.anteriores.length > 0 });
  const filtros = <FiltrosCobertura competencias={f.comp.data ?? []} empresas={f.empresas} filial={filial} />;
  if (leitura.estado === "erro") return <div className="space-y-4">{filtros}<QueryErrorCard error={leitura.erro} onRetry={() => { void f.comp.refetch(); void f.dados.refetch(); void f.tom.refetch(); void f.rub.refetch(); if (f.anteriores.length) void ant.refetch(); }} /></div>;
  if (leitura.estado === "carregando" || filial.carregando) return <div className="space-y-4">{filtros}<Carregando cartao /></div>;
  if (!f.atuais.length) return <div className="space-y-4">{filtros}<Card className="p-6 text-sm">Nenhuma folha de {fmtMes(f.mes)} importada.</Card></div>;
  return (
    <div className="space-y-4">
      {filtros}
      {porComp.map(({ c, pend, sug, ocorr, cobertura }) => {
        const est = new Map(ocorr.map((o) => [o.chave, o]));
        const crit = pend.filter((p) => p.gravidade === "critica");
        const abertasCrit = crit.filter((p) => !["justificada", "resolvida"].includes(est.get(p.chave)?.status ?? "")).length;
        return (
          <div key={c.id} className="space-y-3">
            <CoberturaConferencia resumo={cobertura} empresa={c.empresa} competencia={fmtMes(c.competencia)} mesAnterior={fmtMes(f.mesAnt)} recorte={filial.ativa ? `Filial: ${filial.ativa.nome}` : filial.permitidas.length === 1 ? `Filial autorizada: ${filial.permitidas[0]?.nome}` : "Filiais autorizadas pelo acesso atual · sem filtro de filial ativa"} />
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{c.empresa} · {fmtMes(c.competencia)}</p>
              <Badge variant={abertasCrit ? "destructive" : "secondary"}>{abertasCrit} crítica(s) em aberto</Badge>
              <Badge variant="outline">{pend.length - crit.length} aviso(s)</Badge>
              {f.podeEditar && <Button size="sm" variant="outline" className="ml-auto" disabled={ocupado} onClick={reconciliar}>Reconciliar comprovantes</Button>}
              {f.podeEditar && <Button size="sm" variant="outline" disabled={ocupado} onClick={registrar}>{ocupado ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1 h-4 w-4" />}Registrar pendências</Button>}
            </div>
            <Card className="p-4">
              <p className="mb-2 flex items-center gap-1 text-sm font-semibold"><Lightbulb className="h-4 w-4 text-primary" />Sugestões ao auditor</p>
              <ul className="space-y-1.5 text-sm">{sug.map((s) => <li key={s.titulo} className="flex gap-2"><Badge variant={PRIO[s.prioridade] as "destructive"} className="h-5 shrink-0">{s.prioridade}</Badge><span><b>{s.titulo}.</b> <span className="text-muted-foreground">{s.detalhe}</span></span></li>)}</ul>
            </Card>
            <Card className="p-0"><div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Gravidade</TableHead><TableHead>Tipo</TableHead><TableHead>Detalhe</TableHead><TableHead className="text-right">Esperado</TableHead><TableHead className="text-right">Apurado</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
              <TableBody>{[...pend].sort((a, b) => (a.gravidade === b.gravidade ? a.tipo.localeCompare(b.tipo) : a.gravidade === "critica" ? -1 : 1)).map((p) => {
                const o = est.get(p.chave);
                return (
                  <TableRow key={p.chave}>
                    <TableCell><Badge variant={p.gravidade === "critica" ? "destructive" : "outline"}>{p.gravidade === "critica" ? "Crítica" : "Aviso"}</Badge></TableCell>
                    <TableCell className="text-sm">{p.tipo}</TableCell><TableCell className="text-sm">{p.descricao}</TableCell>
                    <TableCell className="text-right">{p.esperado != null ? fmtBRL(p.esperado) : "—"}</TableCell><TableCell className="text-right">{p.apurado != null ? fmtBRL(p.apurado) : "—"}</TableCell>
                    <TableCell className="min-w-64">{!o ? <span className="text-xs text-muted-foreground">não registrada</span> : o.status !== "aberta" ? <span className="text-xs">{o.status === "resolvida" ? "Resolvida" : "Justificada"}{o.justificativa ? ` — ${o.justificativa}` : ""}</span> : f.podeEditar ? (
                      <div className="flex gap-1"><Input className="h-7 text-xs" placeholder="Justificativa" value={just[o.id] ?? ""} onChange={(e) => setJust({ ...just, [o.id]: e.target.value })} />
                        <Button size="sm" variant="outline" className="h-7" onClick={() => tratar(o.id, "justificada")}>Justificar</Button><Button size="sm" className="h-7" onClick={() => tratar(o.id, "resolvida")}>Resolvida</Button></div>
                    ) : <span className="text-xs">Aberta</span>}</TableCell>
                  </TableRow>
                );
              })}</TableBody>
            </Table></div></Card>
          </div>
        );
      })}
    </div>
  );
}
