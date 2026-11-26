import { SoInternoDetalhado } from "@/components/abastecimento/SoInternoDetalhado";
import { ProdutoCelula } from "@/components/abastecimento/ProdutoClassificacao";
import { RegistroConferencia } from "@/components/abastecimento/RegistroConferencia";
import { nomeRh } from "@/lib/nome-rh";
import { useEffect, useMemo, useState } from "react";
import { RevalidarBotao, ConfirmacaoLinha, useRevalidacoes, PedidosExclusao, HistoricoRevalidacoes } from "@/components/abastecimento/ConferenciaAcoes";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileDown, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { SignaturePad } from "@/components/frota/SignaturePad";
import { useAuth } from "@/hooks/use-auth";
import { PADROES_CLASSIFICAVEIS, produtoPadrao } from "@/lib/produto-padrao";
import { useFilial } from "@/hooks/use-filial";
import { DECISAO_LABEL, ORIGEM_LABEL, STATUS_LABEL, validarDecisao, baldesEquivalentes, baldeEmLitros, type Decisao, type LinhaAnalise, type StatusLinha } from "@/lib/aprovacao-posto";
import { confirmar } from "@/components/Confirmar";
import { BotoesRelatorioDivergencias, useConferenciaFatura } from "@/components/abastecimento/RelatorioDivergencias";
import { aprovarPagamentoPosto } from "@/lib/aprovacao-posto.functions";
import { nfLiberaAprovacao } from "@/lib/nf-posto";
import { gerarPdfAprovacao, type ConteudoAprovacao } from "@/lib/aprovacao-posto-pdf";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const COR: Record<StatusLinha, "outline" | "secondary" | "destructive" | "default"> = {
  confere: "outline", divergente: "destructive", so_fatura: "destructive", fora_frota: "destructive", repetida: "destructive", incompleta: "secondary",
};

function baixar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Faturas de posto importadas: conferência fatura × planilha × motorista e aprovação de pagamento assinada pelo gerente geral ou admin. */
export function AprovacaoPagamento({ faturaInicial }: { faturaInicial?: string }) {
  const [aberta, setAberta] = useState<string | null>(null);
  useEffect(() => { if (faturaInicial) setAberta(faturaInicial); }, [faturaInicial]);
  const lista = useQuery({
    queryKey: ["aprovacoes-posto"],
    queryFn: async () => {
      const [{ data: fs, error }, { data: aps, error: e2 }] = await Promise.all([
        supabase.from("frota_faturas_posto").select("id,emitente_nome,emitente_cnpj,nota_fiscal,periodo_inicio,periodo_fim,total_valor,soma_linhas,qtd_linhas,created_at").order("created_at", { ascending: false }).limit(100),
        supabase.from("frota_fatura_aprovacoes").select("fatura_id,decisao,valor_aprovado,assinante_nome,assinado_em"),
      ]);
      if (error) throw error;
      if (e2) throw e2;
      const ap = new Map((aps ?? []).map((a) => [a.fatura_id, a]));
      return (fs ?? []).map((f) => ({ ...f, aprovacao: ap.get(f.id) ?? null }));
    },
  });
  return (
    <Card className="space-y-3 p-4">
      <div>
        <h3 className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-primary" />Conferência e aprovação de pagamento dos postos</h3>
        <p className="text-sm text-muted-foreground">
          Cada fatura importada é comparada linha a linha com a planilha do SharePoint e com os lançamentos dos motoristas. As inconsistências mostram o valor a contestar
          e o valor sugerido para pagar. O gerente geral ou o administrador assina o relatório de aprovação, que fica guardado sem possibilidade de alteração.
        </p>
      </div>
      {lista.error && <p className="text-sm text-destructive">{(lista.error as Error).message}</p>}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Posto</TableHead><TableHead>Período</TableHead><TableHead>NF</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Linhas</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {(lista.data ?? []).map((f) => (
              <TableRow key={f.id}>
                <TableCell className="text-sm font-medium">{f.emitente_nome ?? "—"}</TableCell>
                <TableCell className="text-xs">{fd(f.periodo_inicio)} a {fd(f.periodo_fim)}</TableCell>
                <TableCell className="text-xs">{f.nota_fiscal ?? "—"}</TableCell>
                <TableCell className="text-right text-xs">{brl(Number(f.total_valor ?? f.soma_linhas ?? 0))}</TableCell>
                <TableCell className="text-right text-xs">{f.qtd_linhas}</TableCell>
                <TableCell className="text-xs">{f.aprovacao
                  ? <Badge variant={f.aprovacao.decisao === "reprovado" ? "destructive" : "secondary"}>{DECISAO_LABEL[f.aprovacao.decisao as Decisao]} · {brl(Number(f.aprovacao.valor_aprovado))}</Badge>
                  : <Badge variant="outline">Aguardando assinatura</Badge>}</TableCell>
                <TableCell><Button size="sm" variant="outline" onClick={() => setAberta(f.id)}>{f.aprovacao ? "Ver relatório" : "Conferir e aprovar"}</Button></TableCell>
              </TableRow>
            ))}
            {!lista.isLoading && !lista.data?.length && <TableRow><TableCell colSpan={7} className="text-sm text-muted-foreground">Nenhuma fatura importada. Importe a fatura ou extrato do posto na aba Lançamentos.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      <ConferenciaDialog faturaId={aberta} onClose={() => setAberta(null)} />
    </Card>
  );
}

export function ConferenciaDialog({ faturaId, onClose }: { faturaId: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { hasRole, user } = useAuth();
  const { ativa, trocar } = useFilial();
  const assinar = useServerFn(aprovarPagamentoPosto);
  const [filtro, setFiltro] = useState<"problemas" | "todas">("problemas");
  const [decisao, setDecisao] = useState<Decisao | "">("");
  const [valor, setValor] = useState("");
  const [just, setJust] = useState("");
  const [nome, setNome] = useState("");
  const [cargo, setCargo] = useState("Gerente geral");
  const [senha, setSenha] = useState("");
  const [declaro, setDeclaro] = useState(false);
  const [assinatura, setAssinatura] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const q = useConferenciaFatura(faturaId);
  const revalidacoes = useRevalidacoes(faturaId);
  const a = q.data?.analise;
  const ap = q.data?.aprovacao;
  const conteudoAssinado = ap?.conteudo as unknown as ConteudoAprovacao | undefined;
  const mostrar = (conteudoAssinado?.analise ?? a);
  const linhas = useMemo(() => (mostrar?.linhas ?? []).filter((l) => filtro === "todas" || l.status !== "confere" || l.inconsistencias.length), [mostrar, filtro]);
  const gerente = hasRole("gerente_geral") || hasRole("admin");

  const escolher = (d: Decisao) => {
    setDecisao(d);
    if (!a) return;
    setValor(d === "reprovado" ? "0" : d === "aprovado" ? a.totais.fatura.toFixed(2) : a.totais.sugeridoAprovar.toFixed(2));
  };
  const v = Number(valor.replace(",", "."));
  const erroDecisao = decisao && a ? (!nfLiberaAprovacao(q.data?.fat.fatura.nf_situacao, decisao) ? "Anexe e confira a nota fiscal do posto (lista de faturas importadas › Nota fiscal) antes de aprovar. Só a reprovação dispensa a nota." : validarDecisao({ decisao, valorAprovado: v, justificativa: just }, a.totais)) : null;

  const enviar = async () => {
    if (!a || !q.data || !decisao) return;
    if (erroDecisao) return toast.error(erroDecisao);
    if (!assinatura) return toast.error("Assine no quadro.");
    if (!declaro) return toast.error("Confirme a declaração.");
    setEnviando(true);
    try {
      const r = await assinar({ data: {
        faturaId: q.data.fat.fatura.id, decisao, valorAprovado: v, sugeridoVisto: a.totais.sugeridoAprovar, justificativa: just.trim(),
        nome: nome.trim(), cargo: cargo.trim(), assinatura, senha, declaracao: true,
      } });
      window.__lovableEvents?.track?.("project.fatura_posto_aprovada", { decisao, divergentes: a.totais.qtd - a.totais.qtdConfere });
      toast.success(`Aprovação assinada. Código ${r.codigo}.`);
      setSenha("");
      qc.invalidateQueries({ queryKey: ["aprovacao-posto", faturaId] });
      qc.invalidateQueries({ queryKey: ["aprovacoes-posto"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setEnviando(false); }
  };

  const pdf = async () => {
    if (!q.data || !mostrar) return;
    const f = q.data.fat;
    const c: ConteudoAprovacao = conteudoAssinado ?? {
      fatura: { id: f.fatura.id, arquivo: f.fatura.arquivo_nome, posto: f.posto?.nome ?? f.fatura.emitente_nome, cnpj: f.fatura.emitente_cnpj, nota_fiscal: f.fatura.nota_fiscal, periodo_inicio: f.fatura.periodo_inicio, periodo_fim: f.fatura.periodo_fim },
      analise: mostrar,
    };
    baixar(await gerarPdfAprovacao(c, { hash: ap?.hash_sha256, assinatura: ap?.assinatura_imagem }), `aprovacao-posto-${fd(f.fatura.periodo_inicio).replaceAll("/", "-")}.pdf`);
  };

  return (
    <Dialog open={!!faturaId} onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="max-h-dialog overflow-y-auto sm:max-w-6xl">
        <DialogHeader><DialogTitle>Conferência da fatura {q.data?.fat.fatura.emitente_nome ? `— ${q.data.fat.fatura.emitente_nome}` : ""}</DialogTitle></DialogHeader>
        {ativa && !ap && (
          <div className="flex flex-wrap items-center gap-2 rounded border border-destructive/40 bg-destructive/5 p-2 text-sm">
            Com a filial <b>{ativa.nome}</b> no topo, lançamentos e veículos de outras filiais ficam de fora da conferência.
            <Button size="sm" variant="outline" onClick={() => trocar(null)}>Mostrar todas as filiais</Button>
          </div>
        )}
        {q.isLoading && <p className="text-sm text-muted-foreground">Conferindo…</p>}
        {q.error && <p className="text-sm text-destructive">{(q.error as Error).message}</p>}
        {mostrar && q.data && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Período {fd(q.data.fat.fatura.periodo_inicio)} a {fd(q.data.fat.fatura.periodo_fim)} · NF {q.data.fat.fatura.nota_fiscal ?? "—"} {q.data.fat.fatura.nf_situacao === "confere" ? "(conferida)" : q.data.fat.fatura.nf_situacao === "divergente" ? "(divergente)" : "(sem arquivo)"} · {q.data.fat.fatura.arquivo_nome}
              {conteudoAssinado && " · valores congelados no momento da assinatura"}
            </p>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
              <K l="Total da fatura" v={brl(mostrar.totais.fatura)} />
              <K l="Conferido" v={brl(mostrar.totais.conferido)} s={`${mostrar.totais.qtdConfere} de ${mostrar.totais.qtd} linhas`} />
              <K l="Divergente" v={brl(mostrar.totais.divergente)} alerta={mostrar.totais.divergente > 0} />
              <K l="Sem lançamento interno" v={brl(mostrar.totais.soFatura)} alerta={mostrar.totais.soFatura > 0} />
              <K l="Fora da frota / repetido" v={brl(mostrar.totais.foraFrota + mostrar.totais.repetida)} alerta={mostrar.totais.foraFrota + mostrar.totais.repetida > 0} />
              <K l="Com planilha" v={String(mostrar.totais.qtdComPlanilha)} s="linhas confirmadas pela planilha" />
              <K l="Com motorista" v={String(mostrar.totais.qtdComMotorista)} s="linhas confirmadas pelo QR" />
              <K l="Lançado e não faturado" v={String(mostrar.totais.qtdInterno)} alerta={mostrar.totais.qtdInterno > 0} />
              <K l="A contestar" v={brl(mostrar.totais.contestar)} alerta={mostrar.totais.contestar > 0} />
              <K l="Sugerido para pagar" v={brl(mostrar.totais.sugeridoAprovar)} destaque />
            </div>
            <RegistroConferencia faturaId={q.data.fat.fatura.id} nfPor={q.data.fat.fatura.nf_registrada_por ?? null} nfEm={q.data.fat.fatura.nf_registrada_em ?? null} nfSituacao={q.data.fat.fatura.nf_situacao ?? null} nfNumero={q.data.fat.fatura.nf_numero_doc ?? q.data.fat.fatura.nota_fiscal ?? null} assinante={ap?.assinante_nome ?? null} assinadoEm={ap?.assinado_em ?? null} />
            <HistoricoRevalidacoes registros={revalidacoes.data ?? []} />
            {mostrar.inconsistenciasGerais.length > 0 && (
              <Card className="space-y-1 border-destructive/40 p-3 text-sm">{mostrar.inconsistenciasGerais.map((g, i) => <div key={i}>• {g.motivo}</div>)}</Card>
            )}

            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h4 className="font-semibold">Abastecimentos da fatura</h4>
                <Select value={filtro} onValueChange={(x) => setFiltro(x as typeof filtro)}>
                  <SelectTrigger className="h-8 w-56"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="problemas">Só inconsistências</SelectItem><SelectItem value="todas">Todas as linhas</SelectItem></SelectContent>
                </Select>
                <span className="text-xs text-muted-foreground">{linhas.length} linha(s)</span>
                {!conteudoAssinado && faturaId && <RevalidarBotao faturaId={faturaId} />}
                {!conteudoAssinado && <LancarPelaFatura ids={(mostrar.linhas ?? []).filter((l) => l.status === "so_fatura" && l.item_id).map((l) => l.item_id!)} rotulo="Lançar todas sem lançamento" />}
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Produto (fornecedor → padrão)</TableHead><TableHead className="text-right">Fatura</TableHead><TableHead className="text-right">Planilha</TableHead><TableHead className="text-right">Motorista</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Contestar</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {linhas.map((l) => (
                      <TableRow key={l.linha}>
                        <TableCell className="text-xs">{l.linha}</TableCell>
                        <TableCell className="text-xs">{fd(l.data)}</TableCell>
                        <TableCell className="font-semibold">{l.placa}<ConfirmacaoLinha linha={l} registros={revalidacoes.data ?? []} /></TableCell>
                        <TableCell className="text-xs"><ProdutoCelula produto={l.produto} editavel={!conteudoAssinado} /></TableCell>
                        <TableCell className="text-right text-xs">{l.litros.toFixed(2)} L<div>{brl(l.valor)}</div></TableCell>
                        <TableCell className="text-right text-xs">{l.planilha ? <>{l.planilha.litros.toFixed(2)} L<div>{brl(l.planilha.valor_total)}</div></> : "—"}</TableCell>
                        <TableCell className="text-right text-xs">{l.motorista ? <>{l.motorista.litros.toFixed(2)} L<div>{brl(l.motorista.valor_total)}</div></> : "—"}</TableCell>
                        <TableCell className="max-w-md text-xs"><Badge variant={COR[l.status]}>{STATUS_LABEL[l.status]}</Badge>{l.inconsistencias.map((i, k) => <div key={k} className={i.severidade === "alta" ? "text-destructive" : "text-muted-foreground"}>{i.motivo}</div>)}{!conteudoAssinado && l.inconsistencias.some((i) => i.tipo === "balde_arla_pendente") && <EscolhaBalde l={l} onFeito={() => qc.invalidateQueries({ queryKey: ["aprovacao-posto", faturaId] })} />}{!conteudoAssinado && l.item_id && <EditarLinha l={l} />}{!conteudoAssinado && l.status === "so_fatura" && l.item_id && <div className="mt-1"><LancarPelaFatura ids={[l.item_id]} rotulo="Lançar pela fatura" /></div>}</TableCell>
                        <TableCell className="text-right text-xs font-semibold">{l.contestar ? brl(l.contestar) : "—"}</TableCell>
                      </TableRow>
                    ))}
                    {!linhas.length && <TableRow><TableCell colSpan={9} className="text-sm text-muted-foreground">Nenhuma inconsistência nas linhas da fatura.</TableCell></TableRow>}
                  </TableBody>
                </Table>
              </div>
            </div>

            {mostrar.soInterno.length > 0 && (
              <div>
                <h4 className="mb-1 font-semibold">Lançado internamente e não faturado pelo posto ({mostrar.soInterno.length})</h4>
                <p className="mb-2 text-xs text-muted-foreground">Não muda o valor desta fatura. Confirme com o posto se virá na próxima ou se o lançamento está errado.</p>
                <SoInternoDetalhado itens={mostrar.soInterno} {...(!conteudoAssinado && faturaId ? { faturaId } : {})} />
              </div>
            )}
            {faturaId && <PedidosExclusao faturaId={faturaId} assinada={!!ap} />}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <BotoesRelatorioDivergencias conferencia={q.data} />
              <Button size="sm" variant="outline" onClick={pdf}><FileDown className="mr-1 h-4 w-4" />{ap ? "Baixar relatório assinado (PDF)" : "Baixar prévia (PDF)"}</Button>
            </div>

            {ap ? (
              <Card className="space-y-1 p-3 text-sm">
                <div className="font-semibold">{DECISAO_LABEL[ap.decisao as Decisao]} — {brl(Number(ap.valor_aprovado))} (glosa {brl(Number(ap.valor_glosa))})</div>
                {ap.justificativa && <div>Justificativa: {ap.justificativa}</div>}
                <div className="text-muted-foreground">Assinado por {ap.assinante_nome} ({ap.assinante_cargo}) em {new Date(ap.assinado_em).toLocaleString("pt-BR")} · Código {ap.codigo_verificacao}</div>
                <div className="break-all text-xs text-muted-foreground">SHA-256: {ap.hash_sha256}</div>
              </Card>
            ) : !gerente ? (
              <Card className="p-3 text-sm text-muted-foreground">Aguardando a assinatura. Só o gerente geral ou o administrador pode aprovar o pagamento.</Card>
            ) : (
              <Card className="space-y-3 p-4">
                <h4 className="font-semibold">Aprovação do pagamento (gerente geral / admin)</h4>
                <div className="flex flex-wrap gap-2">
                  {(["aprovado", "aprovado_parcial", "reprovado"] as Decisao[]).map((d) => (
                    <Button key={d} size="sm" variant={decisao === d ? "default" : "outline"} onClick={() => escolher(d)}>{DECISAO_LABEL[d]}</Button>
                  ))}
                </div>
                {decisao && (
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1"><Label>Valor aprovado para pagamento (R$)</Label><Input value={valor} onChange={(e) => setValor(e.target.value)} disabled={decisao === "reprovado"} />
                      <p className="text-xs text-muted-foreground">Sugerido pela conferência: {brl(a!.totais.sugeridoAprovar)}</p></div>
                    <div className="space-y-1"><Label>Justificativa {decisao === "reprovado" || Math.abs(v - (a?.totais.sugeridoAprovar ?? 0)) > 0.005 ? "*" : "(opcional)"}</Label><Textarea rows={3} value={just} onChange={(e) => setJust(e.target.value)} /></div>
                    <div className="space-y-1"><Label>Nome completo *</Label><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder={user?.email ?? ""} /></div>
                    <div className="space-y-1"><Label>Cargo *</Label><Input value={cargo} onChange={(e) => setCargo(e.target.value)} /></div>
                    <div className="space-y-1 md:col-span-2"><Label>Assinatura *</Label><SignaturePad nome={nome} onChange={setAssinatura} /></div>
                    <div className="space-y-1"><Label>Sua senha de acesso (confirma a identidade) *</Label><Input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" /></div>
                    <label className="flex items-start gap-2 text-sm md:col-span-2"><Checkbox checked={declaro} onCheckedChange={(c) => setDeclaro(!!c)} />
                      Declaro que conferi a fatura com os lançamentos internos e autorizo o pagamento do valor acima ao posto.</label>
                    {erroDecisao && <p className="text-sm text-destructive md:col-span-2">{erroDecisao}</p>}
                    <div className="md:col-span-2"><Button onClick={enviar} disabled={enviando || !!erroDecisao || !nome.trim() || !senha}>{enviando ? "Assinando…" : "Assinar e registrar a aprovação"}</Button></div>
                  </div>
                )}
              </Card>
            )}
          </div>
        )}
      </PainelLateralContent>
    </Dialog>
  );
}

function K({ l, v, s, alerta, destaque }: { l: string; v: string; s?: string; alerta?: boolean; destaque?: boolean }) {
  return (
    <div className={`rounded border p-2 ${alerta ? "border-destructive" : ""} ${destaque ? "border-primary bg-primary/5" : ""}`}>
      <div className="text-xs text-muted-foreground">{l}</div>
      <div className="text-base font-bold text-primary">{v}</div>
      {s && <div className="text-xs text-muted-foreground">{s}</div>}
    </div>
  );
}

/** Arla em balde × litros: pede à pessoa como lançar. Litros = baldes × 20, R$/L = valor ÷ litros, valor total nunca muda. */
function EscolhaBalde({ l, onFeito }: { l: LinhaAnalise; onFeito: () => void }) {
  const [salvando, setSalvando] = useState(false);
  const interno = [l.planilha, l.motorista].find((x) => x && baldesEquivalentes(l.produto, l.litros, x.litros, l.valor, x.valor_total) != null) ?? null;
  if (!interno) return null;
  const baldes = baldesEquivalentes(l.produto, l.litros, interno.litros, l.valor, interno.valor_total)!;
  const b = baldeEmLitros(baldes, interno.valor_total);
  const precisaConverter = Math.abs(interno.litros - b.litros) > 0.05;
  const preco = b.precoLitro.toFixed(3).replace(".", ",");
  const escolher = async (emLitros: boolean) => {
    const msg = emLitros
      ? `Lançar em litros: ${baldes} balde(s) = ${b.litros} L × R$ ${preco}/L, total ${brl(b.valor)} (valor não muda).${precisaConverter ? ` O lançamento interno passa de ${interno.litros} L para ${b.litros} L.` : ""} Confirmar?`
      : `Manter o lançamento interno como está (${interno.litros} L, ${brl(interno.valor_total)})? A fatura veio em balde.`;
    if (!(await confirmar(msg))) return;
    setSalvando(true);
    const motivo = emLitros ? `Balde Arla — ${baldes} balde(s) de 20 L lançado(s) em litros (${b.litros} L × R$ ${preco}/L).` : `Balde Arla — mantido como está (${interno.litros} L).`;
    const { error } = emLitros && precisaConverter
      ? await supabase.rpc("abastecimento_ajustar", { _id: interno.id, _litros: b.litros, _valor: null as unknown as number, _combustivel: null as unknown as string, _excluir: false, _regra: "balde_arla", _motivo: motivo, _confianca: "alta" })
      : await supabase.rpc("abastecimento_manter", { _id: interno.id, _motivo: motivo });
    setSalvando(false);
    if (error) { toast.error(error.message); return; }
    toast.success(emLitros ? `Lançado em litros: ${b.litros} L × R$ ${preco}/L.` : "Mantido como está.");
    onFeito();
  };
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      <Button size="sm" className="h-7 text-xs" disabled={salvando} onClick={() => escolher(true)}>Lançar em litros ({b.litros} L × R$ {preco})</Button>
      {precisaConverter && <Button size="sm" variant="outline" className="h-7 text-xs" disabled={salvando} onClick={() => escolher(false)}>Manter como está</Button>}
    </div>
  );
}

/** Lança no sistema os abastecimentos que só vieram na fatura: atualiza média, histórico e km do veículo (km suspeito não sobe o hodômetro). */
function LancarPelaFatura({ ids, rotulo }: { ids: string[]; rotulo: string }) {
  const qc = useQueryClient();
  const [salvando, setSalvando] = useState(false);
  if (!ids.length) return null;
  const lancar = async () => {
    if (!(await confirmar(`Lançar ${ids.length} abastecimento(s) no sistema com os dados da fatura (placa, data, km, litros, produto e valor)? A média, o histórico e o km do veículo serão atualizados.`))) return;
    setSalvando(true);
    const { data, error } = await supabase.rpc("abastecimento_lancar_pela_fatura", { _itens: ids });
    setSalvando(false);
    if (error) { toast.error(error.message); return; }
    const r = (data ?? {}) as { inseridos?: number; ligados?: number; completados?: number; ignorados?: number; km_suspeito?: number };
    toast.success(`Lançados: ${r.inseridos ?? 0}. Já existiam e foram ligados: ${r.ligados ?? 0}.${r.completados ? ` Cadastros completados com dados da fatura: ${r.completados}.` : ""}${r.ignorados ? ` Não lançados (placa fora da frota ou linha incompleta): ${r.ignorados}.` : ""}${r.km_suspeito ? ` Km suspeito (hodômetro não mudou): ${r.km_suspeito}.` : ""}`);
    window.__lovableEvents?.track?.("project.fatura_posto_lancado", { qtd: r.inseridos ?? 0 });
    qc.invalidateQueries();
  };
  return <Button size="sm" variant="outline" className="h-7 text-xs" disabled={salvando} onClick={lancar}>{salvando ? "Lançando…" : `${rotulo}${ids.length > 1 ? ` (${ids.length})` : ""}`}</Button>;
}

/** Corrige placa, quantidade, unidade e valor de uma linha da fatura; o lançamento do sistema passa a seguir a linha corrigida (com registro). */
function EditarLinha({ l }: { l: LinhaAnalise }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [placa, setPlaca] = useState(l.placa);
  const [qtd, setQtd] = useState(String(l.litros));
  const [unidade, setUnidade] = useState<"litro" | "balde">("litro");
  const [valor, setValor] = useState(l.valor.toFixed(2));
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const { hasRole } = useAuth();
  const avancado = hasRole("admin") || hasRole("gerente_geral");
  const combOrig = produtoPadrao(l.produto) ?? "";
  const [km, setKm] = useState(l.km != null ? String(l.km) : "");
  const [comb, setComb] = useState<string>(combOrig);
  const kmMudou = avancado && km.trim() !== "" && Number(km) !== l.km;
  const combMudou = avancado && comb !== "" && comb !== combOrig;
  const n = (x: string) => Number(x.replace(",", "."));
  const litros = unidade === "balde" ? baldeEmLitros(n(qtd), n(valor)).litros : n(qtd);
  const pl = litros > 0 ? n(valor) / litros : 0;
  const salvar = async () => {
    if (!(litros > 0) || !(n(valor) >= 0)) return toast.error("Confira quantidade e valor.");
    if (!motivo.trim()) return toast.error("Informe o motivo.");
    if (kmMudou && !(Number.isInteger(Number(km)) && Number(km) > 0)) return toast.error("Km inválido.");
    if (!(await confirmar(`Gravar ${placa.toUpperCase()} · ${litros} L × R$ ${pl.toFixed(3).replace(".", ",")}/L = ${brl(n(valor))}${kmMudou ? ` · km ${km}` : ""}${combMudou ? ` · ${comb}` : ""}? O lançamento do sistema passa a ser este, e média, histórico e km do veículo são atualizados.`))) return;
    setSalvando(true);
    const { data, error } = await supabase.rpc("abastecimento_editar_linha_fatura", { _item: l.item_id!, _placa: placa, _quantidade: n(qtd), _unidade: unidade, _valor: n(valor), _motivo: motivo.trim() });
    if (error) { setSalvando(false); toast.error(error.message); return; }
    if (kmMudou || combMudou) {
      const e2 = await supabase.rpc("abastecimento_editar_km_combustivel_fatura", { _item: l.item_id!, _km: kmMudou ? Number(km) : null, _combustivel: combMudou ? comb : null, _motivo: motivo.trim() } as never);
      if (e2.error) { setSalvando(false); toast.error(`Placa/litros/valor salvos, mas km/combustível não: ${e2.error.message}`); qc.invalidateQueries(); return; }
    }
    setSalvando(false);
    const r = (data ?? {}) as { acao?: string; inseridos?: number; ligados?: number };
    toast.success(r.acao === "corrigido" ? "Linha e lançamento do sistema corrigidos." : r.inseridos ? "Linha corrigida e lançada no sistema." : r.ligados ? "Linha corrigida e ligada ao lançamento existente." : "Linha corrigida.");
    window.__lovableEvents?.track?.("project.fatura_posto_linha_editada", { acao: r.acao ?? "" });
    setAberto(false);
    qc.invalidateQueries();
  };
  return (
    <>
      <div className="mt-1"><Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setAberto(true)}>Editar linha</Button></div>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader><DialogTitle>Editar linha {l.linha} da fatura</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">Original: {l.placa} · {l.litros.toFixed(2)} L · {brl(l.valor)}{l.km != null ? ` · km ${l.km}` : ""}{l.produto ? ` · ${l.produto}` : ""}. A linha original do fornecedor fica guardada no histórico.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Placa</Label><Input value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} /></div>
            <div className="space-y-1"><Label>Unidade</Label>
              <Select value={unidade} onValueChange={(x) => setUnidade(x as "litro" | "balde")}><SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="litro">Litros</SelectItem><SelectItem value="balde">Balde de 20 L (Arla)</SelectItem></SelectContent></Select></div>
            <div className="space-y-1"><Label>Quantidade {unidade === "balde" ? "(baldes)" : "(litros)"}</Label><Input inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} /></div>
            <div className="space-y-1"><Label>Valor total (R$)</Label><Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
            {avancado && <div className="space-y-1"><Label>Km (hodômetro)</Label><Input inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, ""))} /></div>}
            {avancado && <div className="space-y-1"><Label>Combustível</Label>
              <Select value={comb} onValueChange={setComb}><SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>{PADROES_CLASSIFICAVEIS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select></div>}
            {!avancado && <p className="text-xs text-muted-foreground sm:col-span-2">Km e combustível só podem ser corrigidos por admin ou gerente geral.</p>}
            <div className="space-y-1 sm:col-span-2"><Label>Motivo *</Label><Textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></div>
          </div>
          <p className="text-sm">Fica lançado: <b>{litros > 0 ? litros : "—"} L</b> × <b>R$ {litros > 0 ? pl.toFixed(3).replace(".", ",") : "—"}/L</b> = <b>{brl(n(valor) || 0)}</b></p>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setAberto(false)}>Cancelar</Button><Button disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar correção"}</Button></div>
        </DialogContent>
      </Dialog>
    </>
  );
}
