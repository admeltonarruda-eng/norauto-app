import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Cadastro, num, txt } from "@/components/revisao-preco/Cadastro";
import { Truck } from "lucide-react";
import { salvarVeiculoRp } from "@/lib/revisao-preco/cadastros.functions";
import { STATUS_VEICULO } from "@/lib/revisao-preco/cadastros";
import { formatNumber } from "@/lib/format";
import { modeloChave, parametrosEfetivos, type FichaModelo } from "@/lib/frota-ficha-tecnica";

type L = { id: string; placa: string; modelo: string | null; ef: ReturnType<typeof parametrosEfetivos>; p: { capacidade_tanque_l: number; consumo_homologado_km_l: number; combustivel_padrao: string | null; categoria: string | null; status: string } | null };

export const Route = createFileRoute("/_app/revisao-preco/cadastros/veiculos")({
  head: () => ({ meta: [
    { title: "Cadastro de veículos — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Capacidade do tanque, consumo homologado e status dos veículos da frota." },
    { property: "og:title", content: "Cadastro de veículos — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Capacidade do tanque, consumo homologado e status dos veículos da frota." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

function Pagina() {
  const salvar = useServerFn(salvarVeiculoRp);
  return <Cadastro<L> titulo="Cadastro de veículos" icone={Truck} podeNovo={false} chave={["rp", "veiculos"]}
    descricao="Sem valor próprio, a placa usa o tanque e o consumo da ficha técnica aprovada do modelo (marcado como “modelo”). Preencher aqui vale só para esta placa."
    carregar={async () => {
      const [v, p, f] = await Promise.all([
        supabase.from("manut_veiculos").select("id,placa,modelo").eq("ativo", true).order("placa"),
        supabase.from("rp_veiculo_parametros").select("veiculo_id,capacidade_tanque_l,consumo_homologado_km_l,combustivel_padrao,categoria,status"),
        supabase.from("frota_ficha_tecnica").select("modelo_chave,tanque_l,consumo_cidade_km_l,consumo_estrada_km_l,combustivel,situacao").eq("situacao", "aprovado"),
      ]);
      if (v.error) throw v.error; if (p.error) throw p.error; if (f.error) throw f.error;
      const m = new Map((p.data ?? []).map((x) => [x.veiculo_id, x]));
      const fm = new Map((f.data ?? []).map((x) => [x.modelo_chave, x as FichaModelo]));
      return (v.data ?? []).map((x) => { const pp = m.get(x.id) ?? null; return { ...x, p: pp, ef: parametrosEfetivos(pp, fm.get(modeloChave(x.modelo)) ?? null) }; });
    }}
    colunas={[
      { titulo: "Placa", celula: (l) => <span className="font-medium">{l.placa}</span> },
      { titulo: "Modelo", celula: (l) => l.modelo ?? "—" },
      { titulo: "Tanque (L)", className: "text-right", celula: (l) => l.ef.capacidade_tanque_l != null ? <span>{formatNumber(l.ef.capacidade_tanque_l, 0)}{l.ef.origem_tanque === "modelo" && <span className="ml-1 text-xs text-muted-foreground">(modelo)</span>}</span> : <span className="text-attention">Pendente</span> },
      { titulo: "Consumo (km/l)", className: "text-right", celula: (l) => l.ef.consumo_homologado_km_l != null ? <span>{formatNumber(l.ef.consumo_homologado_km_l, 2)}{l.ef.origem_consumo === "modelo" && <span className="ml-1 text-xs text-muted-foreground">(modelo)</span>}</span> : <span className="text-attention">Pendente</span> },
      { titulo: "Combustível", celula: (l) => l.p?.combustivel_padrao ?? "—" },
      { titulo: "Status", celula: (l) => l.p?.status ?? "—" },
    ]}
    campos={[
      { nome: "capacidade_tanque_l", rotulo: "Capacidade do tanque (L)", tipo: "numero", obrigatorio: true, passo: "0.1" },
      { nome: "consumo_homologado_km_l", rotulo: "Consumo homologado (km/l)", tipo: "numero", obrigatorio: true, passo: "0.01" },
      { nome: "combustivel_padrao", rotulo: "Combustível padrão" },
      { nome: "categoria", rotulo: "Categoria" },
      { nome: "status", rotulo: "Status", tipo: "select", obrigatorio: true, opcoes: STATUS_VEICULO.map((s) => ({ valor: s, rotulo: s })) },
    ]}
    inicial={() => ({})}
    paraForm={(l) => ({ capacidade_tanque_l: String(l.p?.capacidade_tanque_l ?? ""), consumo_homologado_km_l: String(l.p?.consumo_homologado_km_l ?? ""), combustivel_padrao: l.p?.combustivel_padrao ?? "", categoria: l.p?.categoria ?? "", status: l.p?.status ?? "ativo" })}
    salvar={(v, l) => salvar({ data: { veiculo_id: l!.id, capacidade_tanque_l: num(v["capacidade_tanque_l"]), consumo_homologado_km_l: num(v["consumo_homologado_km_l"]), combustivel_padrao: txt(v["combustivel_padrao"]), categoria: txt(v["categoria"]), status: txt(v["status"]) } })}
  />;
}
