import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Gauge } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { DataTable, KpiCard, type Coluna } from "@/components/dados";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando } from "@/components/EstadosLista";
import { useAuth } from "@/hooks/use-auth";
import { usePermissoes } from "@/hooks/use-permissoes";
import { useEmpresa } from "@/components/financeiro/dados";
import { useFilial } from "@/hooks/use-filial";
import { empresaDoCnpj, noEscopoEmpresa } from "@/lib/empresa-filial";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { apurarOciosidade, simularReceita, type VeiculoOciosidade, type Periodo, type Os, type LinhaOciosidade } from "@/lib/ociosidade-frota";

export const Route = createFileRoute("/_app/operacoes/ociosidade")({ component: OciosidadePage,
  head: () => ({ meta: [{ title: "Ociosidade e potencial de receita · Norauto" }] }),
});
const grupos: Record<LinhaOciosidade["grupo"], string> = {
  com_receita: "Receita registrada", alocado_sem_receita: "Alocado sem receita registrada", manutencao: "Manutenção", venda: "À venda", uso_interno: "Uso interno", disponivel: "Reserva / disponível", desconhecido: "Situação desconhecida",
};
const estados = { positiva: "Receita positiva", zero: "Zero registrado", sem_registro: "Sem registro", invalida: "Validar dados" };
const numero = (v: number | null) => v == null ? "—" : v.toLocaleString("pt-BR", {maximumFractionDigits:2});
const dinheiro = (v: number | null) => v == null ? "—" : v.toLocaleString("pt-BR", {style:"currency", currency:"BRL"});
function campo(s: string) { if (!s.trim()) return null; const n = Number(s.replace(",", ".")); return Number.isFinite(n) ? n : null; }
function mesAtual() { return new Intl.DateTimeFormat("sv-SE", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit"}).format(new Date()); }
function OciosidadePage() {
  const { user, rolesLoading, isAnyRole } = useAuth();
  const { ready, pode } = usePermissoes();
  const autorizado = ready && !rolesLoading && isAnyRole(["admin","gestor","fiscal","analista","gerente_geral"]) && pode("frota","ver") && pode("financeiro","ver");
  const { empresa } = useEmpresa(); const { ativa, carregando: filialLoading } = useFilial();
  const [mes, setMes] = useState(mesAtual);
  const [filial, setFilial] = useState("");
  const [reducao, setReducao] = useState(""); const [diaria, setDiaria] = useState("");
  const [dias, setDias] = useState(""); const [custo, setCusto] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const mesValido = /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) && mes >= "0100-01";
  const q = useQuery({
    queryKey: ["operacoes-ociosidade",user?.id,ativa?.id ?? "todas",mes],
    enabled: !!user && autorizado && !filialLoading && mesValido,
    queryFn: async () => {
      // Todas as fontes autorizadas, sem recortar veículos pela existência de receita.
      const [veiculos, periodos, ordens, filiais] = await Promise.all([
        buscarTodas((a,b) => supabase.from("manut_veiculos").select("id,placa,modelo,tipo,ativo,contract_id,filial_id,km_atual,observacoes,disponivel_venda,data_entrada").eq("ativo",true).order("id").range(a,b)),
        buscarTodas((a,b) => supabase.from("frota_locacao_periodos").select("id,veiculo_id,placa,periodo_inicio,periodo_fim,valor,tipo,estornado_em").is("estornado_em",null).order("id").range(a,b)),
        buscarTodas((a,b) => supabase.from("manut_os").select("id,veiculo_id,status").order("id").range(a,b)),
        buscarTodas((a,b) => supabase.from("filiais").select("id,nome,cnpj").order("id").range(a,b)),
      ]);
      return {veiculos: veiculos as VeiculoOciosidade[], periodos: periodos as Periodo[], ordens: ordens.filter(o=>!!o.veiculo_id) as Os[], filiais};
    },
  });
  const apuracao = useMemo(() => {
    if (!q.data || q.isError || !autorizado || !mesValido) return null;
    const fs = new Map(q.data.filiais.map(f=>[f.id,f]));
    const vs = q.data.veiculos.filter(v => (!filial || v.filial_id===filial) && noEscopoEmpresa(empresa,v.filial_id ? empresaDoCnpj(fs.get(v.filial_id)?.cnpj) : null));
    // Resolver receita no universo autorizado antes do filtro evita criar órfãos artificiais.
    const completa = apurarOciosidade(q.data.veiculos,q.data.periodos,q.data.ordens,mes);
    const ids = new Set(vs.map(v=>v.id)); const linhas = completa.linhas.filter(v=>ids.has(v.id));
    const semRegistro=linhas.filter(v=>v.estadoReceita==="sem_registro").length;
    return {...completa,pendencias: (filial || empresa !== "TODAS") ? ["Há validações do universo autorizado que podem pertencer a outros recortes. Os dados inválidos deste recorte estão identificados na tabela; confira a visão consolidada para o diagnóstico completo."] : completa.pendencias,linhas,total:linhas.length,semRegistro,zero:linhas.filter(v=>v.estadoReceita==="zero").length,comReceita:linhas.filter(v=>v.estadoReceita==="positiva").length,
      invalidos:linhas.filter(v=>v.estadoReceita==="invalida").length,indiceSemRegistro:linhas.length ? semRegistro/linhas.length*100:null,aptosCenario:linhas.filter(v=>v.elegivel).length};
  },[q.data,q.isError,autorizado,mesValido,mes,filial,empresa]);
  const simulacao = useMemo(() => {
    if(!apuracao) return {valor:null,erro:null};
    const r=campo(reducao),d=campo(diaria),ds=campo(dias),c=campo(custo);
    if([r,d,ds,c].some(x=>x==null)||!justificativa.trim()) return {valor:null,erro:"Preencha todas as premissas e sua origem. Não há tarifa nem custo padrão presumido."};
    try {return {valor:simularReceita({elegiveis:apuracao.aptosCenario,reducaoPercentual:r!,diaria:d!,diasFaturaveis:ds!,horizonteDias:apuracao.diasMes,custoDiario:c!}),erro:null};}
    catch(e){return {valor:null,erro:e instanceof Error?e.message:"Premissas inválidas"};}
  },[apuracao,reducao,diaria,dias,custo,justificativa]);
  const colunas: Coluna<LinhaOciosidade>[] = [
    {id:"placa",titulo:"Placa",celula:v=>v.placa,valor:v=>v.placa},
    {id:"modelo",titulo:"Modelo",celula:v=>v.modelo??"—",valor:v=>v.modelo},
    {id:"grupo",titulo:"Situação atual",celula:v=>grupos[v.grupo],valor:v=>grupos[v.grupo]},
    {id:"estado",titulo:"Evidência de receita",celula:v=>estados[v.estadoReceita],valor:v=>estados[v.estadoReceita]},
    {id:"receita",titulo:"Locação + adicional",numero:true,celula:v=>dinheiro(v.receita),valor:v=>v.receita},
    {id:"reembolso",titulo:"Reembolso separado",numero:true,celula:v=>dinheiro(v.reembolso),valor:v=>v.reembolso},
    {id:"cenario",titulo:"Candidato ao cenário",celula:v=>v.elegivel?"Sim, sujeito a validação":"Não",valor:v=>v.elegivel?"Sim":"Não"},
    {id:"motivo",titulo:"Memória por veículo",celula:v=>v.motivo,valor:v=>v.motivo,detalhe:true},
  ];
  return <PaginaInterna titulo="Ociosidade e potencial de receita" icone={Gauge} descricao="Todos os veículos ativos do escopo atual, incluindo manutenção. Receita registrada por competência e simulação comercial são apresentadas separadamente.">
    <Card className="space-y-3 p-4"><div className="flex flex-wrap items-end gap-3">
      <label className="space-y-1 text-sm">Competência da receita<Input type="month" value={mes} onChange={e=>setMes(e.target.value)} /></label>
      <label className="space-y-1 text-sm">Filial<NativeSelect value={filial} onChange={e=>setFilial(e.target.value)}><option value="">Todas no escopo</option>{q.data?.filiais.map(f=><option key={f.id} value={f.id}>{f.nome}</option>)}</NativeSelect></label>
      <Button variant="outline" disabled={!autorizado || q.isFetching} onClick={()=>void q.refetch()}>Atualizar fontes</Button>
    </div><p className="text-xs text-muted-foreground">Empresa: {empresa}. Cadastro e O.S. são atuais, não reconstituição histórica. Fontes atualizadas nesta tela: {q.dataUpdatedAt ? new Date(q.dataUpdatedAt).toLocaleString("pt-BR"):"não carregadas"}.</p></Card>
    {!ready || rolesLoading || filialLoading ? <Carregando /> : !autorizado ? <p role="alert">É necessário acesso de leitura à frota e ao financeiro para consultar este indicador.</p> : !mesValido ? <p role="alert">Selecione uma competência válida.</p> : q.isError ? <QueryErrorCard error={q.error} onRetry={()=>void q.refetch()} /> : !apuracao ? <Carregando /> : <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard titulo="Frota ativa no escopo" valor={numero(apuracao.total)} fonte="Cadastro atual" />
        <KpiCard titulo="Sem registro de receita" valor={numero(apuracao.indiceSemRegistro)} unidade="%" fonte={`${apuracao.semRegistro} ÷ ${apuracao.total} × 100`} tom="atencao" />
        <KpiCard titulo="Zero de locação registrado" valor={numero(apuracao.zero)} fonte="Não inclui ausência de fatura" />
        <KpiCard titulo="Disponíveis para cenário" valor={numero(apuracao.aptosCenario)} fonte="Reserva/disponível sem impedimento conhecido" />
      </div>
      <Card className="space-y-3 border-l-4 border-l-attention p-4"><h2 className="text-lg font-semibold">Índice de ociosidade econômica: depende de validação</h2>
        <p className="max-w-3xl text-sm">Ausência de fatura não comprova receita zero. O indicador apurado é “veículos sem registro de receita de locação ÷ frota ativa atual × 100”. Inclui manutenção, venda, uso interno e alocados sem faturamento, separados na tabela. Não é índice de dias ociosos.</p>
        <p className="text-sm">Receita positiva: {apuracao.comReceita}; sem registro: {apuracao.semRegistro}; zero registrado: {apuracao.zero}; dados inválidos: {apuracao.invalidos}. Essas categorias fecham o denominador de {apuracao.total} veículos.</p>
      </Card>
      <Card className="space-y-4 p-4 sm:p-6"><h2 className="text-lg font-semibold">Cenário de redução da ociosidade</h2>
        <p className="max-w-3xl text-sm">Base conservadora: apenas reserva/disponível, sem receita positiva nem O.S. impeditiva conhecida. Manutenção, alocados, uso interno, venda e desconhecidos não geram oportunidade automática. A ausência de O.S. não certifica aptidão mecânica ou comercial.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">Redução relativa da base (%)<Input inputMode="decimal" value={reducao} onChange={e=>setReducao(e.target.value)} /></label>
          <label className="text-sm">Diária bruta por veículo (R$)<Input inputMode="decimal" value={diaria} onChange={e=>setDiaria(e.target.value)} /></label>
          <label className="text-sm">Dias faturáveis por equivalente<Input inputMode="numeric" value={dias} onChange={e=>setDias(e.target.value)} /></label>
          <label className="text-sm">Custo incremental diário (R$)<Input inputMode="decimal" value={custo} onChange={e=>setCusto(e.target.value)} /></label>
        </div><label className="block space-y-1 text-sm">Origem e justificativa das premissas<Input value={justificativa} onChange={e=>setJustificativa(e.target.value)} placeholder="Informe referência de tarifa, demanda e custos; sem dados pessoais" /></label>
        {simulacao.erro && <p role="status" className="text-sm text-muted-foreground">{simulacao.erro}</p>}
        <div className="grid gap-3 sm:grid-cols-3"><KpiCard titulo="Receita adicional bruta simulada" valor={dinheiro(simulacao.valor?.receitaBruta??null)} fonte="Cenário, não faturamento" /><KpiCard titulo="Custo incremental simulado" valor={dinheiro(simulacao.valor?.custoIncremental??null)} fonte="Premissa informada" /><KpiCard titulo="Contribuição incremental" valor={dinheiro(simulacao.valor?.contribuicao??null)} fonte="Não representa lucro líquido" /></div>
        <details open className="rounded border p-3 text-sm"><summary className="cursor-pointer font-semibold">Memória de cálculo do cenário</summary><div className="mt-3 space-y-2">
          <p>Veículos equivalentes = {apuracao.aptosCenario} candidatos × ({reducao||"—"}% ÷ 100) = {numero(simulacao.valor?.veiculosEquivalentes??null)}. Equivalentes fracionários são unidade de simulação, não quantidade física de veículos.</p>
          <p>Dias-veículo = equivalentes × {dias||"—"} dias = {numero(simulacao.valor?.diasVeiculo??null)}. Limite de dias: {apuracao.diasMes} no mês de referência.</p>
          <p>Receita bruta = dias-veículo × diária. Custo incremental = dias-veículo × custo diário. Contribuição = receita bruta − custo incremental.</p>
          <p>Simulação não anualizada e não persistida. Não inclui automaticamente impostos, comissões, inadimplência, custos fixos ou depreciação. Não altera metas nem contratos.</p>
        </div></details>
      </Card>
      <Card className="space-y-3 p-4"><h2 className="text-lg font-semibold">Memória por veículo</h2><DataTable linhas={apuracao.linhas} colunas={colunas} chave={v=>v.id} textoVazio="Nenhum veículo ativo no escopo" tituloDetalhe={v=>v.placa} /></Card>
      <Card className="space-y-3 p-4"><h2 className="text-lg font-semibold">Premissas e validações pendentes</h2>
        <p className="max-w-3xl text-sm">Validar completude das faturas e vínculos por placa/ID; confirmar disponibilidade real, demanda, tarifa por categoria, custos e restrições contratuais. Receita é por competência, não recebimento de caixa. Locação é rateada pelos dias inclusivos; adicional pertence à competência inicial e reembolso fica separado, conforme regra compartilhada.</p>
        <p className="text-sm">O cenário usa a situação atual para um horizonte do tamanho do mês selecionado, sem afirmar que o veículo esteve livre no passado. A frota baixada não entra. Sem histórico completo de disponibilidade não se calcula taxa temporal de utilização.</p>
        {apuracao.pendencias.map((p,i)=><p key={i} className="text-sm text-attention">{p}</p>)}
      </Card>
    </>}
  </PaginaInterna>;
}
