import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DataTable } from "@/components/dados/DataTable";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { brlValor } from "@/lib/format";

const hoje = () => new Date().toISOString().slice(0, 10);
const menos = (d: number) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const br = (d: string) => d.slice(0, 10).split("-").reverse().join("/");

/** Consulta do histórico de preços de um cadastro de posto (cada filial tem o seu). Só leitura. */
export function ConsultaPrecosPosto() {
  const [f, setF] = useState({ filial: "", posto: "", produto: "", de: menos(90), ate: hoje() });
  const filiais = useQuery({ queryKey: ["rp-cons-filiais"], queryFn: async () => (await supabase.from("filiais").select("id,nome").order("nome")).data ?? [] });
  const postos = useQuery({ queryKey: ["rp-cons-postos"], queryFn: async () => (await supabase.from("frota_postos").select("id,nome,filial_id").order("nome")).data ?? [] });
  const nomeFilial = (id: string | null) => (filiais.data ?? []).find((x) => x.id === id)?.nome ?? "sem filial";
  const pFil = (postos.data ?? []).filter((p) => !f.filial || p.filial_id === f.filial);
  const hist = useQuery({ enabled: !!f.posto, queryKey: ["rp-cons-precos", f.posto, f.de, f.ate],
    queryFn: async () => { const r = await supabase.from("frota_abastecimentos").select("id,data,placa,combustivel,litros,valor_total").eq("posto_id", f.posto).gte("data", f.de).lte("data", f.ate).order("data", { ascending: false }).limit(2000); if (r.error) throw r.error; return r.data ?? []; } });
  const produtos = useMemo(() => [...new Set((hist.data ?? []).map((x) => x.combustivel).filter((x): x is string => !!x))].sort(), [hist.data]);
  const linhas = (hist.data ?? []).filter((x) => !f.produto || x.combustivel === f.produto).map((x) => ({ ...x, preco: Number(x.litros) ? Number(x.valor_total) / Number(x.litros) : null }));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value, ...(k === "filial" ? { posto: "", produto: "" } : k === "posto" ? { produto: "" } : {}) }));
  return (
    <section className="space-y-3 rounded-lg border p-3">
      <h2 className="text-base font-semibold">Histórico de preços por posto</h2>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1"><Label htmlFor="c-filial">Filial</Label><NativeSelect id="c-filial" className="w-full" value={f.filial} onChange={set("filial")}><option value="">Todas</option>{(filiais.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="c-posto">Posto</Label><NativeSelect id="c-posto" className="w-full" value={f.posto} onChange={set("posto")}><option value="">Escolha…</option>{pFil.map((x) => <option key={x.id} value={x.id}>{x.nome} — {nomeFilial(x.filial_id)}</option>)}</NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="c-prod">Produto</Label><NativeSelect id="c-prod" className="w-full" value={f.produto} onChange={set("produto")}><option value="">Todos</option>{produtos.map((x) => <option key={x}>{x}</option>)}</NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="c-de">De</Label><Input id="c-de" type="date" value={f.de} onChange={set("de")} /></div>
        <div className="space-y-1"><Label htmlFor="c-ate">Até</Label><Input id="c-ate" type="date" value={f.ate} onChange={set("ate")} /></div>
      </div>
      {!f.posto ? <p className="text-sm text-muted-foreground">Escolha a filial e o posto para ver os preços lançados.</p> : (
        <DataTable linhas={linhas} chave={(x) => x.id} textoVazio={hist.isLoading ? "Carregando…" : "Nenhum lançamento no período"} exportar={{ arquivo: "historico-precos-posto", titulo: "Histórico de preços do posto" }} colunas={[
          { id: "data", titulo: "Data", valor: (x) => x.data, celula: (x) => br(x.data) },
          { id: "prod", titulo: "Produto", valor: (x) => x.combustivel ?? "", celula: (x) => x.combustivel ?? "—" },
          { id: "placa", titulo: "Placa", valor: (x) => x.placa ?? "", celula: (x) => x.placa ?? "—" },
          { id: "litros", titulo: "Litros", valor: (x) => Number(x.litros), celula: (x) => Number(x.litros).toLocaleString("pt-BR") },
          { id: "preco", titulo: "Preço/L", valor: (x) => x.preco, celula: (x) => x.preco != null ? brlValor(x.preco) : "—" },
          { id: "total", titulo: "Total", valor: (x) => Number(x.valor_total), celula: (x) => brlValor(Number(x.valor_total)) },
        ]} />
      )}
    </section>
  );
}
