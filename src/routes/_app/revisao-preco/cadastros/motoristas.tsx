import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Cadastro, num, txt } from "@/components/revisao-preco/Cadastro";
import { Users } from "lucide-react";
import { salvarMotoristaRp, excluirCadastroRp } from "@/lib/revisao-preco/cadastros.functions";
import { STATUS_MOTORISTA } from "@/lib/revisao-preco/cadastros";
import { useFilial, useFiliais } from "@/hooks/use-filial";

type L = { id: string; filial_id: string; nome: string; cnh: string; status: string };

export const Route = createFileRoute("/_app/revisao-preco/cadastros/motoristas")({
  head: () => ({ meta: [
    { title: "Cadastro de motoristas — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Nome, CNH e status dos motoristas por filial." },
    { property: "og:title", content: "Cadastro de motoristas — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Nome, CNH e status dos motoristas por filial." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

function Pagina() {
  const salvar = useServerFn(salvarMotoristaRp), excluir = useServerFn(excluirCadastroRp);
  const { ativa } = useFilial(); const filiais = useFiliais();
  const nomeFilial = (id: string) => filiais.data?.find((f) => f.id === id)?.nome ?? "—";
  return <Cadastro<L> titulo="Cadastro de motoristas" icone={Users} rotuloNovo="Novo motorista" chave={["rp", "motoristas"]}
    descricao="CNH única por filial; o motorista fica na filial escolhida."
    carregar={async () => { const r = await supabase.from("rp_motoristas").select("id,filial_id,nome,cnh,status").order("nome"); if (r.error) throw r.error; return r.data ?? []; }}
    colunas={[
      { titulo: "Nome", celula: (l) => <span className="font-medium">{l.nome}</span> },
      { titulo: "CNH", celula: (l) => l.cnh },
      { titulo: "Filial", celula: (l) => nomeFilial(l.filial_id) },
      { titulo: "Status", celula: (l) => l.status },
    ]}
    campos={[
      { nome: "nome", rotulo: "Nome", obrigatorio: true },
      { nome: "cnh", rotulo: "CNH (11 dígitos)", obrigatorio: true },
      { nome: "filial_id", rotulo: "Filial", tipo: "select", obrigatorio: true, opcoes: (filiais.data ?? []).filter((f) => f.ativo).map((f) => ({ valor: f.id, rotulo: f.nome })) },
      { nome: "status", rotulo: "Status", tipo: "select", obrigatorio: true, opcoes: STATUS_MOTORISTA.map((s) => ({ valor: s, rotulo: s })) },
    ]}
    inicial={() => ({ status: "ativo", filial_id: ativa?.id ?? "" })}
    paraForm={(l) => ({ nome: l.nome, cnh: l.cnh, filial_id: l.filial_id, status: l.status })}
    salvar={(v, l) => salvar({ data: { ...(l ? { id: l.id } : {}), nome: txt(v["nome"]), cnh: txt(v["cnh"]), filial_id: txt(v["filial_id"]), status: txt(v["status"]) } })}
    excluir={(l) => excluir({ data: { tabela: "rp_motoristas", id: l.id } })}
  />;
}
