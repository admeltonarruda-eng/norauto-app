import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { RotateCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { usePermissoes } from "@/hooks/use-permissoes";
import { EnvioArquivos, RevisaoImportacao, useCredores, useLerArquivo } from "@/components/financiamento/Importacao";
import { dataBr, useCarteira, useInvalidarFinan, type ImportacaoRow } from "@/components/financiamento/dados";

export const Route = createFileRoute("/_app/financiamento/importar")({
  component: CentralImportacao,
  head: () => ({
    meta: [
      { title: "Importação de contratos e extratos · Financiamento | Norauto" },
      { name: "description", content: "Envie contratos e extratos dos bancos: leitura assistida, revisão campo a campo com trecho de origem e confiança, e confirmação com controle de duplicidade." },
      { property: "og:title", content: "Importação · Financiamento | Norauto" },
      { property: "og:description", content: "Upload, leitura assistida, revisão e confirmação de contratos e extratos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const STATUS_TOM: Record<string, string> = { lido: "border-warning/40 bg-warning/15 text-warning-foreground", confirmado: "border-success/40 bg-success/10 text-success", erro: "border-destructive/40 bg-destructive/10 text-destructive", descartado: "border-border text-muted-foreground" };
const STATUS_LABEL: Record<string, string> = { lido: "Aguardando revisão", confirmado: "Confirmado", erro: "Erro", descartado: "Descartado" };

function CentralImportacao() {
  const { importacoes } = useCarteira();
  const credores = useCredores();
  const { pode } = usePermissoes();
  const inval = useInvalidarFinan();
  const lerArquivo = useLerArquivo();
  const [aberta, setAberta] = useState<ImportacaoRow | null>(null);
  const [reproc, setReproc] = useState<string | null>(null);

  const abrir = async (id: string) => {
    const { data, error } = await supabase.from("fin_financ_importacoes").select("*").eq("id", id).single();
    if (error) return toast.error(error.message);
    setAberta(data);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const descartar = async (i: ImportacaoRow) => {
    const { error } = await supabase.from("fin_financ_importacoes").update({ status: "descartado" }).eq("id", i.id);
    if (error) return toast.error(error.message);
    if (aberta?.id === i.id) setAberta(null);
    await inval();
  };
  const reprocessar = async (i: ImportacaoRow) => {
    if (!i.arquivo_path) return toast.error("O arquivo original não foi guardado.");
    setReproc(i.id);
    try {
      const dl = await supabase.storage.from("financiamento-docs").download(i.arquivo_path);
      if (dl.error || !dl.data) throw new Error("Não foi possível baixar o arquivo original.");
      if (i.status === "lido") await supabase.from("fin_financ_importacoes").update({ status: "descartado", log: [...((Array.isArray(i.log) ? i.log : []) as Json[]), { em: new Date().toISOString(), evento: "reprocessado" }] }).eq("id", i.id);
      const r = await lerArquivo(new File([dl.data], i.arquivo_nome, { type: dl.data.type }), () => {});
      await inval();
      if ("duplicada" in r) toast.info("Este arquivo já foi confirmado; nada a reprocessar.");
      else { setAberta(r.importacao); toast.success("Arquivo lido de novo — revise os campos."); }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao reprocessar."); }
    finally { setReproc(null); }
  };
  const nomeCredor = (id: string | null) => credores.data?.find((c) => c.id === id)?.nome ?? "—";
  const lista = [...importacoes].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <div className="space-y-4">
      {pode("financiamento", "editar") ? (aberta ? <RevisaoImportacao key={aberta.id} imp={aberta} onFechar={() => setAberta(null)} /> : <EnvioArquivos onLido={(imp) => setAberta(imp)} />)
        : <Card className="p-4 text-sm text-muted-foreground">Você pode consultar o histórico. Para importar é preciso a permissão de incluir/editar em Financiamento.</Card>}
      <Card className="p-4">
        <h3 className="mb-2 text-sm font-semibold">Histórico de arquivos</h3>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Arquivo</TableHead><TableHead>Tipo</TableHead><TableHead>Empresa</TableHead><TableHead>Banco / contrato</TableHead><TableHead>Status</TableHead><TableHead>Log</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {lista.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground">Nenhum arquivo importado ainda.</TableCell></TableRow>}
              {lista.map((i) => {
                const log = (Array.isArray(i.log) ? i.log : []) as { em: string; evento: string; parcelas?: number; correcoes?: number; confianca?: Record<string, number> }[];
                const lido = log.find((l) => l.evento === "lido");
                const confirmado = log.find((l) => l.evento === "confirmado");
                return (
                  <TableRow key={i.id}>
                    <TableCell className="max-w-64"><div className="truncate font-medium">{i.arquivo_nome}</div><div className="text-xs text-muted-foreground">{dataBr(i.created_at)} · {i.leitor === "ia" ? "leitura assistida" : "modelo do banco"}</div></TableCell>
                    <TableCell>{i.tipo === "contrato" ? "Contrato" : i.tipo === "extrato" ? "Extrato" : "—"}</TableCell>
                    <TableCell>{i.empresa ?? <span className="text-destructive">definir</span>}</TableCell>
                    <TableCell>{i.credor_id ? nomeCredor(i.credor_id) : i.credor_lido ?? "—"}{i.contrato_id ? <> · <Link to="/financiamento/contrato/$id" params={{ id: i.contrato_id }} className="text-primary hover:underline">{i.contrato_numero}</Link></> : i.contrato_numero ? ` · ${i.contrato_numero}` : ""}</TableCell>
                    <TableCell><Badge variant="outline" className={`whitespace-nowrap ${STATUS_TOM[i.status]}`}>{STATUS_LABEL[i.status] ?? i.status}</Badge>{i.erro && <div className="text-xs text-destructive">{i.erro}</div>}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {lido && <div>{lido.parcelas ?? 0} parcela(s) · confiança {Object.entries(lido.confianca ?? {}).map(([k, n]) => `${k} ${n}`).join(", ")}</div>}
                      {confirmado && <div>Confirmado {dataBr(confirmado.em)} · {confirmado.correcoes ?? 0} correção(ões)</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      {pode("financiamento", "editar") && i.status === "lido" && <><Button size="sm" variant="outline" onClick={() => abrir(i.id)}>Revisar</Button> <Button size="sm" variant="ghost" onClick={() => descartar(i)}>Descartar</Button></>}
                      {pode("financiamento", "editar") && i.status !== "confirmado" && <Button size="sm" variant="ghost" disabled={reproc === i.id} onClick={() => reprocessar(i)} title="Ler o arquivo de novo"><RotateCw className={`h-4 w-4 ${reproc === i.id ? "animate-spin" : ""}`} /></Button>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
