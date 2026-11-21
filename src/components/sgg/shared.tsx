import { useState } from "react";
import { Status } from "@/components/dados/StatusPill";
import { ESTADOS } from "@/lib/status-taxonomia";
import { confirmar } from "@/components/Confirmar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Plus, Paperclip, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  labelTipo, requisitosDo, validadeSugerida, diasAte,
  type Escopo, type ItemAvaliacao, type SituacaoDoc,
} from "@/lib/sgg-requisitos";
import { hojeIso } from "@/lib/billing-status";
import { useFilial } from "@/hooks/use-filial";
import { ASO_TIPO_LABEL } from "@/lib/sgg-aso";

export type SggDoc = {
  id: string; escopo: string; tipo: string; contract_id: string | null; colaborador_id: string | null; veiculo_id: string | null;
  filial_id: string | null; emissao: string | null; validade: string | null; resultado: string | null; arquivo_path: string | null; arquivo_nome: string | null;
  observacoes: string | null; created_at: string; aso_tipo?: string | null; restricoes?: string | null;
};

export const fmtData = (iso: string | null | undefined) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");

export const SITUACAO: Record<SituacaoDoc, { label: string; cls: string }> = {
  ok: { label: ESTADOS.em_dia.rotulo, cls: "bg-success text-success-foreground" },
  a_vencer: { label: ESTADOS.a_vencer.rotulo, cls: "bg-warning text-warning-foreground" },
  vencido: { label: "Vencido", cls: "bg-destructive text-destructive-foreground" },
  faltando: { label: "Faltando", cls: "bg-destructive/15 text-destructive border border-destructive/30" },
  sem_validade: { label: "Sem validade", cls: "bg-muted text-muted-foreground" },
};

export function SituacaoBadge({ s, opcional }: { s: SituacaoDoc; opcional?: boolean }) {
  if (opcional && s === "faltando") return <Status dominio="documento" valor="sem_validade" rotulo="Não enviado" />;
  return <Status dominio="documento" valor={s} />;
}

export function PctBadge({ pct }: { pct: number }) {
  const cls = pct >= 90 ? "bg-success text-success-foreground" : pct >= 70 ? "bg-warning text-warning-foreground" : "bg-destructive text-destructive-foreground";
  return <Badge className={cls}>{pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</Badge>;
}

export function useContratos() {
  return useQuery({
    queryKey: ["sgg-contratos"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts").select("id,numero_contrato,cod_sap,contratada,cnpj,status").order("contratada");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useSggDocs() {
  return useQuery({
    queryKey: ["sgg-docs"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_documentos").select("*").order("created_at", { ascending: false }).limit(5000);
      if (error) throw error;
      return (data ?? []) as SggDoc[];
    },
  });
}

export async function abrirArquivo(path: string) {
  const { data, error } = await supabase.storage.from("sgg-documentos").createSignedUrl(path, 300);
  if (error || !data) { toast.error("Não foi possível abrir o arquivo."); return; }
  window.open(data.signedUrl, "_blank", "noopener");
}

interface DocDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  escopo: Escopo;
  colaboradorId?: string | null;
  veiculoId?: string | null;
  tipoInicial?: string | null;
  titulo?: string;
  /** Documentos da empresa: CNPJ a que o documento pertence. */
  filialId?: string | null;
}

export function DocumentoDialog({ open, onOpenChange, escopo, colaboradorId, veiculoId, tipoInicial, titulo, filialId }: DocDialogProps) {
  const qc = useQueryClient();
  const { permitidas, ativa } = useFilial();
  const [tipo, setTipo] = useState(tipoInicial ?? "");
  const [emissao, setEmissao] = useState("");
  const [validade, setValidade] = useState("");
  const [validadeManual, setValidadeManual] = useState(false);
  const [resultado, setResultado] = useState("Apto");
  const [filial, setFilial] = useState(filialId ?? "");
  const [obs, setObs] = useState("");
  const [asoTipo, setAsoTipo] = useState("periodico");
  const [restricoes, setRestricoes] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);

  const reqs = requisitosDo(escopo);

  // Reinicia ao abrir para outro documento.
  const [chave, setChave] = useState("");
  const chaveAtual = `${open}-${tipoInicial}-${colaboradorId}-${veiculoId}-${filialId}`;
  if (chave !== chaveAtual) {
    setChave(chaveAtual);
    if (open) { setTipo(tipoInicial ?? ""); setEmissao(""); setValidade(""); setValidadeManual(false); setResultado("Apto"); setObs(""); setAsoTipo("periodico"); setRestricoes(""); setArquivo(null); setFilial(filialId ?? ativa?.id ?? ""); }
  }

  const mudarEmissao = (v: string) => {
    setEmissao(v);
    if (!validadeManual) setValidade(validadeSugerida(tipo, v) ?? "");
  };
  const mudarTipo = (v: string) => {
    setTipo(v);
    if (!validadeManual) setValidade(validadeSugerida(v, emissao) ?? "");
  };

  async function salvar() {
    if (!tipo) { toast.error("Escolha o tipo de documento."); return; }
    if (escopo === "empresa" && !filial) { toast.error("Escolha o CNPJ (filial) do documento."); return; }
    if (validade && emissao && validade < emissao) { toast.error("A validade não pode ser antes da emissão."); return; }
    setSalvando(true);
    try {
      let arquivo_path: string | null = null;
      if (arquivo) {
        const limpo = arquivo.name.normalize("NFD").replace(/[^\w.-]+/g, "_");
        arquivo_path = `${escopo}/${escopo === "empresa" ? filial : colaboradorId ?? veiculoId ?? "empresa"}/${crypto.randomUUID()}-${limpo}`;
        const up = await supabase.storage.from("sgg-documentos").upload(arquivo_path, arquivo, { contentType: arquivo.type || undefined });
        if (up.error) throw up.error;
      }
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase.from("sgg_documentos").insert({
        escopo, tipo,
        colaborador_id: escopo === "colaborador" ? colaboradorId ?? null : null,
        veiculo_id: escopo === "veiculo" ? veiculoId ?? null : null,
        contract_id: null,
        ...(escopo === "empresa" ? { filial_id: filial } : {}),
        emissao: emissao || null, validade: validade || null,
        resultado: tipo === "aso" ? resultado : null,
        aso_tipo: tipo === "aso" ? asoTipo : null,
        restricoes: tipo === "aso" && restricoes.trim() ? restricoes.trim() : null,
        arquivo_path, arquivo_nome: arquivo?.name ?? null,
        observacoes: obs || null, created_by: u.user?.id ?? null,
      });
      if (error) throw error;
      toast.success("Documento registrado.");
      qc.invalidateQueries({ queryKey: ["sgg-docs"] });
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar o documento.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{titulo ?? "Registrar documento"}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Tipo de documento</Label>
            <Select value={tipo} onValueChange={mudarTipo}>
              <SelectTrigger><SelectValue placeholder="Escolha…" /></SelectTrigger>
              <SelectContent>
                {reqs.map((r) => <SelectItem key={r.codigo} value={r.codigo}>{r.label}</SelectItem>)}
                <SelectItem value="outro">Outro documento</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label>Emissão / realização</Label><Input type="date" value={emissao} onChange={(e) => mudarEmissao(e.target.value)} /></div>
            <div className="grid gap-1.5"><Label>Validade</Label><Input type="date" value={validade} onChange={(e) => { setValidade(e.target.value); setValidadeManual(true); }} /></div>
          </div>
          {tipo && validadeSugerida(tipo, "2000-01-01") && <p className="-mt-1 text-xs text-muted-foreground">A validade é calculada pela emissão; ajuste se o laudo ou órgão indicar outra data.</p>}
          {tipo === "aso" && (
            <div className="grid gap-1.5">
              <Label>Tipo de exame</Label>
              <Select value={asoTipo} onValueChange={setAsoTipo}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(ASO_TIPO_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          {tipo === "aso" && resultado !== "Apto" && (
            <div className="grid gap-1.5"><Label>Restrições</Label><Input value={restricoes} onChange={(e) => setRestricoes(e.target.value)} placeholder="Ex.: não dirigir à noite" /></div>
          )}
          {tipo === "aso" && (
            <div className="grid gap-1.5">
              <Label>Resultado</Label>
              <Select value={resultado} onValueChange={setResultado}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="Apto">Apto</SelectItem><SelectItem value="Apto com restrição">Apto com restrição</SelectItem><SelectItem value="Inapto">Inapto</SelectItem></SelectContent>
              </Select>
            </div>
          )}
          {escopo === "empresa" && (
            <div className="grid gap-1.5">
              <Label>CNPJ / filial</Label>
              <Select value={filial} onValueChange={setFilial}>
                <SelectTrigger><SelectValue placeholder="Escolha…" /></SelectTrigger>
                <SelectContent>{permitidas.map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}{f.cnpj ? ` · ${f.cnpj}` : ""}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label>Arquivo (PDF ou imagem)</Label>
            <Input type="file" accept=".pdf,image/*,.doc,.docx,.xlsx" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
          </div>
          <div className="grid gap-1.5"><Label>Observações</Label><Textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Lista de requisitos de uma pessoa/veículo/empresa com situação e ações. */
export function RequisitosLista({ itens, onAdicionar, historico }: {
  itens: ItemAvaliacao<SggDoc>[];
  onAdicionar: (tipo: string) => void;
  historico?: SggDoc[];
}) {
  const qc = useQueryClient();
  const hoje = hojeIso();
  async function excluir(d: SggDoc) {
    if (!(await confirmar(`Excluir o registro "${labelTipo(d.tipo)}"?`))) return;
    if (d.arquivo_path) await supabase.storage.from("sgg-documentos").remove([d.arquivo_path]);
    const { error } = await supabase.from("sgg_documentos").delete().eq("id", d.id);
    if (error) toast.error(error.message); else { toast.success("Registro excluído."); qc.invalidateQueries({ queryKey: ["sgg-docs"] }); }
  }
  const grupos = Array.from(new Set(itens.map((i) => i.req.categoria)));
  return (
    <div className="space-y-4">
      {grupos.map((g) => (
        <div key={g}>
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g}</h4>
          <ul className="divide-y divide-border rounded-md border border-border">
            {itens.filter((i) => i.req.categoria === g).map((i) => (
              <li key={i.req.codigo} className="flex flex-wrap items-center gap-2 p-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{i.req.label}{!i.req.obrigatorio && <span className="ml-1 text-xs font-normal text-muted-foreground">(recomendado)</span>}</div>
                  <div className="text-xs text-muted-foreground">
                    {i.req.referencia}
                    {i.doc && <> · emissão {fmtData(i.doc.emissao)} · validade {fmtData(i.doc.validade)}{i.doc.validade && ` (${diasAte(i.doc.validade, hoje)} dias)`}{i.doc.resultado && ` · ${i.doc.resultado}`}</>}
                  </div>
                  {i.alerta && <div className="mt-0.5 text-xs font-medium text-destructive">{i.alerta}</div>}
                </div>
                <SituacaoBadge s={i.situacao} opcional={!i.req.obrigatorio} />
                {i.doc?.arquivo_path && (
                  <Button size="icon" variant="ghost" aria-label="Abrir arquivo" onClick={() => abrirArquivo(i.doc!.arquivo_path!)}><Paperclip className="h-4 w-4" /></Button>
                )}
                <Button size="sm" variant="outline" onClick={() => onAdicionar(i.req.codigo)}><Plus className="mr-1 h-3.5 w-3.5" />{i.doc ? "Renovar" : "Enviar"}</Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {historico && historico.length > 0 && (
        <div>
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Histórico de registros</h4>
          <ul className="divide-y divide-border rounded-md border border-border text-sm">
            {historico.map((d) => (
              <li key={d.id} className="flex items-center gap-2 p-2">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{labelTipo(d.tipo)} · validade {fmtData(d.validade)}{d.observacoes && ` · ${d.observacoes}`}</span>
                {d.arquivo_path && <Button size="icon" variant="ghost" aria-label="Abrir arquivo" onClick={() => abrirArquivo(d.arquivo_path!)}><Paperclip className="h-4 w-4" /></Button>}
                <Button size="icon" variant="ghost" aria-label="Excluir registro" onClick={() => excluir(d)}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function SemPermissao() {
  return <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">O módulo SGG é restrito à equipe interna (administrador, gestor, fiscal, analista ou gerente geral).</div>;
}

export const PODE_SGG = ["admin", "gestor", "fiscal", "analista", "gerente_geral"] as const;

export const RESULTADO_CLS: Record<string, string> = {
  aprovado: "bg-success text-success-foreground",
  aprovado_ressalvas: "bg-warning text-warning-foreground",
  reprovado: "bg-destructive text-destructive-foreground",
};

/** Filiais que a tela mostra: a escolhida no topo ou todas as liberadas. */
export function useFiliaisVisiveis() {
  const { ativa, permitidas, carregando } = useFilial();
  return { filiais: ativa ? [ativa] : permitidas, carregando };
}
