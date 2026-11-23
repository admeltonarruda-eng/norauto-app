import { DesempenhoRoboCupom } from "./DesempenhoRoboCupom";
import { Fragment, useMemo, useState } from "react";
import { RitmoCupons } from "./RitmoCupons";
import { CuponsPendentes } from "./CuponsPendentes";
import { alertasFilaCupons } from "@/lib/saude-robos";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { URL_CONSULTA_SEFA_PA } from "@/lib/chave-nfce";

type Item = { campo: string; cupom: string; lancamento: string; status: string; detalhe?: string };
type Leitura = { abastecimento_id: string; lido_em: string | null; status: string; divergencias: number | null; comparacao: Item[] | null; foto_path: string | null; observacoes: string[] | null; fornecedor_nome: string | null; fornecedor_cnpj: string | null; numero_cupom: string | null; chave_acesso: string | null; hora: string | null; forma_pagamento: string | null; endereco_posto: string | null; bomba: string | null; frentista: string | null; chave_status: string | null };
const fmtCnpj = (c: string | null) => (c && c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : c ?? "—");
const CHAVE: Record<string, string> = { valida: "Válida", invalida: "Inválida", divergente: "Não confere", sem_chave: "Sem chave" };
const FILTROS = [["divergente", "Com divergência"], ["ilegivel", "Ilegível"], ["confere", "Conferidos"], ["todos", "Todos"]] as const;

/** Conferência automática do cupom (foto ou PDF) × lançamento: mostra lado a lado e destaca o que não bate para a pessoa validar. */
export function ConferenciaCupons() {
  const [filtro, setFiltro] = useState<string>("divergente");
  const [aberto, setAberto] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["cupom-leituras"],
    queryFn: async () => {
      const { data, error } = await supabase.from("abastecimento_cupom_leituras").select("abastecimento_id,lido_em,status,divergencias,comparacao,foto_path,observacoes,fornecedor_nome,fornecedor_cnpj,numero_cupom,chave_acesso,hora,forma_pagamento,endereco_posto,bomba,frentista,chave_status").limit(5000);
      if (error) throw error;
      const { count } = await supabase.from("frota_abastecimentos").select("id", { count: "exact", head: true }).not("foto_cupom", "is", null);
      const { count: total } = await supabase.from("frota_abastecimentos").select("id", { count: "exact", head: true });
      const { data: lock } = await supabase.from("automation_locks").select("last_run_at").eq("name", "cupom-ia").maybeSingle();
      return { lidas: (data ?? []) as unknown as Leitura[], comFoto: count ?? 0, total: total ?? 0, ultimaExecucao: lock?.last_run_at ?? null };
    },
  });
  const lidas = q.data?.lidas ?? [];
  const cont = (s: string) => lidas.filter((l) => l.status === s).length;
  const lista = useMemo(() => (filtro === "todos" ? lidas : lidas.filter((l) => l.status === filtro)), [lidas, filtro]);
  const pag = usePaginacao(lista);
  const pendentes = Math.max(0, (q.data?.comFoto ?? 0) - lidas.length);
  const alertasFila = useMemo(() => {
    const dia = Date.now() - 864e5;
    const erros = lidas.filter((l) => l.status === "erro");
    const ultimaLeitura = lidas.reduce<string | null>((m, l) => (l.lido_em && (!m || l.lido_em > m) ? l.lido_em : m), null);
    return q.data ? alertasFilaCupons({ naFila: pendentes, ultimaLeitura, erros: erros.length, erros24h: erros.filter((l) => l.lido_em && Date.parse(l.lido_em) > dia).length, ultimaExecucao: q.data.ultimaExecucao }) : [];
  }, [lidas, pendentes, q.data]);
  const abrirFoto = async (p: string) => {
    const { data } = await supabase.storage.from("frota-evidencias").createSignedUrl(p, 600);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank");
  };

  return (
    <Card className="space-y-3 p-4">
      <div>
        <h3 className="font-semibold">Conferência automática dos cupons</h3>
        <p className="text-sm text-muted-foreground">O robô lê a foto ou o PDF do cupom e compara data, placa, litros, valor, preço por litro, km e combustível. Quando placa e data batem e o cupom está limpo, o robô corrige sozinho litros, valor e combustível (veja e desfaça no histórico de correções). O resto fica destacado para você validar.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[["Com foto", q.data?.comFoto ?? 0], ["Conferem 100%", cont("confere")], ["Divergentes", cont("divergente")], ["Ilegíveis/erro", cont("ilegivel") + cont("erro") + cont("sem_leitura")], ["Na fila", pendentes]].map(([t, v]) => (
          <div key={t as string} className="rounded-md border p-2"><div className="text-xs text-muted-foreground">{t}</div><div className="text-lg font-semibold">{v}</div></div>
        ))}
      </div>
      {alertasFila.map((a) => (
        <div key={a.tipo} role="alert" className={`rounded-md border p-3 text-sm ${a.tipo === "erros" ? "border-destructive/50 bg-destructive/5" : "border-warning/60 bg-warning/10"}`}>
          <p className="font-semibold">{a.tipo === "erros" ? `Falhas acumuladas na leitura: ${a.quantidade}` : `Fila parada: ${a.quantidade} cupom(ns) aguardando`}</p>
          <p className="text-muted-foreground">{a.motivo}</p>
          {a.tipo === "erros" && <Button size="sm" variant="link" className="h-auto p-0" onClick={() => setFiltro("todos")}>Ver os cupons</Button>}
        </div>
      ))}
      <RitmoCupons lidas={lidas} naFila={pendentes} />
      <DesempenhoRoboCupom />
      <CuponsPendentes lidas={lidas} />
      <Eficiencia total={q.data?.total ?? 0} comFoto={q.data?.comFoto ?? 0} lidas={lidas} />
      <div className="flex flex-wrap gap-2">
        {FILTROS.map(([k, t]) => <Button key={k} size="sm" variant={filtro === k ? "default" : "outline"} onClick={() => setFiltro(k)}>{t}</Button>)}
        <Button size="sm" variant="ghost" asChild><Link to="/abastecimento" search={{ aba: "alertas" } as never}>Validar nos alertas →</Link></Button>
      </div>
      {q.isLoading ? <Carregando /> : !lista.length ? <EstadoVazio texto="Nenhum cupom nesta situação." /> : (<>
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Situação</TableHead><TableHead>Fornecedor</TableHead><TableHead>Cupom nº</TableHead><TableHead>Chave</TableHead><TableHead>Campos que não batem</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{pag.itens.map((l) => {
            const div = (l.comparacao ?? []).filter((c) => c.status === "divergente");
            return (<Fragment key={l.abastecimento_id}>
              <TableRow>
                <TableCell><span className={l.status === "confere" ? "text-success" : l.status === "divergente" ? "font-medium text-destructive" : "text-warning"}>{l.status === "confere" ? "Confere" : l.status === "divergente" ? "Divergente" : l.status === "ilegivel" ? "Ilegível" : "Sem leitura"}</span></TableCell>
                <TableCell className="text-sm">{l.fornecedor_nome ?? "—"}<span className="block text-xs text-muted-foreground">{fmtCnpj(l.fornecedor_cnpj)}</span></TableCell>
                <TableCell className="text-sm">{l.numero_cupom ?? "—"}</TableCell>
                <TableCell className="text-sm"><span className={l.chave_status === "valida" ? "text-success" : l.chave_status === "invalida" || l.chave_status === "divergente" ? "text-destructive" : "text-muted-foreground"}>{CHAVE[l.chave_status ?? ""] ?? "Não checada"}</span></TableCell>
                <TableCell className="text-sm">{div.map((d) => d.campo).join(", ") || "—"}</TableCell>
                <TableCell className="space-x-2 whitespace-nowrap text-right">
                  <Button size="sm" variant="outline" onClick={() => setAberto(aberto === l.abastecimento_id ? null : l.abastecimento_id)}>Comparar</Button>
                  {l.foto_path && <Button size="sm" variant="ghost" onClick={() => abrirFoto(l.foto_path!)}>Cupom</Button>}
                </TableCell>
              </TableRow>
              {aberto === l.abastecimento_id && <TableRow><TableCell colSpan={6}>
                <Table><TableHeader><TableRow><TableHead>Campo</TableHead><TableHead>Cupom</TableHead><TableHead>Lançamento</TableHead></TableRow></TableHeader>
                  <TableBody>{(l.comparacao ?? []).map((c) => (
                    <TableRow key={c.campo} className={c.status === "divergente" ? "bg-destructive/10" : ""}>
                      <TableCell>{c.campo}</TableCell><TableCell>{c.cupom}</TableCell><TableCell>{c.lancamento}{c.detalhe ? <span className="block text-xs text-destructive">{c.detalhe}</span> : null}</TableCell>
                    </TableRow>))}</TableBody></Table>
                <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
                  {([["Fornecedor", l.fornecedor_nome], ["CNPJ", fmtCnpj(l.fornecedor_cnpj)], ["Cupom nº", l.numero_cupom], ["Hora", l.hora], ["Pagamento", l.forma_pagamento], ["Bomba", l.bomba], ["Frentista", l.frentista], ["Endereço", l.endereco_posto], ["Chave NFC-e", l.chave_acesso]] as const).map(([k, v]) => (
                    <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="break-all">{v || "—"}</dd></div>))}
                </dl>
                {l.chave_acesso && <Button size="sm" variant="link" className="px-0" onClick={() => { void navigator.clipboard?.writeText(l.chave_acesso!); window.open(URL_CONSULTA_SEFA_PA, "_blank"); }}>Copiar chave e consultar na SEFAZ-PA</Button>}
                {!!l.observacoes?.length && <p className="mt-2 text-xs text-muted-foreground">Observações: {l.observacoes.join("; ")}</p>}
              </TableCell></TableRow>}
            </Fragment>);
          })}</TableBody>
        </Table></div>
        <Paginacao {...(pag as ReturnType<typeof usePaginacao<unknown>>)} />
      </>)}
    </Card>
  );
}

const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1).replace(".", ",")}%` : "—");
/** Eficiência dos dados: quanto dos lançamentos tem prova (foto), foi lido, confere e tem chave fiscal válida. */
function Eficiencia({ total, comFoto, lidas }: { total: number; comFoto: number; lidas: Leitura[] }) {
  const confere = lidas.filter((l) => l.status === "confere").length;
  const chave = lidas.filter((l) => l.chave_status === "valida").length;
  const itens: [string, string, string][] = [
    ["Com foto do cupom", pct(comFoto, total), `${comFoto} de ${total} lançamentos`],
    ["Cupons já lidos", pct(lidas.length, comFoto), `${lidas.length} de ${comFoto} com foto`],
    ["Conferem com o cupom", pct(confere, lidas.length), `${confere} de ${lidas.length} lidos`],
    ["Chave fiscal válida", pct(chave, lidas.length), `${chave} de ${lidas.length} lidos`],
    ["Validados de ponta a ponta", pct(lidas.filter((l) => l.status === "confere" && l.chave_status === "valida").length, total), "do total de lançamentos"],
  ];
  return (
    <div className="rounded-md border p-3">
      <div className="mb-2 text-sm font-medium">Eficiência dos dados</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {itens.map(([t, v, d]) => <div key={t}><div className="text-xs text-muted-foreground">{t}</div><div className="text-lg font-semibold">{v}</div><div className="text-xs text-muted-foreground">{d}</div></div>)}
      </div>
    </div>
  );
}
