import { gerarCracha } from "@/components/sgg/Cracha";
import { FotoColaborador } from "@/components/sgg/FotoColaborador";
import { IdCard } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { mascaraCpf } from "@/lib/mascaras";
import { NativeSelect } from "@/components/ui/native-select";
import { Carregando } from "@/components/EstadosLista";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { DocumentoDialog, PctBadge, RequisitosLista, useContratos, useSggDocs, type SggDoc } from "@/components/sgg/shared";
import { avaliar, conformidade, conformidadePorProcesso, ehPendencia } from "@/lib/sgg-requisitos";
import { casarTomador, empresaDaAba, lerColaboradores, MODELO_COLUNAS, norm, type ColabImport, type Linha, type Celula } from "@/lib/sgg-import";
import { hojeIso } from "@/lib/billing-status";
import { AtividadesColaborador } from "@/components/sgg/AtividadesColaborador";
import { RegrasRoboNomes, VincularNomes } from "@/components/sgg/VincularNomes";
import { useFilial } from "@/hooks/use-filial";
import type { TablesInsert } from "@/integrations/supabase/types";

export const Route = createFileRoute("/_app/sgg/colaboradores")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Colaboradores — cadastro e crachá | SGG Norauto" },
      { name: "description", content: "Controle de ASO, CNH, exame toxicológico, curso de transporte coletivo e treinamentos obrigatórios por colaborador." },
      { property: "og:title", content: "Colaboradores — cadastro e crachá | SGG Norauto" },
      { property: "og:description", content: "Gestão ocupacional dos motoristas e equipe, com importação por planilha." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Colab = { id: string; nome: string; cpf: string | null; funcao: string | null; contract_id: string | null; admissao: string | null; cnh_numero: string | null; cnh_categoria: string | null; cnh_ear: boolean; ativo: boolean; observacoes: string | null; empresa: string | null; matricula: string | null; situacao: string | null; tomador: string | null; filial_id: string | null; data_nascimento: string | null; sexo?: string | null; fim_experiencia: string | null; responsavel: string | null; foto_path?: string | null };

function useColaboradores() {
  return useQuery({
    queryKey: ["sgg-colaboradores"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_colaboradores").select("*").order("nome");
      if (error) throw error;
      return (data ?? []) as Colab[];
    },
  });
}

function Page() {
  return (
    <Tabs defaultValue="cadastro" className="space-y-3">
      <TabsList className="flex h-auto flex-wrap">
        <TabsTrigger value="cadastro">Colaboradores</TabsTrigger>
        <TabsTrigger value="vinculos">Ligar nomes aos colaboradores</TabsTrigger>
      </TabsList>
      <TabsContent value="cadastro"><Cadastro /></TabsContent>
      <TabsContent value="vinculos" className="space-y-4"><RegrasRoboNomes /><VincularNomes /></TabsContent>
    </Tabs>
  );
}

function Cadastro() {
  const hoje = hojeIso();
  const colabs = useColaboradores();
  const docs = useSggDocs();
  const contratos = useContratos();
  const { todas: filiaisTodas } = useFilial();
  const nomeFilial = useMemo(() => new Map(filiaisTodas.map((f) => [f.id, f.nome])), [filiaisTodas]);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("ativos");
  const [contrato, setContrato] = useState("todos");
  const [empresa, setEmpresa] = useState("todas");
  const [sel, setSel] = useState<string | null>(null);
  const [editar, setEditar] = useState<Colab | "novo" | null>(null);
  const [importar, setImportar] = useState(false);
  const [doc, setDoc] = useState<{ tipo: string | null } | null>(null);

  const contratoLabel = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, `${c.contratada} · ${c.numero_contrato}`])), [contratos.data]);
  const linhas = useMemo(() => {
    const porColab = new Map<string, SggDoc[]>();
    for (const d of docs.data ?? []) if (d.colaborador_id) porColab.set(d.colaborador_id, [...(porColab.get(d.colaborador_id) ?? []), d]);
    return (colabs.data ?? []).map((c) => {
      const lista = porColab.get(c.id) ?? [];
      const itens = avaliar("colaborador", c, lista, hoje);
      return { c, lista, itens, conf: conformidade(itens), proc: conformidadePorProcesso(itens) };
    });
  }, [colabs.data, docs.data, hoje]);

  const q = norm(busca);
  const visiveis = linhas.filter(({ c, conf }) =>
    (filtro === "todos" || (filtro === "ativos" && c.ativo) || (filtro === "pendentes" && c.ativo && conf.pendencias > 0) || (filtro === "inativos" && !c.ativo)) &&
    (contrato === "todos" || c.contract_id === contrato) &&
    (empresa === "todas" || c.empresa === empresa) &&
    (!q || norm(`${c.nome} ${c.cpf ?? ""} ${c.funcao ?? ""} ${c.matricula ?? ""} ${c.tomador ?? ""}`).includes(q)),
  );
  const atual = linhas.find((l) => l.c.id === sel);
  const empresas = Array.from(new Set((colabs.data ?? []).map((c) => c.empresa).filter(Boolean) as string[])).sort();

  if (colabs.error || docs.error) return <QueryErrorCard error={colabs.error ?? docs.error} onRetry={() => { colabs.refetch(); docs.refetch(); }} />;

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar por nome, CPF ou função" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <Select value={filtro} onValueChange={setFiltro}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ativos">Ativos</SelectItem><SelectItem value="pendentes">Com pendência</SelectItem>
            <SelectItem value="inativos">Inativos</SelectItem><SelectItem value="todos">Todos</SelectItem>
          </SelectContent>
        </Select>
        {empresas.length > 0 && (
          <Select value={empresa} onValueChange={setEmpresa}>
            <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas as empresas</SelectItem>
              {empresas.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        <Select value={contrato} onValueChange={setContrato}>
          <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os contratos</SelectItem>
            {(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={() => setImportar(true)}><FileSpreadsheet className="mr-1 h-4 w-4" />Importar planilha</Button>
        <Button onClick={() => setEditar("novo")}><Plus className="mr-1 h-4 w-4" />Novo</Button>
      </div>

      {colabs.isLoading ? <Carregando /> : linhas.length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Nenhum colaborador cadastrado. Use <b>Importar planilha</b> para trazer a equipe com datas de ASO, CNH e treinamentos.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Função</TableHead><TableHead>Filial</TableHead><TableHead>Tomador / contrato</TableHead><TableHead>Conformidade</TableHead><TableHead>Pendências</TableHead></TableRow></TableHeader>
            <TableBody>
              {visiveis.map(({ c, conf, itens, proc }) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => setSel(c.id)}>
                  <TableCell className="font-medium">
                    {c.nome}
                    {!c.ativo && <Badge variant="outline" className="ml-2">Inativo</Badge>}
                    {c.ativo && c.situacao && !/normal/i.test(c.situacao) && <Badge variant="secondary" className="ml-2">{c.situacao}</Badge>}
                  </TableCell>
                  <TableCell>{c.funcao ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{c.filial_id ? nomeFilial.get(c.filial_id) : "—"}</TableCell>
                  <TableCell className="max-w-56 truncate">{c.contract_id ? contratoLabel.get(c.contract_id) : c.tomador ?? "—"}</TableCell>
                  <TableCell><PctBadge pct={conf.pct} /><div className="mt-0.5 whitespace-nowrap text-2xs text-muted-foreground">ASO {proc.aso.total ? `${proc.aso.pct}%` : "—"} · Trein. {proc.treinamentos.total ? `${proc.treinamentos.pct}%` : "—"}</div></TableCell>
                  <TableCell className="max-w-72 truncate text-xs text-muted-foreground">
                    {itens.filter(ehPendencia).map((i) => i.alerta ?? i.req.label.split(" — ")[0].split(" (")[0]).join(", ") || (conf.aVencer ? `${conf.aVencer} a vencer` : "Em dia")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-2 text-xs text-muted-foreground">{visiveis.length} de {linhas.length} colaboradores</p>
        </div>
      )}

      <Sheet open={!!atual} onOpenChange={(v) => !v && setSel(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {atual && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">{atual.c.nome} <PctBadge pct={atual.conf.pct} /></SheetTitle>
                <p className="text-sm text-muted-foreground">
                  {atual.c.data_nascimento && <>Nascimento {atual.c.data_nascimento.split("-").reverse().join("/")} · </>}{atual.c.fim_experiencia && <>Experiência até {atual.c.fim_experiencia.split("-").reverse().join("/")} · </>}{atual.c.responsavel && <>Responsável {atual.c.responsavel} · </>}
                  {atual.c.empresa && <>{atual.c.empresa} · </>}{atual.c.matricula && <>Matrícula {atual.c.matricula} · </>}{atual.c.situacao && <>{atual.c.situacao} · </>}{atual.c.tomador && <>Tomador {atual.c.tomador} · </>}
                  {atual.c.funcao ?? "Sem função"} · CPF {atual.c.cpf ?? "—"} · CNH {atual.c.cnh_numero ?? "—"} {atual.c.cnh_categoria && `cat. ${atual.c.cnh_categoria}`}{atual.c.cnh_ear && " EAR"}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <FotoColaborador colab={atual.c} />
                  <Button size="sm" variant="outline" onClick={() => setEditar(atual.c)}><Pencil className="mr-1 h-3.5 w-3.5" />Editar dados</Button>
                  <Button size="sm" onClick={async () => { try { await gerarCracha({ ...atual.c, filial: atual.c.filial_id ? nomeFilial.get(atual.c.filial_id) ?? null : null }, hoje); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar o crachá."); } }}><IdCard className="mr-1 h-3.5 w-3.5" />Gerar crachá</Button>
                </div>
              </SheetHeader>
              <div className="mt-4"><AtividadesColaborador colaboradorId={atual.c.id} /></div>
              <div className="mt-4"><RequisitosLista itens={atual.itens} onAdicionar={(t) => setDoc({ tipo: t })} historico={atual.lista} /></div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <DocumentoDialog open={!!doc} onOpenChange={(v) => !v && setDoc(null)} escopo="colaborador" colaboradorId={sel} tipoInicial={doc?.tipo ?? null} titulo={`Documento — ${atual?.c.nome ?? ""}`} />
      {editar && <ColabDialog colab={editar === "novo" ? null : editar} onClose={() => setEditar(null)} />}
      {importar && <ImportDialog onClose={() => setImportar(false)} existentes={colabs.data ?? []} />}
    </Card>
  );
}

function ColabDialog({ colab, onClose }: { colab: Colab | null; onClose: () => void }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const { permitidas, ativa } = useFilial();
  const [f, setF] = useState({
    filial_id: colab?.filial_id ?? ativa?.id ?? "",
    nome: colab?.nome ?? "", cpf: colab?.cpf ?? "", funcao: colab?.funcao ?? "Motorista", contract_id: colab?.contract_id ?? "nenhum",
    admissao: colab?.admissao ?? "", cnh_numero: colab?.cnh_numero ?? "", cnh_categoria: colab?.cnh_categoria ?? "", cnh_ear: colab?.cnh_ear ?? false, ativo: colab?.ativo ?? true,
    empresa: colab?.empresa ?? "", matricula: colab?.matricula ?? "", situacao: colab?.situacao ?? "", tomador: colab?.tomador ?? "",
    data_nascimento: colab?.data_nascimento ?? "", sexo: colab?.sexo ?? "", fim_experiencia: colab?.fim_experiencia ?? "", responsavel: colab?.responsavel ?? "",
  });
  const [salvando, setSalvando] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((o) => ({ ...o, [k]: v }));

  async function salvar() {
    if (!f.nome.trim()) { toast.error("Informe o nome."); return; }
    const cpf = f.cpf.replace(/\D/g, "");
    if (cpf && cpf.length !== 11) { toast.error("CPF deve ter 11 dígitos."); return; }
    setSalvando(true);
    const row = {
      nome: f.nome.trim(), cpf: cpf || null, funcao: f.funcao || null, contract_id: f.contract_id === "nenhum" ? null : f.contract_id,
      admissao: f.admissao || null, cnh_numero: f.cnh_numero || null, cnh_categoria: f.cnh_categoria.toUpperCase() || null, cnh_ear: f.cnh_ear, ativo: f.ativo,
      ...(f.filial_id ? { filial_id: f.filial_id } : {}),
      empresa: f.empresa || null, matricula: f.matricula || null, situacao: f.situacao || null, tomador: f.tomador || null,
      data_nascimento: f.data_nascimento || null, sexo: f.sexo || null, fim_experiencia: f.fim_experiencia || null, responsavel: f.responsavel || null,
    };
    const { error } = colab ? await supabase.from("sgg_colaboradores").update(row).eq("id", colab.id) : await supabase.from("sgg_colaboradores").insert(row);
    setSalvando(false);
    if (error) { toast.error(error.code === "23505" ? "Já existe colaborador com esse CPF." : error.message); return; }
    toast.success("Colaborador salvo.");
    qc.invalidateQueries({ queryKey: ["sgg-colaboradores"] });
    qc.invalidateQueries({ queryKey: ["sgg-painel"] });
    onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{colab ? "Editar colaborador" : "Novo colaborador"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 grid gap-1.5"><Label>Nome</Label><Input value={f.nome} onChange={(e) => set("nome", e.target.value)} /></div>
          <div className="col-span-2 grid gap-1.5">
            <Label>Filial (CNPJ)</Label>
            <Select value={f.filial_id} onValueChange={(v) => set("filial_id", v)}>
              <SelectTrigger><SelectValue placeholder="Filial padrão" /></SelectTrigger>
              <SelectContent>{permitidas.map((x) => <SelectItem key={x.id} value={x.id}>{x.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label>Empresa</Label><Input value={f.empresa} onChange={(e) => set("empresa", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Matrícula</Label><Input value={f.matricula} onChange={(e) => set("matricula", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Situação</Label><Input value={f.situacao} onChange={(e) => set("situacao", e.target.value)} placeholder="Normal, Férias, Afastado…" /></div>
          <div className="grid gap-1.5"><Label>Tomador</Label><Input value={f.tomador} onChange={(e) => set("tomador", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>CPF</Label><Input value={f.cpf} onChange={(e) => set("cpf", mascaraCpf(e.target.value))} /></div>
          <div className="grid gap-1.5"><Label>Função</Label><Input value={f.funcao} onChange={(e) => set("funcao", e.target.value)} /></div>
          <div className="col-span-2 grid gap-1.5">
            <Label>Contrato / cliente</Label>
            <Select value={f.contract_id} onValueChange={(v) => set("contract_id", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="nenhum">Sem contrato</SelectItem>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label>Admissão</Label><Input type="date" value={f.admissao} onChange={(e) => set("admissao", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Nascimento</Label><Input type="date" value={f.data_nascimento} onChange={(e) => set("data_nascimento", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="col-sexo">Sexo</Label><NativeSelect id="col-sexo" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={f.sexo} onChange={(e) => set("sexo", e.target.value)}><option value="">Não informado</option><option value="M">Masculino</option><option value="F">Feminino</option></NativeSelect></div>
          <div className="grid gap-1.5"><Label>Fim da experiência</Label><Input type="date" value={f.fim_experiencia} onChange={(e) => set("fim_experiencia", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Responsável</Label><Input value={f.responsavel} onChange={(e) => set("responsavel", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Nº CNH</Label><Input value={f.cnh_numero} onChange={(e) => set("cnh_numero", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Categoria CNH</Label><Input value={f.cnh_categoria} onChange={(e) => set("cnh_categoria", e.target.value)} placeholder="D" /></div>
          <div className="flex items-end gap-4 pb-2">
            <label className="flex items-center gap-2 text-sm"><Switch checked={f.cnh_ear} onCheckedChange={(v) => set("cnh_ear", v)} />EAR</label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={f.ativo} onCheckedChange={(v) => set("ativo", v)} />Ativo</label>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={salvando}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function valorCelula(v: unknown): Celula {
  if (v == null) return null;
  if (v instanceof Date || typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "sim" : "não";
  const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
  if (o.richText) return o.richText.map((r) => r.text).join("");
  if (o.result !== undefined) return valorCelula(o.result);
  if (o.text !== undefined) return valorCelula(o.text);
  return String(v);
}

function ImportDialog({ onClose, existentes }: { onClose: () => void; existentes: Colab[] }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const { permitidas, ativa } = useFilial();
  const [lido, setLido] = useState<{ nome: string; arquivo: string; colaboradores: ColabImport[]; erros: { linha: number; msg: string }[] } | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function baixarModelo() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Colaboradores");
    ws.addRow(MODELO_COLUNAS);
    ws.addRow(["João da Silva", "123.456.789-01", "Motorista", "306.2025", "15/01/2025", "01234567890", "D", "Sim", "10/05/2029", "15/03/2026", "Apto", "20/01/2025", "05/02/2024", "10/02/2026", "15/01/2026", "", "15/01/2025"]);
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((c) => { c.width = 18; });
    { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Colaboradores SGG" }, rc.textosDoWorkbook(wb)); }
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = "modelo-colaboradores-sgg.xlsx";
    a.click();
  }

  async function ler(file: File) {
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const colaboradores: ColabImport[] = [];
      const erros: { linha: number; msg: string }[] = [];
      const abas: string[] = [];
      const vistos = new Set<string>();
      const comDados = wb.worksheets.filter((w) => w.actualRowCount > 1);
      for (const ws of comDados) {
        let headerRow = 0;
        const cab: string[] = [];
        ws.eachRow((row, n) => {
          if (headerRow) return;
          const vals = (row.values as unknown[]).map((v) => String(valorCelula(v) ?? ""));
          if (vals.some((v) => ["nome", "colaborador", "funcionario", "nome completo"].includes(norm(v)))) {
            headerRow = n;
            vals.forEach((v, i) => { cab[i] = v.trim(); });
          }
        });
        if (!headerRow) continue;
        const linhas: Linha[] = [];
        ws.eachRow((row, n) => {
          if (n <= headerRow) return;
          const o: Linha = {};
          cab.forEach((h, i) => { if (h) o[h] = valorCelula((row.values as unknown[])[i]); });
          linhas.push(o);
        });
        // Aba com nome conhecido (NRT/LOG) ou planilha com várias abas → a aba indica a empresa.
        const conhecida = empresaDaAba(ws.name) !== ws.name.trim();
        const empresaAba = conhecida || comDados.length > 1 ? empresaDaAba(ws.name) : null;
        const r = lerColaboradores(linhas, headerRow + 1, empresaAba);
        abas.push(`${ws.name} (${r.colaboradores.length})`);
        for (const e of r.erros) erros.push({ linha: e.linha, msg: `[${ws.name}] ${e.msg}` });
        for (const c of r.colaboradores) {
          const k = c.cpf ?? norm(c.nome);
          if (vistos.has(k)) { erros.push({ linha: c.linha, msg: `[${ws.name}] ${c.nome} já aparece em outra aba — mantida a primeira` }); continue; }
          vistos.add(k);
          colaboradores.push(c);
        }
      }
      if (!abas.length) throw new Error("Não encontrei a coluna \"Nome\". Use o modelo de planilha.");
      setLido({ nome: `${file.name} — abas ${abas.join(", ")}`, arquivo: file.name, colaboradores, erros });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível ler a planilha.");
    }
  }

  async function confirmar() {
    if (!lido) return;
    setEnviando(true);
    try {
      const porRef = new Map<string, string>();
      for (const c of contratos.data ?? []) {
        porRef.set(norm(c.numero_contrato), c.id);
        if (c.cod_sap) porRef.set(norm(c.cod_sap), c.id);
      }
      const porCpf = new Map(existentes.filter((e) => e.cpf).map((e) => [e.cpf!, e.id]));
      const filialAtual = new Map(existentes.map((e) => [e.id, e.filial_id]));
      const porNome = new Map(existentes.map((e) => [norm(e.nome), e.id]));
      const { data: docsAtuais } = await supabase.from("sgg_documentos").select("colaborador_id,tipo,emissao,validade").eq("escopo", "colaborador");
      const ja = new Set((docsAtuais ?? []).map((d) => `${d.colaborador_id}|${d.tipo}|${d.emissao}|${d.validade}`));
      let novos = 0, atualizados = 0, nDocs = 0, semContrato = 0, comContrato = 0;
      const docsRows: { escopo: string; tipo: string; colaborador_id: string; emissao: string | null; validade: string | null; resultado: string | null; observacoes: string }[] = [];
      // Filial pela razão social quando só um CNPJ liberado bate; senão a escolhida no topo (ou a padrão).
      const filialDe = (empresa: string | null) => {
        const achadas = empresa ? permitidas.filter((x) => x.razao_social && norm(x.razao_social) === norm(empresa)) : [];
        if (achadas.length === 1) return achadas[0].id;
        if (ativa && (!achadas.length || achadas.some((x) => x.id === ativa.id))) return ativa.id;
        return null;
      };
      const processar = async (c: ColabImport) => {
        const contract_id = (c.contrato ? porRef.get(norm(c.contrato)) : null) ?? casarTomador(c.tomador, contratos.data ?? []);
        if (contract_id) comContrato++;
        else if (c.contrato || c.tomador) semContrato++;
        // Só grava o que veio na planilha — não apaga CNH/contrato preenchidos à mão.
        const cheio = { nome: c.nome, cpf: c.cpf, funcao: c.funcao, admissao: c.admissao, cnh_numero: c.cnh_numero, cnh_categoria: c.cnh_categoria,
          empresa: c.empresa, matricula: c.matricula, situacao: c.situacao, tomador: c.tomador, contract_id, filial_id: filialDe(c.empresa),
          data_nascimento: c.data_nascimento, fim_experiencia: c.fim_experiencia, responsavel: c.responsavel };
        const row = { ...Object.fromEntries(Object.entries(cheio).filter(([, v]) => v != null && v !== "")), ...(c.cnh_ear ? { cnh_ear: true } : {}), ativo: c.ativo } as TablesInsert<"sgg_colaboradores">;
        let id = (c.cpf && porCpf.get(c.cpf)) || porNome.get(norm(c.nome)) || null;
        if (id) {
          // Quem já tem filial continua nela (troca de filial é feita no cadastro).
          if (filialAtual.get(id)) delete (row as Record<string, unknown>).filial_id;
          const { error } = await supabase.from("sgg_colaboradores").update(row).eq("id", id);
          if (error) throw error;
          atualizados++;
        } else {
          const { data, error } = await supabase.from("sgg_colaboradores").insert(row).select("id").single();
          if (error) throw error;
          id = data.id; novos++;
        }
        for (const d of c.docs) {
          const k = `${id}|${d.tipo}|${d.emissao}|${d.validade}`;
          if (ja.has(k)) continue;
          ja.add(k);
          docsRows.push({ escopo: "colaborador", tipo: d.tipo, colaborador_id: id!, emissao: d.emissao, validade: d.validade, resultado: d.resultado ?? null, observacoes: `Importado de ${lido.arquivo}` });
        }
      };
      // 10 por vez: rápido sem sobrecarregar o servidor.
      for (let i = 0; i < lido.colaboradores.length; i += 10) await Promise.all(lido.colaboradores.slice(i, i + 10).map(processar));
      for (let i = 0; i < docsRows.length; i += 500) {
        const { error } = await supabase.from("sgg_documentos").insert(docsRows.slice(i, i + 500));
        if (error) throw error;
        nDocs += Math.min(500, docsRows.length - i);
      }
      toast.success(`${novos} novos, ${atualizados} atualizados, ${nDocs} documentos. ${comContrato} ligados a contrato${semContrato ? `, ${semContrato} só com o nome do tomador` : ""}.`);
      qc.invalidateQueries({ queryKey: ["sgg-colaboradores"] });
      qc.invalidateQueries({ queryKey: ["sgg-docs"] });
      qc.invalidateQueries({ queryKey: ["sgg-painel"] });
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro na importação.");
    } finally {
      setEnviando(false);
    }
  }

  const totalDocs = lido?.colaboradores.reduce((s, c) => s + c.docs.length, 0) ?? 0;

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Importar colaboradores por planilha</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Colunas aceitas: Nome, CPF, Função/Cargo, Matrícula, Situação, Empresa, Tomador, Data nascimento, Venc. prorrogação (fim da experiência), Responsável, Contrato, Admissão, CNH, Categoria CNH, EAR, Validade CNH e as datas de ASO, toxicológico, curso coletivo, direção defensiva, NR 06, primeiros socorros e integração.
            Coluna com "Validade"/"Vencimento" é lida como validade; as demais como data de realização (a validade é calculada). Quem já existe (mesmo CPF ou nome) é atualizado.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={baixarModelo}><Download className="mr-1 h-4 w-4" />Baixar modelo</Button>
            <Input type="file" accept=".xlsx,.xlsm" className="max-w-xs" onChange={(e) => { const f = e.target.files?.[0]; if (f) ler(f); }} />
          </div>
          {lido && (
            <div className="space-y-2 rounded-md border border-border p-3">
              <div><b>{lido.colaboradores.length}</b> colaboradores e <b>{totalDocs}</b> documentos encontrados em {lido.nome}.</div>
              <div className="max-h-48 overflow-y-auto text-xs">
                {lido.colaboradores.slice(0, 200).map((c, i) => <div key={i}>{c.nome} · {c.funcao ?? "—"}{c.tomador && ` · ${c.tomador}`}{!c.ativo && " · inativo"} · {c.docs.map((d) => d.tipo).join(", ") || "sem datas de ASO/treinamento"}</div>)}
              </div>
              {lido.erros.length > 0 && (
                <div className="max-h-32 overflow-y-auto rounded bg-warning/15 p-2 text-xs">
                  {lido.erros.map((e, i) => <div key={i}>Linha {e.linha}: {e.msg}</div>)}
                </div>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={confirmar} disabled={!lido || !lido.colaboradores.length || enviando}>{enviando ? "Importando…" : "Importar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
