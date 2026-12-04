import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { usePermissoes } from "@/hooks/use-permissoes";
import { readBmFile } from "@/lib/bm-file-reader";
import { TIPOS_LOTE, elegivelLavagem, gravarDocumento, lerCsvLavagens, validarArquivo, type LinhaLavagem, type ResultadoDocumento, type TipoLote } from "@/lib/lavagens-lote";
import { PODE_VER, type OsRow, type VeiculoRow } from "./shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { confirmar } from "@/components/Confirmar";

type Rascunho = LinhaLavagem & { id: string; file: File; tipo: TipoLote | ""; osId: string; aceite: boolean; resultado?: ResultadoDocumento };
type Previa = { id: string; file: File; url: string; texto: string; visuais: string[]; aviso: string };
const vazia = (): LinhaLavagem => ({ placa: "", data: "", valor: "", os: "" });

export function LavagensLote({ ordens, veiculos }: { ordens: OsRow[]; veiculos: VeiculoRow[] }) {
  const auth = useAuth(); const permissoes = usePermissoes(); const qc = useQueryClient();
  const permitido = permissoes.ready && permissoes.pode("manutencao", "editar") && !auth.rolesLoading && auth.isAnyRole([...PODE_VER]);
  const acesso = useRef(permitido); acesso.current = permitido;
  const identidade = useRef(auth.user?.id); identidade.current = auth.user?.id;
  const [aberto, setAberto] = useState(false), [ocupado, setOcupado] = useState(false);
  const trava = useRef(false), local = useRef(new Map<string, ResultadoDocumento>());
  const urls = useRef<string[]>([]);
  const [previas, setPrevias] = useState<Previa[]>([]), [linhas, setLinhas] = useState<Rascunho[]>([]), [erro, setErro] = useState("");
  useEffect(() => () => { urls.current.forEach((url) => URL.revokeObjectURL(url)); }, []);
  const elegiveis = ordens.filter(elegivelLavagem);
  const limpar = () => { urls.current.forEach((url) => URL.revokeObjectURL(url)); urls.current = []; setPrevias([]); setLinhas([]); setErro(""); };
  const selecionar = async (files: File[]) => {
    if (trava.current || !acesso.current) return;
    trava.current = true; setOcupado(true); setErro("");
    try {
      if (files.length + previas.length > 20 || [...previas.map((p) => p.file), ...files].reduce((n, f) => n + f.size, 0) > 50 * 1024 * 1024) throw new Error("Limite: 20 arquivos / 50 MB por conferência. Nada foi enviado.");
      for (const file of files) {
        let url = "";
        try {
          validarArquivo(file);
          url = URL.createObjectURL(file);
          const imagem = /\.(png|jpe?g|webp)$/i.test(file.name);
          if (imagem) {
            const img = new Image(); img.src = url;
            await img.decode();
            if (Math.max(img.naturalWidth, img.naturalHeight) > 8192 || img.naturalWidth * img.naturalHeight > 20_000_000) throw new Error("Imagem excede 8192 px ou 20 megapixels; nenhuma redução automática.");
          }
          if (/\.pdf$/i.test(file.name)) {
            const pdfjs = await import("pdfjs-dist");
            pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
            const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
            try {
              if (pdf.numPages > 30) throw new Error("PDF excede 30 páginas; nenhuma leitura parcial.");
              for (let n = 1; n <= pdf.numPages; n++) {
                const v = (await pdf.getPage(n)).getViewport({ scale: 1.6 });
                if (Math.max(v.width, v.height) > 8192 || v.width * v.height > 20_000_000) throw new Error("Dimensões de página PDF excedem o limite de leitura segura.");
              }
            } finally { await pdf.loadingTask.destroy(); }
          }
          const leitura = imagem ? { text: null, images: [] as string[] } : await readBmFile(file, { completo: true });
          const dados = /\.csv$/i.test(file.name) ? lerCsvLavagens(leitura.text ?? "") : [vazia()];
          const id = crypto.randomUUID();
          urls.current.push(url);
          setPrevias((p) => [...p, { id, file, url, texto: leitura.text ?? "", visuais: leitura.images,
            aviso: imagem || !leitura.text ? "Sem extração textual: conferência visual manual obrigatória." : "Leitura completa para conferência. Sem IA ou interpretação automática de PDF/Excel/texto." }]);
          setLinhas((p) => [...p, ...dados.map((d) => ({ ...d, id: crypto.randomUUID(), file, tipo: "" as const, osId: "", aceite: false }))]);
        } catch (e) { if (url) URL.revokeObjectURL(url); setErro((p) => `${p}\n${file.name}: ${e instanceof Error ? e.message : "Falha de leitura"}`); }
      }
    } finally { trava.current = false; setOcupado(false); }
  };
  const editar = (id: string, patch: Partial<Rascunho>) => setLinhas((p) => p.map((l) => l.id === id ? { ...l, ...patch, aceite: patch.aceite ?? false } : l));
  const salvar = async () => {
    if (trava.current || !acesso.current) return;
    trava.current = true; setOcupado(true); setErro("");
    try {
      const uid = identidade.current;
      const selecionadas = linhas.filter((l) => l.aceite && !l.resultado);
      if (!selecionadas.length) throw new Error("Aceite ao menos uma linha conferida.");
      if (selecionadas.some((l) => !l.osId || !l.tipo)) throw new Error("Classifique e vincule todas as linhas aceitas.");
      const grupos: Rascunho[][] = [];
      for (const l of selecionadas) {
        const g = grupos.find((g) => g[0].file === l.file && g[0].osId === l.osId);
        if (g) { if (g[0].tipo !== l.tipo) throw new Error("Um arquivo na mesma O.S. deve ter uma única classificação."); g.push(l); } else grupos.push([l]);
      }
      if (!await confirmar(`Gravar ${grupos.length} vínculo(s) documental(is)?\n\nNF é APENAS cópia: não satisfaz fiscal/OC, não quita. Não fecha O.S., não substitui as 14 fotos ou conformidade. Lote não atômico; confira cada resultado.`)) return;
      for (const grupo of grupos) {
        const l = grupo[0];
        if (!acesso.current || identidade.current !== uid) throw new Error("A identidade ou o acesso mudou. Reabra a conferência.");
        const osEscolhida = elegiveis.find(o => o.id === l.osId);
        const placaVinculo = veiculos.find(v => v.id === osEscolhida?.veiculo_id)?.placa?.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (!placaVinculo || grupo.some(x => x.placa && x.placa.toUpperCase().replace(/[^A-Z0-9]/g, "") !== placaVinculo)) throw new Error("A placa transcrita diverge da O.S. escolhida ou o veículo não está disponível para conferência. Corrija o vínculo antes de gravar.");
        const resultado = await gravarDocumento({ file: l.file, osId: l.osId, tipo: l.tipo as TipoLote, aceite: true, linhas: grupo.map(({ placa, data, valor, os }) => ({ placa, data, valor, os })) }, {
          permitido: () => acesso.current && identidade.current === uid,
          os: async (id) => { const r = await supabase.from("manut_os").select("id,status,tipo,planos").eq("id", id).single(); if (r.error || !r.data) throw new Error(r.error?.message ?? "O.S. indisponível"); return r.data; },
          existente: async (id, marker) => { const r = await supabase.from("manut_os_documentos").select("id").eq("os_id", id).like("observacao", `${marker}%`).limit(1); if (r.error) throw new Error(r.error.message); return r.data?.[0]?.id ?? null; },
          upload: async (path, file) => { const r = await supabase.storage.from("manut-os-anexos").upload(path, file, { upsert: false }); if (r.error || !r.data?.path) throw new Error(r.error?.message ?? "Upload sem confirmação"); },
          inserir: async (doc) => { const r = await supabase.from("manut_os_documentos").insert(doc).select("id").single(); if (r.error || !r.data?.id) throw new Error(r.error?.message ?? "Documento sem confirmação"); return r.data.id; },
        }, local.current);
        setLinhas((p) => p.map((x) => grupo.some((g) => g.id === x.id) ? { ...x, resultado, aceite: false } : x));
        if (resultado.estado === "confirmado" || resultado.estado === "existente") void qc.invalidateQueries({ queryKey: ["manut-os-docs", l.osId] });
      }
    } catch (e) { setErro(e instanceof Error ? e.message : "Falha na conferência"); }
    finally { trava.current = false; setOcupado(false); }
  };
  if (!permitido) return null;
  return <section className="space-y-3 print:hidden" aria-label="Lavagens em lote">
    <Button variant="outline" disabled={ocupado} onClick={() => setAberto(!aberto)}>Lavagens em lote — conferência</Button>
    {aberto && <div className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">Documentos de lavagens existentes abertas (somente LAV)</h2>
      <p className="text-sm font-semibold text-destructive">NF aqui é APENAS cópia documental: NÃO satisfaz fiscal/OC, NÃO quita e NÃO fecha O.S. As 14 fotos e a conformidade continuam obrigatórias.</p>
      <p className="text-sm">Prévia apenas em memória, sem upload ao selecionar. CSV: placa,data,valor,os. Campos são transcrições editáveis, não lançamentos financeiros; não inferimos combustível ou valores. O.S. do CSV não vincula automaticamente: escolha abaixo.</p>
      <p className="text-xs text-muted-foreground">20 arquivos / 50 MB no lote; 25 MB por arquivo; CSV até 200 linhas; texto até 200 mil caracteres; PDF até 30 páginas (até 4 visuais no leitor); imagens/páginas até 8192 px e 20 MP. Sem truncamento. Idempotência hash + O.S. local e por marcador; concorrência entre sessões NÃO garantida. Lote NÃO atômico. Resultado incerto: não repetir; conferir tabela/storage. Nenhum órfão é removido automaticamente.</p>
      <Input aria-label="Selecionar documentos para conferência" type="file" multiple disabled={ocupado} accept=".pdf,.xlsx,.xlsm,.csv,.txt,.png,.jpg,.jpeg,.webp" onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; void selecionar(files); }} />
      {erro && <p role="alert" className="whitespace-pre-wrap text-sm text-destructive">{erro}</p>}
      {previas.map((p) => <details key={p.id} className="rounded border p-2"><summary>{p.file.name} — prévia completa</summary>
        <p className="text-xs">{p.aviso}</p><a className="text-primary underline" href={p.url} target="_blank" rel="noopener noreferrer">Abrir original local</a>
        {p.texto && <pre className="max-h-80 overflow-auto whitespace-pre-wrap text-xs">{p.texto}</pre>}
        {p.visuais.map((src, i) => <img key={i} src={src} alt={`Página visual para conferência ${i + 1}`} className="max-w-full" />)}
      </details>)}
      {linhas.map((l, i) => <fieldset key={l.id} disabled={ocupado || !!l.resultado} className="space-y-2 rounded border p-3">
        <legend className="text-sm">{i + 1}. {l.file.name}</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{(["placa", "data", "valor", "os"] as const).map((campo) => <label key={campo} className="text-xs">{campo === "os" ? "O.S. informada no documento (texto)" : campo}<Input value={l[campo]} onChange={(e) => editar(l.id, { [campo]: e.target.value })} /></label>)}</div>
        <label className="block text-xs">Classificação explícita <NativeSelect value={l.tipo} onChange={(e) => editar(l.id, { tipo: e.target.value as TipoLote })}><option value="">Escolher tipo</option>{Object.entries(TIPOS_LOTE).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</NativeSelect></label>
        <label className="block text-xs">Vínculo humano com O.S. existente <NativeSelect className="max-w-full" value={l.osId} onChange={(e) => editar(l.id, { osId: e.target.value })}><option value="">Escolher O.S. aberta LAV</option>{elegiveis.map((o) => <option key={o.id} value={o.id}>O.S. {o.numero} — {veiculos.find((v) => v.id === o.veiculo_id)?.placa ?? "Placa indisponível"}</option>)}</NativeSelect></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={l.aceite} onChange={(e) => editar(l.id, { aceite: e.target.checked })} />Conferi o original, os campos, a classificação e o vínculo desta linha.</label>
        {l.resultado && <p role="status" className="text-sm">{l.resultado.estado}: {l.resultado.mensagem} {l.resultado.id && `ID: ${l.resultado.id}`} {l.resultado.path && `Caminho: ${l.resultado.path}`}</p>}
      </fieldset>)}
      <div className="flex flex-wrap gap-2"><Button disabled={ocupado || !linhas.some((l) => l.aceite && !l.resultado)} onClick={() => void salvar()}>Gravar somente aceitos</Button><Button variant="ghost" disabled={ocupado} onClick={limpar}>Descartar prévias (não desfaz gravações)</Button></div>
      <p className="text-xs">Resultados individuais acima. Não há declaração de sucesso global. Nenhuma O.S. é criada e nenhum dado de fechamento/fiscal/fotos é alterado.</p>
    </div>}
  </section>;
}
