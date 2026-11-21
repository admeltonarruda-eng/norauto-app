import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { buscarTodas } from "@/lib/buscar-todas";
import { brl } from "@/lib/panel-filters";
import { toast } from "sonner";
import { compararCodigoItem, versaoDoItem } from "@/lib/qqp-versoes";

export const Route = createFileRoute("/_app/medicoes/itens-qqp")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Itens QQP por contrato | Norauto" },
      { name: "description", content: "Controle das linhas do QQP por contrato, versão original e aditivos." },
      { property: "og:title", content: "Itens QQP por contrato | Norauto" },
      { property: "og:description", content: "Linhas 10, 20… do contrato e 10.10, 20.10… dos aditivos, com valores e uso nas medições." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Item = { id: string; contract_id: string; linha: string; descricao: string; unidade: string; preco_unitario: number; quantidade_contratada: number | null; tipo: string; km_modo: string | null; km_franquia_veiculo: number | null };
type Ct = { id: string; numero_contrato: string | null; contratada: string | null };
type Ad = { contract_id: string; numero: string; tipo: string; data_assinatura: string; descricao: string | null };
type Uso = { qqp_item_id: string | null; valor: number | null; quantidade: number | null };

function Page() {
  const [contrato, setContrato] = useState(""); const [versao, setVersao] = useState(""); const [busca, setBusca] = useState("");
  const q = useQuery({
    queryKey: ["itens-qqp-painel"],
    queryFn: async () => {
      const [itens, cts, ads, uso] = await Promise.all([
        buscarTodas<Item>((de, ate) => supabase.from("qqp_items").select("id,contract_id,linha,descricao,unidade,preco_unitario,quantidade_contratada,tipo,km_modo,km_franquia_veiculo").range(de, ate)),
        buscarTodas<Ct>((de, ate) => supabase.from("contracts").select("id,numero_contrato,contratada").range(de, ate)),
        buscarTodas<Ad>((de, ate) => supabase.from("contract_amendments").select("contract_id,numero,tipo,data_assinatura,descricao").order("data_assinatura").range(de, ate)),
        buscarTodas<Uso>((de, ate) => supabase.from("measurement_items").select("qqp_item_id,valor,quantidade").range(de, ate)),
      ]);
      return { itens, cts, ads, uso };
    },
  });

  const linhas = useMemo(() => {
    if (!q.data) return [];
    const ct = new Map(q.data.cts.map((c) => [c.id, c]));
    const ads = new Map<string, Ad[]>();
    q.data.ads.forEach((a) => ads.set(a.contract_id, [...(ads.get(a.contract_id) ?? []), a]));
    const uso = new Map<string, { n: number; valor: number; qtd: number }>();
    q.data.uso.forEach((u) => { if (!u.qqp_item_id) return; const x = uso.get(u.qqp_item_id) ?? { n: 0, valor: 0, qtd: 0 }; x.n++; x.valor += Number(u.valor) || 0; x.qtd += Number(u.quantidade) || 0; uso.set(u.qqp_item_id, x); });
    return q.data.itens.map((i) => {
      const v = versaoDoItem(i.linha);
      const ad = v.aditivo ? ads.get(i.contract_id)?.[v.aditivo - 1] : undefined;
      const rotulo = v.tipo === "original" ? "Contrato original" : v.tipo === "aditivo" ? `${v.aditivo}º aditivo${ad ? ` (${ad.numero})` : " — não cadastrado"}` : "Fora do padrão";
      const u = uso.get(i.id);
      return { ...i, contrato: ct.get(i.contract_id), versao: v, rotulo, aditivoOk: v.tipo !== "aditivo" || !!ad,
        valorPrevisto: i.quantidade_contratada != null ? Number(i.preco_unitario) * Number(i.quantidade_contratada) : null,
        usoN: u?.n ?? 0, usoValor: u?.valor ?? null, usoQtd: u?.qtd ?? 0,
        saldoQtd: i.quantidade_contratada != null ? Number(i.quantidade_contratada) - (u?.qtd ?? 0) : null,
        saldoValor: i.quantidade_contratada != null ? Number(i.preco_unitario) * Number(i.quantidade_contratada) - (u?.valor ?? 0) : null };
    }).filter((l) => (!contrato || l.contract_id === contrato) && (!versao || l.versao.tipo === versao)
        && (!busca || `${l.linha} ${l.descricao}`.toLowerCase().includes(busca.toLowerCase())))
      .sort((a, b) => (a.contrato?.numero_contrato ?? "").localeCompare(b.contrato?.numero_contrato ?? "") || compararCodigoItem(a.linha, b.linha));
  }, [q.data, contrato, versao, busca]);

  const kpi = { total: linhas.length, orig: linhas.filter((l) => l.versao.tipo === "original").length,
    adit: linhas.filter((l) => l.versao.tipo === "aditivo").length, fora: linhas.filter((l) => l.versao.tipo === "fora_padrao" || !l.aditivoOk).length };
  const excedidos = linhas.filter((l) => (l.saldoQtd != null && l.saldoQtd < 0) || (l.saldoValor != null && l.saldoValor < 0));
  const porContrato = useMemo(() => {
    const m = new Map<string, { numero: string; previsto: number; medido: number; semPrevisao: number }>();
    linhas.forEach((l) => { const x = m.get(l.contract_id) ?? { numero: l.contrato?.numero_contrato ?? "—", previsto: 0, medido: 0, semPrevisao: 0 };
      if (l.valorPrevisto != null) x.previsto += l.valorPrevisto; else x.semPrevisao++; x.medido += l.usoValor ?? 0; m.set(l.contract_id, x); });
    return [...m.values()].sort((a, b) => a.numero.localeCompare(b.numero));
  }, [linhas]);
  const contratos = useMemo(() => (q.data?.cts ?? []).filter((c) => q.data?.itens.some((i) => i.contract_id === c.id)).sort((a, b) => (a.numero_contrato ?? "").localeCompare(b.numero_contrato ?? "")), [q.data]);

  return (
    <PaginaInterna titulo="Itens QQP por contrato" descricao="Linhas do contrato (10, 20, 30…) e dos aditivos (1º: 10.10, 10.20…; 2º: 20.10…), com valor e uso nas medições.">
      <Card className="p-4 grid gap-3 sm:grid-cols-3">
        <div><Label>Contrato</Label><NativeSelect value={contrato} onChange={(e) => setContrato(e.target.value)}>
          <option value="">Todos</option>{contratos.map((c) => <option key={c.id} value={c.id}>{c.numero_contrato} — {c.contratada}</option>)}</NativeSelect></div>
        <div><Label>Versão</Label><NativeSelect value={versao} onChange={(e) => setVersao(e.target.value)}>
          <option value="">Todas</option><option value="original">Contrato original</option><option value="aditivo">Aditivos</option><option value="fora_padrao">Fora do padrão</option></NativeSelect></div>
        <div><Label>Buscar item</Label><Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Código ou descrição" /></div>
      </Card>
      {q.isError ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <Carregando /> : (<>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
          {[["Itens", kpi.total], ["Contrato original", kpi.orig], ["De aditivos", kpi.adit], ["Para revisar", kpi.fora]].map(([t, v]) => (
            <Card key={t} className="p-4"><div className="text-xs text-muted-foreground">{t}</div><div className="text-2xl font-semibold">{v}</div></Card>))}
        </div>
        {excedidos.length > 0 && (
          <Card role="alert" className="border-destructive/40 bg-destructive/5 p-4 text-sm">
            <strong className="text-destructive">{excedidos.length} item(ns) com medição acima do contratado:</strong>{" "}
            {excedidos.map((l) => `${l.contrato?.numero_contrato ?? "—"} item ${l.linha}`).join(" · ")}
          </Card>)}
        {porContrato.length > 0 && (
          <Card className="overflow-x-auto"><Table><TableHeader><TableRow>
            <TableHead>Contrato</TableHead><TableHead className="text-right">Valor contratado (QQP)</TableHead><TableHead className="text-right">Medido</TableHead>
            <TableHead className="text-right">Saldo total do contrato</TableHead><TableHead className="text-right">% disponível</TableHead></TableRow></TableHeader>
            <TableBody>{porContrato.map((c) => { const saldo = c.previsto - c.medido; return (
              <TableRow key={c.numero}>
                <TableCell>{c.numero}{c.semPrevisao ? <span className="ml-2 text-xs text-muted-foreground">({c.semPrevisao} item(ns) sem quantidade contratada)</span> : null}</TableCell>
                <TableCell className="text-right">{c.previsto ? brl(c.previsto) : "—"}</TableCell>
                <TableCell className="text-right">{brl(c.medido)}</TableCell>
                <TableCell className={`text-right font-medium ${saldo < 0 ? "text-destructive" : ""}`}>{c.previsto ? brl(saldo) : "—"}</TableCell>
                <TableCell className="text-right">{c.previsto ? `${((saldo / c.previsto) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—"}</TableCell>
              </TableRow>); })}</TableBody></Table></Card>)}
        {!linhas.length ? <EstadoVazio texto="Nenhum item do QQP" dica="Ajuste os filtros ou cadastre o QQP do contrato." /> : (
          <Card className="overflow-x-auto"><Table><TableHeader><TableRow>
            <TableHead>Contrato</TableHead><TableHead>Item QQP</TableHead><TableHead>Versão</TableHead><TableHead>Descrição</TableHead><TableHead>Und</TableHead>
            <TableHead className="text-right">Unitário</TableHead><TableHead className="text-right">Qtd. contratada</TableHead><TableHead className="text-right">Valor previsto</TableHead>
            <TableHead className="text-right">Medido (qtd.)</TableHead><TableHead className="text-right">Medido (R$)</TableHead><TableHead className="text-right">Saldo (qtd.)</TableHead><TableHead className="text-right">Saldo (R$)</TableHead><TableHead>Cobrança de km</TableHead></TableRow></TableHeader>
            <TableBody>{linhas.map((l) => (
              <TableRow key={l.id} className={(l.saldoValor ?? 0) < 0 || (l.saldoQtd ?? 0) < 0 ? "bg-destructive/5" : ""}>
                <TableCell className="whitespace-nowrap">{l.contrato?.numero_contrato ?? "—"}</TableCell>
                <TableCell className="font-mono">{l.linha}</TableCell>
                <TableCell className={l.versao.tipo === "fora_padrao" || !l.aditivoOk ? "text-destructive" : ""}>{l.rotulo}</TableCell>
                <TableCell>{l.descricao}</TableCell><TableCell>{l.unidade}</TableCell>
                <TableCell className="text-right">{brl(Number(l.preco_unitario))}</TableCell>
                <TableCell className="text-right">{l.quantidade_contratada ?? "—"}</TableCell>
                <TableCell className="text-right">{l.valorPrevisto != null ? brl(l.valorPrevisto) : "—"}</TableCell>
                <TableCell className="text-right">{l.usoN ? l.usoQtd.toLocaleString("pt-BR") : "—"}</TableCell>
                <TableCell className="text-right">{l.usoValor != null ? brl(l.usoValor) : "—"}</TableCell>
                <TableCell className={`text-right ${l.saldoQtd != null && l.saldoQtd < 0 ? "font-semibold text-destructive" : ""}`}>{l.saldoQtd != null ? l.saldoQtd.toLocaleString("pt-BR") : "—"}</TableCell>
                <TableCell className={`text-right ${l.saldoValor != null && l.saldoValor < 0 ? "font-semibold text-destructive" : ""}`}>{l.saldoValor != null ? brl(l.saldoValor) : "—"}{(l.saldoValor ?? 0) < 0 || (l.saldoQtd ?? 0) < 0 ? " · acima do contratado" : ""}</TableCell>
                <TableCell><KmCampo id={l.id} modo={l.km_modo} franquia={l.km_franquia_veiculo} onSalvo={() => q.refetch()} /></TableCell>
              </TableRow>))}</TableBody></Table></Card>)}
      </>)}
    </PaginaInterna>
  );
}

/** Marca a linha como cobrança de km rodado (franquia por veículo/mês; frota somada). A medição automática apura o excedente. */
function KmCampo({ id, modo, franquia, onSalvo }: { id: string; modo: string | null; franquia: number | null; onSalvo: () => void }) {
  const [m, setM] = useState(modo ?? ""); const [f, setF] = useState(franquia != null ? String(franquia) : "");
  const salvar = async (nm: string, nf: string) => {
    const valor = nf.trim() ? Number(nf.replace(",", ".")) : null;
    if (nm && (valor == null || !(valor >= 0))) return toast.error("Informe a franquia em km por veículo/mês.");
    const { error } = await supabase.from("qqp_items").update({ km_modo: nm || null, km_franquia_veiculo: nm ? valor : null }).eq("id", id);
    if (error) return toast.error(`Não foi possível salvar: ${error.message}`);
    toast.success(nm ? "Linha marcada como cobrança de km." : "Cobrança de km removida da linha."); onSalvo();
  };
  return (
    <div className="flex min-w-56 items-center gap-1">
      <NativeSelect aria-label="Tipo de cobrança de km" value={m} onChange={(e) => { setM(e.target.value); if (!e.target.value || f) void salvar(e.target.value, f); }}>
        <option value="">Não é km</option><option value="mensal">Franquia mensal</option><option value="global">Franquia global</option>
      </NativeSelect>
      {m && <Input aria-label="Franquia km por veículo/mês" className="w-24" inputMode="decimal" placeholder="km/veíc." value={f} onChange={(e) => setF(e.target.value)} onBlur={() => f !== (franquia != null ? String(franquia) : "") && void salvar(m, f)} />}
    </div>
  );
}
