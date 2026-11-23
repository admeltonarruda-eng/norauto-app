import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Radio } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
type Upd<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Update"];
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { URL_PUBLICA } from "@/lib/url-publica";
import { POLITICA_PDF, POLITICA_VERSAO } from "@/components/motorista/PoliticaTelemetriaCard";
import { GRAVIDADES, GRAVIDADE_LABEL, medidaSugerida, prazoVencido, reincidencia, type Gravidade } from "@/lib/telemetria";

export const Route = createFileRoute("/_app/operacoes/telemetria")({
  head: () => ({ meta: [
    { title: "Gestão de telemetria — Operações | Norauto" },
    { name: "description", content: "Alertas de telemetria, plano de gestão de consequência e tratativas por motorista." },
    { property: "og:title", content: "Gestão de telemetria — Operações | Norauto" },
    { property: "og:description", content: "Ocorrências de telemetria, reincidência e medidas progressivas por motorista." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Telemetria,
});

const STATUS: Record<string, string> = { aberta: "Aberta", em_tratativa: "Em tratativa", concluida: "Concluída", improcedente: "Improcedente" };
const corGrav = (g: string) => (g === "gravissima" || g === "grave" ? "text-destructive font-medium" : g === "media" ? "text-warning font-medium" : "");

function useDados() {
  return useQuery({
    queryKey: ["telemetria"],
    queryFn: async () => {
      const [a, p, c, o, f] = await Promise.all([
        supabase.from("telemetria_alertas").select("*").order("ordem"),
        supabase.from("telemetria_consequencias").select("*").order("gravidade").order("reincidencia"),
        supabase.from("telemetria_config").select("janela_dias").maybeSingle(),
        supabase.from("telemetria_ocorrencias").select("*").order("ocorrido_em", { ascending: false }).limit(2000),
        supabase.from("filiais").select("id,nome").eq("ativo", true).order("nome"),
      ]);
      const e = a.error ?? p.error ?? c.error ?? o.error ?? f.error; if (e) throw e;
      return { alertas: a.data!, plano: p.data!, janela: c.data?.janela_dias ?? 90, ocorrencias: o.data!, filiais: f.data! };
    },
  });
}

function Telemetria() {
  const q = useDados();
  return (
    <PaginaInterna titulo="Gestão de telemetria" descricao="Ocorrências do equipamento de telemetria, reincidência por motorista e medidas do plano de consequência." icone={Radio}>
      {q.isLoading ? <Carregando /> : q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : (
        <Tabs defaultValue="ocorrencias">
          <TabsList><TabsTrigger value="ocorrencias">Ocorrências</TabsTrigger><TabsTrigger value="painel">Painel</TabsTrigger><TabsTrigger value="plano">Plano de consequência</TabsTrigger><TabsTrigger value="alertas">Alertas</TabsTrigger><TabsTrigger value="assinaturas">Assinaturas</TabsTrigger><TabsTrigger value="api">Integração (API)</TabsTrigger></TabsList>
          <TabsContent value="ocorrencias" className="mt-4 space-y-4"><NovaOcorrencia d={q.data!} /><Ocorrencias d={q.data!} /></TabsContent>
          <TabsContent value="painel" className="mt-4"><Painel d={q.data!} /></TabsContent>
          <TabsContent value="plano" className="mt-4"><Plano d={q.data!} /></TabsContent>
          <TabsContent value="alertas" className="mt-4"><Alertas d={q.data!} /></TabsContent>
          <TabsContent value="assinaturas" className="mt-4"><Assinaturas /></TabsContent>
          <TabsContent value="api" className="mt-4"><Card className="p-4 text-sm text-muted-foreground">A integração com a API do fornecedor de telemetria vai trazer as ocorrências automaticamente (origem “API”), sem duplicar eventos já recebidos. Aguardando a definição do fornecedor e das credenciais de acesso.</Card></TabsContent>
        </Tabs>
      )}
    </PaginaInterna>
  );
}
type D = NonNullable<ReturnType<typeof useDados>["data"]>;

function NovaOcorrencia({ d }: { d: D }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ alerta_id: "", filial_id: d.filiais[0]?.id ?? "", placa: "", motorista: "", ocorrido_em: "", valor_medido: "", local: "" });
  const alerta = d.alertas.find((a) => a.id === f.alerta_id);
  const n = alerta && f.motorista && f.ocorrido_em ? reincidencia(d.ocorrencias.map((o) => ({ ...o, gravidade: d.alertas.find((a) => a.id === o.alerta_id)?.gravidade ?? "" })), { motorista: f.motorista, gravidade: alerta.gravidade, ocorrido_em: f.ocorrido_em }, d.janela) : null;
  const medida = alerta && n ? medidaSugerida(d.plano, alerta.gravidade, n) : null;
  const salvar = async () => {
    if (!alerta || !f.filial_id || !f.placa.trim() || !f.motorista.trim() || !f.ocorrido_em) return toast.error("Preencha alerta, filial, placa, motorista e data/hora.");
    const { error } = await supabase.from("telemetria_ocorrencias").insert({ ...f, placa: f.placa.toUpperCase().replace(/[^A-Z0-9]/g, ""), motorista: f.motorista.trim(), ocorrido_em: new Date(f.ocorrido_em).toISOString(), valor_medido: f.valor_medido || null, local: f.local || null, reincidencia: n, medida_sugerida: medida?.medida ?? null, origem: "manual" });
    if (error) return toast.error(`Não foi possível registrar: ${error.message}`);
    toast.success("Ocorrência registrada."); setF({ ...f, placa: "", motorista: "", ocorrido_em: "", valor_medido: "", local: "" }); qc.invalidateQueries({ queryKey: ["telemetria"] });
  };
  return (
    <Card className="space-y-3 p-4">
      <h3 className="font-semibold">Registrar ocorrência</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div><Label>Alerta</Label><NativeSelect value={f.alerta_id} onChange={(e) => setF({ ...f, alerta_id: e.target.value })}><option value="">Selecione…</option>{d.alertas.filter((a) => a.ativo).map((a) => <option key={a.id} value={a.id}>{a.nome} ({GRAVIDADE_LABEL[a.gravidade as Gravidade]})</option>)}</NativeSelect></div>
        <div><Label>Filial</Label><NativeSelect value={f.filial_id} onChange={(e) => setF({ ...f, filial_id: e.target.value })}>{d.filiais.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</NativeSelect></div>
        <div><Label>Placa</Label><Input value={f.placa} onChange={(e) => setF({ ...f, placa: e.target.value })} /></div>
        <div><Label>Motorista</Label><Input value={f.motorista} onChange={(e) => setF({ ...f, motorista: e.target.value })} /></div>
        <div><Label>Data e hora</Label><Input type="datetime-local" value={f.ocorrido_em} onChange={(e) => setF({ ...f, ocorrido_em: e.target.value })} /></div>
        <div><Label>Valor medido</Label><Input placeholder="Ex.: 112 km/h na via de 80" value={f.valor_medido} onChange={(e) => setF({ ...f, valor_medido: e.target.value })} /></div>
        <div className="lg:col-span-2"><Label>Local</Label><Input value={f.local} onChange={(e) => setF({ ...f, local: e.target.value })} /></div>
      </div>
      {medida && <p className="text-sm">Reincidência <b>{n}ª</b> em {d.janela} dias → medida sugerida: <b>{medida.medida}</b> · responsável {medida.responsavel} · prazo {medida.prazo_dias} dia(s).</p>}
      <Button onClick={salvar}>Registrar</Button>
    </Card>
  );
}

function Ocorrencias({ d }: { d: D }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState("abertas"); const [busca, setBusca] = useState(""); const [tratar, setTratar] = useState<string | null>(null);
  const alerta = useMemo(() => new Map(d.alertas.map((a) => [a.id, a])), [d.alertas]);
  const prazo = (o: D["ocorrencias"][number]) => d.plano.find((p) => p.medida === o.medida_sugerida)?.prazo_dias ?? 2;
  const lista = d.ocorrencias.filter((o) => (status === "todas" || (status === "abertas" ? ["aberta", "em_tratativa"].includes(o.status) : o.status === status))
    && (!busca || `${o.placa} ${o.motorista}`.toLowerCase().includes(busca.toLowerCase())));
  const pag = usePaginacao(lista);
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap gap-2"><NativeSelect aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value)}><option value="abertas">Abertas e em tratativa</option><option value="todas">Todas</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect>
        <Input aria-label="Buscar placa ou motorista" placeholder="Placa ou motorista" className="max-w-xs" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
      {!lista.length ? <EstadoVazio texto="Nenhuma ocorrência. As ocorrências registradas ou recebidas da telemetria aparecem aqui." /> : (
        <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Alerta</TableHead><TableHead>Gravidade</TableHead><TableHead>Placa</TableHead><TableHead>Motorista</TableHead><TableHead>Reinc.</TableHead><TableHead>Medida sugerida</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{pag.itens.map((o) => { const a = alerta.get(o.alerta_id); const venc = prazoVencido(o.created_at, prazo(o), o.status); return (
            <TableRow key={o.id}><TableCell className="whitespace-nowrap">{new Date(o.ocorrido_em).toLocaleString("pt-BR")}</TableCell><TableCell>{a?.nome ?? "—"}{o.valor_medido ? <span className="block text-xs text-muted-foreground">{o.valor_medido}</span> : null}</TableCell>
              <TableCell className={corGrav(a?.gravidade ?? "")}>{a ? GRAVIDADE_LABEL[a.gravidade as Gravidade] : "—"}</TableCell><TableCell className="font-mono">{o.placa}</TableCell><TableCell>{o.motorista}</TableCell><TableCell>{o.reincidencia ? `${o.reincidencia}ª` : "—"}</TableCell>
              <TableCell>{o.medida_sugerida ?? "—"}</TableCell><TableCell className={venc ? "text-destructive font-medium" : ""}>{STATUS[o.status]}{venc ? " · prazo vencido" : ""}</TableCell>
              <TableCell>{["aberta", "em_tratativa"].includes(o.status) && <Button size="sm" variant="outline" onClick={() => setTratar(o.id)}>Tratar</Button>}</TableCell></TableRow>); })}</TableBody></Table><Paginacao {...pag} /></div>)}
      {tratar && <Tratativa id={tratar} sugerida={d.ocorrencias.find((o) => o.id === tratar)?.medida_sugerida ?? ""} onFim={() => { setTratar(null); qc.invalidateQueries({ queryKey: ["telemetria"] }); }} />}
    </Card>
  );
}

function Tratativa({ id, sugerida, onFim }: { id: string; sugerida: string; onFim: () => void }) {
  const [medida, setMedida] = useState(sugerida); const [desc, setDesc] = useState(""); const [st, setSt] = useState("concluida");
  const hist = useQuery({ queryKey: ["telemetria-trat", id], queryFn: async () => { const { data, error } = await supabase.from("telemetria_tratativas").select("*").eq("ocorrencia_id", id).order("created_at"); if (error) throw error; return data; } });
  const salvar = async () => {
    if (!medida.trim() || desc.trim().length < 5) return toast.error("Informe a medida aplicada e a descrição da tratativa.");
    const { error } = await supabase.from("telemetria_tratativas").insert({ ocorrencia_id: id, medida, descricao: desc, status_apos: st });
    if (error) return toast.error(error.message);
    const { error: e2 } = await supabase.from("telemetria_ocorrencias").update({ status: st }).eq("id", id);
    if (e2) return toast.error(e2.message);
    toast.success("Tratativa registrada."); onFim();
  };
  return (
    <Card className="space-y-3 border-primary/40 p-4">
      <h4 className="font-semibold">Tratativa</h4>
      {hist.data?.map((h) => <p key={h.id} className="text-xs text-muted-foreground">{new Date(h.created_at).toLocaleString("pt-BR")} · {h.medida} — {h.descricao} ({STATUS[h.status_apos]})</p>)}
      <div className="grid gap-3 sm:grid-cols-3"><div><Label>Medida aplicada</Label><Input value={medida} onChange={(e) => setMedida(e.target.value)} /></div>
        <div><Label>Situação após</Label><NativeSelect value={st} onChange={(e) => setSt(e.target.value)}><option value="em_tratativa">Em tratativa</option><option value="concluida">Concluída</option><option value="improcedente">Improcedente (não conta reincidência)</option></NativeSelect></div></div>
      <div><Label>Descrição (o que foi feito, ciência do motorista)</Label><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
      <div className="flex gap-2"><Button onClick={salvar}>Salvar tratativa</Button><Button variant="outline" onClick={onFim}>Fechar</Button></div>
    </Card>
  );
}

function Painel({ d }: { d: D }) {
  const alerta = new Map(d.alertas.map((a) => [a.id, a]));
  const desde = Date.now() - d.janela * 86400000;
  const rec = d.ocorrencias.filter((o) => new Date(o.ocorrido_em).getTime() >= desde && o.status !== "improcedente");
  const porGrav = GRAVIDADES.map((g) => ({ g, n: rec.filter((o) => alerta.get(o.alerta_id)?.gravidade === g).length }));
  const mot = new Map<string, { n: number; pts: number }>();
  rec.forEach((o) => { const x = mot.get(o.motorista) ?? { n: 0, pts: 0 }; x.n++; x.pts += alerta.get(o.alerta_id)?.pontos ?? 0; mot.set(o.motorista, x); });
  const ranking = [...mot.entries()].sort((a, b) => b[1].pts - a[1].pts).slice(0, 15);
  const abertas = d.ocorrencias.filter((o) => ["aberta", "em_tratativa"].includes(o.status)).length;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card className="p-3"><p className="text-xs text-muted-foreground">Ocorrências ({d.janela} dias)</p><p className="text-2xl font-semibold">{rec.length}</p></Card>
        <Card className="p-3"><p className="text-xs text-muted-foreground">Pendentes de tratativa</p><p className="text-2xl font-semibold">{abertas}</p></Card>
        {porGrav.map((x) => <Card key={x.g} className="p-3"><p className="text-xs text-muted-foreground">{GRAVIDADE_LABEL[x.g]}</p><p className={`text-2xl font-semibold ${corGrav(x.g)}`}>{x.n}</p></Card>)}
      </div>
      <Card className="overflow-x-auto p-4"><h3 className="mb-2 font-semibold">Motoristas com mais pontos ({d.janela} dias)</h3>
        {!ranking.length ? <EstadoVazio texto="Sem ocorrências no período." /> : <Table><TableHeader><TableRow><TableHead>Motorista</TableHead><TableHead className="text-right">Ocorrências</TableHead><TableHead className="text-right">Pontos</TableHead></TableRow></TableHeader>
          <TableBody>{ranking.map(([m, x]) => <TableRow key={m}><TableCell>{m}</TableCell><TableCell className="text-right">{x.n}</TableCell><TableCell className="text-right font-medium">{x.pts}</TableCell></TableRow>)}</TableBody></Table>}
      </Card>
    </div>
  );
}

function Plano({ d }: { d: D }) {
  const qc = useQueryClient();
  const [janela, setJanela] = useState(String(d.janela));
  const salvar = async (id: string, campos: Upd<"telemetria_consequencias">) => { const { error } = await supabase.from("telemetria_consequencias").update(campos).eq("id", id); if (error) toast.error(`Sem permissão ou erro: ${error.message}`); else qc.invalidateQueries({ queryKey: ["telemetria"] }); };
  const novo = async (g: string) => { const max = Math.max(0, ...d.plano.filter((p) => p.gravidade === g).map((p) => p.reincidencia)); const { error } = await supabase.from("telemetria_consequencias").insert({ gravidade: g, reincidencia: max + 1, medida: "Nova medida", responsavel: "Coordenador da operação", prazo_dias: 2 }); if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["telemetria"] }); };
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-2 p-4"><div><Label>Janela de reincidência (dias)</Label><Input className="w-28" inputMode="numeric" value={janela} onChange={(e) => setJanela(e.target.value)} /></div>
        <Button variant="outline" onClick={async () => { const n = Number(janela); if (!(n > 0)) return toast.error("Informe um número de dias."); const { error } = await supabase.from("telemetria_config").update({ janela_dias: n }).eq("id", true); if (error) toast.error(error.message); else { toast.success("Janela atualizada."); qc.invalidateQueries({ queryKey: ["telemetria"] }); } }}>Salvar</Button>
        <p className="text-xs text-muted-foreground">Conta ocorrências do mesmo motorista e mesma gravidade nesse período. Improcedentes não contam.</p></Card>
      {GRAVIDADES.map((g) => (
        <Card key={g} className="overflow-x-auto p-4"><div className="mb-2 flex items-center justify-between"><h3 className={`font-semibold ${corGrav(g)}`}>{GRAVIDADE_LABEL[g]}</h3><Button size="sm" variant="outline" onClick={() => novo(g)}>Adicionar degrau</Button></div>
          <Table><TableHeader><TableRow><TableHead>Reincidência</TableHead><TableHead>Medida</TableHead><TableHead>Responsável</TableHead><TableHead>Prazo (dias)</TableHead><TableHead>Ativo</TableHead></TableRow></TableHeader>
            <TableBody>{d.plano.filter((p) => p.gravidade === g).map((p) => (
              <TableRow key={p.id}><TableCell>{p.reincidencia}ª</TableCell>
                <TableCell><Input aria-label="Medida" defaultValue={p.medida} onBlur={(e) => e.target.value !== p.medida && salvar(p.id, { medida: e.target.value })} /></TableCell>
                <TableCell><Input aria-label="Responsável" defaultValue={p.responsavel} onBlur={(e) => e.target.value !== p.responsavel && salvar(p.id, { responsavel: e.target.value })} /></TableCell>
                <TableCell><Input aria-label="Prazo" className="w-20" inputMode="numeric" defaultValue={p.prazo_dias} onBlur={(e) => Number(e.target.value) !== p.prazo_dias && Number(e.target.value) > 0 && salvar(p.id, { prazo_dias: Number(e.target.value) })} /></TableCell>
                <TableCell><input type="checkbox" aria-label="Ativo" checked={p.ativo} onChange={(e) => salvar(p.id, { ativo: e.target.checked })} /></TableCell></TableRow>))}</TableBody></Table>
        </Card>))}
    </div>
  );
}

function Alertas({ d }: { d: D }) {
  const qc = useQueryClient();
  const [n, setN] = useState({ nome: "", categoria: "", gravidade: "media", pontos: "4", parametro: "" });
  const salvar = async (id: string, campos: Upd<"telemetria_alertas">) => { const { error } = await supabase.from("telemetria_alertas").update(campos).eq("id", id); if (error) toast.error(`Sem permissão ou erro: ${error.message}`); else qc.invalidateQueries({ queryKey: ["telemetria"] }); };
  const criar = async () => {
    if (!n.nome.trim() || !n.categoria.trim()) return toast.error("Informe nome e categoria.");
    const codigo = n.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").slice(0, 30);
    const { error } = await supabase.from("telemetria_alertas").insert({ codigo, nome: n.nome, categoria: n.categoria, gravidade: n.gravidade, pontos: Number(n.pontos) || 0, parametro: n.parametro || null, ordem: 900 });
    if (error) return toast.error(error.message);
    toast.success("Alerta incluído."); setN({ ...n, nome: "", parametro: "" }); qc.invalidateQueries({ queryKey: ["telemetria"] });
  };
  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2"><Label>Novo alerta</Label><Input value={n.nome} onChange={(e) => setN({ ...n, nome: e.target.value })} /></div>
        <div><Label>Categoria</Label><Input value={n.categoria} onChange={(e) => setN({ ...n, categoria: e.target.value })} /></div>
        <div><Label>Gravidade</Label><NativeSelect value={n.gravidade} onChange={(e) => setN({ ...n, gravidade: e.target.value })}>{GRAVIDADES.map((g) => <option key={g} value={g}>{GRAVIDADE_LABEL[g]}</option>)}</NativeSelect></div>
        <div><Label>Pontos</Label><Input inputMode="numeric" value={n.pontos} onChange={(e) => setN({ ...n, pontos: e.target.value })} /></div>
        <div className="flex items-end"><Button onClick={criar}>Incluir</Button></div>
        <div className="sm:col-span-2 lg:col-span-6"><Label>Parâmetro / limite</Label><Input value={n.parametro} onChange={(e) => setN({ ...n, parametro: e.target.value })} /></div>
      </Card>
      <Card className="overflow-x-auto p-4"><Table><TableHeader><TableRow><TableHead>Alerta</TableHead><TableHead>Categoria</TableHead><TableHead>Parâmetro</TableHead><TableHead>Gravidade</TableHead><TableHead>Pontos</TableHead><TableHead>Em uso</TableHead></TableRow></TableHeader>
        <TableBody>{d.alertas.map((a) => (
          <TableRow key={a.id} className={a.ativo ? "" : "opacity-60"}><TableCell className="font-medium">{a.nome}</TableCell><TableCell>{a.categoria}</TableCell><TableCell className="text-xs">{a.parametro ?? "—"}</TableCell>
            <TableCell><NativeSelect aria-label="Gravidade" value={a.gravidade} onChange={(e) => salvar(a.id, { gravidade: e.target.value })}>{GRAVIDADES.map((g) => <option key={g} value={g}>{GRAVIDADE_LABEL[g]}</option>)}</NativeSelect></TableCell>
            <TableCell><Input aria-label="Pontos" className="w-16" inputMode="numeric" defaultValue={a.pontos} onBlur={(e) => Number(e.target.value) !== a.pontos && salvar(a.id, { pontos: Number(e.target.value) || 0 })} /></TableCell>
            <TableCell><input type="checkbox" aria-label="Em uso" checked={a.ativo} onChange={(e) => salvar(a.id, { ativo: e.target.checked })} /></TableCell></TableRow>))}</TableBody></Table></Card>
    </div>
  );
}

function Assinaturas() {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [fone, setFone] = useState("");
  const q = useQuery({
    queryKey: ["telemetria-aceites"],
    queryFn: async () => {
      const [a, l] = await Promise.all([
        supabase.from("telemetria_politica_aceites").select("id,nome,cpf,versao,aceito_em").order("aceito_em", { ascending: false }).limit(1000),
        supabase.from("telemetria_politica_links").select("id,token,motorista_nome,telefone,versao,created_at,expira_em,revogado_em,assinado_em,assinado_nome,assinado_cpf").order("created_at", { ascending: false }).limit(1000),
      ]);
      if (a.error) throw a.error;
      if (l.error) throw l.error;
      return { aceites: a.data, links: l.data };
    },
  });
  function abrirWhats(token: string, nomeM: string, tel: string | null, lembrete: boolean) {
    const link = `${URL_PUBLICA}/assinar/politica/${token}`;
    const msg = lembrete
      ? `Olá, ${nomeM}! Lembrete: sua assinatura da Política de Consequências de Telemetria, Fadiga e Videomonitoramento (${POLITICA_VERSAO}) ainda está pendente. A assinatura é condição para dirigir os veículos da frota. Assine pelo link: ${link}`
      : `Olá, ${nomeM}! A Norauto atualizou a Política de Consequências de Telemetria, Fadiga e Videomonitoramento (${POLITICA_VERSAO}). Leia e assine pelo link: ${link}`;
    const t = tel ?? "";
    const num = t.length >= 10 ? (t.startsWith("55") ? t : "55" + t) : "";
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`, "_blank");
  }
  async function lembrar(l: { token: string; motorista_nome: string; telefone: string | null; expira_em: string }) {
    let token = l.token;
    if (new Date(l.expira_em) < new Date()) {
      const { data, error } = await supabase.rpc("telemetria_politica_criar_link", { _versao: POLITICA_VERSAO, _nome: l.motorista_nome, _telefone: l.telefone ?? "", _dias: 7 });
      if (error) return toast.error(error.message);
      token = data.token;
    }
    abrirWhats(token, l.motorista_nome, l.telefone, true);
    window.__lovableEvents?.track?.("project.politica_lembrete_enviado", { link_renovado: token !== l.token });
    qc.invalidateQueries({ queryKey: ["telemetria-aceites"] });
  }
  async function enviar() {
    const { data, error } = await supabase.rpc("telemetria_politica_criar_link", { _versao: POLITICA_VERSAO, _nome: nome, _telefone: fone, _dias: 7 });
    if (error) return toast.error(error.message);
    abrirWhats(data.token, data.motorista_nome, data.telefone, false);
    window.__lovableEvents?.track?.("project.politica_link_enviado", { canal: "whatsapp" });
    setNome(""); setFone("");
    qc.invalidateQueries({ queryKey: ["telemetria-aceites"] });
  }
  const sit = (l: { assinado_em: string | null; revogado_em: string | null; expira_em: string }) =>
    l.assinado_em ? "Assinado" : l.revogado_em ? "Cancelado" : new Date(l.expira_em) < new Date() ? "Vencido" : "Pendente";
  const cpfFmt = (c: string | null) => (c ? c.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : "—");
  if (q.isLoading) return <Carregando />;
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  const { aceites, links } = q.data!;
  const pend = links.filter((l) => sit(l) === "Pendente").length;
  // Pendentes da versão atual: último link de cada motorista (nome + telefone) sem assinatura e não cancelado.
  const assinados = new Set(links.filter((l) => l.versao === POLITICA_VERSAO && l.assinado_em).map((l) => `${l.motorista_nome.toLowerCase()}|${l.telefone ?? ""}`));
  const vistos = new Set<string>();
  const aLembrar = links.filter((l) => {
    const k = `${l.motorista_nome.toLowerCase()}|${l.telefone ?? ""}`;
    if (l.versao !== POLITICA_VERSAO || l.revogado_em || assinados.has(k) || vistos.has(k)) return false;
    vistos.add(k); return true;
  });
  const linhas = [
    ...aceites.map((a) => ({ id: a.id, nome: a.nome, cpf: a.cpf, versao: a.versao, canal: "Celular (login)", situacao: "Assinado", data: a.aceito_em })),
    ...links.map((l) => ({ id: l.id, nome: l.assinado_nome ?? l.motorista_nome, cpf: l.assinado_cpf, versao: l.versao, canal: "WhatsApp", situacao: sit(l), data: l.assinado_em ?? l.created_at })),
  ].sort((a, b) => b.data.localeCompare(a.data));
  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div className="font-semibold">Enviar a política por WhatsApp</div>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input placeholder="Nome do motorista" value={nome} onChange={(e) => setNome(e.target.value)} />
          <Input placeholder="WhatsApp com DDD" inputMode="tel" value={fone} onChange={(e) => setFone(e.target.value)} />
          <Button disabled={nome.trim().length < 3} onClick={enviar}>Gerar link e abrir WhatsApp</Button>
        </div>
        <p className="text-xs text-muted-foreground">O link vale 7 dias. O motorista lê o PDF e assina com nome e CPF, sem precisar de login.</p>
      </Card>
      <Card className="space-y-3 p-4">
        <div className="font-semibold">Lembretes: ainda não assinaram a {POLITICA_VERSAO} ({aLembrar.length})</div>
        {!aLembrar.length ? <EstadoVazio texto="Nenhum motorista pendente." /> : (
          <Table><TableHeader><TableRow><TableHead>Motorista</TableHead><TableHead>WhatsApp</TableHead><TableHead>Enviado em</TableHead><TableHead>Link</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{aLembrar.map((l) => (<TableRow key={l.id}><TableCell>{l.motorista_nome}</TableCell><TableCell>{l.telefone ?? "—"}</TableCell><TableCell>{new Date(l.created_at).toLocaleDateString("pt-BR")}</TableCell><TableCell>{sit(l) === "Vencido" ? "Vencido (gera novo)" : `Vale até ${new Date(l.expira_em).toLocaleDateString("pt-BR")}`}</TableCell>
              <TableCell><Button size="sm" variant="outline" onClick={() => lembrar(l)}>Lembrar no WhatsApp</Button></TableCell></TableRow>))}</TableBody></Table>
        )}
      </Card>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{linhas.filter((l) => l.situacao === "Assinado").length} assinatura(s) · {pend} pendente(s) por WhatsApp</span>
          <a className="underline" href={POLITICA_PDF} target="_blank" rel="noreferrer">Ver política</a>
        </div>
        {!linhas.length ? <EstadoVazio texto="Nenhuma assinatura ainda." /> : (
          <Table><TableHeader><TableRow><TableHead>Motorista</TableHead><TableHead>CPF</TableHead><TableHead>Versão</TableHead><TableHead>Canal</TableHead><TableHead>Situação</TableHead><TableHead>Data</TableHead></TableRow></TableHeader>
            <TableBody>{linhas.map((a) => (<TableRow key={a.id}><TableCell>{a.nome}</TableCell><TableCell>{cpfFmt(a.cpf)}</TableCell><TableCell>{a.versao}</TableCell><TableCell>{a.canal}</TableCell><TableCell>{a.situacao}</TableCell><TableCell>{new Date(a.data).toLocaleString("pt-BR")}</TableCell></TableRow>))}</TableBody></Table>
        )}
      </Card>
    </div>
  );
}
