import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { abaDesatualizada } from "@/lib/versao-app";
import { chavePendente, listarPendentes, removerPendente, salvarPendente } from "@/lib/folha-pendentes";
import { toast } from "sonner";
import { RotateCcw, CheckCircle2, FileText, Loader2, Receipt, Upload, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { fmtBRL, fmtMes, useInvalidarFolha, useMesFolha } from "@/components/folha/dados";
import { useFolhaMes } from "@/components/folha/shared";
import { criteriosFolha, bloqueia, type HistoricoFolha } from "@/lib/folha-criterios";
import { gravarComprovantes, gravarFolha, lerArquivoComprovantes, lerArquivoFolha, motivoArquivoNaoLido, comprovantesJaImportados } from "@/components/folha/importar";
import { chaveCorrecao, competenciaPorPagamento, empresaDoPagador, FONTE_LABEL, resolverEnvio, type Fonte } from "@/lib/folha-envio";
import { normNomeFolha, type Comprovante, type Empresa, type FolhaLida } from "@/lib/folha-tomador";

export const Route = createFileRoute("/_app/folha/importar")({
  component: ImportarFolha,
  head: () => ({
    meta: [
      { title: "Importar folha e comprovantes · RH | Norauto" },
      { name: "description", content: "Importação separada da folha analítica por tomador e dos comprovantes de pagamento do banco, para NRT e LOG." },
      { property: "og:title", content: "Importar folha e comprovantes · RH | Norauto" },
      { property: "og:description", content: "Folha por tomador e comprovantes bancários importados e conferidos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Grupo = { empresa: Empresa | null; fonte: Fonte | null; comps: Comprovante[] };
type Item = {
  id: number; file: File; tipo?: "folha" | "comprovantes"; status: "lendo" | "pronta" | "gravando" | "gravada" | "erro";
  folha?: FolhaLida; conf?: Awaited<ReturnType<typeof lerArquivoFolha>>["conferencia"]; grupos?: Grupo[]; manual?: Empresa; corr?: Record<string, Empresa>; editar?: Record<string, boolean>; confirmados?: Record<string, boolean>; erro?: string; corrigir?: string; msg?: string; repetidos?: { nome: string; valor: number; data: string | null; motivo: string }[];
};

function ImportarFolha() {
  const f = useFolhaMes();
  const { user } = useAuth();
  const invalidar = useInvalidarFolha();
  const { mes } = useMesFolha();
  const input = useRef<HTMLInputElement>(null);
  const [itens, setItens] = useState<Item[]>([]);
  const [escolhida, setEscolhida] = useState<Empresa | "AUTO">("AUTO");
  const [arrastando, setArrastando] = useState(false);
  const [ultimoEnvio, setUltimoEnvio] = useState<{ quando: Date; aceitos: number; ignorados: string[] } | null>(null);
  const seq = useRef(0);

  // Aprendizado: nomes de pagador já gravados em cada empresa (cresce a cada envio).
  const aprendido = useQuery({
    queryKey: ["folha-pagadores-aprendidos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("folha_comprovantes").select("empresa_pagadora,folha_competencias(empresa)").not("empresa_pagadora", "is", null).limit(5000);
      if (error) throw error;
      const m = new Map<string, Empresa>();
      for (const r of data ?? []) { const e = (r.folha_competencias as { empresa: Empresa } | null)?.empresa; if (e && r.empresa_pagadora) m.set(normNomeFolha(r.empresa_pagadora), e); }
      return m;
    },
  });

  // Correções feitas por usuários: valem antes da leitura automática nas próximas importações.
  const correcoes = useQuery({
    queryKey: ["folha-empresa-correcoes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("folha_empresa_correcoes").select("chave,empresa");
      if (error) throw error;
      return new Map((data ?? []).map((r) => [r.chave, r.empresa as Empresa]));
    },
  });

  // Padrão das importações anteriores (validação cruzada).
  const historico = useQuery({
    queryKey: ["folha-importacoes-historico"],
    queryFn: async () => {
      const { data, error } = await supabase.from("folha_importacoes").select("tipo,total_lido,registros,folha_competencias(empresa,competencia)").limit(2000);
      if (error) throw error;
      return (data ?? []).flatMap((r) => { const c = r.folha_competencias as { empresa: string; competencia: string } | null; return c ? [{ empresa: c.empresa, competencia: c.competencia, tipo: r.tipo, total: r.total_lido, registros: r.registros } as HistoricoFolha] : []; });
    },
  });
  function achados(it: Item, p: ReturnType<typeof partes>[number]) {
    const folha = it.tipo === "folha";
    return criteriosFolha({
      tipo: folha ? "folha" : "comprovantes", arquivo: it.file.name,
      empresaArquivo: folha ? (it.folha?.empresa ?? null) : (p.g?.empresa ?? null), empresa: p.res.empresa ?? null,
      competenciaArquivo: folha ? (it.folha?.competencia ?? null) : competenciaPorPagamento(p.g?.comps.map((c) => c.pagoEm) ?? []), competencia: p.res.competencia,
      totalLido: folha ? (it.conf?.liquido ?? null) : Math.round((p.g?.comps.reduce((s, c) => s + c.valor, 0) ?? 0) * 100) / 100,
      totalEsperado: folha ? (it.folha?.geral.liquido ?? null) : null, registros: p.n,
      historico: historico.data ?? [], hoje: new Date().toISOString().slice(0, 10),
    });
  }
  const pendente = (it: Item) => partes(it).some((p) => bloqueia(achados(it, p)) && !it.confirmados?.[p.chave]);

  const atualizar = (id: number, p: Partial<Item>) => setItens((a) => a.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const esc = escolhida === "AUTO" ? null : escolhida;

  // Retomar: arquivos não gravados ficam guardados neste navegador e voltam ao reabrir a tela.
  const usuario = user?.id;
  const restaurado = useRef(false);
  useEffect(() => {
    if (!usuario || restaurado.current) return;
    restaurado.current = true;
    listarPendentes(usuario).then(async (ps) => {
      if (!ps.length) return;
      seq.current = Math.max(seq.current, ...ps.map((p) => p.id));
      const volta: Item[] = ps.map((p) => ({ id: p.id, file: p.file, status: p.status === "erro" ? "erro" : "lendo", erro: p.erro, corr: p.corr, manual: p.manual }));
      setItens((a) => [...a, ...volta]);
      toast.info(`${ps.length} arquivo(s) não gravado(s) retomado(s) da última sessão.`);
      for (const it of volta.filter((x) => x.status === "lendo")) await ler(it);
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario]);
  const vistos = useRef(new Set<number>());
  useEffect(() => {
    if (!usuario || !restaurado.current) return;
    const atuais = new Set<number>();
    for (const it of itens) {
      if (it.status === "gravada") continue;
      atuais.add(it.id);
      if (it.status === "lendo" || it.status === "gravando") { if (vistos.current.has(it.id)) continue; }
      salvarPendente({ chave: chavePendente(usuario, it.id), usuario, id: it.id, file: it.file, status: it.status === "erro" ? "erro" : "pronta", erro: it.erro, corr: it.corr, manual: it.manual, salvoEm: Date.now() });
    }
    for (const id of vistos.current) if (!atuais.has(id)) removerPendente(chavePendente(usuario, id));
    vistos.current = atuais;
  }, [itens, usuario]);

  /** Antes de ler: se a aba tem código antigo, guarda os arquivos e recarrega na versão nova. */
  async function versaoNova(files: File[] = []): Promise<boolean> {
    if (!(await abaDesatualizada())) return true;
    if (usuario) for (const file of files) { const id = ++seq.current; salvarPendente({ chave: chavePendente(usuario, id), usuario, id, file, status: "pronta", salvoEm: Date.now() } as Parameters<typeof salvarPendente>[0]); }
    toast.info("Há uma versão nova do sistema. Atualizando a tela — seus arquivos continuam aqui; clique em Reprocessar depois.");
    setTimeout(() => window.location.reload(), 1500);
    return false;
  }

  async function receber(files: FileList | File[] | null) {
    const todos = [...(files ?? [])];
    const lista = todos.filter((x) => /\.pdf$/i.test(x.name) || x.type === "application/pdf");
    setUltimoEnvio({ quando: new Date(), aceitos: lista.length, ignorados: todos.filter((x) => !lista.includes(x)).map((x) => x.name) });
    if (!lista.length) return toast.error("Envie arquivos PDF (folha analítica ou comprovantes do banco).");
    if (!(await versaoNova(lista))) return;
    const novos = lista.map((file) => ({ id: ++seq.current, file, status: "lendo" as const }));
    setItens((a) => [...novos, ...a]);
    for (const it of novos) await ler(it);
  }

  /** Lê um arquivo (também usado para reprocessar só os que deram erro, sem reenviar os demais). */
  async function ler(it: { id: number; file: File }) {
      try {
        // Mesmo caminho para qualquer PDF: tenta comprovantes, senão folha.
        const comps = await lerArquivoComprovantes(it.file);
        if (comps.length) {
          const m = aprendido.data ?? new Map();
          const porEmp = new Map<string, Grupo>();
          for (const c of comps) { const r = empresaDoPagador(c.empresaPagadora, m, correcoes.data ?? new Map()); const k = r.empresa ?? "?"; const g = porEmp.get(k) ?? { empresa: r.empresa, fonte: r.fonte, comps: [] }; g.comps.push(c); porEmp.set(k, g); }
          const rep = await comprovantesJaImportados(comps).catch(() => []);
          atualizar(it.id, { tipo: "comprovantes", grupos: [...porEmp.values()], status: "pronta", repetidos: rep.map((x) => ({ nome: x.c.favorecido, valor: x.c.valor, data: x.c.pagoEm, motivo: x.motivo })) });
          return;
        }
        const r = await lerArquivoFolha(it.file);
        if (!r.folha.funcionarios.length) { const m = await motivoArquivoNaoLido(it.file); atualizar(it.id, { status: "erro", erro: m.motivo, corrigir: m.corrigir }); return; }
        atualizar(it.id, { tipo: "folha", folha: r.folha, conf: r.conferencia, status: "pronta" });
      } catch (e) { atualizar(it.id, { status: "erro", erro: (e as Error).message }); }
  }
  async function reprocessar(it: Item) {
    if (!(await versaoNova())) return;
    atualizar(it.id, { status: "lendo", erro: undefined, corrigir: undefined, msg: undefined, tipo: undefined, folha: undefined, conf: undefined, grupos: undefined });
    await ler(it);
  }
  async function reprocessarErros() { if (!(await versaoNova())) return; for (const it of itens.filter((x) => x.status === "erro")) await reprocessar(it); }

  /** Decisão por parte do arquivo (folha inteira, ou cada empresa pagadora dos comprovantes). */
  function partes(it: Item) {
    const escolhaItem = it.manual ?? esc;
    if (it.tipo === "folha" && it.folha) {
      const k = chaveCorrecao(it.folha.empresaNome, it.folha.cnpj);
      const c = k ? correcoes.data?.get(k) : undefined;
      return [{ chave: "folha", aprender: k, n: it.folha.funcionarios.length, g: undefined as Grupo | undefined, res: resolverEnvio({ empresaArquivo: c ?? it.folha.empresa, fonteArquivo: c ? "correcao" : "arquivo", competenciaArquivo: it.folha.competencia, escolhida: escolhaItem, mesSelecionado: mes, corrigida: it.corr?.["folha"] }) }];
    }
    return (it.grupos ?? []).map((g, k) => ({ chave: String(k), aprender: chaveCorrecao(g.comps[0]?.empresaPagadora ?? null), n: g.comps.length, g: g as Grupo | undefined, res: resolverEnvio({
      empresaArquivo: g.empresa, fonteArquivo: g.fonte, escolhida: escolhaItem, mesSelecionado: mes, corrigida: it.corr?.[String(k)],
      competenciaArquivo: competenciaPorPagamento(g.comps.map((c) => c.pagoEm)), fonteCompArquivo: "pagamentos" }) }));
  }

  async function gravar(it: Item) {
    const ps = partes(it);
    if (ps.some((p) => !p.res.empresa)) return toast.error("Escolha a empresa deste arquivo antes de salvar.");
    if (pendente(it)) return toast.error(`${it.file.name}: confirme as divergências da validação cruzada antes de salvar.`);
    atualizar(it.id, { status: "gravando", erro: undefined });
    try {
      const msgs: string[] = [];
      // Aprende: correções na tela (e empresas escolhidas quando o arquivo não dizia) passam a valer nos próximos envios.
      const novas = ps.filter((p) => p.aprender && (it.corr?.[p.chave] || p.res.fonteEmpresa === "escolha")).map((p) => ({
        chave: p.aprender!, origem: it.tipo === "folha" ? (it.folha?.empresaNome ?? it.folha?.cnpj ?? "folha") : (p.g?.comps[0]?.empresaPagadora ?? "pagador"), empresa: p.res.empresa!, atualizado_em: new Date().toISOString(), corrigido_por: user!.id,
      }));
      if (novas.length) {
        const { error } = await supabase.from("folha_empresa_correcoes").upsert(novas, { onConflict: "chave" });
        if (error) toast.error(`Correção não memorizada: ${error.message}`); else { msgs.push(`${novas.length} correção(ões) de empresa memorizada(s)`); correcoes.refetch(); }
      }
      if (it.tipo === "folha" && it.folha) {
        const r = await gravarFolha(it.file, { ...it.folha, empresa: ps[0].res.empresa }, { empresa: ps[0].res.empresa, competencia: ps[0].res.competencia });
        msgs.push(`${r.gravados} colaborador(es) gravado(s)${r.repetidos ? `, ${r.repetidos} já existiam` : ""}${r.semTomador ? `, ${r.semTomador} sem tomador` : ""}`);
      } else {
        for (const p of ps) {
          const r = await gravarComprovantes(it.file, p.res.empresa!, p.res.competencia, p.g!.comps);
          msgs.push(`${p.res.empresa}: ${r.novos} novo(s), ${r.repetidos} repetido(s), ${r.casados} vinculado(s) à folha`);
        }
      }
      atualizar(it.id, { status: "gravada", msg: msgs.join(" · ") + "." });
      invalidar(); aprendido.refetch();
    } catch (e) { atualizar(it.id, { status: "pronta", erro: (e as Error).message }); toast.error((e as Error).message); }
  }
  async function gravarTodas() {
    // folhas primeiro, para os comprovantes já encontrarem os colaboradores
    const prontas = itens.filter((x) => x.status === "pronta" && partes(x).every((p) => p.res.empresa) && !pendente(x));
    for (const it of [...prontas.filter((x) => x.tipo === "folha"), ...prontas.filter((x) => x.tipo === "comprovantes")]) await gravar(it);
  }

  const imps = f.dados.data?.importacoes ?? [];
  const sem = !f.podeEditar;
  const prontas = itens.filter((x) => x.status === "pronta").length;
  const comErro = itens.filter((x) => x.status === "erro").length;
  return (
    <div className="space-y-4">
      {sem && <Card className="p-3 text-sm text-warning-foreground">Você pode ver, mas não tem permissão para importar na folha.</Card>}
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 font-semibold"><Upload className="h-5 w-5 text-primary" />Enviar arquivos da folha</p>
            <p className="mt-1 max-w-2xl text-xs text-muted-foreground">Envie juntos, em qualquer ordem, os PDFs da folha analítica (Nasajon/Persona) e dos comprovantes do banco (Pix ou transferência do Itaú e de outros bancos). O sistema reconhece o tipo, a empresa e a competência de cada arquivo; quando o arquivo não informa a empresa, usa o que aprendeu em envios anteriores ou a sua escolha. Nada é gravado antes de você conferir.</p>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Empresa</span>
            <Select value={escolhida} onValueChange={(v) => setEscolhida(v as Empresa | "AUTO")}>
              <SelectTrigger className="h-9 w-48"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="AUTO">Automático (ler do arquivo)</SelectItem><SelectItem value="NRT">NRT</SelectItem><SelectItem value="LOG">LOG</SelectItem></SelectContent>
            </Select>
          </label>
        </div>
        <input ref={input} type="file" accept="application/pdf" multiple hidden onChange={(e) => { receber(e.target.files); e.target.value = ""; }} />
        <button type="button" disabled={sem} onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
          onDrop={(e) => { e.preventDefault(); setArrastando(false); if (!sem) receber(e.dataTransfer.files); }}
          className={cn("flex w-full flex-col items-center gap-1 rounded-lg border-2 border-dashed p-6 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
            arrastando ? "border-primary bg-primary/5" : "border-border hover:bg-accent")}>
          <Upload className="h-6 w-6 text-primary" aria-hidden />
          <span className="font-medium">Arraste os PDFs aqui ou clique para escolher</span>
          <span className="text-2xs text-muted-foreground">Folha e comprovantes, NRT e LOG, vários de uma vez</span>
        </button>
        {ultimoEnvio && (() => {
          const hora = ultimoEnvio.quando.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
          if (!ultimoEnvio.aceitos) return (
            <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="font-semibold text-destructive">Nenhum arquivo PDF chegou ({hora}).</p>
                <p className="text-muted-foreground">{ultimoEnvio.ignorados.length ? `Recebido só: ${ultimoEnvio.ignorados.join(", ")} — não é PDF.` : "Nenhum arquivo foi selecionado ou arrastado."} Envie a folha analítica ou os comprovantes/extratos do banco em PDF.</p>
              </div>
            </div>);
          const comps = itens.filter((x) => x.tipo === "comprovantes");
          const folhas = itens.filter((x) => x.tipo === "folha");
          const lendo = itens.filter((x) => x.status === "lendo").length;
          const naoLidos = itens.filter((x) => x.status === "erro");
          return (
            <div role="status" className="space-y-1 rounded-md border border-success/40 bg-success/5 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold"><CheckCircle2 className="h-4 w-4 text-success" />{ultimoEnvio.aceitos} arquivo(s) recebido(s) às {hora}{lendo ? ` · lendo ${lendo}…` : ""}</p>
              <p><b>Comprovantes/extratos ({comps.length}):</b> {comps.length ? comps.map((x) => `${x.file.name} (${x.grupos?.reduce((s, g) => s + g.comps.length, 0) ?? 0} pagamento(s))`).join(" · ") : <span className="text-muted-foreground">nenhum</span>}</p>
              <p><b>Folhas ({folhas.length}):</b> {folhas.length ? folhas.map((x) => x.file.name).join(" · ") : <span className="text-muted-foreground">nenhuma</span>}</p>
              {naoLidos.length > 0 && <p className="text-destructive"><b>Chegaram mas não foram reconhecidos ({naoLidos.length}):</b> {naoLidos.map((x) => x.file.name).join(" · ")}</p>}
              {ultimoEnvio.ignorados.length > 0 && <p className="text-warning-foreground"><b>Ignorados (não são PDF):</b> {ultimoEnvio.ignorados.join(" · ")}</p>}
            </div>);
        })()}
        <div className="flex flex-wrap gap-2">
          {prontas > 1 && <Button size="sm" onClick={gravarTodas}>Salvar todos os conferidos ({prontas})</Button>}
          {comErro > 1 && <Button size="sm" variant="outline" onClick={reprocessarErros}><RotateCcw className="mr-1 h-4 w-4" />Reprocessar só os com erro ({comErro})</Button>}
        </div>
        {itens.map((it) => {
          const ps = it.status === "lendo" || it.status === "erro" ? [] : partes(it);
          const faltaEmpresa = ps.some((p) => !p.res.empresa);
          return (
            <div key={it.id} className="space-y-1.5 rounded-md border p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-medium">{it.tipo === "comprovantes" ? <Receipt className="h-4 w-4 text-primary" /> : <FileText className="h-4 w-4 text-primary" />}{it.file.name}</span>
                <span className="flex items-center gap-2">
                  {it.tipo && <Badge variant="outline">{it.tipo === "folha" ? "Folha analítica" : "Comprovantes"}</Badge>}
                  {it.status === "lendo" && <span className="flex items-center gap-1 text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />lendo…</span>}
                  {it.status === "erro" && <Badge variant="destructive">erro</Badge>}
                  {it.status === "gravada" && <Badge className="bg-success text-success-foreground">gravado</Badge>}
                </span>
              </div>
              {ps.map((p) => (
                <div key={p.chave} className="rounded bg-muted/40 p-2">
                  <p><b>{p.res.empresa ?? "Empresa ?"}</b> <span className="text-muted-foreground">({p.res.fonteEmpresa ? FONTE_LABEL[p.res.fonteEmpresa] : "não identificada"})</span>
                    {" · "}<b>{fmtMes(p.res.competencia)}</b> <span className="text-muted-foreground">({FONTE_LABEL[p.res.fonteCompetencia]})</span>
                    {" · "}{p.n} {it.tipo === "folha" ? "colaboradores" : `pagamento(s) · ${fmtBRL(p.g!.comps.reduce((s, c) => s + c.valor, 0))}`}</p>
                  {p.res.avisos.map((a) => <p key={a} className="text-warning-foreground">{a}</p>)}
                  {(() => { const ac = achados(it, p); if (!ac.length) return null; return (
                    <div className="mt-1 space-y-0.5">
                      {ac.map((a) => <p key={a.motivo} className={a.nivel === "bloqueia" ? "text-destructive" : "text-warning-foreground"}>{a.nivel === "bloqueia" ? "Conferir: " : "Atenção: "}{a.motivo}</p>)}
                      {bloqueia(ac) && it.status === "pronta" && <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={!!it.confirmados?.[p.chave]} onChange={(e) => atualizar(it.id, { confirmados: { ...it.confirmados, [p.chave]: e.target.checked } })} />Conferi as divergências e confirmo</label>}
                    </div>); })()}
                  {(it.status === "pronta") && (it.editar?.[p.chave] || it.corr?.[p.chave] ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="text-muted-foreground">Empresa correta:</span>
                      <Select value={it.corr?.[p.chave] ?? p.res.empresa ?? ""} onValueChange={(v) => atualizar(it.id, { corr: { ...it.corr, [p.chave]: v as Empresa } })}>
                        <SelectTrigger className="h-7 w-28"><SelectValue placeholder="Escolher" /></SelectTrigger>
                        <SelectContent><SelectItem value="NRT">NRT</SelectItem><SelectItem value="LOG">LOG</SelectItem></SelectContent>
                      </Select>
                      {it.corr?.[p.chave] && <Button size="sm" variant="ghost" className="h-7" onClick={() => { const c = { ...it.corr }; delete c[p.chave]; atualizar(it.id, { corr: c, editar: { ...it.editar, [p.chave]: false } }); }}>Desfazer correção</Button>}
                      {p.aprender && <span className="text-2xs text-muted-foreground">Será lembrada nas próximas importações.</span>}
                    </div>
                  ) : p.res.empresa && (
                    <button type="button" className="mt-1 text-2xs font-medium text-primary hover:underline" onClick={() => atualizar(it.id, { editar: { ...it.editar, [p.chave]: true } })}>Corrigir empresa</button>
                  ))}
                </div>
              ))}
              {it.tipo === "folha" && it.folha && <p>{it.folha.lotacoes.length} tomador(es) · líquido {fmtBRL(it.conf?.liquido)} · {it.conf?.ok ? <span className="text-success">totais conferem com o PDF</span> : <span className="text-destructive">totais divergentes do PDF</span>}</p>}
              {it.conf && !it.conf.ok && <ul className="list-disc pl-4 text-destructive">{it.conf.linhas.filter((x) => !x.ok).map((x) => <li key={x.codigo}>{x.nome}: lido {fmtBRL(x.liquido)} / PDF {fmtBRL(x.esperadoLiquido)}</li>)}</ul>}
              {it.erro && <p className="text-destructive"><b>Motivo:</b> {it.erro}</p>}
              {it.corrigir && <p><b>Como corrigir:</b> {it.corrigir}</p>}
              {it.status === "erro" && (
                <div className="flex gap-2 pt-1">
                  <Button size="sm" variant="outline" className="h-7" onClick={() => reprocessar(it)}><RotateCcw className="mr-1 h-3 w-3" />Reprocessar este arquivo</Button>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => setItens((a) => a.filter((x) => x.id !== it.id))}><XCircle className="mr-1 h-3 w-3" />Descartar</Button>
                </div>
              )}
              {!!it.repetidos?.length && it.status !== "gravada" && (
                <div className="rounded border border-warning/40 bg-warning/10 p-2">
                  <p className="font-medium">{it.repetidos.length} pagamento(s) já importado(s) antes: não serão lançados de novo.</p>
                  <ul className="mt-1 list-disc pl-4">{it.repetidos.slice(0, 20).map((r, k) => <li key={k}>{r.nome} · {fmtBRL(r.valor)}{r.data ? ` · ${r.data.slice(8, 10)}/${r.data.slice(5, 7)}/${r.data.slice(0, 4)}` : ""} ({r.motivo})</li>)}{it.repetidos.length > 20 && <li>e mais {it.repetidos.length - 20}…</li>}</ul>
                </div>
              )}
              {it.msg && <p className="flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" />{it.msg}</p>}
              {(it.status === "pronta" || it.status === "gravando") && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {(faltaEmpresa || it.manual) && (
                    <Select value={it.manual ?? ""} onValueChange={(v) => atualizar(it.id, { manual: v as Empresa })}>
                      <SelectTrigger className="h-7 w-36"><SelectValue placeholder="Escolher empresa" /></SelectTrigger>
                      <SelectContent><SelectItem value="NRT">NRT</SelectItem><SelectItem value="LOG">LOG</SelectItem></SelectContent>
                    </Select>
                  )}
                  <Button size="sm" className="h-7" disabled={sem || it.status === "gravando" || faltaEmpresa || pendente(it)} onClick={() => gravar(it)}>
                    {it.status === "gravando" && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}Conferido, salvar
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => setItens((a) => a.filter((x) => x.id !== it.id))}><XCircle className="mr-1 h-3 w-3" />Descartar</Button>
                </div>
              )}
            </div>
          );
        })}
        <p className="text-xs text-muted-foreground">Ao salvar vários arquivos, as folhas são gravadas antes dos comprovantes para cada pagamento já encontrar o colaborador. Depois confira em <Link to="/folha" className="underline">Painel</Link>.</p>
      </Card>

      <Card className="p-0">
        <p className="border-b px-4 py-2 text-sm font-semibold">Arquivos importados em {fmtMes(mes)}</p>
        <Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Tipo</TableHead><TableHead>Arquivo</TableHead><TableHead className="text-right">Registros</TableHead><TableHead className="text-right">Total lido</TableHead><TableHead className="text-right">Total do PDF</TableHead></TableRow></TableHeader>
          <TableBody>
            {imps.map((x) => (
              <TableRow key={x.id}>
                <TableCell>{new Date(x.created_at).toLocaleString("pt-BR")}</TableCell>
                <TableCell>{x.tipo === "folha" ? "Folha" : "Comprovantes"}</TableCell>
                <TableCell>{x.arquivo_nome}</TableCell>
                <TableCell className="text-right">{x.registros ?? "—"}</TableCell>
                <TableCell className="text-right">{fmtBRL(x.total_lido)}</TableCell>
                <TableCell className="text-right">{fmtBRL(x.total_esperado)}</TableCell>
              </TableRow>
            ))}
            {!imps.length && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Nenhum arquivo importado neste mês.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
