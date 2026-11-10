import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { brl, num } from "@/components/frota/data";
import { readBmFile } from "@/lib/bm-file-reader";
import { conferirCupomAbastecimento, explicarAlertaAbastecimento, type ConferenciaCupom, type ExplicacaoAlerta } from "@/lib/abastecimento-auditoria.functions";
import { STATUS_ALERTA, exigeJustificativa, proximosStatus, rotuloStatus, statusEncerrado, validarMudanca, type StatusAlerta } from "@/lib/alerta-abastecimento";

export const ALERTAS_KEY = ["abast-alertas"] as const;
const COLS = "id,abastecimento_id,tipo,severidade,fonte,motivo,status,cupom_conferencia,cupom_conferido_em,created_at,updated_at,frota_abastecimentos(placa,data,litros,valor_total,km,motorista)";
const dataBR = (d: string) => new Date(d.length === 10 ? d + "T12:00" : d).toLocaleDateString("pt-BR");
const dataHoraBR = (d: string) => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function useAlertas(filtro: { abastecimentoIds?: string[]; status?: string[] }) {
  return useQuery({
    queryKey: [...ALERTAS_KEY, filtro],
    enabled: !filtro.abastecimentoIds || filtro.abastecimentoIds.length > 0,
    queryFn: async () => {
      let q = supabase.from("abastecimento_alertas").select(COLS).order("created_at", { ascending: false }).limit(500);
      if (filtro.abastecimentoIds) q = q.in("abastecimento_id", filtro.abastecimentoIds);
      if (filtro.status?.length) q = q.in("status", filtro.status);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}
type AlertaRow = NonNullable<ReturnType<typeof useAlertas>["data"]>[number];

export function StatusBadge({ s }: { s: string }) {
  const v = s === "procedente" ? "destructive" : statusEncerrado(s) ? "outline" : s === "em_investigacao" ? "default" : "secondary";
  return <Badge variant={v}>{rotuloStatus(s)}</Badge>;
}

export function ListaAlertas({ alertas, onAbrir }: { alertas: AlertaRow[]; onAbrir: (id: string) => void }) {
  if (!alertas.length) return <p className="text-sm text-muted-foreground">Nenhum alerta.</p>;
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Status</TableHead><TableHead>Tipo</TableHead><TableHead>Placa</TableHead><TableHead>Data</TableHead><TableHead>Motivo</TableHead><TableHead>Cupom</TableHead><TableHead /></TableRow></TableHeader>
      <TableBody>
        {alertas.map((a) => {
          const conf = a.cupom_conferencia as ConferenciaCupom | null;
          return (
            <TableRow key={a.id}>
              <TableCell><StatusBadge s={a.status} /></TableCell>
              <TableCell><div className="flex gap-1"><Badge variant={a.severidade === "alta" ? "destructive" : "secondary"}>{a.tipo}</Badge><Badge variant="outline">{a.fonte === "ia" ? "IA" : "Regra"}</Badge></div></TableCell>
              <TableCell className="font-semibold">{a.frota_abastecimentos?.placa ?? "—"}</TableCell>
              <TableCell className="text-xs">{a.frota_abastecimentos ? dataBR(a.frota_abastecimentos.data) : "—"}</TableCell>
              <TableCell className="max-w-md text-xs">{a.motivo}</TableCell>
              <TableCell className="text-xs">{!conf ? "—" : conf.divergencias ? <span className="font-semibold text-destructive">{conf.divergencias} divergência(s)</span> : "confere"}</TableCell>
              <TableCell><Button size="sm" variant="outline" onClick={() => onAbrir(a.id)}>Abrir</Button></TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** Aba "Alertas": acompanhamento de todos os alertas até a resolução. */
export function PainelAlertas() {
  const [filtro, setFiltro] = useState<"pendentes" | "todos" | StatusAlerta>("pendentes");
  const [aberto, setAberto] = useState<string | null>(null);
  const status = filtro === "todos" ? undefined : filtro === "pendentes" ? ["aberto", "em_investigacao", "procedente"] : [filtro];
  const q = useAlertas({ status });
  const todos = useAlertas({});
  const cont = (s: string) => (todos.data ?? []).filter((a) => a.status === s).length;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {STATUS_ALERTA.map((s) => (
          <button key={s.key} onClick={() => setFiltro(s.key)} className={`rounded-md border p-2 text-left ${filtro === s.key ? "border-primary" : ""}`}>
            <div className="text-xs text-muted-foreground">{s.label}</div><div className="text-lg font-bold text-primary">{cont(s.key)}</div>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Label>Mostrar</Label>
        <Select value={filtro} onValueChange={(v) => setFiltro(v as typeof filtro)}>
          <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="pendentes">Pendentes (aberto, em investigação, procedente)</SelectItem>
            <SelectItem value="todos">Todos</SelectItem>
            {STATUS_ALERTA.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <Card className="overflow-x-auto p-3">
        {q.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : <ListaAlertas alertas={q.data ?? []} onAbrir={setAberto} />}
        <p className="mt-2 text-xs text-muted-foreground">Os alertas nascem na verificação da aba Lançamentos. Concluir, descartar ou reabrir exige justificativa; tudo fica no histórico.</p>
      </Card>
      <AlertaDialog id={aberto} onClose={() => setAberto(null)} />
    </div>
  );
}

export function AlertaDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const explicar = useServerFn(explicarAlertaAbastecimento);
  const conferir = useServerFn(conferirCupomAbastecimento);
  const [novo, setNovo] = useState<StatusAlerta | "">("");
  const [just, setJust] = useState("");
  const [nota, setNota] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [expl, setExpl] = useState<ExplicacaoAlerta | null>(null);

  const det = useQuery({
    queryKey: ["abast-alerta", id],
    enabled: !!id,
    queryFn: async () => {
      const [a, n, h] = await Promise.all([
        supabase.from("abastecimento_alertas").select(COLS).eq("id", id!).maybeSingle(),
        supabase.from("abastecimento_alerta_notas").select("id,autor,texto,created_at").eq("alerta_id", id!).order("created_at"),
        supabase.from("abastecimento_alerta_historico").select("id,acao,de,para,nota,detalhe,autor,created_at").eq("alerta_id", id!).order("created_at"),
      ]);
      if (a.error) throw a.error;
      const autores = [...new Set([...(n.data ?? []).map((x) => x.autor), ...(h.data ?? []).map((x) => x.autor)].filter(Boolean))] as string[];
      const { data: perfis } = autores.length ? await supabase.from("profiles").select("id,full_name,email").in("id", autores) : { data: [] };
      const nome = new Map((perfis ?? []).map((p) => [p.id, p.full_name || p.email]));
      return { alerta: a.data, notas: n.data ?? [], historico: h.data ?? [], nome: (u: string | null) => (u ? nome.get(u) ?? "Usuário" : "Sistema") };
    },
  });
  const recarregar = () => { qc.invalidateQueries({ queryKey: ["abast-alerta", id] }); qc.invalidateQueries({ queryKey: ALERTAS_KEY }); };
  const fechar = () => { setNovo(""); setJust(""); setNota(""); setExpl(null); onClose(); };
  const a = det.data?.alerta;
  const conf = (a?.cupom_conferencia ?? null) as ConferenciaCupom | null;

  const mudarStatus = async () => {
    if (!a || !novo) return;
    const erro = validarMudanca(a.status as StatusAlerta, novo, just);
    if (erro) return toast.error(erro);
    setBusy("status");
    const { error } = await supabase.rpc("alerta_abastecimento_status", { _alerta: a.id, _status: novo, _nota: just.trim() });
    setBusy(null);
    if (error) return toast.error(error.message);
    toast.success(`Alerta: ${rotuloStatus(novo)}`); setNovo(""); setJust(""); recarregar();
  };
  const addNota = async () => {
    if (!a || !nota.trim()) return;
    setBusy("nota");
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("abastecimento_alerta_notas").insert({ alerta_id: a.id, texto: nota.trim(), autor: u.user!.id });
    setBusy(null);
    if (error) return toast.error(error.message);
    setNota(""); recarregar();
  };
  const pedirExplicacao = async () => {
    if (!a) return;
    setBusy("ia");
    try { setExpl(await explicar({ data: { id: a.abastecimento_id, tipo: a.tipo as "km", motivo: a.motivo } })); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao explicar o alerta."); }
    finally { setBusy(null); }
  };
  const enviarCupom = async (file?: File) => {
    if (!a || !file) return;
    setBusy("cupom");
    try {
      const c = await readBmFile(file);
      const r = await conferir({ data: { alertaId: a.id, fileName: file.name, text: c.text, images: c.images } });
      toast[r.divergencias ? "warning" : "success"](r.divergencias ? `${r.divergencias} divergência(s) entre cupom e lançamento` : "Cupom confere com o lançamento");
      recarregar();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao ler o cupom."); }
    finally { setBusy(null); }
  };

  const r = a?.frota_abastecimentos;
  const opcoes = a ? proximosStatus(a.status as StatusAlerta) : [];
  return (
    <Dialog open={!!id} onOpenChange={(o) => { if (!o) fechar(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Alerta de abastecimento {r ? `— ${r.placa} em ${dataBR(r.data)}` : ""}</DialogTitle></DialogHeader>
        {!a ? <p className="text-sm text-muted-foreground">{det.isLoading ? "Carregando…" : "Alerta não encontrado."}</p> : (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge s={a.status} />
              <Badge variant={a.severidade === "alta" ? "destructive" : "secondary"}>{a.tipo}</Badge>
              <Badge variant="outline">{a.fonte === "ia" ? "IA" : "Regra"}</Badge>
              {r && <span className="text-muted-foreground">{num(Number(r.litros), 1)} L · {brl(Number(r.valor_total))} · {r.km == null ? "sem km" : `${num(r.km)} km`} · {r.motorista ?? "sem motorista"}</span>}
            </div>
            <p>{a.motivo}</p>

            <Card className="space-y-2 p-3">
              <div className="font-semibold">Status da investigação</div>
              <div className="flex flex-wrap items-end gap-2">
                <Select value={novo} onValueChange={(v) => setNovo(v as StatusAlerta)}>
                  <SelectTrigger className="w-64"><SelectValue placeholder="Mudar para…" /></SelectTrigger>
                  <SelectContent>{opcoes.map((s) => <SelectItem key={s} value={s}>{rotuloStatus(s)}</SelectItem>)}</SelectContent>
                </Select>
                <Button size="sm" onClick={mudarStatus} disabled={!novo || busy === "status"}>{busy === "status" ? "Salvando…" : "Atualizar status"}</Button>
              </div>
              {novo && (
                <Textarea value={just} onChange={(e) => setJust(e.target.value)} rows={2}
                  placeholder={exigeJustificativa(a.status as StatusAlerta, novo) ? "Justificativa (obrigatória)" : "Comentário (opcional)"} />
              )}
            </Card>

            <Card className="space-y-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold">Cupom do posto</div>
                <label className="inline-flex cursor-pointer items-center">
                  <input type="file" accept="image/*,application/pdf" className="hidden" disabled={busy === "cupom"} onChange={(e) => { enviarCupom(e.target.files?.[0]); e.target.value = ""; }} />
                  <span className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent">{busy === "cupom" ? "Lendo cupom…" : conf ? "Enviar outro cupom" : "Enviar cupom (foto ou PDF)"}</span>
                </label>
              </div>
              {!conf ? <p className="text-xs text-muted-foreground">A IA lê o cupom e compara placa, data, litros, valor, preço por litro, km e combustível com o lançamento. O lançamento não é alterado.</p> : (
                <>
                  <p className="text-xs text-muted-foreground">Arquivo {conf.arquivo} · conferido em {dataHoraBR(conf.conferido_em)} · {conf.divergencias ? <span className="font-semibold text-destructive">{conf.divergencias} divergência(s)</span> : "sem divergências"}</p>
                  {!conf.legivel && <p className="text-xs font-semibold text-destructive">A IA indicou que o documento está ilegível ou não parece um cupom de abastecimento.</p>}
                  <Table>
                    <TableHeader><TableRow><TableHead>Campo</TableHead><TableHead>Cupom</TableHead><TableHead>Lançamento</TableHead><TableHead>Resultado</TableHead></TableRow></TableHeader>
                    <TableBody>{conf.comparacao.map((c) => (
                      <TableRow key={c.campo} className={c.status === "divergente" ? "bg-destructive/10" : ""}>
                        <TableCell className="text-xs font-medium">{c.campo}</TableCell>
                        <TableCell className="text-xs">{c.cupom}</TableCell>
                        <TableCell className="text-xs">{c.lancamento}</TableCell>
                        <TableCell className="text-xs">{c.status === "divergente" ? <span className="font-semibold text-destructive">Diverge{c.detalhe ? ` — ${c.detalhe}` : ""}</span> : c.status === "ok" ? "Confere" : c.detalhe ?? "Sem dado"}</TableCell>
                      </TableRow>))}</TableBody>
                  </Table>
                  {conf.observacoes.length > 0 && <ul className="list-disc pl-5 text-xs">{conf.observacoes.map((o, i) => <li key={i}>{o}</li>)}</ul>}
                  <p className="text-xs text-muted-foreground">Tolerâncias: litros 0,05 L; valor R$ 0,10; preço R$ 0,01/L; km exato.</p>
                </>
              )}
            </Card>

            <Card className="space-y-2 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">Explicação da suspeita (IA)</div>
                <Button size="sm" variant="outline" onClick={pedirExplicacao} disabled={busy === "ia"}>{busy === "ia" ? "Analisando…" : "Explicar e sugerir verificação"}</Button>
              </div>
              {expl && (
                <div className="space-y-2">
                  <p>{expl.explicacao}</p>
                  <div><div className="text-xs font-semibold">Dados que sustentam a suspeita</div><ul className="list-disc pl-5">{expl.dados.map((d, i) => <li key={i}>{d}</li>)}</ul></div>
                  <div><div className="text-xs font-semibold">Como verificar</div><ol className="list-decimal pl-5">{expl.verificacao.map((d, i) => <li key={i}>{d}</li>)}</ol></div>
                </div>
              )}
            </Card>

            <Card className="space-y-2 p-3">
              <div className="font-semibold">Notas do analista</div>
              {det.data!.notas.length === 0 ? <p className="text-xs text-muted-foreground">Nenhuma nota.</p> : (
                <ul className="space-y-1">{det.data!.notas.map((n) => <li key={n.id} className="rounded border p-2"><div className="text-xs text-muted-foreground">{det.data!.nome(n.autor)} · {dataHoraBR(n.created_at)}</div><div className="whitespace-pre-wrap">{n.texto}</div></li>)}</ul>
              )}
              <Textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} placeholder="Nova nota (ex.: liguei para o posto, aguardando 2ª via)" />
              <Button size="sm" variant="outline" onClick={addNota} disabled={!nota.trim() || busy === "nota"}>Adicionar nota</Button>
              <p className="text-xs text-muted-foreground">Notas não podem ser editadas nem apagadas.</p>
            </Card>

            <Card className="space-y-1 p-3">
              <div className="font-semibold">Histórico</div>
              <ol className="space-y-1 border-l pl-3">{det.data!.historico.map((h) => {
                const d = (h.detalhe ?? {}) as { divergencias?: number; arquivo?: string };
                const txt = h.acao === "criado" ? "Alerta criado" : h.acao === "status" ? `Status: ${rotuloStatus(h.de ?? "")} → ${rotuloStatus(h.para ?? "")}` : h.acao === "nota" ? "Nota adicionada" : h.acao === "cupom" ? `Cupom conferido (${d.arquivo ?? "arquivo"}): ${d.divergencias ? `${d.divergencias} divergência(s)` : "sem divergências"}` : h.acao;
                return <li key={h.id}><span className="text-xs text-muted-foreground">{dataHoraBR(h.created_at)} · {det.data!.nome(h.autor)}</span> — {txt}{h.nota && h.acao !== "nota" ? <span className="text-muted-foreground"> · “{h.nota}”</span> : null}</li>;
              })}</ol>
            </Card>
          </div>
        )}
        <DialogFooter><Button variant="outline" onClick={fechar}>Fechar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
