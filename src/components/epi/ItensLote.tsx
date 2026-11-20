// Cadastro em massa de itens, fotos em lote e liberação de EPI. Regras em @/lib/epi-itens-lote.
import { useMemo, useRef, useState } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "sonner";
import { CheckCircle2, Download, Images, Loader2, ShieldCheck, ShieldOff, Upload } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { caDigitos } from "@/lib/epi-ca";
import { casarFotos, chaveNomeItem, lerItensLote, type LinhaItemLote } from "@/lib/epi-itens-lote";
import { useInvalidarEpi } from "./dados";

export type ItemLib = { id: string; nome: string; categoria: string; ca_numero: string | null; ca_validade: string | null; foto_path?: string | null; liberado?: boolean; ca_situacao?: string | null };

/** CAs presentes na base oficial (para saber se o item pode ser liberado). */
export function useCasNaBase(cas: string[]) {
  const lista = [...new Set(cas.map(caDigitos).filter(Boolean))].sort();
  return useQuery({
    queryKey: ["epi-ca-base-itens", lista.join(",")],
    enabled: lista.length > 0,
    queryFn: async () => {
      const out = new Map<string, { validade: string | null; situacao: string | null; fabricante: string | null; equipamento: string | null }>();
      for (let i = 0; i < lista.length; i += 200) {
        const { data, error } = await supabase.from("epi_ca_base").select("ca,validade,situacao,fabricante,equipamento").in("ca", lista.slice(i, i + 200));
        if (error) throw error;
        for (const r of data ?? []) out.set(r.ca, r);
      }
      return out;
    },
  });
}

/** URLs assinadas das fotos (1 h). */
export function useFotosItens(paths: string[]) {
  const lista = [...new Set(paths.filter(Boolean))].sort();
  return useQuery({
    queryKey: ["epi-fotos-itens", lista.join(",")],
    enabled: lista.length > 0,
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("sgg-documentos").createSignedUrls(lista, 3600);
      if (error) throw error;
      return new Map((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path!, d.signedUrl]));
    },
  });
}

async function lerGrade(file: File): Promise<unknown[][]> {
  if (/\.(csv|txt)$/i.test(file.name)) return textoParaGrade(await file.text());
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  const out: unknown[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals = (row.values as unknown[]).slice(1).map((v) => (v && typeof v === "object" && "result" in (v as object) ? (v as { result: unknown }).result : v && typeof v === "object" && "text" in (v as object) ? (v as { text: unknown }).text : v));
    out.push(vals);
  });
  return out;
}
function textoParaGrade(t: string): unknown[][] {
  const linhas = t.split(/\r?\n/).filter((l) => l.trim());
  const sep = linhas[0]?.includes("\t") ? "\t" : linhas[0]?.includes(";") ? ";" : ",";
  return linhas.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, "")));
}

async function baixarModelo() {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Itens");
  ws.addRow(["Item", "Tipo", "Nº CA", "Troca", "Qtd", "Tamanho", "Estoque mínimo", "Custo unitário", "Fabricante"]);
  ws.addRow(["Botina de segurança com biqueira", "EPI", "40742", "12 meses", 1, "Calçado", 5, 89.9, ""]);
  ws.addRow(["Camisa polo", "Uniforme", "", "6 meses", 2, "Camisa", 10, 35, ""]);
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => { c.width = 22; });
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = "modelo-itens-epi.xlsx"; a.click();
}

export function CadastroLote({ itens, onClose }: { itens: ItemLib[]; onClose: () => void }) {
  const invalidar = useInvalidarEpi();
  const inp = useRef<HTMLInputElement>(null);
  const [texto, setTexto] = useState("");
  const [grade, setGrade] = useState<unknown[][] | null>(null);
  const [gravando, setGravando] = useState(false);
  const [feito, setFeito] = useState<string | null>(null);
  const r = useMemo(() => (grade ? lerItensLote(grade, itens.map((i) => i.nome)) : null), [grade, itens]);
  const cas = useCasNaBase((r?.linhas ?? []).map((l) => l.ca_numero ?? ""));
  const porNome = new Map(itens.map((i) => [chaveNomeItem(i.nome), i]));
  const validas = (r?.linhas ?? []).filter((l) => l.acao !== "ignorar");

  async function gravar() {
    setGravando(true);
    let novos = 0, atual = 0; const falhas: string[] = [];
    for (const l of validas) {
      const of = l.ca_numero ? cas.data?.get(l.ca_numero) : undefined;
      const row = {
        nome: l.nome, categoria: l.categoria, ca_numero: l.ca_numero, ca_validade: of?.validade ?? null, ca_situacao: of?.situacao ?? null,
        ca_fabricante: of?.fabricante ?? null, ca_conferido_em: of ? new Date().toISOString() : null, fabricante: l.fabricante ?? of?.fabricante ?? null,
        troca_dias: l.troca_dias, qtd_padrao: l.qtd_padrao, tamanho_tipo: l.tamanho_tipo, estoque_minimo: l.estoque_minimo, custo_unitario: l.custo_unitario,
        updated_at: new Date().toISOString(),
      };
      const ex = porNome.get(chaveNomeItem(l.nome));
      const { error } = ex ? await supabase.from("epi_itens").update(row).eq("id", ex.id) : await supabase.from("epi_itens").insert({ ...row, ativo: true });
      if (error) falhas.push(`Linha ${l.linha}: ${error.message}`); else if (ex) atual++; else novos++;
    }
    setGravando(false);
    await invalidar();
    setFeito(`${novos} item(ns) criado(s), ${atual} atualizado(s)${falhas.length ? `, ${falhas.length} com erro` : ""}.`);
    if (falhas.length) toast.error(falhas.slice(0, 3).join(" · ")); else toast.success("Cadastro em massa concluído.");
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl">
        <DialogHeader><DialogTitle>Cadastro em massa de EPIs e uniformes</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-xs text-muted-foreground">Envie uma planilha (Excel ou CSV) ou cole as linhas copiadas do Excel. Colunas aceitas: Item, Tipo, Nº CA, Troca (dias, meses ou anos), Qtd, Tamanho, Estoque mínimo, Custo unitário, Fabricante. Validade, situação e fabricante do CA vêm da base oficial do MTE. Itens com o mesmo nome são atualizados, nunca duplicados.</p>
          <div className="flex flex-wrap gap-2">
            <input ref={inp} type="file" hidden accept=".xlsx,.csv,.txt" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { setGrade(await lerGrade(f)); setFeito(null); } catch (er) { toast.error(`Não consegui ler a planilha: ${(er as Error).message}`); } }} />
            <Button size="sm" onClick={() => inp.current?.click()}><Upload className="mr-1 h-4 w-4" />Enviar planilha</Button>
            <Button size="sm" variant="outline" onClick={baixarModelo}><Download className="mr-1 h-4 w-4" />Baixar modelo</Button>
          </div>
          <Textarea rows={3} placeholder="…ou cole aqui (1ª linha = cabeçalho)" value={texto} onChange={(e) => setTexto(e.target.value)} />
          {texto.trim() && <Button size="sm" variant="outline" onClick={() => { setGrade(textoParaGrade(texto)); setFeito(null); }}>Ler texto colado</Button>}
          {r?.erroCabecalho && <p className="text-destructive">{r.erroCabecalho}</p>}
          {r && !r.erroCabecalho && (
            <>
              <p><b>{r.linhas.length}</b> linha(s): {r.linhas.filter((l) => l.acao === "novo").length} nova(s), {r.linhas.filter((l) => l.acao === "atualizar").length} atualização(ões), <span className="text-destructive">{r.linhas.filter((l) => l.acao === "ignorar").length} com erro</span>{cas.isLoading && " · conferindo CAs…"}</p>
              <div className="max-h-painel overflow-auto rounded border">
                <Table>
                  <TableHeader><TableRow><TableHead>Linha</TableHead><TableHead>Ação</TableHead><TableHead>Item</TableHead><TableHead>Tipo</TableHead><TableHead>CA (base oficial)</TableHead><TableHead className="text-right">Troca</TableHead><TableHead className="text-right">Custo</TableHead><TableHead>Observações</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {r.linhas.map((l: LinhaItemLote) => {
                      const of = l.ca_numero ? cas.data?.get(l.ca_numero) : undefined;
                      const caTxt = !l.ca_numero ? "—" : cas.isLoading ? l.ca_numero : of ? `${l.ca_numero} · ${of.situacao ?? ""} · val. ${of.validade ? of.validade.split("-").reverse().join("/") : "—"}` : `${l.ca_numero} · não encontrado`;
                      return (
                        <TableRow key={l.linha} className={l.acao === "ignorar" ? "bg-destructive/5" : ""}>
                          <TableCell>{l.linha}</TableCell>
                          <TableCell><Badge variant={l.acao === "ignorar" ? "destructive" : l.acao === "novo" ? "default" : "secondary"}>{l.acao}</Badge></TableCell>
                          <TableCell className="font-medium">{l.nome}</TableCell>
                          <TableCell>{l.categoria === "epi" ? "EPI" : "Uniforme"}</TableCell>
                          <TableCell className={l.ca_numero && !cas.isLoading && !of ? "text-destructive" : ""}>{caTxt}</TableCell>
                          <TableCell className="text-right">{l.troca_dias ? `${l.troca_dias} d` : "—"}</TableCell>
                          <TableCell className="text-right">{l.custo_unitario != null ? l.custo_unitario.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}</TableCell>
                          <TableCell className="text-xs">{[...l.erros.map((e) => `✖ ${e}`), ...l.avisos].join(" · ") || "ok"}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
          {feito && <p className="flex items-center gap-1 text-success"><CheckCircle2 className="h-4 w-4" />{feito}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button disabled={!validas.length || gravando || cas.isLoading || !!feito} onClick={gravar}>{gravando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Gravar {validas.length} item(ns)</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const MAX_FOTO = 8 * 1024 * 1024;
export async function enviarFotoItem(itemId: string, file: File) {
  if (!file.type.startsWith("image/")) throw new Error(`${file.name}: envie uma imagem (JPG, PNG ou WEBP).`);
  if (file.size > MAX_FOTO) throw new Error(`${file.name}: imagem acima de 8 MB.`);
  const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `epi-itens/${itemId}/${Date.now()}.${ext}`;
  const up = await supabase.storage.from("sgg-documentos").upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) throw new Error(up.error.message);
  const { error } = await supabase.from("epi_itens").update({ foto_path: path, updated_at: new Date().toISOString() }).eq("id", itemId);
  if (error) throw new Error(error.message);
}

export function FotosLote({ itens, onClose }: { itens: ItemLib[]; onClose: () => void }) {
  const invalidar = useInvalidarEpi();
  const inp = useRef<HTMLInputElement>(null);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const pares = useMemo(() => casarFotos(arquivos.map((f) => f.name), itens), [arquivos, itens]);
  const alvo = (arq: string, auto: string | null) => escolha[arq] ?? auto ?? "";
  async function enviar() {
    setEnviando(true); let ok = 0; const err: string[] = [];
    for (const f of arquivos) {
      const p = pares.find((x) => x.arquivo === f.name);
      const id = alvo(f.name, p?.item?.id ?? null);
      if (!id) continue;
      try { await enviarFotoItem(id, f); ok++; } catch (e) { err.push((e as Error).message); }
    }
    setEnviando(false); await invalidar();
    if (err.length) toast.error(err.slice(0, 3).join(" · "));
    toast.success(`${ok} foto(s) anexada(s).`);
    onClose();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader><DialogTitle>Fotos dos EPIs em lote</DialogTitle></DialogHeader>
        <p className="text-xs text-muted-foreground">Selecione várias fotos. O sistema liga cada uma ao item pelo nº do CA no nome do arquivo (ex.: <i>CA 40742.jpg</i>) ou pelo nome do item. Confira e ajuste antes de enviar. Trocar a foto de um item liberado retira a liberação.</p>
        <input ref={inp} type="file" hidden multiple accept="image/*" onChange={(e) => { setArquivos([...(e.target.files ?? [])]); setEscolha({}); e.target.value = ""; }} />
        <Button size="sm" className="w-fit" onClick={() => inp.current?.click()}><Images className="mr-1 h-4 w-4" />Escolher fotos</Button>
        {arquivos.length > 0 && (
          <div className="max-h-painel overflow-auto rounded border">
            <Table>
              <TableHeader><TableRow><TableHead>Arquivo</TableHead><TableHead>Item</TableHead><TableHead>Ligado por</TableHead></TableRow></TableHeader>
              <TableBody>
                {pares.map((p) => (
                  <TableRow key={p.arquivo}>
                    <TableCell className="text-xs">{p.arquivo}</TableCell>
                    <TableCell>
                      <NativeSelect className="h-8 w-full rounded border bg-background px-2 text-xs" value={alvo(p.arquivo, p.item?.id ?? null)} onChange={(e) => setEscolha({ ...escolha, [p.arquivo]: e.target.value })}>
                        <option value="">— não enviar —</option>
                        {itens.map((i) => <option key={i.id} value={i.id}>{i.nome}{i.ca_numero ? ` (CA ${i.ca_numero})` : ""}</option>)}
                      </NativeSelect>
                    </TableCell>
                    <TableCell className="text-xs">{escolha[p.arquivo] !== undefined ? "manual" : p.por === "CA" ? "nº do CA" : p.por === "nome" ? "nome do item" : p.por === "ambiguo" ? "CA em vários itens — escolha" : "não identificado"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={enviando || !pares.some((p) => alvo(p.arquivo, p.item?.id ?? null))} onClick={enviar}>{enviando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Enviar fotos</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LiberarItem({ item, pend, onClose }: { item: ItemLib; pend: string[]; onClose: () => void }) {
  const invalidar = useInvalidarEpi();
  const [obs, setObs] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const liberar = !item.liberado;
  async function salvar() {
    if (!liberar && obs.trim().length < 5) return toast.error("Informe o motivo para retirar a liberação.");
    setOcupado(true);
    const { error } = await supabase.from("epi_itens").update({ liberado: liberar, liberacao_obs: obs.trim() || null, updated_at: new Date().toISOString() }).eq("id", item.id);
    setOcupado(false);
    if (error) return toast.error(error.message);
    await invalidar();
    toast.success(liberar ? "EPI liberado para entrega." : "Liberação retirada.");
    onClose();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{liberar ? "Liberar" : "Retirar liberação de"} {item.nome}</DialogTitle></DialogHeader>
        {liberar && pend.length > 0 ? <p className="text-sm text-destructive">Ainda não pode ser liberado: {pend.join(", ")}.</p>
          : <p className="text-sm text-muted-foreground">{liberar ? "Confirma que o EPI foi conferido (CA válido na base oficial, foto e modelo corretos)? Fica registrado com seu nome e a data." : "O item volta a aparecer como não liberado nas fichas e relatórios."}</p>}
        <Input placeholder={liberar ? "Observação (opcional)" : "Motivo (obrigatório)"} value={obs} onChange={(e) => setObs(e.target.value)} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={ocupado || (liberar && pend.length > 0)} variant={liberar ? "default" : "destructive"} onClick={salvar}>
            {ocupado ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : liberar ? <ShieldCheck className="mr-1 h-4 w-4" /> : <ShieldOff className="mr-1 h-4 w-4" />}{liberar ? "Liberar" : "Retirar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
