import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  casarColaborador, casarTreinamento, chaveParticipacao, lerControle, mapearCabecalho, normTexto,
  type Celula, type LinhaControle,
} from "@/lib/treinamentos";
import { fmtData, useInvalidarTreinamentos, type useTreinamentos } from "./dados";

type D = ReturnType<typeof useTreinamentos>;
type Lido = { arquivo: string; linhas: LinhaControle[]; erros: { linha: number; msg: string }[] };

function valor(v: unknown): Celula {
  if (v == null) return null;
  if (v instanceof Date || typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "sim" : "não";
  const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[]; hyperlink?: string };
  if (o.richText) return o.richText.map((r) => r.text).join("");
  if (o.result !== undefined) return valor(o.result);
  if (o.text !== undefined) return valor(o.text);
  return String(v);
}

export function ImportarTreinamentos({ d, onClose }: { d: D; onClose: () => void }) {
  const invalidar = useInvalidarTreinamentos();
  const [lido, setLido] = useState<Lido | null>(null);
  const [mapa, setMapa] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  async function ler(file: File) {
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      for (const ws of wb.worksheets) {
        let cab: string[] = [];
        let cabRow = 0;
        ws.eachRow((row, n) => {
          if (cabRow) return;
          const vals = (row.values as unknown[]).map((v) => String(valor(v) ?? ""));
          const m = mapearCabecalho(vals);
          if (m.nome != null && m.treinamento != null) { cab = vals; cabRow = n; }
        });
        if (!cabRow) continue;
        const linhas: Celula[][] = [];
        ws.eachRow((row, n) => { if (n > cabRow) linhas.push((row.values as unknown[]).map(valor)); });
        const r = lerControle(linhas, cabRow + 1, cab);
        setLido({ arquivo: file.name, ...r });
        setMapa({});
        return;
      }
      throw new Error("Não encontrei as colunas NOME e TREINAMENTO(S) em nenhuma aba.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível ler a planilha.");
    }
  }

  const analise = useMemo(() => {
    if (!lido) return null;
    const existentes = new Set(d.parts.map((p) => chaveParticipacao(p.colaborador_id, p.treinamento_id, p.data_conclusao)));
    const desconhecidos = new Map<string, LinhaControle>();
    const resolvido = (l: LinhaControle): string | null => {
      const k = normTexto(l.treinamento);
      if (mapa[k]) return mapa[k];
      const t = casarTreinamento(l.treinamento, l.norma, d.treinos);
      if (t) return t.id;
      if (!desconhecidos.has(k)) desconhecidos.set(k, l);
      return "novo";
    };
    const vistos = new Set<string>();
    const ok: { l: LinhaControle; colabId: string; treino: string }[] = [];
    const fora: { l: LinhaControle; motivo: string }[] = [];
    for (const l of lido.linhas) {
      const tr = resolvido(l);
      const { colab, motivo } = casarColaborador(l, d.colabs);
      if (!colab) { fora.push({ l, motivo: motivo ?? "sem cadastro" }); continue; }
      if (tr === "ignorar") { fora.push({ l, motivo: "treinamento marcado para ignorar" }); continue; }
      const chave = chaveParticipacao(colab.id, tr ?? "novo", l.data!) + `|${normTexto(l.treinamento)}`;
      if (vistos.has(chave)) { fora.push({ l, motivo: "linha repetida na planilha (mesma pessoa, treinamento e data)" }); continue; }
      vistos.add(chave);
      if (tr && tr !== "novo" && existentes.has(chaveParticipacao(colab.id, tr, l.data!))) { fora.push({ l, motivo: "já lançado no sistema" }); continue; }
      ok.push({ l, colabId: colab.id, treino: tr ?? "novo" });
    }
    return { ok, fora, desconhecidos: [...desconhecidos.entries()] };
  }, [lido, mapa, d.parts, d.treinos, d.colabs]);

  async function baixarRelatorio() {
    if (!lido || !analise) return;
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Não importadas");
    ws.addRow(["Linha", "Nome", "Matrícula", "Treinamento", "Data", "Status", "Motivo"]);
    for (const e of lido.erros) ws.addRow([e.linha, "", "", "", "", "", e.msg]);
    for (const { l, motivo } of analise.fora) ws.addRow([l.linha, l.nome, l.matricula ?? "", l.treinamento, fmtData(l.data), l.presenca, motivo]);
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((c) => { c.width = 22; });
    { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Treinamentos não importados" }, rc.textosDoWorkbook(wb)); }
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `treinamentos-nao-importados-${lido.arquivo.replace(/\.\w+$/, "")}.xlsx`;
    a.click();
  }

  async function confirmar() {
    if (!lido || !analise || !analise.ok.length) return;
    setEnviando(true);
    try {
      // Treinamentos novos entram no catálogo com norma, carga e validade da planilha.
      const novos = new Map<string, string>();
      for (const [k, l] of analise.desconhecidos) {
        if ((mapa[k] ?? "novo") !== "novo" || !analise.ok.some((x) => x.treino === "novo" && normTexto(x.l.treinamento) === k)) continue;
        const { data, error } = await supabase.from("sgg_treinamentos").insert({
          nome: l.treinamento, norma: l.norma, carga_horaria_h: l.cargaHoraria, validade_meses: l.validadeMeses,
          observacoes: `Criado na importação de ${lido.arquivo}`,
        }).select("id").single();
        if (error) throw new Error(error.code === "23505" ? `"${l.treinamento}" já existe no catálogo — escolha-o na lista.` : error.message);
        novos.set(k, data.id);
      }
      const rows = analise.ok.map(({ l, colabId, treino }) => ({
        colaborador_id: colabId,
        treinamento_id: treino === "novo" ? novos.get(normTexto(l.treinamento))! : treino,
        data_conclusao: l.data!,
        presenca: l.presenca,
        justificativa: l.presenca === "ausente" ? `Falta registrada na planilha ${lido.arquivo}, sem justificativa` : null,
        carga_horaria_h: l.cargaHoraria,
        origem: "importacao",
        fonte: lido.arquivo,
        observacoes: [l.turma && `Turma ${l.turma}`, l.site && `Site ${l.site}`, l.gestor && `Gestor na planilha: ${l.gestor}`].filter(Boolean).join(" · ") || null,
      }));
      let n = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const { data, error } = await supabase.from("sgg_treinamento_participacoes")
          .upsert(rows.slice(i, i + 500), { onConflict: "colaborador_id,treinamento_id,data_conclusao", ignoreDuplicates: true }).select("id");
        if (error) throw error;
        n += data?.length ?? 0;
      }
      toast.success(`${n} lançamento(s) importados${novos.size ? `, ${novos.size} treinamento(s) novos no catálogo` : ""}. ${analise.fora.length + lido.erros.length} linha(s) ficaram no relatório.`);
      invalidar();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro na importação.");
    } finally {
      setEnviando(false);
    }
  }

  const naoImportadas = (analise?.fora.length ?? 0) + (lido?.erros.length ?? 0);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader><DialogTitle className="pr-6">Importar controle de treinamentos realizados</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Planilha Excel com as colunas STATUS (Presente/Ausente), NOME, TREINAMENTO(S), MATRÍCULA e DATA TREINAMENTO; NORMA, PERIODICIDADE, CH, TURMA, SITE e GESTOR são opcionais.
            Só entra quem já está no cadastro de colaboradores (pela matrícula, sem zeros à esquerda, ou pelo nome). Vencimento e "dias a vencer" da planilha são ignorados — o sistema recalcula.
          </p>
          <Input type="file" accept=".xlsx,.xlsm" className="max-w-xs" onChange={(e) => { const f = e.target.files?.[0]; if (f) ler(f); }} />
          {lido && analise && (
            <div className="space-y-3 rounded-md border p-3">
              <div className="flex flex-wrap gap-2">
                <Badge className="bg-success text-success-foreground">{analise.ok.length} para importar</Badge>
                <Badge variant="outline">{naoImportadas} no relatório</Badge>
                <span className="text-muted-foreground">de {lido.linhas.length + lido.erros.length} linhas em {lido.arquivo}</span>
              </div>
              {analise.desconhecidos.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-medium">Treinamentos que não estão no catálogo</div>
                  {analise.desconhecidos.map(([k, l]) => (
                    <div key={k} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
                      <span className="min-w-0 sm:flex-1">{l.treinamento}<span className="text-xs text-muted-foreground"> · {l.norma ?? "sem norma"} · {l.validadeMeses ? `${l.validadeMeses} meses` : "sem validade"}</span></span>
                      <Select value={mapa[k] ?? "novo"} onValueChange={(v) => setMapa((o) => ({ ...o, [k]: v }))}>
                        <SelectTrigger className="w-full sm:w-72"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="novo">Criar no catálogo</SelectItem>
                          <SelectItem value="ignorar">Não importar</SelectItem>
                          {d.treinos.filter((t) => t.ativo).map((t) => <SelectItem key={t.id} value={t.id}>É o mesmo que: {t.nome}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              )}
              {naoImportadas > 0 && (
                <div>
                  <div className="mb-1 flex items-center gap-2">
                    <span className="font-medium">Não serão importadas</span>
                    <Button size="sm" variant="outline" onClick={baixarRelatorio}><Download className="mr-1 h-3.5 w-3.5" />Baixar relatório</Button>
                  </div>
                  <div className="max-h-56 overflow-y-auto rounded bg-warning/15 p-2 text-xs">
                    {lido.erros.map((e, i) => <div key={`e${i}`}>Linha {e.linha}: {e.msg}</div>)}
                    {analise.fora.map(({ l, motivo }, i) => <div key={`f${i}`}>Linha {l.linha}: {l.nome}{l.matricula && ` (mat. ${l.matricula})`} · {l.treinamento} · {fmtData(l.data)} — {motivo}</div>)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={confirmar} disabled={!analise?.ok.length || enviando}>{enviando ? "Importando…" : `Importar ${analise?.ok.length ?? 0}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
