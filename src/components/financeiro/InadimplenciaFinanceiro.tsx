import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { empresaDoContrato, notasCitadas } from "@/lib/fluxo-caixa";
import { agingFinanceiro, criarTitulosDemo, type NotaAging } from "@/lib/financeiro-demo";
import { AVISO_FICTICIO, diasFuracao } from "@/lib/financeiro-furacao";
import { DataTable, FilterBar, KpiCard, LoadingState, ErrorState } from "@/components/dados";
import { brl, dataBr, useFinanceiro } from "./dados";
import { useFonteFuracao } from "./FuracaoContexto";
import { Input } from "@/components/ui/input";

export function InadimplenciaFinanceiro() {
  const { fonte } = useFonteFuracao();
  return fonte === "demo" ? <InadimplenciaDemo /> : <InadimplenciaReal />;
}
function InadimplenciaDemo() {
  const notas = useMemo(
    () =>
      criarTitulosDemo()
        .filter((t) => t.tipo === "entrada")
        .map((t) => ({
          id: t.id,
          cliente: t.cliente,
          documento: t.documento,
          vencimento: t.vencimento,
          valor: t.valor,
          pago: !!t.liquidacao,
        })),
    [],
  );
  return (
    <>
      <TabelaAging notas={notas} referencia="2024-09-30" fonte="Títulos fictícios" />
      <footer className="border-t py-3 text-xs text-muted-foreground">{AVISO_FICTICIO}</footer>
    </>
  );
}
function InadimplenciaReal() {
  const f = useFinanceiro();
  const nfs = useQuery({
    queryKey: ["fin-furacao-aging-nfs"],
    queryFn: () =>
      buscarTodas((de, ate) =>
        supabase
          .from("billing_cycles")
          .select(
            "id,documento_numero,nf_emitida_em,vencimento,valor_faturado,pago_em,contracts(numero_contrato,contratada,empresa_norauto)",
          )
          .not("nf_emitida_em", "is", null)
          .order("id")
          .range(de, ate),
      ),
  });
  const notas = useMemo<NotaAging[]>(() => {
    const recebidas = new Set<string>();
    for (const l of f.todos)
      if (l.tipo === "entrada" && l.data <= f.hoje)
        for (const n of notasCitadas(l.descricao)) recebidas.add(`${l.empresa}|${n}`);
    return (nfs.data ?? []).flatMap((c) => {
      const ct = c.contracts as {
        numero_contrato: string;
        contratada: string;
        empresa_norauto: string | null;
      } | null;
      const emp = empresaDoContrato(ct?.empresa_norauto ?? null);
      if (f.empresa !== "TODAS" && emp && emp !== f.empresa) return [];
      const num = c.documento_numero
        ? String(Number(String(c.documento_numero).replace(/\D/g, "")) || c.documento_numero)
        : null;
      const pago =
        !!c.pago_em ||
        !!(
          num &&
          (emp
            ? recebidas.has(`${emp}|${num}`)
            : recebidas.has(`NRT|${num}`) || recebidas.has(`LOG|${num}`))
        );
      return [
        {
          id: c.id,
          cliente: ct?.contratada ?? "Não informado",
          documento: c.documento_numero ?? "—",
          vencimento: c.vencimento,
          valor: c.valor_faturado === null ? null : Number(c.valor_faturado),
          pago,
        },
      ];
    });
  }, [nfs.data, f.todos, f.empresa, f.hoje]);
  if (f.carregando || nfs.isLoading) return <LoadingState />;
  if (f.erro || nfs.error)
    return (
      <ErrorState
        error={f.erro ?? nfs.error}
        onRetry={() => {
          f.refetch();
          void nfs.refetch();
        }}
      />
    );
  return (
    <TabelaAging
      notas={notas}
      referencia={f.hoje}
      fonte={`Faturamento × fluxo autorizado · ${f.empresa}`}
    />
  );
}
function TabelaAging({
  notas,
  referencia,
  fonte,
}: {
  notas: NotaAging[];
  referencia: string;
  fonte: string;
}) {
  const [busca, setBusca] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const filtradas = notas.filter(
    (n) =>
      (!busca ||
        `${n.cliente} ${n.documento}`
          .toLocaleLowerCase("pt-BR")
          .includes(busca.toLocaleLowerCase("pt-BR"))) &&
      (!de || (!!n.vencimento && n.vencimento >= de)) &&
      (!ate || (!!n.vencimento && n.vencimento <= ate)),
  );
  const r = agingFinanceiro(filtradas, referencia);
  return (
    <section className="min-w-0 space-y-5">
      <h2>Inadimplência · aging de recebíveis</h2>
      <p className="text-xs text-muted-foreground">
        Referência {dataBr(referencia)}. Mesma identificação de recebimento de Contas a receber:
        pagamento registrado ou entrada na planilha citando o número da nota.
      </p>
      <FilterBar
        busca={{ value: busca, onChange: setBusca, placeholder: "Cliente ou documento" }}
        extras={
          <>
            <label className="text-xs text-muted-foreground">
              Vencimento inicial
              <Input type="date" value={de} onChange={(e) => setDe(e.target.value)} />
            </label>
            <label className="text-xs text-muted-foreground">
              Vencimento final
              <Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
            </label>
          </>
        }
        ativos={[busca, de, ate].filter(Boolean).length}
        onLimpar={() => {
          setBusca("");
          setDe("");
          setAte("");
        }}
      />
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 [&_.text-2xl]:text-lg [&_.font-mono]:break-all">
        <KpiCard
          titulo="Valor vencido conhecido · recorte"
          valor={brl(r.total)}
          fonte={fonte}
          periodo={dataBr(referencia)}
          dica={`${r.vencidas.length} nota(s) vencida(s) sem recebimento encontrado`}
        />
        <KpiCard
          titulo="Notas sem valor / vencimento"
          valor={`${r.semValor} / ${r.semVencimento}`}
          fonte={fonte}
          dica="O total em reais pode estar subavaliado; ausência não comprova valor zero."
        />
      </div>
      {(r.semValor > 0 || r.semVencimento > 0) && (
        <p role="alert" className="border-l-2 border-warning bg-warning-subtle p-3 text-sm">
          Há notas sem valor ou vencimento. O total informado inclui apenas valores conhecidos e não
          é uma posição financeira completa.
        </p>
      )}
      <h3 className="text-base">Aging por faixa</h3>
      <DataTable
        linhas={r.faixas}
        chave={(l) => l.faixa}
        colunas={[
          { id: "faixa", titulo: "Dias vencidos", celula: (l) => l.faixa, valor: (l) => l.minimo },
          {
            id: "quantidade",
            titulo: "Notas",
            numero: true,
            celula: (l) => l.quantidade,
            valor: (l) => l.quantidade,
          },
          {
            id: "valor",
            titulo: "Valor conhecido",
            numero: true,
            celula: (l) => brl(l.valor),
            valor: (l) => l.valor,
          },
        ]}
      />
      <h3 className="text-base">Ranking de devedores</h3>
      <DataTable
        linhas={r.ranking}
        chave={(l) => l.cliente}
        textoVazio="Nenhum cliente com nota vencida no recorte"
        colunas={[
          { id: "cliente", titulo: "Cliente", celula: (l) => l.cliente, valor: (l) => l.cliente },
          {
            id: "valor",
            titulo: "Valor conhecido",
            numero: true,
            celula: (l) => brl(l.valor),
            valor: (l) => l.valor,
          },
          {
            id: "notas",
            titulo: "Notas",
            numero: true,
            celula: (l) => l.quantidade,
            valor: (l) => l.quantidade,
          },
        ]}
      />
      <h3 className="text-base">Notas que compõem o aging</h3>
      <DataTable
        linhas={r.vencidas}
        chave={(l) => l.id}
        textoVazio="Nenhuma nota vencida na referência"
        colunas={[
          { id: "cliente", titulo: "Cliente", celula: (l) => l.cliente, valor: (l) => l.cliente },
          {
            id: "documento",
            titulo: "Documento",
            celula: (l) => l.documento,
            valor: (l) => l.documento,
          },
          {
            id: "vencimento",
            titulo: "Vencimento",
            celula: (l) => dataBr(l.vencimento),
            valor: (l) => l.vencimento,
          },
          {
            id: "atraso",
            titulo: "Atraso (dias)",
            numero: true,
            celula: (l) => (l.vencimento ? diasFuracao(l.vencimento, referencia) : "—"),
            valor: (l) => (l.vencimento ? diasFuracao(l.vencimento, referencia) : null),
          },
          {
            id: "valor",
            titulo: "Valor",
            numero: true,
            celula: (l) => brl(l.valor),
            valor: (l) => l.valor,
          },
        ]}
      />
      <p className="text-xs text-muted-foreground">
        Pagamentos são reconhecidos pela regra existente, sem ratear recebimentos parciais ou
        confirmar liquidações automaticamente.
      </p>
    </section>
  );
}
