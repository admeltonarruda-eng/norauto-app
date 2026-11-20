import { useMemo, useState } from "react";
import { CarregandoInline } from "@/components/EstadosLista";
import { Database, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAssinaturasEpi, useColabsEpi, useEntregasEpi, useItensEpi } from "@/components/epi/dados";
import { useFilial } from "@/hooks/use-filial";
import { hojeIso } from "@/lib/billing-status";
import { norm } from "@/lib/sgg-import";
import { tomadorDe, SEM_TOMADOR } from "@/lib/epi";

/**
 * Busca no próprio sistema a evidência de uma ação: fichas de EPI e uniformes do cliente,
 * com o relatório de gestão e os indicadores de performance de EPI do contrato no início do arquivo.
 */
type OnAnexado = (tratativaSugerida?: string) => void;
export function BuscarEvidenciaSistema({ acaoId, cliente, destaque, onAnexado }: { acaoId: string; cliente: string | null; destaque?: boolean; onAnexado: OnAnexado }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button size="sm" variant={destaque ? "default" : "outline"} onClick={() => setAberto(true)}><Database className="mr-1 h-4 w-4" />{destaque ? "Trazer fichas de EPI do cliente" : "Buscar no sistema"}</Button>
      {aberto && <Dialogo acaoId={acaoId} cliente={cliente} onClose={() => setAberto(false)} onAnexado={onAnexado} />}
    </>
  );
}

function Dialogo({ acaoId, cliente, onClose, onAnexado }: { acaoId: string; cliente: string | null; onClose: () => void; onAnexado: OnAnexado }) {
  const colabs = useColabsEpi();
  const entregas = useEntregasEpi();
  const assinaturas = useAssinaturasEpi();
  const itens = useItensEpi();
  const { todas: filiais } = useFilial();
  const filialNome = (id: string | null) => filiais.find((f) => f.id === id)?.nome ?? null;
  const tomadores = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of colabs.data ?? []) if (c.ativo) m.set(tomadorDe(c), (m.get(tomadorDe(c)) ?? 0) + 1);
    return [...m].filter(([t]) => t !== SEM_TOMADOR).sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [colabs.data]);
  const sugerido = useMemo(() => {
    const c = norm(cliente ?? "");
    return c ? tomadores.find(([t]) => c.startsWith(norm(t)) || norm(t).startsWith(c))?.[0] ?? null : null;
  }, [tomadores, cliente]);
  const [escolha, setEscolha] = useState<string | null>(null);
  const tomador = escolha ?? sugerido ?? "";
  const [comFichas, setComFichas] = useState(true);
  const [progresso, setProgresso] = useState<string | null>(null);
  const carregando = colabs.isLoading || entregas.isLoading || assinaturas.isLoading || itens.isLoading;

  async function gerar(modo: "anexar" | "baixar") {
    if (!tomador) return toast.error("Escolha o cliente.");
    const alvo = (colabs.data ?? []).filter((c) => c.ativo && tomadorDe(c) === tomador);
    setProgresso("relatório");
    try {
      const { gerarRelatorioTomadorPdf } = await import("@/lib/epi-relatorio-tomador");
      const relatorio = await gerarRelatorioTomadorPdf({ colaboradores: colabs.data ?? [], entregas: entregas.data ?? [], assinaturas: assinaturas.data ?? [], itens: itens.data ?? [], hoje: hojeIso(), tomadores: [tomador], filialNome });
      let bytes: Uint8Array | Blob = relatorio;
      let falhas: string[] = [];
      if (comFichas && alvo.length) {
        const { montarPacoteTomador } = await import("@/components/epi/abrir-ficha-pdf");
        const r = await montarPacoteTomador({ colabs: alvo, filialNome, relatorio, progresso: (f, t) => setProgresso(`fichas ${f}/${t}`) });
        bytes = r.bytes; falhas = r.falhas;
      }
      const blob = bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], { type: "application/pdf" });
      const nome = `${comFichas ? "Gestao e fichas EPI" : "Gestao e indicadores EPI"} - ${tomador} - ${hojeIso()}.pdf`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a"); link.href = url; link.download = nome; document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      if (modo === "baixar") { toast.success(`Arquivo baixado.${falhas.length ? ` Sem ficha: ${falhas.join(", ")}.` : ""}`); return; }
      setProgresso("anexando");
      const path = `acoes/${acaoId}/${crypto.randomUUID().slice(0, 8)}-${nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_")}`;
      const up = await supabase.storage.from("sgg-documentos").upload(path, blob, { contentType: "application/pdf" });
      if (up.error) throw new Error(`Não foi possível guardar o arquivo (${(blob.size / 1048576).toFixed(1)} MB): ${up.error.message}`);
      const desc = `Gerado do sistema: relatório de gestão e indicadores de EPI${comFichas ? ` + fichas de ${alvo.length - falhas.length} colaborador(es)` : ""} de ${tomador}`;
      const { error } = await supabase.from("sgg_acao_evidencias").insert({ acao_id: acaoId, arquivo_path: path, arquivo_nome: nome, mime: "application/pdf", tamanho: blob.size, descricao: desc });
      if (error) { await supabase.storage.from("sgg-documentos").remove([path]); throw error; }
      toast.success(`Evidência anexada.${falhas.length ? ` Sem ficha: ${falhas.join(", ")}.` : ""}`);
      const dataBr = hojeIso().split("-").reverse().join("/");
      onAnexado(`Fichas de EPI e uniformes de ${tomador} atualizadas no sistema (${alvo.length - falhas.length} colaborador(es) ativos), com relatório de análise, controle e KPIs de EPI do cliente, anexadas como evidência em ${dataBr}.`);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar a evidência.");
    } finally { setProgresso(null); }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !progresso && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Buscar evidência no sistema</DialogTitle>
          <DialogDescription>Fichas de EPI e uniformes já registradas, com a demonstração da gestão e os indicadores de performance do cliente no início do arquivo.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Cliente (tomador)</Label>
            <Select value={tomador} onValueChange={setEscolha} disabled={carregando}>
              <SelectTrigger><SelectValue placeholder={carregando ? <CarregandoInline /> : "Escolha o cliente"} /></SelectTrigger>
              <SelectContent>{tomadores.map(([t, n]) => <SelectItem key={t} value={t}>{t} ({n})</SelectItem>)}</SelectContent>
            </Select>
            {sugerido && !escolha && <p className="text-xs text-muted-foreground">Sugerido pelo contrato da ação.</p>}
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={comFichas} onCheckedChange={setComFichas} />Incluir as fichas de todos os colaboradores ativos</label>
          <p className="text-xs text-muted-foreground">O arquivo começa com o método de controle e os KPIs (conformidade, cadastro, cobertura, assinaturas, trocas em dia e CA válido) e segue com as fichas. Em "Anexar e baixar" ele vira evidência deste item na hora, preenche a tratativa (se estiver vazia) e também é baixado.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={!!progresso} onClick={onClose}>Cancelar</Button>
          <Button variant="outline" disabled={!!progresso || carregando || !tomador} onClick={() => gerar("baixar")}>Só baixar</Button>
          <Button disabled={!!progresso || carregando || !tomador} onClick={() => gerar("anexar")}>
            {progresso ? <><Loader2 className="mr-1 h-4 w-4 animate-spin" />{progresso}</> : "Anexar e baixar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
