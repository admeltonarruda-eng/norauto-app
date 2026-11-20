// Roteiro guiado do mês na Folha por tomador: mostra em que passo a competência está e explica cada aba. Só exibição.
import { Link, useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, ChevronDown, Circle, HelpCircle, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useFolhaMes } from "./shared";
import { fmtMes, useMesFolha } from "./dados";
import { VincularPagamentos } from "./VincularPagamentos";
import { Button } from "@/components/ui/button";

const AJUDA: Record<string, { titulo: string; texto: string }> = {
  "/folha": { titulo: "Painel", texto: "Resumo da competência: etapa do fechamento, custo e headcount por tomador e situação dos comprovantes. Use os botões da etapa para avançar o fechamento." },
  "/folha/importar": { titulo: "Importar", texto: "Um único envio para toda a documentação: arraste juntos os PDFs da folha analítica e dos comprovantes do banco, de qualquer empresa. O sistema reconhece o tipo, a empresa e a competência, mostra tudo para conferir e só grava após “Conferido, salvar”. Se a empresa estiver errada, use “Corrigir empresa” — a correção vale nas próximas importações." },
  "/folha/conferencia": { titulo: "Conferência e pendências", texto: "Lista o que precisa de atenção: comprovantes sem colaborador, valores que não batem e ocorrências da auditoria. Pendências críticas devem ser resolvidas ou justificadas antes de fechar." },
  "/folha/colaboradores": { titulo: "Colaboradores e rateio", texto: "Veja cada colaborador com seu tomador. Quando alguém trabalha para mais de um cliente, divida o custo em percentuais (o total precisa dar 100%)." },
  "/folha/extratos": { titulo: "Extratos por tomador", texto: "Gere o extrato em PDF de cada cliente com colaboradores, valores e comprovantes, pronto para enviar." },
  "/folha/tomadores": { titulo: "Tomadores", texto: "Cadastro dos clientes/lotações da folha: ligue cada lotação ao contrato, CNPJ, centro de custo e responsável." },
  "/folha/rubricas": { titulo: "Rubricas", texto: "Classifique as rubricas (salário, horas extras, benefícios, encargos…) para que os custos sejam agrupados corretamente nos indicadores." },
};

type Passo = { n: number; titulo: string; detalhe: string; to: string; feito: boolean; alerta?: boolean };

export function RoteiroFolha() {
  const f = useFolhaMes();
  const { mes } = useMesFolha();
  const { pathname } = useLocation();
  const [aberto, setAberto] = useState(false);
  const [vincular, setVincular] = useState(false);
  const d = f.dados.data;
  const imps = d?.importacoes ?? [];
  const comps = d?.comprovantes ?? [];
  const funcs = d?.funcionarios ?? [];
  const ocAbertas = (d?.ocorrencias ?? []).filter((o) => o.status === "aberta");
  const criticas = ocAbertas.filter((o) => o.gravidade === "critica").length;
  const semComp = comps.filter((c) => !c.funcionario_id).length;
  const semTomador = funcs.filter((x) => !x.tomador_id).length;
  const encerradas = f.atuais.length > 0 && f.atuais.every((c) => c.etapa === "encerrada" || c.etapa === "distribuicao");

  const passos: Passo[] = [
    { n: 1, titulo: "Enviar documentos da folha", to: "/folha/importar", feito: imps.some((i) => i.tipo === "folha") && imps.some((i) => i.tipo === "comprovantes"),
      detalhe: funcs.length || comps.length ? `${funcs.length} colaboradores · ${comps.length} pagamentos${semComp ? ` · ${semComp} sem vínculo` : ""}` : "Folha e comprovantes juntos", alerta: semComp > 0 },
    { n: 2, titulo: "Resolver pendências", to: "/folha/conferencia", feito: funcs.length > 0 && ocAbertas.length === 0 && semComp === 0, detalhe: ocAbertas.length ? `${ocAbertas.length} abertas${criticas ? ` · ${criticas} críticas` : ""}` : "Nada pendente", alerta: criticas > 0 },
    { n: 3, titulo: "Conferir rateio", to: "/folha/colaboradores", feito: funcs.length > 0 && semTomador === 0, detalhe: semTomador ? `${semTomador} sem tomador` : "Todos com tomador", alerta: semTomador > 0 },
    { n: 4, titulo: "Fechar e enviar extratos", to: "/folha/extratos", feito: encerradas, detalhe: encerradas ? "Competência aprovada" : "Avançar etapa no Painel" },
  ];
  const feitos = passos.filter((p) => p.feito).length;
  const proximo = passos.find((p) => !p.feito);
  const ajuda = AJUDA[pathname.replace(/\/$/, "") || "/folha"];

  return (
    <Card className="space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">Roteiro de {fmtMes(mes)} · {feitos} de {passos.length} passos</p>
        {proximo ? <Link to={proximo.to} className="text-sm font-medium text-primary hover:underline">Próximo passo: {proximo.titulo} →</Link>
          : <span className="text-sm font-medium text-success">Mês concluído</span>}
      </div>
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {passos.map((p) => {
          const atual = p === proximo;
          const Icone = p.alerta ? AlertTriangle : p.feito ? CheckCircle2 : Circle;
          return (
            <li key={p.n}>
              <Link to={p.to} className={cn("flex h-full items-start gap-2 rounded-md border p-2 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                atual && "border-primary bg-primary/5", p.feito && "border-success/40")}>
                <Icone className={cn("mt-0.5 h-4 w-4 shrink-0", p.alerta ? "text-warning" : p.feito ? "text-success" : "text-muted-foreground")} aria-hidden />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{p.n}. {p.titulo}</span>
                  <span className="block text-2xs text-muted-foreground">{f.carregando ? "carregando…" : p.detalhe}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {semComp > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/50 bg-warning/10 p-2 text-sm">
          <span>{semComp} pagamento(s) sem colaborador vinculado.</span>
          <Button size="sm" onClick={() => setVincular(true)}>Identificar e vincular</Button>
        </div>
      )}
      <VincularPagamentos open={vincular} onOpenChange={setVincular} />
      {ajuda && (
        <div>
          <button type="button" aria-expanded={aberto} onClick={() => setAberto((v) => !v)} className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            <HelpCircle className="h-3.5 w-3.5" aria-hidden />Como usar a aba “{ajuda.titulo}”<ChevronDown className={cn("h-3.5 w-3.5 transition-transform", aberto && "rotate-180")} aria-hidden />
          </button>
          {aberto && <p className="mt-1 rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">{ajuda.texto}</p>}
        </div>
      )}
    </Card>
  );
}
