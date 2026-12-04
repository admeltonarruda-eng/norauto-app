import { createFileRoute } from "@tanstack/react-router";
import { notasEmitidasQuery } from "@/components/financeiro/notas-emitidas";
import { ExperienciaFinanceiro } from "@/components/financeiro/DemonstracaoFinanceiro";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Eye, FileDown } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { exportarDados, gerarPdfDados } from "@/lib/exportar-dados";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { brl, dataBr, mesBr as mesCurto, useFinanceiro } from "@/components/financeiro/dados";
import { Estado, Kpi } from "@/components/financeiro/ui";
import { AgendaPlanilha } from "@/components/financeiro/Agenda";
import { empresaDoContrato, faixaAgenda, notasCitadas } from "@/lib/fluxo-caixa";

export const Route = createFileRoute("/_app/financeiro/receber")({
  component: ContasReceber,
  head: () => ({
    meta: [
      { title: "Contas a receber | Norauto" },
      { name: "description", content: "Recebimentos previstos no fluxo de caixa e notas emitidas no faturamento conferidas com o que já entrou na planilha." },
      { property: "og:title", content: "Contas a receber | Norauto" },
      { property: "og:description", content: "Previsões de recebimento e notas emitidas ainda sem entrada no caixa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function ContasReceber() {
  return <ExperienciaFinanceiro tela="receber"><ContasReceberReal /></ExperienciaFinanceiro>;
}

function ContasReceberReal() {
  const f = useFinanceiro();
  const nfs = useQuery(notasEmitidasQuery());
  const carregando = f.carregando || nfs.isPending;
  const erro = f.erro || nfs.error;
  const disponivel = !carregando && !erro;
  const conferirDisponibilidade = () => {
    if (disponivel) return true;
    toast.error("Aguarde o carregamento completo do caixa e das notas, ou tente novamente após a falha.");
    return false;
  };
  const r = useMemo(() => {
    // Recebimentos da planilha por número de nota citado na descrição.
    const recebidas = new Map<string, { data: string; valor: number }>();
    for (const l of f.todos) {
      if (l.tipo !== "entrada" || l.data > f.hoje) continue;
      for (const n of notasCitadas(l.descricao)) if (!recebidas.has(`${l.empresa}|${n}`)) recebidas.set(`${l.empresa}|${n}`, { data: l.data, valor: l.valor });
    }
    const linhas = (nfs.data ?? []).map((c) => {
      const ct = c.contracts as { numero_contrato: string; contratada: string; empresa_norauto: string | null } | null;
      const emp = empresaDoContrato(ct?.empresa_norauto ?? null);
      const num = c.documento_numero ? String(Number(String(c.documento_numero).replace(/\D/g, "")) || c.documento_numero) : null;
      const rec = num ? recebidas.get(`${emp}|${num}`) ?? (emp ? undefined : recebidas.get(`NRT|${num}`) ?? recebidas.get(`LOG|${num}`)) : undefined;
      return { c, ct, emp, num, rec, pago: !!c.pago_em || !!rec };
    }).filter((x) => f.empresa === "TODAS" || !x.emp || x.emp === f.empresa);
    const abertas = linhas.filter((x) => !x.pago);
    const vencidas = abertas.filter((x) => x.c.vencimento && x.c.vencimento < f.hoje);
    // Posição no fim do mês anterior, recalculada com as mesmas notas (emitida até a data, sem recebimento até a data).
    const ini = `${f.hoje.slice(0, 7)}-01`; const dAnt = new Date(`${ini}T12:00:00Z`); dAnt.setUTCDate(0); const D = dAnt.toISOString().slice(0, 10);
    const primeira = f.todos.reduce<string | undefined>((m, l) => (!m || l.data < m ? l.data : m), undefined);
    const temBase = !!primeira && primeira <= D;
    const emitidasAnt = linhas.filter((x) => String(x.c.nf_emitida_em).slice(0, 10) <= D);
    const abertasAnt = emitidasAnt.filter((x) => !((x.c.pago_em && String(x.c.pago_em).slice(0, 10) <= D) || (x.rec && x.rec.data <= D)));
    const vencAnt = abertasAnt.filter((x) => x.c.vencimento && x.c.vencimento < D);
    const soma = (xs: typeof linhas) => xs.reduce((a, x) => a + Number(x.c.valor_faturado ?? 0), 0);
    const ant = temBase ? { data: D, n: emitidasAnt.length, aberto: soma(abertasAnt), nAberto: abertasAnt.length, vencido: soma(vencAnt), nVenc: vencAnt.length } : null;
    return { ant, D, linhas, abertas, vencidas, totalAberto: abertas.reduce((a, x) => a + Number(x.c.valor_faturado ?? 0), 0), totalVencido: vencidas.reduce((a, x) => a + Number(x.c.valor_faturado ?? 0), 0) };
  }, [nfs.data, f.todos, f.hoje, f.empresa]);

  const carteira = usePaginacao(r.linhas);

  const opcoesComparacoes = () => {
    const per = { atual: `Hoje (${dataBr(f.hoje)})`, ant: `Fim do mês anterior (${dataBr(r.D)})` };
    const linha = (indicador: string, atual: number, anterior: number | null | undefined, moeda: boolean, regra: string) => ({
      indicador, periodoAtual: per.atual, atual: moeda ? brl(atual) : atual.toLocaleString("pt-BR"), periodoAnterior: per.ant,
      anterior: anterior == null ? "Sem base de comparação" : moeda ? brl(anterior) : anterior.toLocaleString("pt-BR"),
      diferenca: anterior == null ? "—" : moeda ? brl(atual - anterior) : (atual - anterior).toLocaleString("pt-BR"), regra,
    });
    const linhas = [
      linha("Notas emitidas acompanhadas", r.linhas.length, r.ant?.n, false, "Anterior = notas com NF emitida até a data de corte. Sem lançamentos da planilha até essa data, não há base."),
      linha("Sem recebimento encontrado", r.totalAberto, r.ant?.aberto, true, "Anterior = notas emitidas até a data de corte sem pagamento registrado nem entrada na planilha até essa data."),
      linha("Vencidas sem recebimento", r.totalVencido, r.ant?.vencido, true, "Anterior = das notas sem recebimento na data de corte, as que já tinham vencimento antes dela."),
    ];
    // Notas que compõem cada indicador: hoje e na data de corte (mesmos critérios do cálculo).
    const D = r.D;
    const recebidaAte = (x: (typeof r.linhas)[number], d: string) => (x.c.pago_em && String(x.c.pago_em).slice(0, 10) <= d) || (x.rec && x.rec.data <= d);
    const status = (x: (typeof r.linhas)[number]) => x.c.pago_em ? `Recebida ${dataBr(String(x.c.pago_em).slice(0, 10))} (Faturamento)` : x.rec ? `Recebida ${dataBr(x.rec.data)} (planilha, ${brl(x.rec.valor)})` : "Sem recebimento";
    const emitAnt = (x: (typeof r.linhas)[number]) => String(x.c.nf_emitida_em).slice(0, 10) <= D;
    const abertaAnt = (x: (typeof r.linhas)[number]) => emitAnt(x) && !recebidaAte(x, D);
    const vencAnt = (x: (typeof r.linhas)[number]) => abertaAnt(x) && !!x.c.vencimento && x.c.vencimento < D;
    const colNotas = [
      { titulo: "Nota", valor: (x: any) => x.num ?? x.c.documento_numero ?? "—" }, { titulo: "Cliente · contrato", valor: (x: any) => `${x.ct?.contratada ?? "—"} · ${x.ct?.numero_contrato ?? "—"}` },
      { titulo: "Competência", valor: (x: any) => x.c.competencia ? mesCurto(x.c.competencia) : "—" }, { titulo: "Emissão", valor: (x: any) => x.c.nf_emitida_em ? dataBr(String(x.c.nf_emitida_em).slice(0, 10)) : "—" },
      { titulo: "Vencimento", valor: (x: any) => x.c.vencimento ? dataBr(x.c.vencimento) : "—" }, { titulo: "Status de recebimento", valor: status },
      { titulo: "Valor usado", valor: (x: any) => (x.c.valor_faturado == null ? "— (sem valor; soma R$ 0,00)" : brl(Number(x.c.valor_faturado))), alinhamento: "right" as const },
      { titulo: "Conta hoje", valor: (x: any) => (x._hoje ? "Sim" : "Não") }, { titulo: `Conta em ${dataBr(D)}`, valor: (x: any) => (x._ant ? "Sim" : "Não") },
    ];
    const sec = (titulo: string, hoje: (x: any) => boolean, ant: (x: any) => boolean) => ({ titulo, colunas: colNotas,
      linhas: r.linhas.filter((x) => hoje(x) || (r.ant && ant(x))).map((x) => ({ ...x, _hoje: hoje(x), _ant: !!r.ant && ant(x) })) });
    const abertaHoje = (x: any) => !x.pago;
    const secoes = [
      sec("Notas emitidas acompanhadas", () => true, emitAnt),
      sec("Sem recebimento encontrado", abertaHoje, abertaAnt),
      sec("Vencidas sem recebimento", (x: any) => abertaHoje(x) && !!x.c.vencimento && x.c.vencimento < f.hoje, vencAnt),
    ];
    return { assunto: "Comparações Contas a receber", titulo: "Comparações dos indicadores · Contas a receber", modulo: "Financeiro", formato: "pdf" as const,
      periodo: `${dataBr(r.D)} × ${dataBr(f.hoje)}`, filtros: [`Empresa: ${f.empresa === "TODAS" ? "Consolidado" : f.empresa}`], linhas,
      colunas: [{ titulo: "Indicador", chave: "indicador" }, { titulo: "Período atual", chave: "periodoAtual" }, { titulo: "Valor atual", chave: "atual", alinhamento: "right" as const },
        { titulo: "Período anterior", chave: "periodoAnterior" }, { titulo: "Valor anterior", chave: "anterior", alinhamento: "right" as const },
        { titulo: "Diferença", chave: "diferenca", alinhamento: "right" as const }, { titulo: "Regra", chave: "regra" }], secoes };
  };
  // Aviso: notas sem valor faturado somam R$ 0,00 nos indicadores em reais (contagem de notas não é afetada).
  const avisoSemValor = () => {
    const sv = (x: (typeof r.linhas)[number]) => x.c.valor_faturado == null;
    const nAberto = r.abertas.filter(sv).length, nVenc = r.vencidas.filter(sv).length, nTotal = r.linhas.filter(sv).length;
    if (!nTotal) return null;
    const afetados = [nAberto && `Sem recebimento encontrado (${nAberto} nota(s))`, nVenc && `Vencidas sem recebimento (${nVenc} nota(s))`].filter(Boolean);
    return `${nTotal} nota(s) estão sem valor faturado e entram como R$ 0,00. Indicadores que podem estar subavaliados (hoje e/ou em ${dataBr(r.D)}): ${afetados.length ? afetados.join("; ") : "nenhum em aberto hoje, mas a comparação de " + dataBr(r.D) + " pode ser afetada"}. "Notas emitidas acompanhadas" é contagem e não é afetado. Exportar mesmo assim?`;
  };
  // Notas sem valor e os indicadores (hoje / data de corte) que cada uma pode afetar.
  const notasSemValor = () => {
    const D = r.D;
    const rec = (x: (typeof r.linhas)[number]) => (x.c.pago_em && String(x.c.pago_em).slice(0, 10) <= D) || (x.rec && x.rec.data <= D);
    return r.linhas.filter((x) => x.c.valor_faturado == null).map((x) => {
      const abertaAnt = String(x.c.nf_emitida_em).slice(0, 10) <= D && !rec(x);
      const afeta = [
        !x.pago && "Sem recebimento (hoje)", abertaAnt && `Sem recebimento (${dataBr(D)})`,
        !x.pago && x.c.vencimento && x.c.vencimento < f.hoje && "Vencidas (hoje)", abertaAnt && x.c.vencimento && x.c.vencimento < D && `Vencidas (${dataBr(D)})`,
      ].filter(Boolean) as string[];
      return { nota: x.num ?? x.c.documento_numero ?? "—", cliente: x.ct?.contratada ?? "—", contrato: x.ct?.numero_contrato ?? "—", vencimento: x.c.vencimento, afeta };
    });
  };
  const [confirmando, setConfirmando] = useState<ReturnType<typeof notasSemValor> | null>(null);
  const [verNotas, setVerNotas] = useState(false);
  const notasConfirmacao = usePaginacao(confirmando ?? []);
  const exportarComparacoes = async () => {
    if (!conferirDisponibilidade()) return;
    const sv = notasSemValor();
    if (sv.length) { setVerNotas(false); setConfirmando(sv); return; }
    void exportarDados(opcoesComparacoes());
  };
  const confirmarExportacao = async () => {
    if (!conferirDisponibilidade()) return;
    const sv = confirmando ?? [];
    const indicadores = [...new Set(sv.flatMap((n) => n.afeta))];
    const { error } = await supabase.from("fin_export_confirmacoes").insert({ relatorio: "Comparações Contas a receber (PDF)", empresa: f.empresa, notas_sem_valor: sv.length, indicadores, notas: sv as never });
    if (error) { toast.error("Não foi possível registrar a confirmação; a exportação não foi feita."); return; }
    setConfirmando(null);
    void exportarDados(opcoesComparacoes());
  };

  const [previa, setPrevia] = useState<string | null>(null);
  const abrirPrevia = async () => { if (!conferirDisponibilidade()) return; const { blob } = await gerarPdfDados(opcoesComparacoes()); setPrevia(URL.createObjectURL(blob)); };
  const fecharPrevia = () => { if (previa) URL.revokeObjectURL(previa); setPrevia(null); };

  return (
    <Estado carregando={carregando} erro={erro} vazio={!f.todos.length && !nfs.data?.length} onRetry={() => { f.refetch(); void nfs.refetch(); }}>
      <div className="space-y-4">
        <AgendaPlanilha tipo="entrada" />
        <Card className="space-y-3 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div>
            <p className="text-sm font-semibold">Notas emitidas no faturamento × recebimento no caixa</p>
            <p className="text-xs text-muted-foreground">Uma nota conta como recebida quando a planilha tem uma entrada citando o número dela (ex.: "NF 3520") ou quando o pagamento foi registrado no Faturamento.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => void abrirPrevia()}><Eye className="mr-1 h-4 w-4" />Prévia do PDF</Button>
            <Button size="sm" variant="outline" onClick={() => void exportarComparacoes()}><FileDown className="mr-1 h-4 w-4" />Exportar comparações (PDF)</Button>
          </div></div>
          <Dialog open={!!confirmando} onOpenChange={(o) => { if (!o) setConfirmando(null); }}>
            <DialogContent className="sm:max-w-4xl">
              <DialogHeader><DialogTitle>Notas sem valor faturado</DialogTitle></DialogHeader>
              <p className="text-sm">{avisoSemValor()?.replace(" Exportar mesmo assim?", "")}</p>
              <Button variant="link" className="h-auto justify-start p-0" aria-expanded={verNotas} onClick={() => setVerNotas((v) => !v)}>{verNotas ? "Ocultar" : "Ver"} as {confirmando?.length} nota(s) sem valor</Button>
              {verNotas && (
                <div className="max-h-[45vh] overflow-auto rounded-md border">
                  <Table>
                    <TableHeader><TableRow><TableHead>Nota</TableHead><TableHead>Cliente · contrato</TableHead><TableHead>Vencimento</TableHead><TableHead className="min-w-48">Pode afetar</TableHead></TableRow></TableHeader>
                    <TableBody>{notasConfirmacao.itens.map((n, i) => (
                      <TableRow key={i}><TableCell>{n.nota}</TableCell><TableCell>{n.cliente} · {n.contrato}</TableCell><TableCell>{n.vencimento ? dataBr(n.vencimento) : "—"}</TableCell>
                        <TableCell>{n.afeta.length ? n.afeta.join("; ") : "Nenhum indicador em reais (já recebida)"}</TableCell></TableRow>))}</TableBody>
                  </Table>
                  <Paginacao {...notasConfirmacao} />
                </div>
              )}
              <p className="text-xs text-muted-foreground">Ao confirmar, seu nome, a data e a hora ficam registrados junto com a lista dessas notas.</p>
              <DialogFooter><Button variant="outline" onClick={() => setConfirmando(null)}>Cancelar</Button><Button onClick={() => void confirmarExportacao()}>Confirmar e exportar</Button></DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog open={!!previa} onOpenChange={(o) => { if (!o) fecharPrevia(); }}>
            <DialogContent className="max-w-5xl">
              <DialogHeader><DialogTitle>Prévia · Comparações de Contas a receber</DialogTitle></DialogHeader>
              {avisoSemValor() && <p role="note" className="rounded-md border border-attention/40 bg-attention/10 p-2 text-xs">{avisoSemValor()!.replace(" Exportar mesmo assim?", "")}</p>}
              {previa && <iframe title="Prévia do PDF" src={previa} className="h-[70vh] w-full rounded-md border" />}
              <DialogFooter><Button variant="outline" onClick={fecharPrevia}>Fechar</Button><Button onClick={async () => { fecharPrevia(); await exportarComparacoes(); }}><FileDown className="mr-1 h-4 w-4" />Exportar</Button></DialogFooter>
            </DialogContent>
          </Dialog>
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi titulo="Notas emitidas acompanhadas" valor={r.linhas.length} periodo={`até ${dataBr(f.hoje)}`} fonte="Faturamento × fluxo de caixa" comparacao={{ atual: r.linhas.length, anterior: r.ant?.n ?? null, rotulo: `vs ${dataBr(r.D)}`, formato: (n) => n.toLocaleString("pt-BR"), melhorQuando: "neutro", periodoAtual: `Hoje (${dataBr(f.hoje)})`, periodoAnterior: `Fim do mês anterior (${dataBr(r.D)})`, regra: "Anterior = notas com NF emitida até a data de corte. Sem lançamentos da planilha até essa data, não há base." }} />
            <Kpi titulo="Sem recebimento encontrado" valor={brl(r.totalAberto)} periodo={`até ${dataBr(f.hoje)}`} fonte="Faturamento × fluxo de caixa" comparacao={{ atual: r.totalAberto, anterior: r.ant?.aberto ?? null, rotulo: `vs ${dataBr(r.D)}`, formato: brl, melhorQuando: "menor", periodoAtual: `Hoje (${dataBr(f.hoje)})`, periodoAnterior: `Fim do mês anterior (${dataBr(r.D)})`, regra: "Anterior = notas emitidas até a data de corte sem pagamento registrado nem entrada na planilha até essa data." }} sub={`${r.abertas.length} nota(s)`} tom={r.abertas.length ? "atencao" : "bom"} />
            <Kpi titulo="Vencidas sem recebimento" valor={brl(r.totalVencido)} periodo={`até ${dataBr(f.hoje)}`} fonte="Faturamento × fluxo de caixa" comparacao={{ atual: r.totalVencido, anterior: r.ant?.vencido ?? null, rotulo: `vs ${dataBr(r.D)}`, formato: brl, melhorQuando: "menor", periodoAtual: `Hoje (${dataBr(f.hoje)})`, periodoAnterior: `Fim do mês anterior (${dataBr(r.D)})`, regra: "Anterior = das notas sem recebimento na data de corte, as que já tinham vencimento antes dela." }} sub={`${r.vencidas.length} nota(s)`} tom={r.vencidas.length ? "ruim" : "bom"} />
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead>Nota</TableHead><TableHead>Emissão</TableHead><TableHead>Vencimento</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
              <TableBody>
                {carteira.itens.map(({ c, ct, emp, num, rec, pago }) => {
                  const fx = c.vencimento ? faixaAgenda(c.vencimento, f.hoje) : null;
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="text-xs">{ct?.contratada ?? "—"}<div className="text-2xs text-muted-foreground">{ct?.numero_contrato} · {emp ?? "?"}</div></TableCell>
                      <TableCell className="text-xs">{c.documento_tipo ?? "NF"} {num ?? "—"}</TableCell>
                      <TableCell className="text-xs">{dataBr(c.nf_emitida_em)}</TableCell>
                      <TableCell className="text-xs">{dataBr(c.vencimento)}</TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{c.valor_faturado != null ? brl(Number(c.valor_faturado)) : "—"}</TableCell>
                      <TableCell className="text-xs">
                        {pago ? <Badge variant="secondary">Recebida {rec ? `em ${dataBr(rec.data)} (${brl(rec.valor)})` : `em ${dataBr(c.pago_em)}`}</Badge>
                          : fx === "vencido" ? <Badge variant="destructive">Vencida</Badge> : <Badge variant="outline">A receber</Badge>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Paginacao {...carteira} />
            {!r.linhas.length && <p className="p-4 text-sm text-muted-foreground">Nenhuma nota emitida registrada no Faturamento.</p>}
          </div>
        </Card>
      </div>
    </Estado>
  );
}
