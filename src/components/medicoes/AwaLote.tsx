import { useEffect, useMemo, useRef, useState } from "react";
import { contarDivergencias, registrarEventoLote, type EventoLote } from "@/lib/bm-lote-historico";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, FolderArchive, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { brlValor } from "@/lib/format";
import { deduzirSufixosAwa, competenciaAwa, conferirBmAwa, conferirMesAwa, valorMesAwa, type AwaDoc } from "@/lib/awa-bm";
import { aplicarAwaNaMedicao } from "@/lib/awa-bm.functions";
import { EDITAVEIS_LOTE, type ContratoLote } from "@/lib/bm-lote";

export type ArquivoAwa = { key: string; file: File; doc: AwaDoc };
const ROTULO: Record<string, string> = { bm: "Boletim", release: "Release", fatura: "Fatura de locação", nf: "NFS-e", declaracao: "Declaração" };
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

/** Agrupa por OC + mês. Release e declaração não trazem período: vão para o único mês da mesma OC no lote. */
function agrupar(arqs: ArquivoAwa[]) {
  const grupos = new Map<string, { oc: string | null; competencia: string | null; itens: ArquivoAwa[] }>();
  const comMes = arqs.filter((a) => competenciaAwa(a.doc));
  for (const a of arqs) {
    let comp = competenciaAwa(a.doc), oc = a.doc.oc;
    if (!comp) {
      const chaves = (lista: ArquivoAwa[]) => [...new Set(lista.map((x) => `${x.doc.oc}|${competenciaAwa(x.doc)}`))];
      let alvo = chaves(comMes.filter((x) => x.doc.oc === a.doc.oc));
      // Declaração com OC trocada: vai para o único mês do lote, e a conferência aponta a OC errada.
      if (!alvo.length && a.doc.tipo === "declaracao") alvo = chaves(comMes);
      if (alvo.length === 1) { const [o, c] = alvo[0]!.split("|"); oc = o!; comp = c!; }
    }
    const k = `${oc ?? "?"}|${comp ?? "?"}`;
    const g = grupos.get(k) ?? { oc, competencia: comp, itens: [] };
    g.itens.push(a); grupos.set(k, g);
  }
  return [...grupos.values()];
}

type Ctx = { loteId: string; shas: Record<string, string>; leituraConcluida: boolean };
export function AwaLote({ arquivos, contratos, onRemover, loteId, shas, leituraConcluida }: { arquivos: ArquivoAwa[]; contratos: ContratoLote[]; onRemover: (keys: string[]) => void } & Ctx) {
  const grupos = useMemo(() => agrupar(arquivos), [arquivos]);
  if (!arquivos.length) return null;
  return (
    <Card className="space-y-4 p-4">
      <div>
        <h2 className="font-semibold">Documentos no modelo Alcoa (AWA)</h2>
        <p className="text-xs text-muted-foreground">Boletins A (locação) e B (mão de obra), releases, fatura de locação, NFS-e e declarações, agrupados por OC e mês e conferidos entre si.</p>
      </div>
      {grupos.map((g) => <GrupoAwa key={`${g.oc}|${g.competencia}`} grupo={g} contratos={contratos} onRemover={onRemover} loteId={loteId} shas={shas} leituraConcluida={leituraConcluida} />)}
    </Card>
  );
}

function GrupoAwa({ grupo, contratos, onRemover, loteId, shas, leituraConcluida }: { grupo: ReturnType<typeof agrupar>[number]; contratos: ContratoLote[]; onRemover: (keys: string[]) => void } & Ctx) {
  const qc = useQueryClient();
  const aplicar = useServerFn(aplicarAwaNaMedicao);
  const [ocupado, setOcupado] = useState<null | "dossie" | "lancar">(null);
  const cands = grupo.oc ? contratos.filter((c) => (c.numero_contrato ?? "").replace(/\D/g, "").includes(grupo.oc!)) : [];
  const contrato = cands.length === 1 ? cands[0]! : null;
  const med = useQuery({ enabled: !!contrato && !!grupo.competencia, queryKey: ["awa-med", contrato?.id, grupo.competencia], queryFn: async () => {
    const { data, error } = await supabase.from("measurements").select("id,status,competencia").eq("contract_id", contrato!.id).eq("competencia", grupo.competencia!).maybeSingle();
    if (error) throw error; return data;
  } });
  const frentes = useQuery({ enabled: !!contrato, queryKey: ["awa-frentes", contrato?.id], queryFn: async () => (await supabase.from("billing_fronts").select("id,nome").eq("contract_id", contrato!.id)).data ?? [] });
  const docs = deduzirSufixosAwa(grupo.itens.map((i) => i.doc));
  const achados = [...docs.filter((d) => d.tipo === "bm").flatMap((b) => conferirBmAwa(b, contrato?.numero_contrato).map((a) => ({ ...a, mensagem: `${b.numero ?? "Boletim"}: ${a.mensagem}` }))), ...conferirMesAwa(docs)];
  const temBm = docs.some((d) => d.tipo === "bm");
  const editavel = med.data && EDITAVEIS_LOTE.includes(med.data.status);
  const critica = achados.some((a) => a.severidade === "critica");
  const ev = (it: ArquivoAwa, e: Pick<EventoLote, "acao"> & Partial<EventoLote>) => {
    const sha = shas[it.key]; if (!sha) return Promise.resolve();
    return registrarEventoLote({ lote_id: loteId, arquivo_nome: it.file.name, arquivo_sha256: sha, tipo_documento: `awa_${it.doc.tipo}`,
      contract_id: contrato?.id ?? null, measurement_id: med.data?.id ?? null, competencia: grupo.competencia, valor: it.doc.valor, ...e });
  };
  // Registra a conferência quando o grupo para de mudar (os PDFs chegam um a um); por arquivo, só de novo se o resultado mudar.
  const conferidos = useRef(new Map<string, string>());
  useEffect(() => {
    if (!leituraConcluida || !med.data || !contrato || grupo.itens.some((i) => !shas[i.key])) return;
    const ds = achados.map((a) => ({ severidade: a.severidade, mensagem: a.mensagem }));
    const assinatura = `${med.data.id}|${ds.map((d) => d.mensagem).join("|")}`;
    const t = setTimeout(() => {
      const novos = grupo.itens.filter((i) => conferidos.current.get(shas[i.key]!) !== assinatura);
      if (!novos.length) return;
      for (const i of novos) conferidos.current.set(shas[i.key]!, assinatura);
      void Promise.all(novos.map((i) => ev(i, { acao: "conferido", divergencias: ds, detalhe: `Conferido com ${grupo.itens.length} documento(s) de OC ${grupo.oc} · ${grupo.competencia}` })))
        .then(() => qc.invalidateQueries({ queryKey: ["bm-lote-eventos"] }));
      const c = contarDivergencias(ds);
      if (c.criticas + c.alertas) window.__lovableEvents?.track?.("project.bm_divergencias_encontradas", { modelo: "awa", ...c });
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [med.data, contrato, shas, grupo, leituraConcluida]);

  const frenteDe = (d: AwaDoc) => {
    const fs = frentes.data ?? [];
    const veic = fs.find((f) => /VEIC/.test(norm(f.nome))), mao = fs.find((f) => /MAO DE OBRA/.test(norm(f.nome)));
    const suf = d.sufixo ?? (d.tipo === "fatura" ? "A" : d.tipo === "nf" ? "B" : docs.find((b) => b.tipo === "bm" && b.valor != null && d.valor != null && Math.abs(b.valor - d.valor) < 0.05)?.sufixo ?? null);
    return suf === "A" ? veic?.id ?? null : suf === "B" ? mao?.id ?? null : null;
  };

  const arquivar = async () => {
    if (!contrato || !med.data) return;
    setOcupado("dossie");
    let ok = 0, dup = 0;
    try {
      for (const it of grupo.itens) {
        const sha = hex(await crypto.subtle.digest("SHA-256", await it.file.arrayBuffer()));
        const path = `${contrato.id}/${grupo.competencia!.replace("/", "-")}/${crypto.randomUUID()}-${it.file.name.replace(/[^\w.-]+/g, "_")}`;
        const up = await supabase.storage.from("medicao-dossie").upload(path, it.file, { contentType: "application/pdf" });
        if (up.error) throw up.error;
        const d = it.doc;
        const decl = d.tipo === "declaracao" && grupo.oc && d.oc && d.oc !== docs.find((x) => x.tipo === "bm")?.oc;
        const ins = await supabase.from("medicao_documentos").insert({ measurement_id: med.data.id, contract_id: contrato.id, front_id: frenteDe(d), tipo: d.tipo, numero: d.tipo === "fatura" && d.numero ? `FA-${d.numero}` : d.tipo === "nf" && d.numero ? `NFS-e ${d.numero}` : d.numero,
          data_documento: d.data, valor: d.valor, arquivo_nome: it.file.name, storage_path: path, sha256: sha,
          observacao: decl ? `ERRO NO DOCUMENTO: cita OC ${d.oc}; o correto é ${docs.find((x) => x.tipo === "bm")?.oc}.` : d.tipo === "bm" && d.atual != null ? `Acumulado ${brlValor(d.atual)}; saldo da OC ${brlValor(d.saldo ?? null)}` : null });
        if (ins.error) { await supabase.storage.from("medicao-dossie").remove([path]); if (ins.error.code === "23505") { dup++; continue; } throw ins.error; }
        ok++;
        await ev(it, { acao: "arquivado", detalhe: `Dossiê da medição ${grupo.competencia}` });
      }
      if (ok) window.__lovableEvents?.track?.("project.bm_medicao_arquivada", { modelo: "awa", documentos: ok });
      toast.success(`${ok} documento(s) arquivados no dossiê de ${grupo.competencia}${dup ? `; ${dup} já estavam lá` : ""}.`);
      void qc.invalidateQueries({ queryKey: ["dossie", med.data.id] });
    } catch (e) { console.error(e); toast.error("Não foi possível arquivar. Verifique sua permissão no contrato."); }
    finally { setOcupado(null); }
  };

  const lancar = async () => {
    if (!med.data) return;
    setOcupado("lancar");
    try {
      const r = await aplicar({ data: { measurementId: med.data.id, arquivos: grupo.itens.map((i) => i.file.name), docs } });
      const ds = achados.map((a) => ({ severidade: a.severidade, mensagem: a.mensagem }));
      await Promise.all(grupo.itens.map((i) => ev(i, { acao: "lancado", divergencias: ds, valor: i.doc.tipo === "bm" ? i.doc.valor : null, detalhe: `Total lançado ${brlValor(r.valor)}` })));
      window.__lovableEvents?.track?.("project.bm_medicao_lancada", { modelo: "awa", documentos: grupo.itens.length });
      void qc.invalidateQueries({ queryKey: ["bm-lote-eventos"] });
      toast.success(`Lançado ${brlValor(r.valor)} na medição de ${grupo.competencia}${r.alertas ? ` com ${r.alertas} alerta(s) para revisar` : ""}.`);
      void qc.invalidateQueries({ queryKey: ["lote-meds"] }); void qc.invalidateQueries({ queryKey: ["awa-med"] });
    } catch (e) {
      const m = e instanceof Error ? e.message : "Falha ao lançar.";
      await Promise.all(grupo.itens.map((i) => ev(i, { acao: "falhou", detalhe: m })));
      toast.error(m);
    }
    finally { setOcupado(null); }
  };

  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">
          <b>OC {grupo.oc ?? "?"}</b> · {grupo.competencia ?? "mês não identificado"} · {contrato ? contrato.contratada : cands.length > 1 ? "mais de um contrato com essa OC" : "contrato não cadastrado"}
          <span className="block text-xs text-muted-foreground">{med.isLoading ? "Procurando a medição…" : med.data ? `Medição ${med.data.competencia} · ${med.data.status}` : contrato ? "Sem medição deste mês: provisione o mês antes." : ""}</span>
        </div>
        {temBm && <Badge variant="outline">Total dos BMs {brlValor(valorMesAwa(docs))}</Badge>}
      </div>
      <ul className="divide-y text-sm">{grupo.itens.map((i) => (
        <li key={i.key} className="flex flex-wrap justify-between gap-2 py-1">
          <span><b>{ROTULO[i.doc.tipo]}</b> {i.doc.numero ?? ""}{i.doc.sufixo ? ` (${i.doc.sufixo === "A" ? "locação" : "mão de obra"})` : ""}<span className="block text-xs text-muted-foreground">{i.file.name}</span></span>
          <span className="text-right">{i.doc.valor != null ? brlValor(i.doc.valor) : "—"}</span>
        </li>))}</ul>
      {achados.length > 0 && <ul className="space-y-1 text-xs">{achados.map((a, k) => <li key={k} className={a.severidade === "critica" ? "text-destructive" : a.severidade === "alerta" ? "text-warning" : "text-muted-foreground"}>{a.mensagem}</li>)}</ul>}
      {!achados.length && <p className="text-xs text-success">BM, release e fatura/NF conferem entre si.</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!med.data || !!ocupado} onClick={arquivar}>{ocupado === "dossie" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderArchive className="h-4 w-4" />}Arquivar no dossiê</Button>
        {temBm && <Button size="sm" disabled={!editavel || critica || !!ocupado} onClick={lancar} title={!editavel ? "A medição precisa estar aberta (até a validação do fiscal)." : undefined}>{ocupado === "lancar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Lançar {brlValor(valorMesAwa(docs))} na medição</Button>}
        <Button size="sm" variant="ghost" disabled={!!ocupado} onClick={() => onRemover(grupo.itens.map((i) => i.key))}>Tirar da lista</Button>
      </div>
    </div>
  );
}
