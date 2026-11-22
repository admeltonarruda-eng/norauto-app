import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Settings2, Scale } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Cadastro, num, txt } from "@/components/revisao-preco/Cadastro";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { salvarLimiteRp, novaVersaoRegraRp, excluirCadastroRp } from "@/lib/revisao-preco/cadastros.functions";
import { PERFIS_APROVADOR } from "@/lib/revisao-preco/cadastros";
import { useFiliais } from "@/hooks/use-filial";
import { brlValor } from "@/lib/format";

type Limite = { id: string; filial_id: string | null; valor_min: number; valor_max: number | null; perfil_aprovador: string };
type Regra = { id: string; filial_id: string | null; chave: string; valor: unknown; vigencia_inicio: string; vigencia_fim: string | null; created_at: string };
const dt = (d: string | null) => (d ? d.split("-").reverse().join("/") : "em aberto");
const hoje = () => new Date().toISOString().slice(0, 10);

export const Route = createFileRoute("/_app/revisao-preco/regras")({
  head: () => ({ meta: [
    { title: "Regras e limites — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Faixas de aprovação por perfil e regras com vigência versionada." },
    { property: "og:title", content: "Regras e limites — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Faixas de aprovação por perfil e regras com vigência versionada." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

function Pagina() {
  const salvarLimite = useServerFn(salvarLimiteRp), novaVersao = useServerFn(novaVersaoRegraRp), excluir = useServerFn(excluirCadastroRp);
  const filiais = useFiliais();
  const opFiliais = [{ valor: "todas", rotulo: "Todas as filiais" }, ...(filiais.data ?? []).filter((f) => f.ativo).map((f) => ({ valor: f.id, rotulo: f.nome }))];
  const nomeFilial = (id: string | null) => (id ? filiais.data?.find((f) => f.id === id)?.nome ?? "—" : "Todas");
  const fil = (v: string | boolean | undefined) => (v === "todas" || !v ? null : String(v));
  return (
    <PaginaInterna titulo="Regras e limites" icone={Settings2} descricao="Somente admin e gerente geral alteram. Toda mudança fica na auditoria com valor anterior e novo.">
      <Tabs defaultValue="limites">
        <TabsList><TabsTrigger value="limites">Limites de aprovação</TabsTrigger><TabsTrigger value="regras">Regras versionadas</TabsTrigger></TabsList>
        <TabsContent value="limites">
          <Cadastro<Limite> embutida titulo="Limites de aprovação" icone={Scale} rotuloNovo="Nova faixa" chave={["rp", "limites"]}
            descricao="Faixas de valor por perfil aprovador; faixas do mesmo perfil e filial não podem se cruzar."
            carregar={async () => { const r = await supabase.from("rp_limites_aprovacao").select("id,filial_id,valor_min,valor_max,perfil_aprovador").order("perfil_aprovador").order("valor_min"); if (r.error) throw r.error; return r.data ?? []; }}
            colunas={[
              { titulo: "Perfil", celula: (l) => <span className="font-medium">{l.perfil_aprovador}</span> },
              { titulo: "Filial", celula: (l) => nomeFilial(l.filial_id) },
              { titulo: "De", className: "text-right", celula: (l) => brlValor(l.valor_min) },
              { titulo: "Até (exclusivo)", className: "text-right", celula: (l) => (l.valor_max == null ? "sem limite" : brlValor(l.valor_max)) },
            ]}
            campos={[
              { nome: "perfil_aprovador", rotulo: "Perfil aprovador", tipo: "select", obrigatorio: true, opcoes: PERFIS_APROVADOR.map((p) => ({ valor: p, rotulo: p })) },
              { nome: "filial_id", rotulo: "Filial", tipo: "select", obrigatorio: true, opcoes: opFiliais },
              { nome: "valor_min", rotulo: "Valor mínimo (R$)", tipo: "numero", obrigatorio: true, passo: "0.01" },
              { nome: "valor_max", rotulo: "Valor máximo (R$)", tipo: "numero", passo: "0.01", ajuda: "Vazio = sem limite" },
            ]}
            inicial={() => ({ filial_id: "todas", valor_min: "0" })}
            paraForm={(l) => ({ perfil_aprovador: l.perfil_aprovador, filial_id: l.filial_id ?? "todas", valor_min: String(l.valor_min), valor_max: l.valor_max == null ? "" : String(l.valor_max) })}
            salvar={(v, l) => salvarLimite({ data: { ...(l ? { id: l.id } : {}), perfil_aprovador: txt(v["perfil_aprovador"]), filial_id: fil(v["filial_id"]), valor_min: num(v["valor_min"]), valor_max: num(v["valor_max"]) } })}
            excluir={(l) => excluir({ data: { tabela: "rp_limites_aprovacao", id: l.id } })}
          />
        </TabsContent>
        <TabsContent value="regras">
          <Cadastro<Regra> embutida titulo="Regras versionadas" icone={Settings2} rotuloNovo="Nova regra" rotuloEditar="Nova versão" chave={["rp", "regras"]}
            descricao="Alterar uma regra cria uma nova versão e encerra a anterior no dia anterior; nenhuma versão é editada ou apagada."
            carregar={async () => { const r = await supabase.from("rp_regras_config").select("id,filial_id,chave,valor,vigencia_inicio,vigencia_fim,created_at").order("chave").order("vigencia_inicio", { ascending: false }); if (r.error) throw r.error; return r.data ?? []; }}
            colunas={[
              { titulo: "Chave", celula: (l) => <span className="font-medium">{l.chave}</span> },
              { titulo: "Valor", celula: (l) => <code className="text-xs">{JSON.stringify(l.valor)}</code> },
              { titulo: "Filial", celula: (l) => nomeFilial(l.filial_id) },
              { titulo: "Vigência", celula: (l) => `${dt(l.vigencia_inicio)} a ${dt(l.vigencia_fim)}` },
              { titulo: "Situação", celula: (l) => (l.vigencia_fim ? "Encerrada" : "Vigente") },
            ]}
            campos={[
              { nome: "chave", rotulo: "Chave", obrigatorio: true, travadoAoEditar: true, ajuda: "Ex.: tolerancia.preco_pct" },
              { nome: "filial_id", rotulo: "Filial", tipo: "select", obrigatorio: true, travadoAoEditar: true, opcoes: opFiliais },
              { nome: "valor", rotulo: "Valor (JSON)", tipo: "area", obrigatorio: true, ajuda: "Ex.: 15, true, \"texto\" ou {\"min\": 1}" },
              { nome: "vigencia_inicio", rotulo: "Início da vigência", tipo: "data", obrigatorio: true },
            ]}
            inicial={() => ({ filial_id: "todas", vigencia_inicio: hoje() })}
            paraForm={(l) => ({ chave: l.chave, filial_id: l.filial_id ?? "todas", valor: JSON.stringify(l.valor), vigencia_inicio: hoje() })}
            salvar={(v) => novaVersao({ data: { chave: txt(v["chave"]), filial_id: fil(v["filial_id"]), valor: txt(v["valor"]), vigencia_inicio: txt(v["vigencia_inicio"]) } })}
          />
        </TabsContent>
      </Tabs>
    </PaginaInterna>
  );
}
