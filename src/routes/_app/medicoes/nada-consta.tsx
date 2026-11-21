import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FileCheck2, Download, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { pedirMotivo } from "@/components/Confirmar";
import { baixarNadaConstaPdf } from "@/lib/nada-consta-pdf";

export const Route = createFileRoute("/_app/medicoes/nada-consta")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Declarações de nada consta | Norauto" },
      { name: "description", content: "Declarações de nada consta geradas por contrato e mês, ao enviar o BM ao cliente." },
      { property: "og:title", content: "Declarações de nada consta | Norauto" },
      { property: "og:description", content: "Declaração mensal de nada consta por contrato, salva e versionada." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Cfg = { contract_id: string; ativo: boolean; oc: string; cidade: string; endereco_cliente: string | null; objeto: string };
const mesAtual = () => new Date().toISOString().slice(0, 7);

function Page() {
  const qc = useQueryClient();
  const [contrato, setContrato] = useState("");
  const q = useQuery({
    queryKey: ["nada-consta"],
    queryFn: async () => {
      const [cs, cf, ds, papeis] = await Promise.all([
        supabase.from("contracts").select("id,numero_contrato,contratada").order("contratada"),
        supabase.from("nada_consta_config").select("*"),
        supabase.from("nada_consta_declaracoes").select("id,created_at,origem,contract_id,competencia,versao,motivo_reemissao,texto,sha256,dados").order("competencia", { ascending: false }).order("versao", { ascending: false }).limit(500),
        supabase.rpc("get_user_roles" as never),
      ]);
      for (const r of [cs, cf, ds]) if (r.error) throw r.error;
      const roles = ((papeis.data ?? []) as unknown as ({ role?: string } | string)[]).map((r) => (typeof r === "string" ? r : r.role));
      return { contratos: cs.data ?? [], configs: (cf.data ?? []) as Cfg[], decl: ds.data ?? [], podeEmitir: roles.includes("admin") || roles.includes("gerente_geral") };
    },
  });
  if (q.isError) return <PaginaInterna titulo="Declarações de nada consta" icone={FileCheck2}><QueryErrorCard error={q.error} onRetry={() => q.refetch()} /></PaginaInterna>;
  if (!q.data) return <PaginaInterna titulo="Declarações de nada consta" icone={FileCheck2}><Carregando /></PaginaInterna>;
  const { contratos, configs, decl, podeEmitir } = q.data;
  const cfg = configs.find((c) => c.contract_id === contrato) ?? null;
  const lista = decl.filter((d) => !contrato || d.contract_id === contrato);
  const nome = (id: string) => { const c = contratos.find((x) => x.id === id); return c ? `${c.contratada} · ${c.numero_contrato}` : "Contrato"; };
  const recarregar = () => qc.invalidateQueries({ queryKey: ["nada-consta"] });

  return (
    <PaginaInterna titulo="Declarações de nada consta" descricao="Geradas automaticamente quando o BM do mês é enviado ao cliente, uma por contrato e mês. Cada versão fica salva e não pode ser alterada." icone={FileCheck2}>
      <Card className="space-y-3 p-4">
        <Label>Contrato<NativeSelect value={contrato} onChange={(e) => setContrato(e.target.value)}>
          <option value="">Todos os contratos</option>
          {contratos.map((c) => <option key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}{configs.some((k) => k.contract_id === c.id && k.ativo) ? " ✓" : ""}</option>)}
        </NativeSelect></Label>
        {contrato && <Configuracao key={contrato} contrato={contrato} cfg={cfg} podeEditar={podeEmitir} onSalvo={recarregar} />}
      </Card>
      <Card className="mt-4 p-4">
        <div className="mb-3 text-sm font-medium">Declarações salvas</div>
        {!lista.length ? <EstadoVazio texto="Nenhuma declaração ainda" dica="A primeira será gerada no próximo envio de BM de um contrato com nada consta ativo." /> : (
          <ul className="divide-y">{lista.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{nome(d.contract_id)} · {d.competencia}</div>
                <div className="text-xs text-muted-foreground">{new Date(d.created_at).toLocaleString("pt-BR")} · versão {d.versao}{d.motivo_reemissao ? ` · motivo: ${d.motivo_reemissao}` : ""}</div>
              </div>
              <Badge variant="outline">{d.origem === "automatico" ? "Automática (envio do BM)" : "Manual"}</Badge>
              <Button size="sm" variant="outline" onClick={() => baixarNadaConstaPdf(d as never)}><Download className="h-4 w-4" />PDF</Button>
              {podeEmitir && <Button size="sm" variant="ghost" onClick={async () => {
                const motivo = await pedirMotivo("Motivo da reemissão (nova versão da declaração)", { rotulo: "Reemitir" });
                if (!motivo) return;
                const { error } = await supabase.rpc("nada_consta_emitir", { _contract: d.contract_id, _competencia: d.competencia, _motivo: motivo });
                if (error) toast.error(error.message); else { toast.success("Nova versão salva."); recarregar(); }
              }}>Reemitir</Button>}
            </li>))}</ul>
        )}
      </Card>
    </PaginaInterna>
  );
}

function Configuracao({ contrato, cfg, podeEditar, onSalvo }: { contrato: string; cfg: Cfg | null; podeEditar: boolean; onSalvo: () => void }) {
  const [f, setF] = useState({ ativo: cfg?.ativo ?? true, oc: cfg?.oc ?? "", cidade: cfg?.cidade ?? "", endereco_cliente: cfg?.endereco_cliente ?? "", objeto: cfg?.objeto ?? "" });
  const [comp, setComp] = useState(mesAtual());
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    if (!f.oc.trim() || !f.cidade.trim() || !f.objeto.trim()) { toast.error("Preencha OC, cidade e objeto."); return; }
    setSalvando(true);
    const { error } = await supabase.from("nada_consta_config").upsert({ contract_id: contrato, ...f, oc: f.oc.trim(), cidade: f.cidade.trim(), objeto: f.objeto.trim(), endereco_cliente: f.endereco_cliente.trim() || null, updated_at: new Date().toISOString() });
    setSalvando(false);
    if (error) toast.error("Não foi possível salvar."); else { toast.success("Configuração salva."); onSalvo(); }
  };
  const emitir = async () => {
    const { error } = await supabase.rpc("nada_consta_emitir", { _contract: contrato, _competencia: comp });
    if (error) toast.error(error.message.includes("motivo") ? "Já existe declaração neste mês; use Reemitir." : error.message); else { toast.success("Declaração gerada e salva."); onSalvo(); }
  };
  const dis = !podeEditar;
  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="text-sm font-medium">Dados da declaração deste contrato</div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.ativo} disabled={dis} onChange={(e) => setF({ ...f, ativo: e.target.checked })} />Gerar nada consta ao enviar o BM</label>
      <div className="grid gap-2 sm:grid-cols-2">
        <Label>OC / acordo de compra<Input value={f.oc} disabled={dis} onChange={(e) => setF({ ...f, oc: e.target.value })} placeholder="2151316" /></Label>
        <Label>Cidade de emissão<Input value={f.cidade} disabled={dis} onChange={(e) => setF({ ...f, cidade: e.target.value })} placeholder="Juruti/PA" /></Label>
      </div>
      <Label>Endereço do cliente<Input value={f.endereco_cliente} disabled={dis} onChange={(e) => setF({ ...f, endereco_cliente: e.target.value })} placeholder="na Enseada do Lago Grande de Juruti, s/nº, ..." /></Label>
      <Label>Objeto do contrato<Textarea rows={2} value={f.objeto} disabled={dis} onChange={(e) => setF({ ...f, objeto: e.target.value })} placeholder="Contrato de Leasing/Locação de Veículos para ..." /></Label>
      {podeEditar ? (
        <div className="flex flex-wrap items-end gap-2">
          <Button size="sm" disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</Button>
          <Label className="ml-auto">Mês<Input type="month" value={comp} onChange={(e) => setComp(e.target.value)} /></Label>
          <Button size="sm" variant="outline" disabled={!cfg?.ativo} onClick={emitir}>Gerar agora</Button>
        </div>
      ) : <p className="text-xs text-muted-foreground">Somente admin e gerente geral alteram estes dados.</p>}
      <Quitacao contrato={contrato} competencia={comp} podeAssinar={podeEditar} onAssinado={onSalvo} />
    </div>
  );
}

type Nota = { ciclo: string; documento: string; valor_faturado: number | null; valor_pago: number | null; pago_em: string | null; pendente: boolean; motivo: string | null };
const brl = (n: number | null) => n == null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 });

/** Conferência das notas do mês anterior e assinatura da quitação, exigidas antes de emitir a declaração. */
function Quitacao({ contrato, competencia, podeAssinar, onAssinado }: { contrato: string; competencia: string; podeAssinar: boolean; onAssinado: () => void }) {
  const [assinando, setAssinando] = useState(false);
  const q = useQuery({
    queryKey: ["nada-consta-quitacao", contrato, competencia], enabled: /^\d{4}-\d{2}$/.test(competencia),
    queryFn: async () => {
      const [n, a] = await Promise.all([
        supabase.rpc("nada_consta_notas_mes_anterior", { _contract: contrato, _competencia: competencia }),
        supabase.from("nada_consta_quitacoes").select("id,created_at,assinante_nome,mes_referencia,notas,sha256").eq("contract_id", contrato).eq("competencia", competencia).order("created_at", { ascending: false }).limit(1),
      ]);
      if (n.error) throw n.error; if (a.error) throw a.error;
      return { notas: (n.data ?? []) as unknown as Nota[], assinada: a.data?.[0] ?? null };
    },
  });
  if (q.isError) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Carregando linhas={2} />;
  const pend = q.data.notas.filter((n) => n.pendente);
  const assinar = async () => {
    setAssinando(true);
    const { data, error } = await supabase.rpc("nada_consta_assinar_quitacao", { _contract: contrato, _competencia: competencia });
    setAssinando(false);
    if (error) { toast.error(error.message); return; }
    if ((data as { bloqueado?: boolean })?.bloqueado) { toast.error("Assinatura bloqueada por notas pendentes. Os responsáveis foram avisados no sino."); q.refetch(); return; }
    toast.success((data as { declaracao_id?: string | null })?.declaracao_id ? "Quitação assinada e declaração gerada." : "Quitação assinada.");
    q.refetch(); onAssinado();
  };
  return (
    <div className="mt-2 space-y-2 rounded-md border p-3">
      <div className="text-sm font-medium">Quitação das notas do mês anterior</div>
      {!q.data.notas.length ? <p className="text-xs text-muted-foreground">Nenhuma nota do mês anterior registrada no faturamento deste contrato.</p> : (
        <ul className="space-y-1 text-xs">{q.data.notas.map((n) => (
          <li key={n.ciclo} className={n.pendente ? "text-destructive" : ""}>
            {n.pendente ? "✗" : "✓"} {n.documento} · faturado {brl(n.valor_faturado)} · pago {brl(n.valor_pago)}{n.pago_em ? ` em ${n.pago_em.split("-").reverse().join("/")}` : ""}{n.motivo ? ` — ${n.motivo}` : ""}
          </li>))}</ul>)}
      {pend.length > 0 && <p className="text-xs font-medium text-destructive">Emissão bloqueada: {pend.length} nota(s) pendente(s). Registre os pagamentos no faturamento.</p>}
      {q.data.assinada && <p className="text-xs text-success">Assinada por {q.data.assinada.assinante_nome ?? "usuário"} em {new Date(q.data.assinada.created_at).toLocaleString("pt-BR")} (referência {q.data.assinada.mes_referencia}).</p>}
      {podeAssinar && <Button size="sm" variant="outline" disabled={assinando} onClick={assinar}>{assinando && <Loader2 className="h-4 w-4 animate-spin" />}{q.data.assinada ? "Assinar novamente" : "Assinar quitação"}</Button>}
    </div>
  );
}
