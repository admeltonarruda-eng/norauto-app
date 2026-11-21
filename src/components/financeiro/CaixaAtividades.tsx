import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { KpiCard, DataTable } from "@/components/dados";
import { ATIVIDADES, resumirAtividades } from "@/lib/fluxo-caixa-atividades";
import { FONTE_LABEL } from "@/lib/fluxo-caixa";
import { brl, dataBr, EMPRESA_LABEL, type useFinanceiro } from "./dados";

export function CaixaAtividades({ financeiro: f }: { financeiro: ReturnType<typeof useFinanceiro> }) {
  const [inicio, setInicio] = useState(""), [fim, setFim] = useState("");
  const [visao, setVisao] = useState<"realizado" | "previsto" | "tudo">("realizado");
  const [atividade, setAtividade] = useState("");
  const invalido = !!inicio && !!fim && inicio > fim;
  const r = useMemo(() => resumirAtividades(invalido ? [] : f.lancs, f.classificar, { empresa: f.empresa, inicio, fim, visao, hoje: f.hoje }), [f.lancs, f.classificar, f.empresa, inicio, fim, visao, f.hoje, invalido]);
  const periodo = `${inicio ? dataBr(inicio) : "Início disponível"} a ${fim ? dataBr(fim) : "fim disponível"}`;
  const fonte = `SharePoint · FC DIÁRIO - FINANCEIRO · ${EMPRESA_LABEL[f.empresa]}`;
  return <section aria-label="Caixa por atividade" className="min-w-0 space-y-4 border-y py-4">
    <h2 className="text-base font-semibold">Caixa por atividade</h2>
    <div className="flex min-w-0 flex-wrap items-end gap-3">
      <label className="space-y-1 text-sm">De<Input type="date" aria-label="Início do caixa por atividade" className="block" value={inicio} onChange={e=>setInicio(e.target.value)} /></label>
      <label className="space-y-1 text-sm">Até<Input type="date" aria-label="Fim do caixa por atividade" className="block" value={fim} onChange={e=>setFim(e.target.value)} /></label>
      <label className="space-y-1 text-sm">Situação<NativeSelect aria-label="Situação do caixa por atividade" className="block" value={visao} onChange={e=>{const v=e.target.value;if(v==="realizado"||v==="previsto"||v==="tudo")setVisao(v);}}><option value="realizado">Realizado</option><option value="previsto">Previsto</option><option value="tudo">Realizado + previsto</option></NativeSelect></label>
    </div>
    {invalido && <p role="alert" className="text-sm text-destructive">A data inicial deve ser anterior ou igual à final.</p>}
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {r.grupos.slice(0,4).map(g=><KpiCard key={g.atividade} titulo={g.titulo} valor={g.valor===null?"Sem base":brl(g.valor)} periodo={periodo} fonte={fonte} className="min-w-0 [&_.font-mono]:text-lg [&_.font-mono]:break-words" />)}
    </div>
    <p className="text-sm text-muted-foreground">Resultado das movimentações: {brl(r.total)} · {r.linhas.length} lançamentos. Realizado segue a data do lançamento até {dataBr(f.hoje)}; não comprova liquidação bancária. Previsões não são lucro nem EBIT.</p>
    <DataTable linhas={r.grupos} chave={g=>g.atividade} colunas={[
      {id:"grupo",titulo:"Atividade",celula:g=>g.titulo,valor:g=>g.titulo},
      {id:"quantidade",titulo:"Lançamentos",numero:true,celula:g=>g.quantidade,valor:g=>g.quantidade},
      {id:"valor",titulo:"Movimentação líquida",numero:true,celula:g=>brl(g.valor),valor:g=>g.valor},
    ]} />
    <details className="min-w-0 space-y-3"><summary className="cursor-pointer text-sm font-medium">Fonte e memória de cálculo</summary>
      <p className="mt-3 text-sm text-muted-foreground">{fonte} · {periodo} · {visao}. Soma algébrica: entradas positivas − saídas. Cada lançamento integra uma única atividade; parcelas sem principal separado permanecem em “Dívida sem composição”. Captações incluem aportes, identificados na origem. Sugestões de conta permanecem sugestões. No consolidado, movimentos identificados entre NRT e LOG são excluídos: {brl(r.excluido)}.</p>
      <p className="text-sm">{r.porEmpresa.map(e=>`${e.empresa}: ${brl(e.valor)}`).join(" · ") || "Sem base por empresa neste período."}</p>
      <label className="block text-sm">Atividade<NativeSelect aria-label="Atividade na memória de cálculo" value={atividade} onChange={e=>setAtividade(e.target.value)}><option value="">Todas</option>{Object.entries(ATIVIDADES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</NativeSelect></label>
      <DataTable linhas={r.linhas.filter(l=>!atividade||l.atividade===atividade)} chave={l=>l.id} tituloDetalhe={l=>`${l.empresa} · ${l.origem_id}`} colunas={[
        {id:"empresa",titulo:"Empresa",celula:l=>l.empresa,valor:l=>l.empresa},
        {id:"data",titulo:"Data",celula:l=>dataBr(l.data),valor:l=>l.data},
        {id:"atividade",titulo:"Atividade",celula:l=>ATIVIDADES[l.atividade],valor:l=>ATIVIDADES[l.atividade]},
        {id:"valor",titulo:"Valor com sinal",numero:true,celula:l=>brl(l.valorAssinado),valor:l=>l.valorAssinado},
        {id:"incluida",titulo:"Cálculo",celula:l=>l.excluida?"Excluído: intercompanhia":"Incluído",valor:l=>l.excluida?"Excluído":"Incluído"},
        {id:"conta",titulo:"Conta",detalhe:true,celula:l=>l.conta??"—"},
        {id:"fonte",titulo:"Fonte da conta",detalhe:true,celula:l=>FONTE_LABEL[l.fonte]},
        {id:"origem",titulo:"Origem da planilha",detalhe:true,celula:l=>`${l.origem_id} · competência ${l.competencia}`},
        {id:"descricao",titulo:"Descrição",detalhe:true,celula:l=>l.descricao??"—"},
        {id:"criterio",titulo:"Critério",detalhe:true,celula:l=>`${l.criterio} ${l.motivo}`},
      ]} />
    </details>
  </section>;
}