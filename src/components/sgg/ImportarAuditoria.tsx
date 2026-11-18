import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle, FileUp, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useContratos } from "@/components/sgg/shared";
import { ColaboradoresDatalist } from "@/components/sgg/ColaboradoresDatalist";
import { readBmFile } from "@/lib/bm-file-reader";
import { lerAuditoriaSgg } from "@/lib/sgg-auditoria.functions";
import {
  RESPOSTA_LABEL, alternarAcao, auditoriaDuplicada, compararNotas, conferirAuditoria, contarResultados, escolherMetodo, montarAuditoria, notaRecebidaPct, sugerirContrato, trocarResultado,
  type ItemAuditoria, type ItemAuditoriaLido,
} from "@/lib/sgg-auditoria";
import { PRAZOS_PADRAO, PRIORIDADE_LABEL, dataIso, type Prioridade } from "@/lib/sgg-plano";
import { METODO_NOTA_LABEL, RESULTADO_LABEL, type MetodoNota, type RespostaAud } from "@/lib/sgg-requisitos";
import { hojeIso } from "@/lib/billing-status";
import { cn } from "@/lib/utils";

const ACEITA = "application/pdf,image/*,.xlsx,.xlsm,.csv";
const OPCOES: { v: RespostaAud; cls: string }[] = [
  { v: "conforme", cls: "bg-success text-success-foreground border-success" },
  { v: "parcial", cls: "bg-warning text-warning-foreground border-warning" },
  { v: "nao_conforme", cls: "bg-destructive text-destructive-foreground border-destructive" },
  { v: "na", cls: "bg-muted text-foreground border-border" },
];
const fmtN = (n: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
const nomeSeguro = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120);

/** Envia o relatório da auditoria do cliente (PDF/foto/Excel), confere todos os itens e grava auditoria + plano de ação. */
export function ImportarAuditoria({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const contratos = useContratos();
  const existentes = useQuery({
    queryKey: ["sgg-auditorias-chaves"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_auditorias").select("contract_id,data");
      if (error) throw error;
      return data ?? [];
    },
  });
  const ler = useServerFn(lerAuditoriaSgg);
  const ref = useRef<HTMLInputElement>(null);
  const hoje = hojeIso();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [lendo, setLendo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [lidos, setLidos] = useState<ItemAuditoriaLido[] | null>(null);
  const [itens, setItens] = useState<ItemAuditoria[]>([]);
  const [contrato, setContrato] = useState("");
  const [data, setData] = useState("");
  const [auditor, setAuditor] = useState("");
  const [titulo, setTitulo] = useState("");
  const [notaTexto, setNotaTexto] = useState("");
  const [notaPct, setNotaPct] = useState<string>("");
  const [resultadoTexto, setResultadoTexto] = useState("");
  const [padrao, setPadrao] = useState("");
  const [filtro, setFiltro] = useState<"todos" | "acao" | "duvida">("todos");
  const [metodo, setMetodo] = useState<MetodoNota>("itens");
  const opts = { hoje, prazos: PRAZOS_PADRAO, responsavelPadrao: padrao };

  async function lerArquivo(file: File) {
    setArquivo(file);
    setLendo(true);
    try {
      const c = await readBmFile(file, { maxImagePages: 10 });
      const r = await ler({ data: { fileName: file.name, text: c.text, images: c.images } });
      if (!r.itens.length) { toast.warning("Não encontrei itens de checklist no arquivo."); return; }
      setLidos(r.itens);
      const it = montarAuditoria(r.itens, { hoje, prazos: PRAZOS_PADRAO });
      setItens(it);
      setData(dataIso(r.data_auditoria) ?? "");
      setAuditor(r.auditor ?? "");
      setTitulo(r.titulo ?? file.name.replace(/\.[^.]+$/, ""));
      setNotaTexto(r.nota_texto ?? "");
      const pct = notaRecebidaPct(r.nota_recebida, r.escala_nota);
      setNotaPct(pct == null ? "" : String(pct).replace(".", ","));
      setMetodo(escolherMetodo(it, pct));
      setResultadoTexto(r.resultado_texto ?? "");
      const sug = sugerirContrato(contratos.data ?? [], r.cliente, r.cnpj);
      if (sug) setContrato(sug);
      const k = contarResultados(it);
      toast.success(`${k.total} itens lidos: ${k.atendidos} atendidos, ${k.regulares} regulares, ${k.naoAtendidos} não atendidos, ${k.naoAplica} não se aplica.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível ler o arquivo.");
    } finally { setLendo(false); }
  }

  const muda = (k: number, patch: Partial<ItemAuditoria>) => setItens((l) => l.map((x, i) => (i === k ? { ...x, ...patch } : x)));
  const mudaAcao = (k: number, patch: Partial<NonNullable<ItemAuditoria["acao"]>>) => setItens((l) => l.map((x, i) => (i === k && x.acao ? { ...x, acao: { ...x.acao, ...patch } } : x)));
  function aplicarPadrao() {
    setItens((l) => l.map((x) => (x.acao && (!x.acao.responsavel || x.acao.responsavelSugerido) ? { ...x, acao: { ...x.acao, responsavel: padrao.trim() || null, responsavelSugerido: !!padrao.trim() } } : x)));
  }

  const recebida = notaPct.trim() ? Number(notaPct.replace(",", ".")) : null;
  const notas = useMemo(() => compararNotas(itens, recebida != null && Number.isFinite(recebida) ? recebida : null, metodo), [itens, recebida, metodo]);
  const nAcoes = itens.filter((i) => i.acao).length;
  const k = contarResultados(itens);
  const duplicada = auditoriaDuplicada(existentes.data ?? [], contrato || null, data || null);
  const problemas = itens.length ? conferirAuditoria({ contrato: contrato || null, data, itens, duplicada }) : [];
  const visiveis = itens.map((i, idx) => ({ i, idx })).filter(({ i }) => filtro === "todos" || (filtro === "duvida" ? i.resultadoDuvida || !i.resultado : !!i.acao));

  async function salvar() {
    if (problemas.length) return toast.error(problemas[0]);
    setSalvando(true);
    let audId: string | null = null;
    try {
      const { data: u } = await supabase.auth.getUser();
      let arquivo_path: string | null = null;
      if (arquivo) {
        arquivo_path = `auditorias/${crypto.randomUUID()}/${nomeSeguro(arquivo.name)}`;
        const up = await supabase.storage.from("sgg-documentos").upload(arquivo_path, arquivo, { contentType: arquivo.type || undefined });
        if (up.error) throw up.error;
      }
      const { data: a, error } = await supabase.from("sgg_auditorias").insert({
        contract_id: contrato, modelo_nome: titulo.trim() || "Auditoria do cliente", data, auditor: auditor.trim() || null, tipo: "cliente",
        status: "concluida", nota: notas.nota, resultado: notas.resultado, concluida_em: new Date().toISOString(),
        metodo_nota: metodo, nota_recebida: notas.recebida, nota_recebida_texto: notaTexto.trim() || null, observacoes: resultadoTexto.trim() || null,
        origem: "importada", arquivo_path, arquivo_nome: arquivo?.name ?? null, created_by: u.user?.id ?? null,
      }).select("id").single();
      if (error) throw error;
      audId = a.id;
      const { data: resp, error: e2 } = await supabase.from("sgg_auditoria_respostas").insert(itens.map((i, ordem) => ({
        auditoria_id: a.id, ordem, categoria: i.categoria, pergunta: i.pergunta, obrigatorio: i.obrigatorio, peso: i.peso,
        referencia: i.referencia, resultado: i.resultado, evidencia: i.observacao,
      }))).select("id,ordem");
      if (e2) throw e2;
      const idPorOrdem = new Map((resp ?? []).map((r) => [r.ordem, r.id]));
      const origem = `${titulo.trim() || "Auditoria do cliente"} (${data.split("-").reverse().join("/")})`.slice(0, 300);
      const acoes = itens.flatMap((i, ordem) => (i.acao ? [{
        auditoria_id: a.id, resposta_id: idPorOrdem.get(ordem) ?? null, contract_id: contrato,
        descricao: i.acao.descricao.trim().slice(0, 2000), responsavel: i.acao.responsavel?.trim() || null, prazo: i.acao.prazo,
        prioridade: i.acao.prioridade, categoria: i.categoria, referencia: [i.acao.codigo, i.referencia].filter(Boolean).join(" · ") || null, origem, prazo_sugerido: i.acao.prazoSugerido,
        status: i.acao.emAndamento ? "em_andamento" : "aberta",
        created_by: u.user?.id ?? null,
      }] : []));
      if (acoes.length) {
        const { error: e3 } = await supabase.from("sgg_acoes").insert(acoes);
        if (e3) throw e3;
      }
      toast.success(`Auditoria registrada: ${k.total} itens, nota ${fmtN(notas.nota)}. ${acoes.length} ação(ões) no plano.`);
      ["sgg-auditorias", "sgg-auditorias-chaves", "sgg-acoes", "sgg-painel"].forEach((q) => qc.invalidateQueries({ queryKey: [q] }));
      onClose();
      navigate({ to: "/sgg/auditorias/$id", params: { id: a.id } });
    } catch (e) {
      if (audId) {
        await supabase.from("sgg_acoes").delete().eq("auditoria_id", audId);
        await supabase.from("sgg_auditoria_respostas").delete().eq("auditoria_id", audId);
        await supabase.from("sgg_auditorias").delete().eq("id", audId);
      }
      toast.error(e instanceof Error ? e.message : "Erro ao gravar a auditoria.");
      setSalvando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !salvando && onClose()}>
      <DialogContent className="content-start sm:max-h-[92vh] sm:max-w-5xl">
        <DialogHeader><DialogTitle className="pr-6">Importar auditoria do cliente</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2 [&>div]:min-w-0">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>Relatório da auditoria (PDF, foto ou Excel)</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" disabled={lendo} onClick={() => ref.current?.click()}>
                {lendo ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileUp className="mr-1 h-4 w-4" />}{lendo ? "Lendo o checklist…" : arquivo ? "Trocar arquivo" : "Escolher arquivo"}
              </Button>
              {arquivo && <span className="truncate text-sm text-muted-foreground">{arquivo.name}</span>}
              <input ref={ref} type="file" accept={ACEITA} className="hidden" aria-label="Relatório da auditoria" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void lerArquivo(f); }} />
            </div>
            <p className="text-xs text-muted-foreground">Todos os itens do checklist entram (atendidos, regulares, não atendidos e não se aplica). Cada não atendido vira uma ação com prazo e responsável; regular só tem ação quando o relatório abriu uma. Nada é gravado antes de você conferir; o arquivo original fica guardado na auditoria.</p>
          </div>
          {lidos && (<>
            <div className="grid gap-1.5">
              <Label>Contrato / cliente auditado</Label>
              <Select value={contrato} onValueChange={setContrato}>
                <SelectTrigger className="w-full min-w-0 [&>span]:truncate" aria-label="Contrato"><SelectValue placeholder="Escolha…" /></SelectTrigger>
                <SelectContent>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1.5"><Label htmlFor="aud-data">Data da auditoria</Label><Input id="aud-data" type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
              <div className="grid gap-1.5"><Label htmlFor="aud-auditor">Auditor</Label><Input id="aud-auditor" value={auditor} onChange={(e) => setAuditor(e.target.value)} /></div>
            </div>
            <div className="grid gap-1.5"><Label htmlFor="aud-titulo">Nome da auditoria</Label><Input id="aud-titulo" value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1.5"><Label htmlFor="aud-nota">Nota recebida (%)</Label><Input id="aud-nota" inputMode="decimal" value={notaPct} onChange={(e) => setNotaPct(e.target.value)} placeholder="ex.: 87,5" /></div>
              <div className="grid gap-1.5"><Label htmlFor="aud-res">Resultado no relatório</Label><Input id="aud-res" value={resultadoTexto} onChange={(e) => setResultadoTexto(e.target.value)} placeholder={notaTexto || "ex.: Aprovado"} /></div>
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Como a nota é calculada</Label>
              <Select value={metodo} onValueChange={(v) => setMetodo(v as MetodoNota)}>
                <SelectTrigger aria-label="Cálculo da nota"><SelectValue /></SelectTrigger>
                <SelectContent>{(Object.keys(METODO_NOTA_LABEL) as MetodoNota[]).map((m) => <SelectItem key={m} value={m}>{METODO_NOTA_LABEL[m]}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Atendido vale 100%, Regular 70% e Não atendido 0; não se aplica fica fora. O sistema já escolhe o cálculo que reproduz a nota do relatório.</p>
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="aud-resp">Responsável para as ações sem responsável</Label>
              <div className="flex gap-2">
                <Input id="aud-resp" list="sgg-aud-resp" value={padrao} onChange={(e) => setPadrao(e.target.value)} placeholder="Nome ou área (ex.: SESMT)" />
                <Button type="button" variant="secondary" onClick={aplicarPadrao}>Aplicar</Button>
              </div>
              <p className="text-xs text-muted-foreground">Sem prazo no relatório: Alta {PRAZOS_PADRAO.alta} · Média {PRAZOS_PADRAO.media} · Baixa {PRAZOS_PADRAO.baixa} dias a partir de hoje (item obrigatório sem prioridade = Alta).</p>
            </div>
          </>)}
        </div>

        {itens.length > 0 && (
          <div className="space-y-2">
            <div className="grid gap-2 rounded-md border border-border bg-muted/30 p-3 text-sm sm:grid-cols-4">
              <div><div className="text-xs text-muted-foreground">Itens</div><b>{k.total}</b></div>
              <div><div className="text-xs text-muted-foreground">Atendidos · Regular · Não atendidos · N/A</div><b>{k.atendidos} · <span className="text-warning">{k.regulares}</span> · <span className="text-destructive">{k.naoAtendidos}</span> · {k.naoAplica}</b></div>
              <div><div className="text-xs text-muted-foreground">Nota recebida</div><b>{fmtN(notas.recebida)}</b></div>
              <div><div className="text-xs text-muted-foreground">Nota calculada no sistema</div><b>{fmtN(notas.nota)}</b>{notas.resultado && <span className="ml-1 text-xs">({RESULTADO_LABEL[notas.resultado]})</span>}</div>
            </div>
            {notas.divergente && <p className="flex items-start gap-1.5 text-xs text-warning"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />A nota calculada difere {fmtN(Math.abs(notas.diferenca ?? 0))} ponto(s) da recebida — confira pesos e resultados. As duas ficam registradas.</p>}
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Sparkles className="h-4 w-4 text-primary" />
              {([["todos", `Todos (${k.total})`], ["acao", `Com ação (${nAcoes})`], ["duvida", `A conferir (${itens.filter((i) => i.resultadoDuvida || !i.resultado).length})`]] as const).map(([v, l]) => (
                <Button key={v} size="sm" variant={filtro === v ? "default" : "outline"} onClick={() => setFiltro(v)}>{l}</Button>
              ))}
            </div>
            <ColaboradoresDatalist id="sgg-aud-resp" />
            <ul className="space-y-2">
              {visiveis.map(({ i, idx }) => (
                <li key={idx} className={cn("space-y-2 rounded-md border p-2", i.resultado === "nao_conforme" ? "border-destructive/40" : i.resultado === "parcial" ? "border-warning/50" : "border-border")}>
                  <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{idx + 1}. {i.pergunta}{i.obrigatorio && <Badge variant="outline" className="ml-2 border-destructive/40 text-destructive">Obrigatório</Badge>}</div>
                      <div className="text-xs text-muted-foreground">{i.categoria}{i.referencia && ` · ${i.referencia}`} · peso {i.peso}{i.observacao && ` · ${i.observacao}`}</div>
                      {i.resultadoDuvida && <div className="text-xs text-warning">O relatório não deixa claro o resultado — marque ao lado.</div>}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {OPCOES.map((o) => (
                        <button key={o.v} type="button" onClick={() => setItens((l) => l.map((x, j) => (j === idx ? trocarResultado(x, o.v, opts) : x)))}
                          className={cn("rounded-md border px-2 py-1 text-xs font-medium", i.resultado === o.v ? o.cls : "border-border bg-background text-muted-foreground hover:text-foreground")}>{RESPOSTA_LABEL[o.v]}</button>
                      ))}
                    </div>
                  </div>
                  {i.resultado === "parcial" && (
                    <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => setItens((l) => l.map((x, j) => (j === idx ? alternarAcao(x, opts) : x)))}>
                      {i.acao ? "Retirar ação deste item regular" : "Abrir ação para este item regular"}
                    </Button>
                  )}
                  {i.acao?.codigo && <p className="text-xs text-muted-foreground">Ação do cliente {i.acao.codigo}{i.acao.emAndamento ? " · em andamento" : ""}</p>}
                  {i.acao && (
                    <div className="grid gap-2 rounded-md bg-destructive/5 p-2 lg:grid-cols-[minmax(0,1fr)_8rem_11rem_9.5rem]">
                      <Textarea rows={2} aria-label={`Ação do item ${idx + 1}`} value={i.acao.descricao} onChange={(e) => mudaAcao(idx, { descricao: e.target.value })} />
                      <Select value={i.acao.prioridade} onValueChange={(v) => mudaAcao(idx, { prioridade: v as Prioridade })}>
                        <SelectTrigger aria-label={`Prioridade do item ${idx + 1}`}><SelectValue /></SelectTrigger>
                        <SelectContent>{(Object.keys(PRIORIDADE_LABEL) as Prioridade[]).map((p) => <SelectItem key={p} value={p}>{PRIORIDADE_LABEL[p]}</SelectItem>)}</SelectContent>
                      </Select>
                      <div>
                        <Input list="sgg-aud-resp" aria-label={`Responsável do item ${idx + 1}`} placeholder="Responsável" value={i.acao.responsavel ?? ""} onChange={(e) => mudaAcao(idx, { responsavel: e.target.value, responsavelSugerido: false })} />
                        {i.acao.responsavelSugerido && <p className="text-[11px] text-muted-foreground">padrão aplicado</p>}
                      </div>
                      <div>
                        <Input type="date" aria-label={`Prazo do item ${idx + 1}`} value={i.acao.prazo} onChange={(e) => mudaAcao(idx, { prazo: e.target.value, prazoSugerido: false })} />
                        {i.acao.prazoSugerido && <p className="text-[11px] text-muted-foreground">sugerido pela prioridade</p>}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {problemas.length > 0 && <p className="text-sm text-destructive">{problemas[0]}{problemas.length > 1 && ` (+${problemas.length - 1})`}</p>}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={salvar} disabled={!itens.length || salvando || problemas.length > 0}>{salvando ? "Gravando…" : `Registrar auditoria e ${nAcoes} ação(ões)`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
