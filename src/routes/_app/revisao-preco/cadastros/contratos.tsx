import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Cadastro, num, txt } from "@/components/revisao-preco/Cadastro";
import { useQuery } from "@tanstack/react-query";
import { Receipt } from "lucide-react";
import { salvarContratoRp, excluirCadastroRp } from "@/lib/revisao-preco/cadastros.functions";
import { brlValor } from "@/lib/format";

type L = { id: string; posto_id: string; produto: string; preco_litro: number; vigencia_inicio: string; vigencia_fim: string | null; forma_pagamento: string | null; ativo: boolean };
const dt = (d: string | null) => (d ? d.split("-").reverse().join("/") : "em aberto");

export const Route = createFileRoute("/_app/revisao-preco/cadastros/contratos")({
  head: () => ({ meta: [
    { title: "Contratos de preço — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Preço por litro contratado por posto e produto, com vigência sem sobreposição." },
    { property: "og:title", content: "Contratos de preço — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Preço por litro contratado por posto e produto, com vigência sem sobreposição." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

function Pagina() {
  const salvar = useServerFn(salvarContratoRp), excluir = useServerFn(excluirCadastroRp);
  const postos = useQuery({ queryKey: ["rp", "postos-lista"], queryFn: async () => { const r = await supabase.from("frota_postos").select("id,nome").order("nome"); if (r.error) throw r.error; return r.data ?? []; } });
  const nome = (id: string) => postos.data?.find((p) => p.id === id)?.nome ?? "—";
  return <Cadastro<L> titulo="Contratos de preço" icone={Receipt} rotuloNovo="Novo contrato" chave={["rp", "contratos"]}
    descricao="Não é permitido haver dois contratos ativos com vigências sobrepostas para o mesmo posto e produto; o servidor e o banco conferem."
    carregar={async () => { const r = await supabase.from("rp_contratos_preco").select("id,posto_id,produto,preco_litro,vigencia_inicio,vigencia_fim,forma_pagamento,ativo").order("vigencia_inicio", { ascending: false }); if (r.error) throw r.error; return r.data ?? []; }}
    colunas={[
      { titulo: "Posto", celula: (l) => <span className="font-medium">{nome(l.posto_id)}</span> },
      { titulo: "Produto", celula: (l) => l.produto },
      { titulo: "R$/L", className: "text-right", celula: (l) => brlValor(l.preco_litro) },
      { titulo: "Vigência", celula: (l) => `${dt(l.vigencia_inicio)} a ${dt(l.vigencia_fim)}` },
      { titulo: "Pagamento", celula: (l) => l.forma_pagamento ?? "—" },
      { titulo: "Situação", celula: (l) => (l.ativo ? "Ativo" : "Inativo") },
    ]}
    campos={[
      { nome: "posto_id", rotulo: "Posto", tipo: "select", obrigatorio: true, opcoes: (postos.data ?? []).map((p) => ({ valor: p.id, rotulo: p.nome })) },
      { nome: "produto", rotulo: "Produto", obrigatorio: true, ajuda: "Ex.: Diesel S10" },
      { nome: "preco_litro", rotulo: "Preço por litro (R$)", tipo: "numero", obrigatorio: true, passo: "0.001" },
      { nome: "forma_pagamento", rotulo: "Forma de pagamento" },
      { nome: "vigencia_inicio", rotulo: "Início da vigência", tipo: "data", obrigatorio: true },
      { nome: "vigencia_fim", rotulo: "Fim da vigência", tipo: "data", ajuda: "Vazio = sem data de término" },
      { nome: "ativo", rotulo: "Ativo", tipo: "bool" },
    ]}
    inicial={() => ({ ativo: true })}
    paraForm={(l) => ({ posto_id: l.posto_id, produto: l.produto, preco_litro: String(l.preco_litro), forma_pagamento: l.forma_pagamento ?? "", vigencia_inicio: l.vigencia_inicio, vigencia_fim: l.vigencia_fim ?? "", ativo: l.ativo })}
    salvar={(v, l) => salvar({ data: { ...(l ? { id: l.id } : {}), posto_id: txt(v["posto_id"]), produto: txt(v["produto"]), preco_litro: num(v["preco_litro"]), forma_pagamento: txt(v["forma_pagamento"]), vigencia_inicio: txt(v["vigencia_inicio"]), vigencia_fim: txt(v["vigencia_fim"]) || null, ativo: v["ativo"] === true } })}
    excluir={(l) => excluir({ data: { tabela: "rp_contratos_preco", id: l.id } })}
  />;
}
