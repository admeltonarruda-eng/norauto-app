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
import { DetalhePendencia } from "@/components/folha/DetalhePendencia";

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
  const [resp, setResp] = useState<Record<string, string>>({});
  const [fSit, setFSit] = useState("todas");
  const [fResp, setFResp] = useState("");
  const [fDe, setFDe] = useState("");
  const [fAte, setFAte] = useState("");
  const [aberta, setAberta] = useState<{ comp: string; p: Pendencia } | null>(null);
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
  async function tratar(id: string, status: "aberta" | "justificada" | "resolvida", atual?: { responsavel: string | null; justificativa: string | null }) {
    const j = (just[id] ?? atual?.justificativa ?? "").trim();
    const r = (resp[id] ?? atual?.responsavel ?? "").trim();
    if (status === "justificada" && j.length < 5) return toast.error("Escreva a observação (mínimo 5 letras).");
    if (status !== "aberta" && !r) return toast.error("Informe o responsável pela tratativa.");
    const { error } = await supabase.from("folha_ocorrencias").update({ status, justificativa: j || null, responsavel: r || null }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(status === "aberta" ? "Responsável e observação salvos." : "Tratativa registrada.");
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
        const situacao = (o: (typeof ocorr)[number] | undefined) => (<>{!o ? <span className="text-xs text-muted-foreground">não registrada — clique em Registrar pendências</span> : o.status !== "aberta" ? (
                      <div className="space-y-0.5 text-xs"><p className="font-medium">{o.status === "resolvida" ? "Resolvida" : "Justificada"}</p>
                        {o.responsavel && <p>Responsável: {o.responsavel}</p>}
                        {o.justificativa && <p className="text-muted-foreground">Obs.: {o.justificativa}</p>}
                        <p className="text-muted-foreground">{new Date(o.atualizado_em).toLocaleString("pt-BR")}</p>
                        {f.podeEditar && <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => tratar(o.id, "aberta", o)}>Reabrir</Button>}</div>
                    ) : f.podeEditar ? (
                      <div className="space-y-1">
                        <Input className="h-7 text-xs" placeholder="Responsável" value={resp[o.id] ?? o.responsavel ?? ""} onChange={(e) => setResp({ ...resp, [o.id]: e.target.value })} />
                        <Input className="h-7 text-xs" placeholder="Observação / tratativa" value={just[o.id] ?? o.justificativa ?? ""} onChange={(e) => setJust({ ...just, [o.id]: e.target.value })} />
                        <div className="flex flex-wrap gap-1">
                          <Button size="sm" variant="ghost" className="h-7" onClick={() => tratar(o.id, "aberta", o)}>Salvar</Button>
                          <Button size="sm" variant="outline" className="h-7" onClick={() => tratar(o.id, "justificada", o)}>Justificar</Button>
                          <Button size="sm" className="h-7" onClick={() => tratar(o.id, "resolvida", o)}>Resolvida</Button></div></div>
                    ) : <span className="text-xs">Aberta{o.responsavel ? ` · ${o.responsavel}` : ""}</span>}</>);
        const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const visiveis = pend.filter((p) => {
          const o = est.get(p.chave);
          const sit = o ? o.status : "nao_registrada";
          if (fSit !== "todas" && sit !== fSit) return false;
          if (fResp.trim() && !norm(o?.responsavel ?? "").includes(norm(fResp.trim()))) return false;
          if (fDe || fAte) {
            if (!o) return false;
            const dia = new Date(o.atualizado_em).toLocaleDateString("sv-SE");
            if (fDe && dia < fDe) return false;
            if (fAte && dia > fAte) return false;
          }
          return true;
        });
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
            <Card className="flex flex-wrap items-end gap-2 p-3 text-xs">
              <label className="space-y-1"><span className="block text-muted-foreground">Situação</span>
                <select className="h-8 rounded-md border bg-background px-2" value={fSit} onChange={(e) => setFSit(e.target.value)}>
                  <option value="todas">Todas</option><option value="nao_registrada">Não registrada</option><option value="aberta">Aberta</option><option value="justificada">Justificada</option><option value="resolvida">Resolvida</option>
                </select></label>
              <label className="space-y-1"><span className="block text-muted-foreground">Responsável</span><Input className="h-8 w-44 text-xs" placeholder="Nome" value={fResp} onChange={(e) => setFResp(e.target.value)} /></label>
              <label className="space-y-1"><span className="block text-muted-foreground">Atualizada de</span><Input type="date" className="h-8 text-xs" value={fDe} onChange={(e) => setFDe(e.target.value)} /></label>
              <label className="space-y-1"><span className="block text-muted-foreground">até</span><Input type="date" className="h-8 text-xs" value={fAte} onChange={(e) => setFAte(e.target.value)} /></label>
              {(fSit !== "todas" || fResp || fDe || fAte) && <Button size="sm" variant="ghost" className="h-8" onClick={() => { setFSit("todas"); setFResp(""); setFDe(""); setFAte(""); }}>Limpar filtros</Button>}
              <span className="ml-auto text-muted-foreground">{visiveis.length} de {pend.length} pendência(s)</span>
            </Card>
            <Card className="p-0"><div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Gravidade</TableHead><TableHead>Tipo</TableHead><TableHead>Detalhe</TableHead><TableHead className="text-right">Esperado</TableHead><TableHead className="text-right">Apurado</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
              <TableBody>{visiveis.length === 0 && <TableRow><TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">Nenhuma pendência com esses filtros.</TableCell></TableRow>}{[...visiveis].sort((a, b) => (a.gravidade === b.gravidade ? a.tipo.localeCompare(b.tipo) : a.gravidade === "critica" ? -1 : 1)).map((p) => {
                const o = est.get(p.chave);
                return (
                  <TableRow key={p.chave} className="cursor-pointer" title="Clique para abrir a relação e tratar" onClick={(e) => { if ((e.target as HTMLElement).closest("input,button")) return; setAberta({ comp: c.id, p }); }}>
                    <TableCell><Badge variant={p.gravidade === "critica" ? "destructive" : "outline"}>{p.gravidade === "critica" ? "Crítica" : "Aviso"}</Badge></TableCell>
                    <TableCell className="text-sm">{p.tipo}</TableCell><TableCell className="text-sm text-primary underline-offset-2 hover:underline">{p.descricao}</TableCell>
                    <TableCell className="text-right">{p.esperado != null ? fmtBRL(p.esperado) : "—"}</TableCell><TableCell className="text-right">{p.apurado != null ? fmtBRL(p.apurado) : "—"}</TableCell>
                    <TableCell className="min-w-80">{situacao(o)}</TableCell>
                  </TableRow>
                );
              })}</TableBody>
            </Table></div></Card>
            {aberta?.comp === c.id && <DetalhePendencia pend={aberta.p} onClose={() => setAberta(null)}
              funcionarios={(d?.funcionarios ?? []).filter((x) => x.competencia_id === c.id)}
              comprovantes={(d?.comprovantes ?? []).filter((x) => x.competencia_id === c.id)}
              tomadorNome={(id) => (f.tom.data ?? []).find((t) => t.id === id)?.nome ?? "sem tomador"}
              tratativa={situacao(est.get(aberta.p.chave))} />}
          </div>
        );
      })}
    </div>
  );
}
