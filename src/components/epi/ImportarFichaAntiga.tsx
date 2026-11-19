import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, FileDown, FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFilial } from "@/hooks/use-filial";
import { hojeIso } from "@/lib/billing-status";
import { MOTIVO_LABEL, type Motivo } from "@/lib/epi";
import { acharColaborador, apelidosParaGravar, CAMPO_CADASTRO_LABEL, compararCadastro, conferirLinhas, linhasIniciais, linhasParaGravar, sha256Hex, type FichaLida, type LinhaRevisao } from "@/lib/epi-ficha-importada";
import { lerFichaEpiAntiga } from "@/lib/epi-ficha.functions";
import { readBmFile } from "@/lib/bm-file-reader";
import { normNome } from "@/lib/colaborador-vinculo";
import { avaliarCa, caDigitos, nomeOficialCa, type CaOficial } from "@/lib/epi-ca";
import { useColabsEpi, useEntregasEpi, useInvalidarEpi, useItensEpi, type ColabEpi } from "./dados";
import { abrirFichaPdf } from "./abrir-ficha-pdf";

const NOVO = "__novo";

/** Anexa uma ficha antiga (PDF/foto): lê, a pessoa confere, grava o histórico e gera a ficha nova no padrão atual. */
export function ImportarFichaAntiga({ colabFixo, onClose }: { colabFixo?: ColabEpi; onClose: () => void }) {
  const hoje = hojeIso();
  const ler = useServerFn(lerFichaEpiAntiga);
  const colabs = useColabsEpi();
  const itens = useItensEpi();
  const entregas = useEntregasEpi();
  const invalidar = useInvalidarEpi();
  const { todas: filiais } = useFilial();
  const [arquivo, setArquivo] = useState<{ file: File; sha: string } | null>(null);
  const [lendo, setLendo] = useState(false);
  const [lida, setLida] = useState<FichaLida | null>(null);
  const [colabId, setColabId] = useState<string>(colabFixo?.id ?? "");
  const [linhas, setLinhas] = useState<LinhaRevisao[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [feito, setFeito] = useState<number | null>(null);
  const [gerando, setGerando] = useState(false);
  // Colaboradores achados em outras filiais permitidas (fora da filial escolhida no topo) e como foram achados.
  // Várias fichas: fila do lote, resumo do que já foi salvo e o que o sistema aprendeu (texto da ficha → item).
  const [fila, setFila] = useState<File[]>([]);
  const [lote, setLote] = useState<{ total: number; salvas: { nome: string; n: number }[]; puladas: string[] }>({ total: 0, salvas: [], puladas: [] });
  const qc = useQueryClient();
  const apelidos = useQuery({
    queryKey: ["epi-apelidos"],
    queryFn: async () => { const { data, error } = await supabase.from("epi_item_apelidos").select("texto_norm,item_id"); if (error) throw error; return new Map((data ?? []).map((a) => [a.texto_norm, a.item_id])); },
  });
  const [extras, setExtras] = useState<ColabEpi[]>([]);
  const [achadoPor, setAchadoPor] = useState<string | null>(null);
  const [completando, setCompletando] = useState(false);
  const [mesmoNome, setMesmoNome] = useState<string | null>(null);
  // CA de cada linha conferido na base oficial do MTE (CAEPI).
  const cas = useMemo(() => [...new Set(linhas.map((l) => caDigitos(l.ca)).filter(Boolean))].sort(), [linhas]);
  const caBase = useQuery({
    queryKey: ["epi-ca-base", cas],
    enabled: cas.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("epi_ca_base").select("ca,validade,situacao,fabricante,equipamento,marca,referencia").in("ca", cas);
      if (error) throw error;
      return new Map((data ?? []).map((r) => [r.ca, r as CaOficial]));
    },
  });
  // Item novo com CA encontrado: o nome passa a ser o do CA oficial (pode ser editado).
  useEffect(() => {
    const m = caBase.data;
    if (!m) return;
    setLinhas((ls) => {
      let mudou = false;
      const novas = ls.map((l) => {
        const r = m.get(caDigitos(l.ca));
        if (!r || l.item_id || !l.novo || l.novo.nome === nomeOficialCa(r)) return l;
        mudou = true;
        return { ...l, novo: { ...l.novo, nome: nomeOficialCa(r), ca_numero: r.ca } };
      });
      return mudou ? novas : ls;
    });
  }, [caBase.data]);
  const listaColabs = useMemo(() => { const m = new Map((colabs.data ?? []).map((c) => [c.id, c])); for (const c of extras) if (!m.has(c.id)) m.set(c.id, c); return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome)); }, [colabs.data, extras]);

  const existentes = useMemo(() => (entregas.data ?? []).filter((e) => e.colaborador_id === colabId), [entregas.data, colabId]);
  const conf = useMemo(() => new Map(conferirLinhas(linhas, existentes, hoje).map((c) => [c.k, c])), [linhas, existentes, hoje]);
  const gravar = linhasParaGravar(linhas, existentes, hoje);
  const colab = listaColabs.find((c) => c.id === colabId) ?? null;
  const itensAtivos = (itens.data ?? []).filter((i) => i.ativo);

  const montar = (f: FichaLida, cid: string) => setLinhas(linhasIniciais(f, itens.data ?? [], (entregas.data ?? []).filter((e) => e.colaborador_id === cid), hoje, apelidos.data));
  const limpar = () => { setArquivo(null); setLida(null); setLinhas([]); setColabId(colabFixo?.id ?? ""); setAchadoPor(null); };
  /** Passa para a próxima ficha do lote; sem próxima, mostra o resumo. */
  const proxima = (resto: File[], salvas = lote.salvas) => {
    limpar();
    if (resto.length) { setFila(resto.slice(1)); void escolher(resto[0], resto.slice(1)); }
    else setFeito(salvas.reduce((s, x) => s + x.n, 0));
  };
  const iniciar = (files: File[]) => {
    if (!files.length) return;
    setLote({ total: files.length, salvas: [], puladas: [] });
    setFila(files.slice(1));
    void escolher(files[0], files.slice(1));
  };

  const escolher = async (file: File, resto: File[] = []) => {
    setLendo(true);
    try {
      const sha = await sha256Hex(await file.arrayBuffer());
      const { data: ja } = await supabase.from("epi_fichas_importadas").select("id,created_at,colaborador_id,itens_importados").eq("arquivo_sha256", sha).limit(1);
      if (ja?.length && ja[0].itens_importados > 0) {
        const nome = (colabs.data ?? []).find((c) => c.id === ja[0].colaborador_id)?.nome ?? "outro colaborador";
        throw new Error(`Esta ficha já foi anexada para ${nome} em ${new Date(ja[0].created_at).toLocaleDateString("pt-BR")}.`);
      }
      // Mesmo nome de arquivo não quer dizer mesma ficha: a identidade é o conteúdo (impressão digital do arquivo).
      const { data: mesmo } = await supabase.from("epi_fichas_importadas").select("id,created_at").eq("arquivo_nome", file.name).neq("arquivo_sha256", sha).limit(1);
      setMesmoNome(mesmo?.length ? `Já existe uma ficha anexada com o nome "${file.name}" (${new Date(mesmo[0].created_at).toLocaleDateString("pt-BR")}), mas o conteúdo é diferente — tratada como outro documento. Confira as linhas: as já lançadas são desmarcadas sozinhas.` : null);
      const conteudo = await readBmFile(file, { maxImagePages: 6 });
      const f = await ler({ data: { fileName: file.name, text: conteudo.text, images: conteudo.images.slice(0, 6) } });
      setArquivo({ file, sha });
      setLida(f);
      let achado = colabFixo ? null : acharColaborador(f, colabs.data ?? []);
      if (!colabFixo && (!achado || achado.por !== "cpf")) {
        // Procura também nas outras filiais que o usuário pode acessar (CPF → matrícula → nome).
        const { data: fora } = await supabase.rpc("epi_buscar_colaborador_ficha", { _cpf: f.cpf ?? "", _nome: f.nome ?? "", _matricula: f.matricula ?? "" });
        const lista = (fora ?? []) as (ColabEpi & { por: string })[];
        if (lista.length) {
          setExtras(lista.map(({ por: _p, ...c }) => ({ ...c, admissao: c.admissao ? String(c.admissao) : null })));
          const r = acharColaborador(f, lista);
          if (r && (!achado || r.por === "cpf")) achado = r;
        }
      }
      setAchadoPor(achado?.por ?? null);
      const cid = colabFixo?.id ?? achado?.id ?? "";
      setColabId(cid);
      montar(f, cid);
      if (!f.linhas.length) toast.warning("Nenhuma entrega encontrada na ficha.");
    } catch (e) {
      toast.error(`${file.name}: ${e instanceof Error ? e.message : "não foi possível ler a ficha."}`);
      setLote((l) => ({ ...l, puladas: [...l.puladas, file.name] }));
      if (resto.length) { setLendo(false); return proxima(resto); }
    } finally { setLendo(false); }
  };

  const mudar = (k: number, p: Partial<LinhaRevisao>) => setLinhas((ls) => ls.map((l) => (l.k === k ? { ...l, ...p } : l)));

  const salvar = async () => {
    if (!arquivo || !lida || !colab) return;
    if (!gravar.length) return toast.error("Nenhuma linha pronta para gravar.");
    setSalvando(true);
    let fichaId: string | null = null;
    const ext = (arquivo.file.name.split(".").pop() ?? "pdf").toLowerCase();
    const path = `epi-fichas/${colab.id}/${arquivo.sha}.${ext}`;
    try {
      const up = await supabase.storage.from("sgg-documentos").upload(path, arquivo.file, { contentType: arquivo.file.type || undefined });
      if (up.error && !/exist/i.test(up.error.message)) throw up.error;
      // Ficha já registrada numa tentativa que falhou antes das entregas: reaproveita (a ficha nunca é apagada).
      const { data: anterior } = await supabase.from("epi_fichas_importadas").select("id").eq("colaborador_id", colab.id).eq("arquivo_sha256", arquivo.sha).eq("itens_importados", 0).maybeSingle();
      const { data: ficha, error: e1 } = anterior ? { data: anterior, error: null } : await supabase.from("epi_fichas_importadas").insert({
        colaborador_id: colab.id, arquivo_path: path, arquivo_nome: arquivo.file.name, arquivo_sha256: arquivo.sha,
        data_ficha: lida.data_ficha && /^\d{4}-\d{2}-\d{2}$/.test(lida.data_ficha) ? lida.data_ficha : null,
        nome_documento: lida.nome, cpf_documento: lida.cpf, empresa_documento: lida.empresa, leitura: lida as never,
      }).select("id").single();
      if (e1) throw e1;
      fichaId = ficha.id;
      // Itens novos: um por nome/categoria; reaproveita se já existir com o mesmo nome.
      const novos = new Map<string, string>();
      for (const l of gravar.filter((x) => !x.item_id && x.novo)) {
        const chave = `${l.novo!.categoria}|${normNome(l.novo!.nome)}`;
        if (novos.has(chave)) continue;
        const igual = (itens.data ?? []).find((i) => i.categoria === l.novo!.categoria && normNome(i.nome) === normNome(l.novo!.nome));
        if (igual) { if (!igual.ativo) throw new Error(`O item ${igual.nome} está desativado no catálogo.`); novos.set(chave, igual.id); continue; }
        const { data: it, error } = await supabase.from("epi_itens").insert({
          categoria: l.novo!.categoria, nome: l.novo!.nome.trim(), ca_numero: l.novo!.ca_numero || null, tamanho_tipo: l.novo!.tamanho_tipo,
          observacoes: "Criado a partir de ficha antiga anexada — confira prazo de troca e CA.",
        }).select("id").single();
        if (error) throw error;
        novos.set(chave, it.id);
      }
      const { error: e2 } = await supabase.from("epi_entregas").insert(gravar.map((l) => ({
        colaborador_id: colab.id, item_id: l.item_id ?? novos.get(`${l.novo!.categoria}|${normNome(l.novo!.nome)}`)!,
        quantidade: l.quantidade, tamanho: l.tamanho, entregue_em: l.data, motivo: l.motivo, ca_numero: l.ca || null,
        devolvido_em: l.devolucao || null, devolucao_motivo: l.devolucao ? "Registrado na ficha antiga" : null,
        observacoes: l.lida.observacao, responsavel_entrega: l.responsavel || null, origem: "ficha_papel", ficha_importada_id: fichaId!,
      })));
      if (e2) throw e2;
      await supabase.from("epi_fichas_importadas").update({ itens_importados: gravar.length }).eq("id", fichaId);
      // Aprende: o texto de cada linha passa a apontar para o item escolhido (vale para as próximas fichas).
      const aprender = apelidosParaGravar(gravar.map((l) => ({ lida: l.lida, item_id: l.item_id ?? novos.get(`${l.novo!.categoria}|${normNome(l.novo!.nome)}`) ?? null })));
      if (aprender.length) {
        const { error: ea } = await supabase.from("epi_item_apelidos").upsert(aprender.map((a) => ({ ...a, updated_at: new Date().toISOString() })), { onConflict: "texto_norm" });
        if (ea) console.warn("aprendizado de itens não gravado", ea.message);
        await qc.invalidateQueries({ queryKey: ["epi-apelidos"] });
      }
      toast.success(`${colab.nome}: ${gravar.length} entrega(s) salvas.`);
      const salvas = [...lote.salvas, { nome: colab.nome, n: gravar.length }];
      setLote((l) => ({ ...l, salvas }));
      await invalidar();
      if (fila.length) proxima(fila, salvas); else setFeito(salvas.reduce((s2, x) => s2 + x.n, 0));
    } catch (e) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message; toast.error(msg ? `Não foi possível salvar: ${msg}` : "Não foi possível salvar.");
    } finally { setSalvando(false); }
  };

  const gerar = async () => {
    if (!colab) return;
    setGerando(true);
    try { await abrirFichaPdf({ colab, categoria: "todos", filial: filiais.find((f) => f.id === colab.filial_id)?.nome ?? null }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar a ficha."); }
    finally { setGerando(false); }
  };

  const comparacao = lida && colab ? compararCadastro(lida, colab) : [];
  const aCompletar = comparacao.filter((c) => c.situacao === "completar" && c.campo !== "nome");
  const completar = async () => {
    if (!colab || !lida) return;
    setCompletando(true);
    try {
      const { data, error } = await supabase.rpc("epi_completar_colaborador", {
        _id: colab.id, _cpf: lida.cpf ?? "", _funcao: lida.funcao ?? "", _matricula: lida.matricula ?? "",
        _admissao: (lida.admissao && /^\d{4}-\d{2}-\d{2}$/.test(lida.admissao) ? lida.admissao : null) as string,
      });
      if (error) throw error;
      const feitos = (data ?? []) as string[];
      if (feitos.length) setExtras((ex) => [...ex.filter((c) => c.id !== colab.id), { ...colab, ...(feitos.includes("cpf") ? { cpf: (lida.cpf ?? "").replace(/\D/g, "") } : {}), ...(feitos.includes("funcao") ? { funcao: lida.funcao } : {}), ...(feitos.includes("matricula") ? { matricula: lida.matricula } : {}), ...(feitos.includes("admissao") ? { admissao: lida.admissao } : {}) }]);
      toast.success(feitos.length ? `Cadastro completado: ${feitos.map((f) => CAMPO_CADASTRO_LABEL[f as keyof typeof CAMPO_CADASTRO_LABEL]).join(", ")}.` : "Nada a completar.");
      invalidar();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível completar o cadastro."); }
    finally { setCompletando(false); }
  };
  const POR_LABEL: Record<string, string> = { cpf: "pelo CPF", matricula: "pela matrícula", nome: "pelo nome", nome_parcial: "por parte do nome" };
  const nomeDifere = lida?.nome && colab && normNome(lida.nome) !== normNome(colab.nome);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="pr-6">Anexar ficha antiga de EPI{colabFixo ? ` — ${colabFixo.nome}` : ""}</DialogTitle>
          <DialogDescription>Envie a ficha preenchida (PDF ou foto). O sistema lê, você confere e o histórico fica salvo com o original anexado — o original nunca é apagado nem alterado. Não mexe no estoque.</DialogDescription>
        </DialogHeader>

        {feito !== null ? (
          <div className="space-y-3 py-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
            <p className="font-medium">{feito} entrega(s) salvas{lote.salvas.length > 1 ? ` em ${lote.salvas.length} fichas` : ` no histórico de ${colab?.nome}`}.</p>
            {lote.salvas.length > 1 && <ul className="mx-auto max-w-md text-left text-sm">{lote.salvas.map((x, i) => <li key={i}>• {x.nome}: {x.n} entrega(s)</li>)}</ul>}
            {lote.puladas.length > 0 && <p className="text-sm text-destructive">Não lidas ou puladas: {lote.puladas.join(", ")}</p>}
            {lote.salvas.length <= 1 && <Button onClick={gerar} disabled={gerando}>{gerando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}Exportar dossiê (PDF)</Button>}
          </div>
        ) : !lida ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-md border-2 border-dashed p-8 text-sm text-muted-foreground hover:bg-muted/40">
            {lendo ? <Loader2 className="h-8 w-8 animate-spin" /> : <FileUp className="h-8 w-8" />}
            {lendo ? `Lendo a ficha${lote.total > 1 ? ` ${lote.salvas.length + lote.puladas.length + 1} de ${lote.total}` : ""}…` : "Clique para escolher uma ou várias fichas (PDF ou foto)"}
            {!lendo && <span className="text-xs">Cada ficha conferida ensina o sistema: itens já corrigidos são reconhecidos sozinhos nas próximas.</span>}
            <input type="file" accept=".pdf,image/*" multiple className="hidden" disabled={lendo} onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; iniciar(fs); }} />
          </label>
        ) : (
          <div className="space-y-3">
            {lote.total > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2 text-sm">
                <span>Ficha {lote.salvas.length + lote.puladas.length + 1} de {lote.total} · {linhas.filter((l) => l.por === "aprendido" || l.por === "ca" || l.por === "nome").length} de {linhas.length} itens reconhecidos sozinhos</span>
                <Button size="sm" variant="ghost" disabled={salvando} onClick={() => { setLote((l) => ({ ...l, puladas: [...l.puladas, arquivo?.file.name ?? "ficha"] })); proxima(fila); }}>Pular esta ficha</Button>
              </div>
            )}
            <div className="grid gap-2 rounded-md border bg-muted/30 p-3 text-sm sm:grid-cols-2">
              <p><span className="text-muted-foreground">Na ficha:</span> {lida.nome ?? "—"}{lida.cpf ? ` · CPF ${lida.cpf}` : ""}{lida.funcao ? ` · ${lida.funcao}` : ""}</p>
              <p><span className="text-muted-foreground">Arquivo:</span> {arquivo?.file.name}{lida.data_ficha ? ` · ficha de ${lida.data_ficha.split("-").reverse().join("/")}` : ""}</p>
              {mesmoNome && <p className="sm:col-span-2 flex items-start gap-1 rounded border border-warning/50 bg-warning/10 p-2 text-xs"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{mesmoNome}</p>}
              <div className="sm:col-span-2">
                <Label className="text-xs">Colaborador</Label>
                <Select value={colabId} disabled={!!colabFixo} onValueChange={(v) => { setColabId(v); montar(lida, v); }}>
                  <SelectTrigger><SelectValue placeholder="Escolha o colaborador" /></SelectTrigger>
                  <SelectContent>{listaColabs.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}{c.ativo ? "" : " (inativo)"}</SelectItem>)}</SelectContent>
                </Select>
                {!colabId && <p className="mt-1 text-xs text-destructive">Colaborador não encontrado no cadastro (CPF, matrícula e nome conferidos em todas as suas filiais) — escolha na lista.</p>}
                {colabId && achadoPor && colab?.id === colabId && <p className="mt-1 flex items-center gap-1 text-xs text-success"><CheckCircle2 className="h-3.5 w-3.5" />Ligado automaticamente {POR_LABEL[achadoPor] ?? ""}{!(colabs.data ?? []).some((c) => c.id === colabId) ? " — está em outra filial" : ""}.</p>}
                {nomeDifere && <p className="mt-1 flex items-center gap-1 text-xs text-warning-foreground"><AlertTriangle className="h-3.5 w-3.5" />O nome na ficha é diferente do cadastro — confira.</p>}
              </div>
            </div>

            {comparacao.length > 0 && (
              <div className="rounded-md border p-3 text-sm">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">Ficha × cadastro</p>
                  {aCompletar.length > 0 && <Button size="sm" variant="outline" onClick={completar} disabled={completando}>{completando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Completar cadastro ({aCompletar.map((c) => CAMPO_CADASTRO_LABEL[c.campo]).join(", ")})</Button>}
                </div>
                <div className="grid gap-1 sm:grid-cols-5">
                  {comparacao.map((c) => (
                    <div key={c.campo} className="rounded border bg-muted/20 p-2 text-xs">
                      <p className="text-muted-foreground">{CAMPO_CADASTRO_LABEL[c.campo]}</p>
                      <p className="truncate" title={c.cadastro ?? ""}>{c.cadastro || "—"}</p>
                      <Badge variant={c.situacao === "diverge" ? "destructive" : c.situacao === "completar" ? "secondary" : "outline"} className="mt-1">{c.situacao === "igual" ? "Confere" : c.situacao === "completar" ? `Ficha: ${c.ficha}` : c.situacao === "diverge" ? `Ficha: ${c.ficha}` : "Sem dado na ficha"}</Badge>
                    </div>
                  ))}
                </div>
                {comparacao.some((c) => c.situacao === "diverge") && <p className="mt-2 text-xs text-destructive">Há dados diferentes do cadastro — confira antes de salvar. O cadastro nunca é sobrescrito automaticamente.</p>}
              </div>
            )}

            <ul className="space-y-2">
              {linhas.map((l) => {
                const c = conf.get(l.k)!;
                const caOf = caBase.data?.get(caDigitos(l.ca)) ?? null;
                const av = caDigitos(l.ca) && caBase.isLoading ? null : avaliarCa(l.ca, caOf, l.data, hoje);
                const itemCat = l.item_id ? itensAtivos.find((i) => i.id === l.item_id) : null;
                return (
                  <li key={l.k} className={`rounded-md border p-2 ${l.incluir ? "" : "opacity-60"}`}>
                    <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                      <Checkbox checked={l.incluir} onCheckedChange={(v) => mudar(l.k, { incluir: !!v })} aria-label="Incluir linha" />
                      <span className="font-medium">Lido: {l.lida.item}</span>
                      {l.por === "parecido" && <Badge variant="outline">item parecido — confira</Badge>}
                      {l.por === "aprendido" && <Badge variant="outline" className="border-success text-success">reconhecido pelo histórico</Badge>}
                      {!l.item_id && <Badge variant="outline">item novo no catálogo</Badge>}
                      {c.duplicada === "ja_lancada" && <Badge variant="outline" className="border-warning text-warning-foreground">já lançada</Badge>}
                      {c.duplicada === "repetida" && <Badge variant="outline" className="border-warning text-warning-foreground">repetida na ficha</Badge>}
                      {l.lida.assinada === false && <Badge variant="outline" className="border-destructive/40 text-destructive">sem rubrica no papel</Badge>}
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-8">
                      <div className="col-span-2"><Label className="text-xs">Item</Label>
                        <Select value={l.item_id ?? NOVO} onValueChange={(v) => mudar(l.k, v === NOVO ? { item_id: null, novo: l.novo ?? { nome: l.lida.item, categoria: "epi", tamanho_tipo: "unico", ca_numero: "" } } : { item_id: v })}>
                          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NOVO}>+ Criar: {l.novo?.nome ?? l.lida.item}</SelectItem>
                            {itensAtivos.map((i) => <SelectItem key={i.id} value={i.id}>{i.nome}{i.ca_numero ? ` · CA ${i.ca_numero}` : ""}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div><Label className="text-xs">Entrega</Label><Input type="date" className="h-8" max={hoje} value={l.data} onChange={(e) => mudar(l.k, { data: e.target.value })} /></div>
                      <div><Label className="text-xs">CA</Label><Input className="h-8" value={l.ca} onChange={(e) => mudar(l.k, { ca: e.target.value })} /></div>
                      <div><Label className="text-xs">Qtd / Tam.</Label>
                        <div className="flex gap-1"><Input type="number" min={1} max={50} className="h-8 w-14" value={l.quantidade} onChange={(e) => mudar(l.k, { quantidade: Number(e.target.value) || 1 })} /><Input className="h-8" value={l.tamanho} onChange={(e) => mudar(l.k, { tamanho: e.target.value })} /></div>
                      </div>
                      <div><Label className="text-xs">Motivo</Label>
                        <Select value={l.motivo} onValueChange={(v) => mudar(l.k, { motivo: v as Motivo })}>
                          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                          <SelectContent>{Object.entries(MOTIVO_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div><Label className="text-xs">Responsável</Label><Input className="h-8" value={l.responsavel} onChange={(e) => mudar(l.k, { responsavel: e.target.value })} /></div>
                      <div><Label className="text-xs">Devolução</Label><Input type="date" className="h-8" max={hoje} value={l.devolucao} onChange={(e) => mudar(l.k, { devolucao: e.target.value })} /></div>
                    </div>
                    {av && av.status !== "sem_ca" && (
                      <p className={`mt-1 flex flex-wrap items-center gap-1 text-xs ${av.status === "valido" ? "text-success" : av.status === "vencido_hoje" ? "text-warning-foreground" : "text-destructive"}`}>
                        {av.status === "valido" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                        {caOf ? <span><b>CA {caOf.ca}</b>: {nomeOficialCa(caOf)} · {av.texto}</span> : av.texto}
                        {itemCat && caOf && itemCat.ca_numero && caDigitos(itemCat.ca_numero) !== caOf.ca && <Badge variant="outline" className="border-warning text-warning-foreground">CA do catálogo é {itemCat.ca_numero}</Badge>}
                      </p>
                    )}
                    {!l.item_id && l.novo && (
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div className="col-span-2"><Label className="text-xs">Nome do item novo</Label><Input className="h-8" value={l.novo.nome} onChange={(e) => mudar(l.k, { novo: { ...l.novo!, nome: e.target.value } })} /></div>
                        <div><Label className="text-xs">Tipo</Label>
                          <Select value={l.novo.categoria} onValueChange={(v) => mudar(l.k, { novo: { ...l.novo!, categoria: v as "epi" | "uniforme" } })}>
                            <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                            <SelectContent><SelectItem value="epi">EPI</SelectItem><SelectItem value="uniforme">Uniforme</SelectItem></SelectContent>
                          </Select>
                        </div>
                      </div>
                    )}
                    {l.incluir && c.bloqueios.length > 0 && <p className="mt-1 text-xs text-destructive">{c.bloqueios.join(" · ")}</p>}
                  </li>
                );
              })}
              {!linhas.length && <li className="text-sm text-muted-foreground">Nenhuma entrega lida.</li>}
            </ul>
          </div>
        )}

        {feito === null && lida && (
          <DialogFooter className="items-center gap-2">
            <span className="mr-auto text-xs text-muted-foreground">{gravar.length} de {linhas.length} linha(s) serão salvas</span>
            <Button variant="outline" onClick={() => { setLida(null); setArquivo(null); setLinhas([]); }}>Outro arquivo</Button>
            <Button onClick={salvar} disabled={salvando || !colab || !gravar.length}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar histórico</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
