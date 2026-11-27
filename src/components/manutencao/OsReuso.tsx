// Reaproveitamento em 30 dias: orçamento, ordem de compra aprovada e fotos das peças da última O.S. do mesmo
// modelo + plano. Regras e aprendizado em `os-reuso` (browser-safe); o banco confere as travas ao aplicar.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Info, Loader2, Recycle, Undo2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCadastrosOs } from "@/components/manutencao/CadastrosOs";
import { BUCKET_OS, useAnexosOs } from "@/components/manutencao/OsCompra";
import type { OsRow } from "@/components/manutencao/shared";
import {
  REGRAS_TEXTO, REUSO, ROTULO_ACAO, aprendizado, chaveReuso, decidirReuso, escolherOrigem,
  type AcaoReuso, type CandidatoReuso, type Motivo, type RegistroReuso,
} from "@/lib/os-reuso";

type DecisaoRow = RegistroReuso & {
  id: string; origem_numero: number | null; decisao: string; motivos: Motivo[]; justificativa: string | null; valor: number | null;
  usuario_nome: string | null; os: { numero: number } | null;
};

const brl = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const dh = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const normNome = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();

export function chaveHistoricoReuso(chave: string) { return ["manut-os-reuso-hist", chave] as const; }

function MotivoLinha({ m }: { m: Motivo }) {
  const Icone = m.efeito === "ok" ? CheckCircle2 : m.efeito === "descartar" ? XCircle : m.efeito === "confirmar" ? AlertTriangle : Info;
  const cor = m.efeito === "ok" ? "text-success" : m.efeito === "descartar" ? "text-destructive" : m.efeito === "confirmar" ? "text-warning-foreground" : "text-muted-foreground";
  return <li className="flex gap-1.5 text-xs"><Icone className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${cor}`} /><span>{m.texto}</span></li>;
}

/** Copia para a pasta desta O.S. os arquivos que vieram da origem (se falhar, continua lendo o da origem). */
async function trazerArquivos(osId: string, fotos: { id: string; path: string }[], orcamentoId: string) {
  const fora = (p: string | null | undefined) => !!p && !p.startsWith(`${osId}/`);
  await Promise.all(fotos.filter((x) => fora(x.path)).map(async (f) => {
    const dest = `${osId}/fotos/reuso-${crypto.randomUUID()}.${f.path.split(".").pop() ?? "jpg"}`;
    const c = await supabase.storage.from(BUCKET_OS).copy(f.path, dest);
    if (!c.error) await supabase.from("manut_os_fotos").update({ arquivo_path: dest }).eq("id", f.id);
  }));
  const { data: o } = await supabase.from("manut_os_orcamentos").select("arquivo_path").eq("id", orcamentoId).maybeSingle();
  if (o?.arquivo_path && fora(o.arquivo_path)) {
    const dest = `${osId}/orcamentos/reuso-${crypto.randomUUID()}.${o.arquivo_path.split(".").pop() ?? "pdf"}`;
    const c = await supabase.storage.from(BUCKET_OS).copy(o.arquivo_path, dest);
    if (!c.error) await supabase.from("manut_os_orcamentos").update({ arquivo_path: dest }).eq("id", orcamentoId);
  }
}

export function ReusoOrcamentoOs({ os, modelo, fechada }: { os: OsRow; modelo: string | null; fechada: boolean }) {
  const qc = useQueryClient();
  const { user, isAnyRole } = useAuth();
  const { orcamentos } = useAnexosOs(os.id);
  const cadastros = useCadastrosOs();
  const chave = chaveReuso(modelo, os.planos);
  const orcs = orcamentos.data ?? [];
  const reusado = orcs.find((o) => o.reuso_origem_orcamento);
  const pode = !!user && (user.id === os.created_by || isAnyRole(["admin", "gerente_geral", "gestor"]));
  const [aberto, setAberto] = useState(false);
  const [trabalhando, setTrabalhando] = useState(false);
  const [dialogo, setDialogo] = useState<null | "descartar" | "desfazer">(null);
  const [motivo, setMotivo] = useState("");
  const tentou = useRef<string | null>(null);

  // Candidatos: orçamentos aprovados de preventivas recentes (o modelo/plano é filtrado nas regras).
  const candidatos = useQuery({
    queryKey: ["manut-os-reuso-cand", os.id, chave],
    enabled: os.tipo === "preventiva",
    staleTime: 30_000,
    queryFn: async () => {
      const desde = new Date(Date.now() - 90 * 86_400_000).toISOString();
      const { data, error } = await supabase.from("manut_os_orcamentos")
        .select("id,os_id,fornecedor,aprovado_em,reuso_base_em,reuso_origem_numero,validade,oc_desconto,oc_frete,os:manut_os!manut_os_orcamentos_os_id_fkey!inner(id,numero,status,planos,tipo,custo_final,custo_final_oc,veiculo:manut_veiculos!inner(modelo))")
        .eq("escolhido", true).gte("aprovado_em", desde).eq("os.tipo", "preventiva").order("aprovado_em", { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []).map((r) => {
        const o = r.os as unknown as { id: string; numero: number; status: string; planos: string[]; custo_final: number | null; custo_final_oc: number | null; veiculo: { modelo: string | null } };
        return { orcamento_id: r.id, os_id: r.os_id, os_numero: o.numero, os_status: o.status, modelo: o.veiculo?.modelo ?? null, planos: o.planos ?? [],
          fornecedor: r.fornecedor, fornecedor_ativo: true, aprovado_em: r.aprovado_em!, reuso_base_em: r.reuso_base_em, validade: r.validade,
          total_oc: 0, qtd_itens: 0, qtd_fotos: 0, custo_final: o.custo_final == null ? null : Number(o.custo_final), custo_final_oc: o.custo_final_oc == null ? null : Number(o.custo_final_oc),
          reuso_origem_numero: r.reuso_origem_numero, desconto: Number(r.oc_desconto ?? 0), frete: Number(r.oc_frete ?? 0) };
      });
    },
  });
  const historico = useQuery({
    queryKey: chaveHistoricoReuso(chave),
    enabled: os.tipo === "preventiva",
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_reuso_decisoes")
        .select("*, os:manut_os!manut_os_reuso_decisoes_os_id_fkey(numero)").or(`chave.eq.${JSON.stringify(chave)},os_id.eq.${os.id}`)
        .order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []).map((d) => ({ ...d, motivos: (Array.isArray(d.motivos) ? d.motivos : []) as unknown as Motivo[], acao: d.acao as AcaoReuso })) as unknown as DecisaoRow[];
    },
  });

  const alvo = useMemo(() => ({
    os_id: os.id, tipo: os.tipo, status: os.status, modelo, planos: os.planos, limite_alcada: os.limite_alcada ?? 0,
    qtd_orcamentos: orcs.filter((o) => !o.reuso_origem_orcamento).length, tem_aprovado: orcs.some((o) => o.escolhido),
  }), [os.id, os.tipo, os.status, modelo, os.planos, os.limite_alcada, orcs]);
  const origemBase = useMemo(() => {
    const inativos = new Set((cadastros.data ?? []).filter((c) => c.tipo === "fornecedor" && !c.ativo).map((c) => normNome(c.nome)));
    const lista = (candidatos.data ?? []).map((c) => ({ ...c, fornecedor_ativo: !inativos.has(normNome(c.fornecedor)) }));
    return escolherOrigem(alvo, lista, new Date());
  }, [alvo, candidatos.data, cadastros.data]);

  // Conteúdo da origem escolhida: total da OC, itens e fotos das peças.
  const conteudo = useQuery({
    queryKey: ["manut-os-reuso-conteudo", origemBase?.orcamento_id],
    enabled: !!origemBase,
    queryFn: async () => {
      const { data: its, error } = await supabase.from("manut_os_compra_itens").select("id,quantidade,valor_unitario").eq("orcamento_id", origemBase!.orcamento_id);
      if (error) throw error;
      const ids = (its ?? []).map((i) => i.id);
      const { count } = ids.length ? await supabase.from("manut_os_fotos").select("id", { count: "exact", head: true }).in("compra_item_id", ids) : { count: 0 };
      const bruto = (its ?? []).reduce((s, i) => s + Number(i.quantidade) * Number(i.valor_unitario), 0);
      return { qtd_itens: ids.length, qtd_fotos: count ?? 0, bruto };
    },
  });
  const origem: CandidatoReuso | null = origemBase && conteudo.data
    ? { ...origemBase, qtd_itens: conteudo.data.qtd_itens, qtd_fotos: conteudo.data.qtd_fotos,
        total_oc: Math.round((conteudo.data.bruto - origemBase.desconto + origemBase.frete) * 100) / 100 }
    : null;
  const pronto = orcamentos.isSuccess && candidatos.isSuccess && historico.isSuccess && cadastros.isSuccess && (!origemBase || conteudo.isSuccess);
  const hist = historico.data ?? [];
  const decisao = pronto ? decidirReuso(alvo, origem, hist, new Date()) : null;
  const apr = aprendizado(hist, chave, reusado?.fornecedor ?? origem?.fornecedor, origem?.orcamento_id);
  const registroAqui = hist.find((h) => h.os_id === os.id && (h.acao === "aplicado_auto" || h.acao === "confirmado"));
  const excecoes = hist.filter((h) => h.chave === chave && (h.acao === "descartado" || h.acao === "desfeito" || h.acao === "confirmado"));

  const atualizar = () => {
    for (const k of ["manut-os-orc", "manut-os-oc", "manut-os-fotos", "manut-os-hist"]) qc.invalidateQueries({ queryKey: [k, os.id] });
    qc.invalidateQueries({ queryKey: ["manut-os"] });
    qc.invalidateQueries({ queryKey: chaveHistoricoReuso(chave) });
    qc.invalidateQueries({ queryKey: ["manut-os-reuso-cand"] });
  };

  const aplicar = async (automatica: boolean) => {
    if (!decisao || !origem) return;
    setTrabalhando(true);
    const { data, error } = await supabase.rpc("manut_os_reuso_aplicar", {
      _os: os.id, _origem: origem.orcamento_id, _automatica: automatica, _decisao: decisao.decisao === "confirmar" ? "confirmar" : "reusar",
      _motivos: decisao.motivos as unknown as never, _justificativa: automatica ? decisao.justificativa : `Confirmado: ${decisao.justificativa}`,
    });
    if (error) { setTrabalhando(false); atualizar(); return void (automatica ? toast.info(error.message) : toast.error(error.message)); }
    const r = data as { orcamento_id: string; oc_numero: string; itens: number; total: number; fotos: { id: string; path: string }[] };
    setTrabalhando(false);
    window.__lovableEvents?.track?.("project.os_reuso_iniciado", { automatico: automatica, itens: r.itens });
    toast.success(`${automatica ? "Orçamento reaproveitado automaticamente" : "Orçamento reaproveitado"} da O.S. nº ${origem.os_numero} (${r.itens} itens, ${brl(r.total)}). Aguardando conferência e nova aprovação — pode ser alterado ou receber corretiva.`);
    atualizar();
    // Cópia dos arquivos para a pasta desta O.S. em segundo plano (até lá, as fotos abrem da origem).
    void trazerArquivos(os.id, r.fotos ?? [], r.orcamento_id).catch(() => undefined).then(atualizar);
  };

  // Automático: dentro das regras, lança como rascunho (sem aprovar) uma única vez por O.S.
  useEffect(() => {
    if (fechada || !pronto || decisao?.decisao !== "reusar" || reusado || tentou.current === os.id) return;
    tentou.current = os.id;
    void aplicar(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pronto, decisao?.decisao, reusado, fechada, os.id]);

  const descartar = async () => {
    const origemId = reusado?.reuso_origem_orcamento ?? origem?.orcamento_id;
    if (!origemId) return;
    if (motivo.trim().length < 5) return toast.error("Informe o motivo (mínimo 5 letras).");
    setTrabalhando(true);
    const { data, error } = await supabase.rpc("manut_os_reuso_descartar", {
      _os: os.id, _origem: origemId, _decisao: reusado ? "reusar" : (decisao?.decisao === "descartar" ? "descartar" : "confirmar"),
      _motivos: (decisao?.motivos ?? []) as unknown as never, _justificativa: motivo.trim(),
    });
    setTrabalhando(false);
    if (error) return toast.error(error.message);
    const r = data as { acao: string; remover: string[] };
    if (r.remover?.length) await supabase.storage.from(BUCKET_OS).remove(r.remover);
    toast.success(r.acao === "desfeito" ? "Reuso desfeito: orçamento, ordem de compra e fotos reaproveitadas saíram desta O.S." : "Sugestão de reuso descartada.");
    setDialogo(null); setMotivo(""); atualizar();
  };

  // Só preventiva; O.S. com compra própria aprovada (sem reuso) não precisa do quadro.
  if (os.tipo !== "preventiva" || (!reusado && orcs.some((o) => o.escolhido))) return null;
  const motivosMostrar = reusado ? registroAqui?.motivos ?? [] : decisao?.motivos ?? [];

  return (
    <section className="space-y-2 rounded-md border p-3 print:hidden" aria-label="Reaproveitamento em 30 dias">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold"><Recycle className="h-4 w-4 text-primary" />Reaproveitamento em {REUSO.janelaDias} dias</div>
        {!pronto ? <Badge variant="outline"><Loader2 className="mr-1 h-3 w-3 animate-spin" />Analisando</Badge>
          : reusado ? <Badge className="bg-success text-success-foreground">Reuso aplicado</Badge>
          : decisao?.decisao === "confirmar" ? <Badge className="bg-warning text-warning-foreground">Pede confirmação</Badge>
          : decisao?.decisao === "descartar" ? <Badge variant="secondary">Não reaproveitar</Badge>
          : decisao?.decisao === "reusar" ? <Badge variant="outline">{trabalhando ? "Aplicando…" : "Dentro das regras"}</Badge>
          : <Badge variant="secondary">Sem origem</Badge>}
      </div>

      {reusado && (
        <div className="space-y-1 text-sm">
          <p>
            Orçamento, ordem de compra e fotos das peças vieram da <b>O.S. nº {reusado.reuso_origem_numero}</b> ({reusado.fornecedor}).{" "}
            {registroAqui ? <>{ROTULO_ACAO[registroAqui.acao]} em {dh(registroAqui.created_at)}{registroAqui.usuario_nome ? ` · ${registroAqui.usuario_nome}` : ""}.</> : null}
          </p>
          {reusado.reuso_base_em && <p className="text-xs text-muted-foreground">Janela aberta em {dh(reusado.reuso_base_em)} · vale até {dh(new Date(new Date(reusado.reuso_base_em).getTime() + REUSO.janelaDias * 86_400_000).toISOString())}.</p>}
        </div>
      )}
      {!reusado && decisao && <p className="text-sm">{decisao.justificativa}</p>}
      {motivosMostrar.length > 0 && <ul className="space-y-0.5">{motivosMostrar.map((m) => <MotivoLinha key={m.codigo + m.texto} m={m} />)}</ul>}

      {!fechada && pronto && (
        <div className="flex flex-wrap gap-2">
          {reusado && <Button size="sm" variant="outline" disabled={!pode || trabalhando} title={pode ? undefined : "Só quem abriu a O.S., gestor, gerente geral ou admin"} onClick={() => setDialogo("desfazer")}><Undo2 className="mr-1 h-4 w-4" />Desfazer reuso</Button>}
          {!reusado && decisao?.decisao === "confirmar" && origem && (
            <>
              <Button size="sm" disabled={!pode || trabalhando} onClick={() => aplicar(false)}>{trabalhando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Recycle className="mr-1 h-4 w-4" />}Reaproveitar (aguarda nova autorização)</Button>
              <Button size="sm" variant="outline" disabled={!pode || trabalhando} onClick={() => setDialogo("descartar")}><XCircle className="mr-1 h-4 w-4" />Descartar</Button>
            </>
          )}
          {!pode && (reusado || decisao?.decisao === "confirmar") && <span className="self-center text-xs text-muted-foreground">Confirmar, descartar ou desfazer: quem abriu a O.S., gestor, gerente geral ou admin.</span>}
        </div>
      )}

      <button type="button" className="flex items-center gap-1 text-xs font-medium text-primary" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>
        {aberto ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}Aprendizado e histórico de exceções
      </button>
      {aberto && (
        <div className="space-y-2 rounded-md bg-muted/40 p-2 text-xs">
          <div>
            <div className="font-semibold">Regras em uso</div>
            <ul className="ml-4 list-disc space-y-0.5">{REGRAS_TEXTO.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          <div>
            <div className="font-semibold">Este modelo e plano{(reusado?.fornecedor ?? origem?.fornecedor) ? ` com ${reusado?.fornecedor ?? origem?.fornecedor}` : ""}</div>
            <p>{apr.total} decisão(ões): {apr.automaticos} automática(s), {apr.confirmados} confirmada(s), {apr.descartados} descartada(s), {apr.desfeitos} desfeita(s).</p>
            <p className="text-muted-foreground">{apr.efeito}</p>
          </div>
          <div>
            <div className="font-semibold">Histórico de exceções ({excecoes.length})</div>
            {excecoes.length === 0 ? <p className="text-muted-foreground">Nenhuma exceção registrada para este modelo e plano.</p> : (
              <ul className="space-y-1">
                {excecoes.slice(0, 15).map((h) => (
                  <li key={h.id} className="rounded border bg-card p-1.5">
                    <b>{ROTULO_ACAO[h.acao]}</b> · O.S. nº {h.os?.numero ?? "—"}{h.origem_numero ? ` (origem nº ${h.origem_numero})` : ""} · {dh(h.created_at)}{h.usuario_nome ? ` · ${h.usuario_nome}` : ""}
                    {h.justificativa && <div className="text-muted-foreground">{h.justificativa}</div>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <Dialog open={!!dialogo} onOpenChange={(v) => { if (!v) { setDialogo(null); setMotivo(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialogo === "desfazer" ? "Desfazer o reaproveitamento" : "Descartar a sugestão de reuso"}</DialogTitle>
            <DialogDescription>
              {dialogo === "desfazer" ? "O orçamento, a ordem de compra e as fotos das peças que vieram da outra O.S. saem desta O.S. (fotos incluídas à mão nessas peças também). " : ""}
              O motivo entra no histórico de exceções e ensina o sistema: com {REUSO.excecoesParaConfirmar} exceções nas últimas {REUSO.ultimasDecisoes} decisões, o reuso deste modelo/plano passa a pedir confirmação.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1"><Label>Motivo</Label><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: fornecedor aumentou o preço do filtro; peça diferente neste veículo" /></div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setDialogo(null); setMotivo(""); }}>Voltar</Button>
            <Button variant={dialogo === "desfazer" ? "destructive" : "default"} disabled={trabalhando || motivo.trim().length < 5} onClick={descartar}>
              {trabalhando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{dialogo === "desfazer" ? "Desfazer reuso" : "Descartar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
