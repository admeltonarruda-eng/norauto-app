// Vistoria e avarias: fotos obrigatórias na entrega e no retorno, comparador lado a lado e laudo PDF com aceite do cliente.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { avariasNovas, compararAvarias, entregaDoRetorno, pendenciasVistoria, POSICOES, type Avaria } from "@/lib/vistoria";
import { normPlaca } from "@/lib/multas";
import { HistoricoAvarias } from "@/components/frota/HistoricoAvarias";

type V = { id: string; placa: string; contract_id: string | null; modelo?: string | null };
type Vist = { id: string; veiculo_id: string; tipo: string; realizada_em: string; km: number | null; contract_id: string | null; fotos: Record<string, string>; avarias: Avaria[]; observacoes: string | null; aceite_nome: string | null; aceite_em: string | null };
const BUCKET = "frota-documentos";
const dt = (s: string) => new Date(s).toLocaleString("pt-BR");

async function urls(paths: string[]) {
  if (!paths.length) return {} as Record<string, string>;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path!, d.signedUrl]));
}
async function dataUrl(u: string) {
  const b = await (await fetch(u)).blob();
  return await new Promise<string>((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(b); });
}

async function laudoPdf(v: V, atual: Vist, base: Vist | null, ctrNome: (id: string | null) => string) {
  const [{ jsPDF }, logos] = await Promise.all([import("jspdf"), import("@/lib/client-logo")]);
  const faixa = await logos.prepararFaixaLogos({ contractId: atual.contract_id });
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  let y = logos.desenharFaixaLogos(doc as never, faixa, { top: 10, margin: 14 }) + 4;
  doc.setFontSize(14); doc.text(`Laudo de vistoria — ${atual.tipo === "entrega" ? "Entrega" : "Retorno"}`, 14, y); y += 7;
  doc.setFontSize(10);
  for (const l of [`Placa: ${v.placa}${v.modelo ? ` · ${v.modelo}` : ""}`, `Contrato: ${ctrNome(atual.contract_id)}`, `Data: ${dt(atual.realizada_em)} · Km: ${atual.km ?? "—"}`, base ? `Comparado com a entrega de ${dt(base.realizada_em)} (km ${base.km ?? "—"})` : ""]) if (l) { doc.text(l, 14, y); y += 5; }
  const novas = base ? avariasNovas(base.avarias, atual.avarias) : atual.avarias;
  y += 2; doc.setFontSize(11); doc.text(base ? "Avarias novas no retorno" : "Avarias registradas", 14, y); y += 5; doc.setFontSize(10);
  if (!novas.length) { doc.text("Nenhuma.", 14, y); y += 5; } else for (const a of novas) { doc.text(doc.splitTextToSize(`• ${a.local}: ${a.descricao}`, 180), 14, y); y += 5; }
  if (base) {
    const c = compararAvarias(base.avarias, atual.avarias);
    for (const [tit, itens] of [["Já existiam na entrega", c.existentes], ["Na entrega, não constam no retorno", c.naoConstam]] as const) {
      y += 2; doc.setFontSize(11); doc.text(tit, 14, y); y += 5; doc.setFontSize(10);
      if (!itens.length) { doc.text("Nenhuma.", 14, y); y += 5; } else for (const a of itens) { doc.text(doc.splitTextToSize(`• ${a.local}: ${a.descricao}`, 180), 14, y); y += 5; }
    }
  }
  if (atual.observacoes) { doc.text(doc.splitTextToSize(`Observações: ${atual.observacoes}`, 180), 14, y); y += 8; }
  const caminhos = [...Object.values(atual.fotos), ...(base ? Object.values(base.fotos) : [])];
  const u = await urls(caminhos);
  const w = 85, h = 60;
  for (const p of POSICOES) {
    if (y + h + 10 > 285) { doc.addPage(); y = logos.desenharFaixaLogos(doc as never, faixa, { top: 10, margin: 14 }) + 4; }
    doc.text(p.rotulo, 14, y); y += 2;
    const desenha = async (path: string | undefined, x: number, rot: string) => {
      const s = path && u[path]; if (!s) { doc.text(`${rot}: sem foto`, x, y + 6); return; }
      try { doc.addImage(await dataUrl(s), "JPEG", x, y, w, h); doc.setFontSize(8); doc.text(rot, x, y + h + 3); doc.setFontSize(10); } catch { doc.text(`${rot}: foto não carregou`, x, y + 6); }
    };
    if (base) await desenha(base.fotos[p.id], 14, "Entrega");
    await desenha(atual.fotos[p.id], base ? 110 : 14, atual.tipo === "entrega" ? "Entrega" : "Retorno");
    y += h + 8;
  }
  if (y > 260) { doc.addPage(); y = 20; }
  doc.text(`Aceite do cliente: ${atual.aceite_nome ?? "—"} em ${atual.aceite_em ? dt(atual.aceite_em) : "—"}`, 14, y + 4);
  doc.save(`laudo-vistoria-${v.placa}-${atual.realizada_em.slice(0, 10)}.pdf`);
  try { window.__lovableEvents?.track?.("project.laudo_vistoria_gerado", { tipo: atual.tipo, comparado: !!base, avarias_novas: novas.length }); } catch { /* analytics never blocks */ }
}

export function Vistorias({ veiculos, ctrNome }: { veiculos: V[]; ctrNome: (id: string | null) => string }) {
  const qc = useQueryClient();
  const [placa, setPlaca] = useState("");
  const [tipo, setTipo] = useState<"entrega" | "retorno">("entrega");
  const [km, setKm] = useState("");
  const [arquivos, setArquivos] = useState<Record<string, File>>({});
  const [avarias, setAvarias] = useState<Avaria[]>([]);
  const [nova, setNova] = useState<Avaria>({ local: POSICOES[0].rotulo, descricao: "" });
  const [obs, setObs] = useState("");
  const [aceiteNome, setAceiteNome] = useState("");
  const [aceito, setAceito] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [comparar, setComparar] = useState<string | null>(null);
  const [iniciada, setIniciada] = useState(false);
  const v = veiculos.find((x) => normPlaca(x.placa) === normPlaca(placa));

  const q = useQuery({ queryKey: ["frota-vistorias"], queryFn: async () => {
    const { data, error } = await supabase.from("frota_vistorias").select("*").order("realizada_em", { ascending: false }).limit(2000);
    if (error) throw error; return data as unknown as Vist[];
  } });
  const porId = useMemo(() => new Map(veiculos.map((x) => [x.id, x])), [veiculos]);
  const pend = pendenciasVistoria({ fotos: Object.fromEntries(Object.entries(arquivos).map(([k]) => [k, "ok"])), km: km ? Number(km) : null, aceiteNome, aceito });

  async function salvar() {
    if (!v) return toast.error("Informe uma placa da frota.");
    if (pend.length) return toast.error(`Falta: ${pend.join(", ")}`);
    setSalvando(true);
    try {
      const pasta = `${v.id}/vistorias/${crypto.randomUUID()}`;
      const fotos: Record<string, string> = {};
      for (const [pos, f] of Object.entries(arquivos)) {
        const path = `${pasta}/${pos}.${(f.name.split(".").pop() || "jpg").toLowerCase()}`;
        const { error } = await supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type || "image/jpeg" });
        if (error) throw error; fotos[pos] = path;
      }
      const agora = new Date().toISOString();
      const { error } = await supabase.from("frota_vistorias").insert({ veiculo_id: v.id, tipo, km: Number(km), contract_id: v.contract_id, fotos, avarias, observacoes: obs || null, aceite_nome: aceiteNome.trim(), aceite_em: agora, realizada_em: agora });
      if (error) throw error;
      toast.success("Vistoria gravada com aceite.");
      try { window.__lovableEvents?.track?.("project.vistoria_concluida", { tipo, fotos: Object.keys(fotos).length, avarias: avarias.length }); } catch { /* analytics never blocks */ }
      setIniciada(false);
      setArquivos({}); setAvarias([]); setKm(""); setObs(""); setAceiteNome(""); setAceito(false);
      qc.invalidateQueries({ queryKey: ["frota-vistorias"] });
    } catch (e) { toast.error((e as Error).message); } finally { setSalvando(false); }
  }

  const lista = q.data ?? [];
  const atual = lista.find((x) => x.id === comparar) ?? null;
  const base = atual && atual.tipo === "retorno" ? entregaDoRetorno(lista.filter((x) => x.veiculo_id === atual.veiculo_id), atual) : null;
  const fotosQ = useQuery({ queryKey: ["vistoria-fotos", atual?.id, base?.id], enabled: !!atual, queryFn: () => urls([...Object.values(atual!.fotos), ...(base ? Object.values(base.fotos) : [])]) });

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Nova vistoria</h3>
        <datalist id="vs-placas">{veiculos.map((x) => <option key={x.id} value={x.placa} />)}</datalist>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1"><Label htmlFor="vs-placa">Placa</Label><Input id="vs-placa" list="vs-placas" value={placa} onChange={(e) => setPlaca(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="vs-tipo">Tipo</Label><NativeSelect id="vs-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as "entrega" | "retorno")}><option value="entrega">Entrega ao cliente</option><option value="retorno">Retorno do cliente</option></NativeSelect></div>
          <div className="space-y-1"><Label htmlFor="vs-km">Km</Label><Input id="vs-km" type="number" value={km} onChange={(e) => setKm(e.target.value)} /></div>
        </div>
        {v && <p className="text-xs text-muted-foreground">Contrato: {ctrNome(v.contract_id)}</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          {POSICOES.map((p) => (
            <div key={p.id} className="space-y-1 rounded border p-2">
              <Label htmlFor={`vs-f-${p.id}`}>{p.rotulo} {arquivos[p.id] ? <Badge variant="secondary">ok</Badge> : <Badge variant="destructive">obrigatória</Badge>}</Label>
              <Input id={`vs-f-${p.id}`} type="file" accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.[0]; if (f && !iniciada) { setIniciada(true); try { window.__lovableEvents?.track?.("project.vistoria_iniciada", { tipo }); } catch { /* analytics never blocks */ } } setArquivos((a) => { const n = { ...a }; if (f) n[p.id] = f; else delete n[p.id]; return n; }); }} />
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <Label>Avarias encontradas</Label>
          <div className="flex flex-wrap gap-2">
            <NativeSelect aria-label="Local da avaria" value={nova.local} onChange={(e) => setNova({ ...nova, local: e.target.value })}>{POSICOES.map((p) => <option key={p.id}>{p.rotulo}</option>)}</NativeSelect>
            <Input aria-label="Descrição da avaria" className="max-w-md" placeholder="Ex.: risco no para-choque" value={nova.descricao} onChange={(e) => setNova({ ...nova, descricao: e.target.value })} />
            <Button variant="outline" onClick={() => { if (nova.descricao.trim()) { setAvarias([...avarias, nova]); try { window.__lovableEvents?.track?.("project.avaria_registrada", { tipo, local: POSICOES.find((p) => p.rotulo === nova.local)?.id ?? "outro" }); } catch { /* analytics never blocks */ } setNova({ ...nova, descricao: "" }); } }}>Adicionar</Button>
          </div>
          {avarias.map((a, i) => <div key={i} className="flex items-center gap-2 text-sm">• {a.local}: {a.descricao} <Button size="sm" variant="ghost" onClick={() => setAvarias(avarias.filter((_, j) => j !== i))}>remover</Button></div>)}
          {!avarias.length && <p className="text-xs text-muted-foreground">Sem avarias = veículo sem danos.</p>}
        </div>
        <div className="space-y-1"><Label htmlFor="vs-obs">Observações</Label><Input id="vs-obs" value={obs} onChange={(e) => setObs(e.target.value)} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="vs-aceite">Nome do cliente/responsável</Label><Input id="vs-aceite" value={aceiteNome} onChange={(e) => setAceiteNome(e.target.value)} /></div>
          <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} /> O cliente conferiu as fotos e avarias e aceita esta vistoria</label>
        </div>
        {pend.length > 0 && <p className="text-xs text-destructive">Falta: {pend.join(", ")}</p>}
        <Button onClick={salvar} disabled={salvando || pend.length > 0}>{salvando ? "Gravando…" : "Gravar vistoria com aceite"}</Button>
        <p className="text-xs text-muted-foreground">Depois do aceite a vistoria fica travada e não pode ser alterada.</p>
      </Card>

      {q.error ? <QueryErrorCard error={q.error as Error} /> : (
        <Card className="space-y-2 p-4">
          <h3 className="font-semibold">Vistorias registradas</h3>
          {!lista.length && <p className="text-sm text-muted-foreground">Nenhuma vistoria ainda.</p>}
          {lista.slice(0, 50).map((x) => {
            const ve = porId.get(x.veiculo_id);
            const b = x.tipo === "retorno" ? entregaDoRetorno(lista.filter((y) => y.veiculo_id === x.veiculo_id), x) : null;
            const novas = b ? avariasNovas(b.avarias, x.avarias) : [];
            return (
              <div key={x.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm">
                <span><b>{ve?.placa ?? "—"}</b> · {x.tipo === "entrega" ? "Entrega" : "Retorno"} · {dt(x.realizada_em)} · km {x.km ?? "—"} · aceite {x.aceite_nome ?? "—"}
                  {x.tipo === "retorno" && (b ? (novas.length ? <Badge variant="destructive" className="ml-2">{novas.length} avaria(s) nova(s)</Badge> : <Badge variant="secondary" className="ml-2">sem avaria nova</Badge>) : <Badge variant="outline" className="ml-2">sem entrega para comparar</Badge>)}</span>
                <span className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setComparar(comparar === x.id ? null : x.id)}>{x.tipo === "retorno" ? "Comparar" : "Ver fotos"}</Button>
                  {ve && <Button size="sm" variant="outline" onClick={() => laudoPdf(ve, x, b, ctrNome).catch((e) => toast.error((e as Error).message))}>Laudo PDF</Button>}
                </span>
              </div>
            );
          })}
        </Card>
      )}

      <HistoricoAvarias veiculos={veiculos} vistorias={lista} ctrNome={ctrNome} />

      {atual && (
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">{base ? `Comparação: entrega ${dt(base.realizada_em)} × retorno ${dt(atual.realizada_em)}` : `Fotos da ${atual.tipo} de ${dt(atual.realizada_em)}`}</h3>
          {base && <ComparacaoAvarias entrega={base.avarias} retorno={atual.avarias} />}
          <div className="space-y-3">
            {POSICOES.map((p) => (
              <div key={p.id}>
                <p className="mb-1 text-sm font-medium">{p.rotulo}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {base && <Foto url={fotosQ.data?.[base.fotos[p.id] ?? ""]} rot="Entrega" />}
                  <Foto url={fotosQ.data?.[atual.fotos[p.id] ?? ""]} rot={atual.tipo === "entrega" ? "Entrega" : "Retorno"} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
function Foto({ url, rot }: { url?: string | null; rot: string }) {
  return <figure className="rounded border p-1">{url ? <img src={url ?? undefined} alt={rot} className="h-48 w-full rounded object-contain" /> : <div className="flex h-48 items-center justify-center text-xs text-muted-foreground">sem foto</div>}<figcaption className="text-xs text-muted-foreground">{rot}</figcaption></figure>;
}

function ComparacaoAvarias({ entrega, retorno }: { entrega: Avaria[]; retorno: Avaria[] }) {
  const c = compararAvarias(entrega, retorno);
  const grupo = (titulo: string, itens: Avaria[], cls: string, vazio: string) => (
    <div className={`rounded border p-3 ${cls}`}>
      <p className="mb-1 text-sm font-semibold">{titulo} <Badge variant="outline" className="ml-1">{itens.length}</Badge></p>
      {itens.length ? itens.map((a, i) => <div key={i} className="text-sm">• {a.local}: {a.descricao}</div>) : <p className="text-xs text-muted-foreground">{vazio}</p>}
    </div>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {grupo("Avarias novas no retorno", c.novas, "border-destructive/50 bg-destructive/10", "Nenhuma avaria nova.")}
      {grupo("Já existiam na entrega", c.existentes, "border-border bg-muted/40", "Nenhuma avaria repetida.")}
      {grupo("Na entrega, não constam no retorno", c.naoConstam, "border-warning/50 bg-warning/10", "Todas as avarias da entrega continuam.")}
    </div>
  );
}
