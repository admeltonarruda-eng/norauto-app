import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, FileUp, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useContratos } from "@/components/sgg/shared";
import { ColaboradoresDatalist } from "@/components/sgg/ColaboradoresDatalist";
import { readBmFile } from "@/lib/bm-file-reader";
import { lerRelacaoItensSgg } from "@/lib/sgg-plano.functions";
import { PRAZOS_PADRAO, PRIORIDADE_LABEL, conferirPlano, montarPlano, vencidosNoPlano, type ItemLido, type ItemPlano, type Prioridade } from "@/lib/sgg-plano";
import { hojeIso } from "@/lib/billing-status";

const ACEITA = "application/pdf,image/*,.xlsx,.xlsm,.csv";

/** Envia foto, PDF ou Excel com a relação de itens, revisa e grava o plano de ação (prazo e responsável por item). */
export function ImportarRelacao({ abertas, onClose }: { abertas: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const ler = useServerFn(lerRelacaoItensSgg);
  const ref = useRef<HTMLInputElement>(null);
  const hoje = hojeIso();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [contrato, setContrato] = useState("nenhum");
  const [padrao, setPadrao] = useState("");
  const [prazos, setPrazos] = useState<Record<Prioridade, number>>({ ...PRAZOS_PADRAO });
  const [lidos, setLidos] = useState<ItemLido[] | null>(null);
  const [titulo, setTitulo] = useState("");
  const [itens, setItens] = useState<ItemPlano[]>([]);
  const [lendo, setLendo] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const recalcular = (base: ItemLido[], p = prazos, resp = padrao) => setItens(montarPlano(base, { hoje, prazos: p, responsavelPadrao: resp, abertas }));

  async function lerArquivo(file: File) {
    setArquivo(file);
    setLendo(true);
    try {
      const c = await readBmFile(file);
      const r = await ler({ data: { fileName: file.name, text: c.text, images: c.images } });
      if (!r.itens.length) { toast.warning("Não encontrei itens a corrigir no arquivo."); return; }
      setLidos(r.itens);
      setTitulo(r.titulo ?? file.name.replace(/\.[^.]+$/, ""));
      recalcular(r.itens);
      toast.success(`${r.itens.length} item(ns) lido(s). Confira prazo e responsável antes de salvar.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível ler o arquivo.");
    } finally { setLendo(false); }
  }

  const muda = (k: number, patch: Partial<ItemPlano>) => setItens((l) => l.map((x, i) => (i === k ? { ...x, ...patch } : x)));
  const trocarPrioridade = (k: number, p: Prioridade) => {
    const x = itens[k];
    muda(k, { prioridade: p, prioridadeSugerida: false, ...(x.prazoSugerido ? { prazo: montarPlano([{ ...x, prioridade: p, prazo: null }], { hoje, prazos })[0].prazo } : {}) });
  };
  function aplicarPadrao() {
    setItens((l) => l.map((x) => (!x.responsavel || x.responsavelSugerido ? { ...x, responsavel: padrao.trim() || null, responsavelSugerido: !!padrao.trim() } : x)));
  }
  function aplicarPrazos(p: Record<Prioridade, number>) {
    setPrazos(p);
    setItens((l) => l.map((x) => (x.prazoSugerido ? { ...x, prazo: montarPlano([{ ...x, prazo: null }], { hoje, prazos: p })[0].prazo } : x)));
  }

  const problemas = useMemo(() => (itens.length ? conferirPlano(itens) : []), [itens]);
  const vencidos = vencidosNoPlano(itens, hoje);
  const incluidos = itens.filter((i) => i.incluir).length;

  async function salvar() {
    if (problemas.length) return toast.error(problemas[0]);
    setSalvando(true);
    const { data: u } = await supabase.auth.getUser();
    const origem = `${titulo.trim() || arquivo?.name || "Relação importada"} (${arquivo?.name ?? ""}, ${new Date().toLocaleDateString("pt-BR")})`.slice(0, 300);
    const rows = itens.filter((i) => i.incluir).map((i) => ({
      descricao: [i.descricao, i.observacao].filter(Boolean).join(" — ").slice(0, 2000),
      contract_id: contrato === "nenhum" ? null : contrato,
      responsavel: i.responsavel?.trim() || null,
      prazo: i.prazo,
      prioridade: i.prioridade,
      categoria: i.categoria,
      referencia: i.referencia,
      origem,
      prazo_sugerido: i.prazoSugerido,
      created_by: u.user?.id ?? null,
    }));
    const { error } = await supabase.from("sgg_acoes").insert(rows);
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(`${rows.length} ação(ões) incluídas no plano.`);
    qc.invalidateQueries({ queryKey: ["sgg-acoes"] });
    qc.invalidateQueries({ queryKey: ["sgg-painel"] });
    onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !salvando && onClose()}>
      <DialogContent className="sm:max-h-[92vh] sm:max-w-5xl">
        <DialogHeader><DialogTitle className="pr-6">Gerar plano de ação a partir de uma relação de itens</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2 [&>div]:min-w-0">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>Arquivo com a relação (foto, PDF ou Excel)</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" disabled={lendo} onClick={() => ref.current?.click()}>
                {lendo ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileUp className="mr-1 h-4 w-4" />}{lendo ? "Lendo os itens…" : arquivo ? "Trocar arquivo" : "Escolher arquivo"}
              </Button>
              {arquivo && <span className="truncate text-sm text-muted-foreground">{arquivo.name}</span>}
              <input ref={ref} type="file" accept={ACEITA} className="hidden" aria-label="Arquivo com a relação de itens" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void lerArquivo(f); }} />
            </div>
            <p className="text-xs text-muted-foreground">Lista de pendências, não conformidades de auditoria, exigências do cliente… A leitura só preenche a tabela abaixo: nada é gravado antes de você conferir.</p>
          </div>
          <div className="grid gap-1.5">
            <Label>Contrato / cliente</Label>
            <Select value={contrato} onValueChange={setContrato}>
              <SelectTrigger className="w-full min-w-0 [&>span]:truncate"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="nenhum">Sem contrato (da filial)</SelectItem>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="resp-padrao">Responsável para os itens sem responsável</Label>
            <div className="flex gap-2">
              <Input id="resp-padrao" list="sgg-resp-padrao" value={padrao} onChange={(e) => setPadrao(e.target.value)} placeholder="Nome ou área (ex.: SESMT)" />
              <Button type="button" variant="secondary" disabled={!itens.length} onClick={aplicarPadrao}>Aplicar</Button>
            </div>
            <ColaboradoresDatalist id="sgg-resp-padrao" />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>Prazo quando o arquivo não traz vencimento (dias a partir de hoje)</Label>
            <div className="flex flex-wrap gap-3">
              {(Object.keys(PRIORIDADE_LABEL) as Prioridade[]).map((p) => (
                <label key={p} className="flex items-center gap-1.5 text-sm">{PRIORIDADE_LABEL[p]}
                  <Input type="number" min={1} max={365} className="h-8 w-20" aria-label={`Dias de prazo para prioridade ${PRIORIDADE_LABEL[p]}`} value={prazos[p]}
                    onChange={(e) => aplicarPrazos({ ...prazos, [p]: Math.max(1, Math.min(365, Number(e.target.value) || 1)) })} />
                </label>
              ))}
            </div>
          </div>
          {lidos && <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="titulo-relacao">Origem (aparece em cada ação)</Label><Input id="titulo-relacao" value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} /></div>}
        </div>

        {itens.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Sparkles className="h-4 w-4 text-primary" />
              <span><b>{incluidos}</b> de {itens.length} item(ns) entram no plano.</span>
              <span className="text-xs text-muted-foreground">“sugerido” = o arquivo não trazia; ajuste se precisar.</span>
            </div>
            <ColaboradoresDatalist id="sgg-resp-itens" />
            <ul className="space-y-2">
              {itens.map((i, k) => (
                <li key={k} className={`grid gap-2 rounded-md border p-2 lg:grid-cols-[2rem_minmax(0,1fr)_9rem_12rem_10rem] lg:items-start ${i.incluir ? "border-border" : "border-dashed border-border opacity-60"}`}>
                  <Checkbox className="mt-2" aria-label={`Incluir item ${k + 1}`} checked={i.incluir} onCheckedChange={(v) => muda(k, { incluir: !!v })} />
                  <div className="min-w-0 space-y-1">
                    <Textarea rows={2} aria-label={`Descrição do item ${k + 1}`} value={i.descricao} onChange={(e) => muda(k, { descricao: e.target.value })} />
                    <div className="flex flex-wrap gap-1 text-xs text-muted-foreground">
                      <span>Item {k + 1}</span>
                      {i.categoria && <Badge variant="outline">{i.categoria}</Badge>}
                      {i.referencia && <Badge variant="outline">{i.referencia}</Badge>}
                      {i.duplicado === "aberta" && <Badge variant="destructive">Já existe ação em aberto igual</Badge>}
                      {i.duplicado === "arquivo" && <Badge variant="destructive">Repetido no arquivo</Badge>}
                      {i.observacao && <span className="w-full">{i.observacao}</span>}
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <Select value={i.prioridade} onValueChange={(v) => trocarPrioridade(k, v as Prioridade)}>
                      <SelectTrigger aria-label={`Prioridade do item ${k + 1}`}><SelectValue /></SelectTrigger>
                      <SelectContent>{(Object.keys(PRIORIDADE_LABEL) as Prioridade[]).map((p) => <SelectItem key={p} value={p}>{PRIORIDADE_LABEL[p]}</SelectItem>)}</SelectContent>
                    </Select>
                    {i.prioridadeSugerida && <p className="text-[11px] text-muted-foreground">sugerido</p>}
                  </div>
                  <div className="space-y-0.5">
                    <Input list="sgg-resp-itens" aria-label={`Responsável do item ${k + 1}`} placeholder="Responsável" value={i.responsavel ?? ""} onChange={(e) => muda(k, { responsavel: e.target.value || null, responsavelSugerido: false })} />
                    {i.responsavelSugerido && <p className="text-[11px] text-muted-foreground">sugerido (padrão)</p>}
                  </div>
                  <div className="space-y-0.5">
                    <Input type="date" aria-label={`Vencimento do item ${k + 1}`} value={i.prazo} onChange={(e) => muda(k, { prazo: e.target.value, prazoSugerido: false })} />
                    {i.prazoSugerido && <p className="text-[11px] text-muted-foreground">sugerido pela prioridade</p>}
                  </div>
                </li>
              ))}
            </ul>
            {vencidos > 0 && <p className="flex items-center gap-1 text-sm text-warning"><AlertTriangle className="h-4 w-4" />{vencidos} item(ns) com vencimento já passado no arquivo — vão entrar como atrasados.</p>}
            {problemas.length > 0 && <ul className="space-y-0.5 text-sm text-destructive">{problemas.slice(0, 5).map((p) => <li key={p}>{p}</li>)}{problemas.length > 5 && <li>+ {problemas.length - 5} pendência(s)</li>}</ul>}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={salvar} disabled={!itens.length || salvando || problemas.length > 0}>{salvando ? "Salvando…" : `Gerar plano com ${incluidos} ação(ões)`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
