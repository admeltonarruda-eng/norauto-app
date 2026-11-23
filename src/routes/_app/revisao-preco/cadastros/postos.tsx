import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Cadastro, num, txt } from "@/components/revisao-preco/Cadastro";
import { Building2 } from "lucide-react";
import { ConsultaPrecosPosto } from "@/components/revisao-preco/ConsultaPrecosPosto";
import { salvarPostoRp } from "@/lib/revisao-preco/cadastros.functions";
import { STATUS_POSTO, UFS, cnpjValido } from "@/lib/revisao-preco/cadastros";

type D = { razao_social: string | null; nome_fantasia: string | null; bandeira: string | null; cidade: string | null; uf: string | null; lat: number | null; lng: number | null; status: string };
type L = { id: string; nome: string; cnpj: string | null; tipo: string | null; d: D | null };

export const Route = createFileRoute("/_app/revisao-preco/cadastros/postos")({
  head: () => ({ meta: [
    { title: "Cadastro de postos — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "CNPJ validado, bandeira, UF e geolocalização dos postos." },
    { property: "og:title", content: "Cadastro de postos — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "CNPJ validado, bandeira, UF e geolocalização dos postos." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

function Pagina() {
  const salvar = useServerFn(salvarPostoRp);
  return <Cadastro<L> aviso={<ConsultaPrecosPosto />} titulo="Cadastro de postos" icone={Building2} podeNovo={false} chave={["rp", "postos"]}
    descricao="Postos já cadastrados no Abastecimento. Complete CNPJ (com dígitos conferidos), bandeira, UF e localização."
    carregar={async () => {
      const [p, d] = await Promise.all([
        supabase.from("frota_postos").select("id,nome,cnpj,tipo").order("nome"),
        supabase.from("rp_posto_dados").select("posto_id,razao_social,nome_fantasia,bandeira,cidade,uf,lat,lng,status"),
      ]);
      if (p.error) throw p.error; if (d.error) throw d.error;
      const m = new Map((d.data ?? []).map((x) => [x.posto_id, x]));
      return (p.data ?? []).map((x) => ({ ...x, d: m.get(x.id) ?? null }));
    }}
    colunas={[
      { titulo: "Posto", celula: (l) => <span className="font-medium">{l.d?.nome_fantasia || l.nome}</span> },
      { titulo: "CNPJ", celula: (l) => !l.cnpj ? <span className="text-attention">Pendente</span> : cnpjValido(l.cnpj) ? l.cnpj : <span className="text-destructive">{l.cnpj} · inválido</span> },
      { titulo: "Bandeira", celula: (l) => l.d?.bandeira ?? "—" },
      { titulo: "Cidade/UF", celula: (l) => l.d?.uf ? `${l.d.cidade ?? "—"}/${l.d.uf}` : "—" },
      { titulo: "Localização", celula: (l) => l.d?.lat != null && l.d.lng != null ? `${l.d.lat}, ${l.d.lng}` : "—" },
      { titulo: "Status", celula: (l) => l.d?.status ?? "—" },
    ]}
    campos={[
      { nome: "cnpj", rotulo: "CNPJ", obrigatorio: true },
      { nome: "razao_social", rotulo: "Razão social" },
      { nome: "nome_fantasia", rotulo: "Nome fantasia" },
      { nome: "bandeira", rotulo: "Bandeira" },
      { nome: "cidade", rotulo: "Cidade" },
      { nome: "uf", rotulo: "UF", tipo: "select", obrigatorio: true, opcoes: UFS.map((u) => ({ valor: u, rotulo: u })) },
      { nome: "lat", rotulo: "Latitude", tipo: "numero", passo: "0.000001", ajuda: "Ex.: -23.550520" },
      { nome: "lng", rotulo: "Longitude", tipo: "numero", passo: "0.000001", ajuda: "Ex.: -46.633308" },
      { nome: "status", rotulo: "Status", tipo: "select", obrigatorio: true, opcoes: STATUS_POSTO.map((s) => ({ valor: s, rotulo: s })) },
    ]}
    inicial={() => ({})}
    paraForm={(l) => ({ cnpj: l.cnpj ?? "", razao_social: l.d?.razao_social ?? "", nome_fantasia: l.d?.nome_fantasia ?? "", bandeira: l.d?.bandeira ?? "", cidade: l.d?.cidade ?? "", uf: l.d?.uf ?? "", lat: l.d?.lat != null ? String(l.d.lat) : "", lng: l.d?.lng != null ? String(l.d.lng) : "", status: l.d?.status ?? "ativo" })}
    salvar={(v, l) => salvar({ data: { posto_id: l!.id, cnpj: txt(v["cnpj"]), razao_social: txt(v["razao_social"]), nome_fantasia: txt(v["nome_fantasia"]), bandeira: txt(v["bandeira"]), cidade: txt(v["cidade"]), uf: txt(v["uf"]), lat: num(v["lat"]), lng: num(v["lng"]), status: txt(v["status"]) } })}
  />;
}
