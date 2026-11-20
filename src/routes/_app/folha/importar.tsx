import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, FileText, Loader2, Receipt, Upload, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtBRL, fmtMes, useInvalidarFolha, useMesFolha, useEmpresasFolha } from "@/components/folha/dados";
import { useFolhaMes } from "@/components/folha/shared";
import { gravarComprovantes, gravarFolha, lerArquivoFolha } from "@/components/folha/importar";
import type { Empresa, FolhaLida } from "@/lib/folha-tomador";

export const Route = createFileRoute("/_app/folha/importar")({
  component: ImportarFolha,
  head: () => ({
    meta: [
      { title: "Importar folha e comprovantes · RH | Norauto" },
      { name: "description", content: "Importação separada da folha analítica por tomador e dos comprovantes de pagamento do banco, para NRT e LOG." },
      { property: "og:title", content: "Importar folha e comprovantes · RH | Norauto" },
      { property: "og:description", content: "Folha por tomador e comprovantes bancários importados e conferidos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Lida = { file: File; folha?: FolhaLida; conf?: Awaited<ReturnType<typeof lerArquivoFolha>>["conferencia"]; erro?: string; status: "lendo" | "pronta" | "gravando" | "gravada" | "erro"; msg?: string };
type Resultado = { nome: string; ok: boolean; msg: string };

function ImportarFolha() {
  const f = useFolhaMes();
  const invalidar = useInvalidarFolha();
  const { mes } = useMesFolha();
  const empresas = useEmpresasFolha();
  const inFolha = useRef<HTMLInputElement>(null);
  const inComp = useRef<HTMLInputElement>(null);
  const [folhas, setFolhas] = useState<Lida[]>([]);
  const [empresaComp, setEmpresaComp] = useState<Empresa>(empresas[0]);
  const [compOcupado, setCompOcupado] = useState(false);
  const [resComp, setResComp] = useState<Resultado[]>([]);

  const atualizar = (i: number, p: Partial<Lida>) => setFolhas((a) => a.map((x, j) => (j === i ? { ...x, ...p } : x)));
  async function escolherFolhas(files: FileList | null) {
    if (!files?.length) return;
    const base = folhas.length;
    const novos = [...files].map((file) => ({ file, status: "lendo" as const }));
    setFolhas((a) => [...a, ...novos]);
    for (let k = 0; k < novos.length; k++) {
      try {
        const r = await lerArquivoFolha(novos[k].file);
        if (!r.folha.empresa || !r.folha.competencia) throw new Error("Empresa (NRT/LOG) ou competência não identificada no PDF.");
        atualizar(base + k, { folha: r.folha, conf: r.conferencia, status: "pronta" });
      } catch (e) { atualizar(base + k, { status: "erro", erro: (e as Error).message }); }
    }
  }
  async function gravar(i: number) {
    const l = folhas[i]; if (!l.folha) return;
    atualizar(i, { status: "gravando" });
    try {
      const r = await gravarFolha(l.file, l.folha);
      atualizar(i, { status: "gravada", msg: `${r.gravados} colaborador(es) gravado(s)${r.repetidos ? `, ${r.repetidos} já existiam` : ""}${r.semTomador ? `, ${r.semTomador} sem tomador` : ""}.` });
      invalidar();
    } catch (e) { atualizar(i, { status: "pronta", erro: (e as Error).message }); toast.error((e as Error).message); }
  }
  async function gravarTodas() { for (let i = 0; i < folhas.length; i++) if (folhas[i].status === "pronta") await gravar(i); }

  async function escolherComprovantes(files: FileList | null) {
    if (!files?.length) return;
    setCompOcupado(true);
    const out: Resultado[] = [];
    for (const file of [...files]) {
      try {
        const r = await gravarComprovantes(file, empresaComp, mes);
        out.push({ nome: file.name, ok: true, msg: `${r.lidos} lido(s), ${r.novos} novo(s), ${r.repetidos} repetido(s), ${r.casados} vinculado(s) à folha${r.outraEmpresa ? ` · ${r.outraEmpresa} de outra empresa pagadora` : ""}.` });
      } catch (e) { out.push({ nome: file.name, ok: false, msg: (e as Error).message }); }
    }
    setResComp((a) => [...out, ...a]);
    setCompOcupado(false);
    invalidar();
  }

  const imps = f.dados.data?.importacoes ?? [];
  const sem = !f.podeEditar;
  return (
    <div className="space-y-4">
      {sem && <Card className="p-3 text-sm text-warning-foreground">Você pode ver, mas não tem permissão para importar na folha.</Card>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" /><p className="font-semibold">1. Folha analítica por tomador</p></div>
          <p className="text-xs text-muted-foreground">PDF do sistema de folha (Nasajon/Persona). Empresa e competência são lidas do próprio arquivo; você pode enviar vários PDFs (NRT, LOG, filiais) de uma vez — cada um é conferido e gravado separado.</p>
          <input ref={inFolha} type="file" accept="application/pdf" multiple hidden onChange={(e) => { escolherFolhas(e.target.files); e.target.value = ""; }} />
          <div className="flex gap-2">
            <Button size="sm" disabled={sem} onClick={() => inFolha.current?.click()}><Upload className="mr-1 h-4 w-4" />Importar folha</Button>
            {folhas.some((x) => x.status === "pronta") && <Button size="sm" variant="outline" onClick={gravarTodas}>Salvar todas conferidas</Button>}
          </div>
          {folhas.map((l, i) => (
            <div key={i} className="rounded-md border p-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{l.file.name}</span>
                {l.status === "lendo" && <span className="flex items-center gap-1 text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />lendo…</span>}
                {l.status === "erro" && <Badge variant="destructive">erro</Badge>}
                {l.status === "gravada" && <Badge className="bg-success text-success-foreground">gravada</Badge>}
              </div>
              {l.folha && <p className="mt-1">{l.folha.empresa} · {fmtMes(l.folha.competencia!)} · {l.folha.funcionarios.length} colaboradores · {l.folha.lotacoes.length} tomador(es) · líquido {fmtBRL(l.conf?.liquido)}
                {" "}{l.conf?.ok ? <span className="text-success">· totais conferem com o PDF</span> : <span className="text-destructive">· totais divergentes do PDF</span>}
                {l.folha.competencia !== mes && <span className="text-warning-foreground"> · competência diferente do mês selecionado</span>}</p>}
              {l.conf && !l.conf.ok && <ul className="mt-1 list-disc pl-4 text-destructive">{l.conf.linhas.filter((x) => !x.ok).map((x) => <li key={x.codigo}>{x.nome}: lido {fmtBRL(x.liquido)} / PDF {fmtBRL(x.esperadoLiquido)}</li>)}</ul>}
              {l.erro && <p className="mt-1 text-destructive">{l.erro}</p>}
              {l.msg && <p className="mt-1 text-success">{l.msg}</p>}
              {(l.status === "pronta" || l.status === "gravando") && <Button size="sm" className="mt-2 h-7" disabled={l.status === "gravando"} onClick={() => gravar(i)}>{l.status === "gravando" && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}Salvar esta folha</Button>}
            </div>
          ))}
        </Card>

        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2"><Receipt className="h-5 w-5 text-primary" /><p className="font-semibold">2. Comprovantes de pagamento</p></div>
          <p className="text-xs text-muted-foreground">PDF de comprovantes do banco (Itaú SISPAG). Escolha a empresa; a competência é a do mês selecionado no topo ({fmtMes(mes)}). Comprovantes repetidos são ignorados e os novos são casados com a folha.</p>
          <input ref={inComp} type="file" accept="application/pdf" multiple hidden onChange={(e) => { escolherComprovantes(e.target.files); e.target.value = ""; }} />
          <div className="flex flex-wrap items-center gap-2">
            <Select value={empresaComp} onValueChange={(v) => setEmpresaComp(v as Empresa)}>
              <SelectTrigger className="h-9 w-28"><SelectValue /></SelectTrigger>
              <SelectContent>{(["NRT", "LOG"] as Empresa[]).map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
            </Select>
            <Button size="sm" disabled={sem || compOcupado} onClick={() => inComp.current?.click()}>{compOcupado ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}Importar comprovantes</Button>
          </div>
          {resComp.map((r, i) => (
            <div key={i} className="flex items-start gap-2 rounded-md border p-2 text-xs">
              {r.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" />}
              <div><p className="font-medium">{r.nome}</p><p className={r.ok ? "" : "text-destructive"}>{r.msg}</p></div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Dica: importe a folha antes dos comprovantes para o sistema já vincular cada pagamento ao colaborador. Depois confira em <Link to="/folha" className="underline">Painel</Link>.</p>
        </Card>
      </div>

      <Card className="p-0">
        <p className="border-b px-4 py-2 text-sm font-semibold">Arquivos importados em {fmtMes(mes)}</p>
        <Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Tipo</TableHead><TableHead>Arquivo</TableHead><TableHead className="text-right">Registros</TableHead><TableHead className="text-right">Total lido</TableHead><TableHead className="text-right">Total do PDF</TableHead></TableRow></TableHeader>
          <TableBody>
            {imps.map((x) => (
              <TableRow key={x.id}>
                <TableCell>{new Date(x.created_at).toLocaleString("pt-BR")}</TableCell>
                <TableCell>{x.tipo === "folha" ? "Folha" : "Comprovantes"}</TableCell>
                <TableCell>{x.arquivo_nome}</TableCell>
                <TableCell className="text-right">{x.registros ?? "—"}</TableCell>
                <TableCell className="text-right">{fmtBRL(x.total_lido)}</TableCell>
                <TableCell className="text-right">{fmtBRL(x.total_esperado)}</TableCell>
              </TableRow>
            ))}
            {!imps.length && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Nenhum arquivo importado neste mês.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
