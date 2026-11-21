import { useMemo, useState } from "react";
import { useQuery as useQueryCrit } from "@tanstack/react-query";
import { criteriosRelatorioLocacao, bloqueiaLoc, type ImportacaoAnterior } from "@/lib/relatorio-locacao-criterios";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFiliais, useFilial } from "@/hooks/use-filial";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import {
  COMO_LABEL, dadosCadastro, gruposDeContrato, lerRelatorioLocacao, observacoesDoRelatorio, observacoesLiberado, planejarImportacao, resumoPlano,
  type AliasRef, type ContratoRef, type LinhaLocacao, type VeiculoRef,
} from "@/lib/relatorio-locacao";

const SEM = "__sem__";
const fd = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const num = (n: number) => n.toLocaleString("pt-BR");

async function todosVeiculos() {
  const out: VeiculoRef[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("manut_veiculos")
      .select("id,placa,modelo,contract_id,filial_id,km_atual,ativo,observacoes").order("id").range(from, from + 999);
    if (error) throw new Error(`Não foi possível ler a frota: ${error.message}`);
    out.push(...((data ?? []) as VeiculoRef[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function lerPlanilha(file: File): Promise<unknown[][]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const raws = wb.worksheets.map((ws) => {
    const raw: unknown[][] = [];
    ws.eachRow({ includeEmpty: true }, (row) => {
      const arr: unknown[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => { arr[col - 1] = cell.value ?? ""; });
      raw.push(arr);
    });
    return raw;
  });
  return raws.find((r) => r.slice(0, 30).some((l) => l.some((c) => String(c ?? "").trim().toLowerCase() === "contrato comercial"))) ?? raws[0] ?? [];
}

/** Importa o relatório "Veículos por contrato de locação" da locadora: revisa tudo na tela e grava numa única operação. */
export function ImportarRelatorioLocacao() {
  const qc = useQueryClient();
  const filiais = useFiliais();
  const { ativa, trocar } = useFilial();
  const [arquivo, setArquivo] = useState("");
  const [linhas, setLinhas] = useState<LinhaLocacao[] | null>(null);
  const [ignoradas, setIgnoradas] = useState(0);
  const [veiculos, setVeiculos] = useState<VeiculoRef[]>([]);
  const [lendo, setLendo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [escolhas, setEscolhas] = useState<Record<string, string | null>>({});
  const [semTroca, setSemTroca] = useState<Set<string>>(new Set());
  const [semNovo, setSemNovo] = useState<Set<string>>(new Set());
  const [filialNovo, setFilialNovo] = useState<Record<string, string>>({});
  const [transferir, setTransferir] = useState<Set<string>>(new Set());
  const [liberar, setLiberar] = useState<Set<string>>(new Set());
  const [filtro, setFiltro] = useState("todas");
  const [busca, setBusca] = useState("");
  const [confirmaDiv, setConfirmaDiv] = useState(false);
  const anteriores = useQueryCrit({ queryKey: ["frota-locacao-importacoes-criterios"], queryFn: async () => {
    const { data, error } = await supabase.from("frota_locacao_importacoes").select("data_relatorio, qtd_linhas, created_at").order("created_at", { ascending: false }).limit(6);
    if (error) throw error; return (data ?? []) as ImportacaoAnterior[];
  } });

  const contratos = useQuery({
    queryKey: ["locacao-contratos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts").select("id,numero_contrato,cod_sap,contratada,cnpj,status").order("contratada");
      if (error) throw error;
      return (data ?? []) as ContratoRef[];
    },
  });
  const aliases = useQuery({
    queryKey: ["locacao-aliases"],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_locacao_aliases").select("cliente_cnpj,contrato_comercial,contract_id");
      if (error) throw error;
      return (data ?? []) as AliasRef[];
    },
  });

  const plano = useMemo(() => linhas && contratos.data && aliases.data
    ? planejarImportacao(linhas, veiculos, contratos.data, aliases.data, filiais.data ?? [], escolhas) : null,
  [linhas, veiculos, contratos.data, aliases.data, filiais.data, escolhas]);
  const grupos = useMemo(() => (plano ? gruposDeContrato(plano) : []), [plano]);
  const resumo = plano ? resumoPlano(plano) : null;
  const achados = useMemo(() => plano && contratos.data ? criteriosRelatorioLocacao({ plano, grupos, contratos: contratos.data, arquivo, anteriores: anteriores.data ?? [], hoje: new Date().toISOString().slice(0, 10) }) : [], [plano, grupos, contratos.data, arquivo, anteriores.data]);
  const bloqueado = bloqueiaLoc(achados) && !confirmaDiv;
  const ctr = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, c])), [contratos.data]);
  const ctrNome = (id: string | null) => { const c = id ? ctr.get(id) : null; return c ? `${c.contratada} · ${c.numero_contrato ?? "s/ nº"}` : "—"; };
  const filNome = (id: string | null) => filiais.data?.find((f) => f.id === id)?.nome ?? "—";

  const abrir = async (file: File) => {
    setLendo(true);
    try {
      const [raw, vs] = await Promise.all([lerPlanilha(file), todosVeiculos()]);
      const r = lerRelatorioLocacao(raw);
      setArquivo(file.name); setVeiculos(vs); setLinhas(r.linhas); setIgnoradas(r.ignoradas);
      setEscolhas({}); setSemTroca(new Set()); setSemNovo(new Set()); setFilialNovo({}); setTransferir(new Set()); setLiberar(new Set()); setConfirmaDiv(false);
      toast.success(`${r.linhas.length} veículo(s) lidos do relatório.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally { setLendo(false); }
  };

  const toggle = (s: Set<string>, set: (x: Set<string>) => void, k: string) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); set(n); };

  const confirmar = async () => {
    if (!plano || !linhas) return;
    if (bloqueado) return toast.error("Há divergências na validação cruzada: confira e marque a confirmação antes de gravar.");
    const novosSemFilial = plano.itens.filter((i) => i.acao === "novo" && !semNovo.has(i.l.placa) && !(filialNovo[i.l.placa] ?? i.filialRelatorio));
    if (novosSemFilial.length) return toast.error(`Escolha a filial dos veículos novos: ${novosSemFilial.map((i) => i.l.placa).join(", ")}.`);
    setSalvando(true);
    try {
      const itens = plano.itens.filter((i) => i.acao === "atualizar" || (i.acao === "novo" && !semNovo.has(i.l.placa))).map((i) => ({
        veiculo_id: i.veiculo?.id ?? null,
        placa: i.l.placa,
        modelo: [i.l.montadora.replace(/\s*\(.*\)$/, ""), i.l.modelo].filter(Boolean).join(" "),
        filial_id: i.veiculo ? null : (filialNovo[i.l.placa] ?? i.filialRelatorio),
        contract_id: i.mudaContrato && semTroca.has(i.l.placa) ? null : i.contratoNovo,
        km: i.l.km, km_em: i.l.kmEm,
        observacoes: observacoesDoRelatorio(i.veiculo?.observacoes ?? null, i.l, plano.dataRelatorio),
        locacao_contrato: i.l.contratoLocacao || null,
        locacao_contrato_comercial: i.l.contratoComercial || null,
        locacao_cliente_cnpj: i.l.cnpjCliente || null,
        locacao_inicio: i.l.inicio,
        ...dadosCadastro(i.l),
      }));
      const novosAliases = grupos.filter((g) => g.chave in escolhas && escolhas[g.chave]).map((g) => ({
        cliente_cnpj: g.cnpj.replace(/\D/g, ""), contrato_comercial: g.chave.split("|")[1], contract_id: escolhas[g.chave],
      }));
      const lib = plano.foraDoRelatorio.filter((v) => liberar.has(v.id)).map((v) => ({ veiculo_id: v.id, observacoes: observacoesLiberado(v.observacoes) }));
      const pendencias = grupos.filter((g) => !g.contract_id).map((g) => ({ cliente: g.cliente, cnpj: g.cnpj, contrato: g.contratoComercial, veiculos: g.qtd }));
      const { data, error } = await supabase.rpc("importar_relatorio_locacao", {
        p_import: { arquivo_nome: arquivo, data_relatorio: plano.dataRelatorio, qtd_linhas: linhas.length, qtd_sem_contrato: resumo?.semContrato ?? 0, pendencias },
        p_itens: itens, p_aliases: novosAliases, p_liberar: lib,
      });
      if (error) throw error;
      const r = data as { atualizados: number; novos: number; vinculados: number; trocas: number; km: number; liberados: number; nao_gravados: string[] };
      // Histórico do km informado no relatório (por veículo e mês), base da cobrança de km.
      const leituras = plano.itens.filter((i) => i.acao !== "duplicada" && i.l.km != null && i.l.km > 0 && (i.l.kmEm ?? plano.dataRelatorio))
        .map((i) => ({ placa: i.l.placa, veiculo_id: i.veiculo?.id ?? null, filial_id: i.veiculo?.filial_id ?? filialNovo[i.l.placa] ?? i.filialRelatorio,
          data_leitura: i.l.kmEm ?? plano.dataRelatorio, competencia: (i.l.kmEm ?? plano.dataRelatorio).slice(0, 7), km: i.l.km!, arquivo_nome: arquivo, data_relatorio: plano.dataRelatorio }))
        .filter((x): x is typeof x & { filial_id: string } => !!x.filial_id);
      for (let k = 0; k < leituras.length; k += 500) {
        const { error: ek } = await supabase.from("frota_locacao_km_leituras").upsert(leituras.slice(k, k + 500), { onConflict: "placa,data_leitura,km", ignoreDuplicates: true });
        if (ek) { toast.error(`Histórico de km do relatório não gravado: ${ek.message}`); break; }
      }
      // Transferências de filial só pela função auditada.
      const falhas: string[] = [];
      for (const i of plano.itens.filter((x) => x.filialDiverge && transferir.has(x.l.placa) && x.veiculo && x.filialRelatorio)) {
        const { error: e } = await supabase.rpc("transferir_veiculo", {
          _veiculo: i.veiculo!.id, _destino: i.filialRelatorio!, _motivo: `Relatório de locação ${fd(plano.dataRelatorio)} (${arquivo})`,
          _km: Math.max(i.veiculo!.km_atual, i.l.km ?? 0), _manter_contrato: true,
        });
        if (e) falhas.push(`${i.l.placa}: ${e.message}`);
      }
      invalidarVeiculos(qc);
      qc.invalidateQueries({ queryKey: ["locacao-aliases"] });
      qc.invalidateQueries({ queryKey: ["locacao-importacoes"] });
      qc.invalidateQueries({ queryKey: ["manut-transferencias"] });
      toast.success(`Importado: ${r.atualizados} atualizados, ${r.novos} novos, ${r.vinculados} vinculados a contrato, ${r.trocas} trocas, ${r.km} km atualizados, ${r.liberados} liberados.`);
      if (r.nao_gravados.length) toast.error(`Sem permissão para gravar: ${r.nao_gravados.join(", ")}`);
      if (falhas.length) toast.error(`Transferências não feitas: ${falhas.join("; ")}`);
      setLinhas(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally { setSalvando(false); }
  };

  const b = busca.trim().toUpperCase();
  const lista = (plano?.itens ?? []).filter((i) => {
    if (b && !i.l.placa.includes(b) && !(i.l.nomeFantasia || i.l.razaoSocial).toUpperCase().includes(b) && !i.l.contratoComercial.toUpperCase().includes(b)) return false;
    if (filtro === "sem_contrato") return !i.contratoNovo;
    if (filtro === "ganha") return i.ganhaContrato;
    if (filtro === "troca") return i.mudaContrato;
    if (filtro === "novo") return i.acao === "novo";
    if (filtro === "km") return i.kmSobe;
    if (filtro === "filial") return i.filialDiverge;
    return true;
  });
  const opcoesContrato = (candidatos: string[]) => {
    const todos = contratos.data ?? [];
    return [...todos.filter((c) => candidatos.includes(c.id)), ...todos.filter((c) => !candidatos.includes(c.id))];
  };

  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-4">
        <h3 className="font-semibold">Relatório de veículos por contrato de locação</h3>
        <p className="text-sm text-muted-foreground">
          Envie o Excel exportado do sistema da locadora. O sistema confere cada placa com a frota, vincula o contrato do cliente, sobe o hodômetro
          (nunca desce) e atualiza a situação. Nada é gravado antes de você confirmar. Os vínculos de contrato que você escolher ficam guardados para as próximas importações.
        </p>
        {ativa && (
          <div className="flex flex-wrap items-center gap-2 rounded border border-destructive/40 bg-destructive/5 p-2 text-sm">
            Com a filial <b>{ativa.nome}</b> selecionada no topo, veículos de outras filiais aparecem como "novos".
            <Button size="sm" variant="outline" onClick={() => trocar(null)}>Mostrar todas as filiais</Button>
          </div>
        )}
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted">
          <FileUp className="h-4 w-4" /> {lendo ? "Lendo…" : "Escolher planilha (.xlsx)"}
          <input type="file" accept=".xlsx" className="hidden" disabled={lendo} aria-label="Planilha do relatório de locação"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) abrir(f); }} />
        </label>
      </Card>

      {plano && resumo && (
        <>
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold">{arquivo}</h3>
                <p className="text-xs text-muted-foreground">Data do relatório: {fd(plano.dataRelatorio)} · {num(resumo.linhas)} linhas{ignoradas ? ` · ${ignoradas} linha(s) sem placa válida ignoradas` : ""}</p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setLinhas(null)}>Cancelar</Button>
                <Button onClick={confirmar} disabled={salvando || bloqueado}>{salvando ? "Gravando…" : "Confirmar importação"}</Button>
              </div>
            </div>
            {achados.length > 0 && (
              <div className={`space-y-1 rounded-md border p-3 text-sm ${bloqueiaLoc(achados) ? "border-destructive/50 bg-destructive/5" : "border-warning/50 bg-warning/5"}`} role="alert">
                <p className="font-medium">Validação cruzada (contrato, valores, período, nome do arquivo e histórico)</p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {achados.map((a, i) => <li key={i}><span className="font-medium">{a.nivel === "bloqueia" ? "Conferir" : "Atenção"} · {a.criterio}:</span> {a.motivo}</li>)}
                </ul>
                {bloqueiaLoc(achados) && (
                  <label className="flex items-center gap-2 pt-1"><input type="checkbox" checked={confirmaDiv} onChange={(e) => setConfirmaDiv(e.target.checked)} /> Conferi as divergências e quero importar mesmo assim</label>
                )}
              </div>
            )}
            <FaixaKpis id="components-frota-importarrelatoriolocacao-tsx-216">
              <Kpi l="Encontrados na frota" v={resumo.encontrados} />
              <Kpi l="Veículos novos" v={resumo.novos} />
              <Kpi l="Passam a ter contrato" v={resumo.ganhaContrato} />
              <Kpi l="Trocam de contrato" v={resumo.trocas} />
              <Kpi l="Sem contrato no sistema" v={resumo.semContrato} alerta={resumo.semContrato > 0} />
              <Kpi l="Hodômetro sobe" v={resumo.kmSobe} />
              <Kpi l="Filial diferente" v={resumo.filialDiverge} alerta={resumo.filialDiverge > 0} />
              <Kpi l="Fora do relatório (com contrato)" v={resumo.foraDoRelatorio} alerta={resumo.foraDoRelatorio > 0} />
              <Kpi l="Placas repetidas" v={resumo.duplicadas} />
              <Kpi l="Já vinculados" v={resumo.vinculados - resumo.ganhaContrato} />
            </FaixaKpis>
          </Card>

          <Card className="space-y-2 p-4">
            <h3 className="font-semibold">Contratos do relatório × contratos do sistema</h3>
            <p className="text-xs text-muted-foreground">Confira o contrato de cada cliente. Ao trocar, a escolha fica lembrada para as próximas importações. "Sem contrato" mantém o vínculo atual do veículo.</p>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead>Contrato na locadora</TableHead><TableHead className="text-right">Veículos</TableHead><TableHead>Contrato no sistema</TableHead><TableHead>Como</TableHead></TableRow></TableHeader>
                <TableBody>{grupos.map((g) => (
                  <TableRow key={g.chave} className={g.contract_id ? "" : "bg-destructive/5"}>
                    <TableCell className="text-xs"><div className="font-medium">{g.cliente}</div><div className="text-muted-foreground">{g.cnpj}</div></TableCell>
                    <TableCell className="text-xs">{g.contratoComercial || "—"}</TableCell>
                    <TableCell className="text-right text-xs">{g.qtd}</TableCell>
                    <TableCell>
                      <Select value={g.contract_id ?? SEM} onValueChange={(v) => setEscolhas({ ...escolhas, [g.chave]: v === SEM ? null : v })}>
                        <SelectTrigger className="h-8 w-72 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={SEM}>Sem contrato (manter atual)</SelectItem>
                          {opcoesContrato(g.candidatos).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato ?? "s/ nº"}{c.status && c.status !== "ativo" ? ` (${c.status})` : ""}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="text-xs">{g.contract_id ? (g.chave in escolhas ? "Escolhido agora" : g.como ? COMO_LABEL[g.como] : "—") : <Badge variant="destructive">Sem contrato</Badge>}</TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            </div>
          </Card>

          {resumo.trocas > 0 && (
            <Card className="space-y-2 p-4">
              <h3 className="font-semibold">Veículos que trocam de contrato</h3>
              <p className="text-xs text-muted-foreground">Desmarque para manter o contrato atual.</p>
              {plano.itens.filter((i) => i.mudaContrato).map((i) => (
                <label key={i.l.placa} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={!semTroca.has(i.l.placa)} onCheckedChange={() => toggle(semTroca, setSemTroca, i.l.placa)} />
                  <b>{i.l.placa}</b> {ctrNome(i.contratoAtual)} → <b>{ctrNome(i.contratoNovo)}</b>
                </label>
              ))}
            </Card>
          )}

          {resumo.novos > 0 && (
            <Card className="space-y-2 p-4">
              <h3 className="font-semibold">Veículos que não estão na frota (serão cadastrados)</h3>
              {plano.itens.filter((i) => i.acao === "novo").map((i) => (
                <div key={i.l.placa} className="flex flex-wrap items-center gap-2 text-sm">
                  <Checkbox checked={!semNovo.has(i.l.placa)} onCheckedChange={() => toggle(semNovo, setSemNovo, i.l.placa)} />
                  <b>{i.l.placa}</b> {i.l.modelo} · km {num(i.l.km ?? 0)}
                  <Select value={filialNovo[i.l.placa] ?? i.filialRelatorio ?? ""} onValueChange={(v) => setFilialNovo({ ...filialNovo, [i.l.placa]: v })}>
                    <SelectTrigger className="h-8 w-60 text-xs"><SelectValue placeholder="Filial" /></SelectTrigger>
                    <SelectContent>{(filiais.data ?? []).filter((f) => f.ativo).map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              ))}
            </Card>
          )}

          {resumo.filialDiverge > 0 && (
            <Card className="space-y-2 p-4">
              <h3 className="font-semibold">Filial diferente da locadora</h3>
              <p className="text-xs text-muted-foreground">Marque para transferir (registra a transferência com o motivo "Relatório de locação"). Sem marcar, nada muda.</p>
              {plano.itens.filter((i) => i.filialDiverge).map((i) => (
                <label key={i.l.placa} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={transferir.has(i.l.placa)} onCheckedChange={() => toggle(transferir, setTransferir, i.l.placa)} />
                  <b>{i.l.placa}</b> {filNome(i.veiculo?.filial_id ?? null)} → <b>{filNome(i.filialRelatorio)}</b>
                </label>
              ))}
            </Card>
          )}

          {resumo.foraDoRelatorio > 0 && (
            <Card className="space-y-2 p-4">
              <h3 className="font-semibold">No sistema com contrato, mas fora do relatório</h3>
              <p className="text-xs text-muted-foreground">Podem ter sido devolvidos pelo cliente. Marque para liberar do contrato (volta para disponível).</p>
              {plano.foraDoRelatorio.map((v) => (
                <label key={v.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={liberar.has(v.id)} onCheckedChange={() => toggle(liberar, setLiberar, v.id)} />
                  <b>{v.placa}</b> {v.modelo} · {ctrNome(v.contract_id)}
                </label>
              ))}
            </Card>
          )}

          <Card className="space-y-2 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Input className="max-w-xs" placeholder="Buscar placa, cliente ou contrato" value={busca} onChange={(e) => setBusca(e.target.value)} />
              <Select value={filtro} onValueChange={setFiltro}>
                <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as linhas</SelectItem>
                  <SelectItem value="ganha">Passam a ter contrato</SelectItem>
                  <SelectItem value="troca">Trocam de contrato</SelectItem>
                  <SelectItem value="sem_contrato">Sem contrato no sistema</SelectItem>
                  <SelectItem value="novo">Veículos novos</SelectItem>
                  <SelectItem value="km">Hodômetro sobe</SelectItem>
                  <SelectItem value="filial">Filial diferente</SelectItem>
                </SelectContent>
              </Select>
              <span className="text-xs text-muted-foreground">{lista.length} linha(s)</span>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead>Cliente / contrato locadora</TableHead><TableHead>Contrato no sistema</TableHead><TableHead className="text-right">Km relatório</TableHead><TableHead className="text-right">Km sistema</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
                <TableBody>{lista.slice(0, 400).map((i) => (
                  <TableRow key={`${i.l.linha}`}>
                    <TableCell className="font-semibold">{i.l.placa}</TableCell>
                    <TableCell className="text-xs">{i.l.modelo}</TableCell>
                    <TableCell className="text-xs">{i.l.nomeFantasia || i.l.razaoSocial}<div className="text-muted-foreground">{i.l.contratoComercial} · {i.l.contratoLocacao}</div></TableCell>
                    <TableCell className="text-xs">{i.contratoNovo ? ctrNome(i.contratoNovo) : <span className="text-destructive">sem contrato{i.contratoAtual ? ` (mantém ${ctrNome(i.contratoAtual)})` : ""}</span>}</TableCell>
                    <TableCell className="text-right text-xs">{i.l.km == null ? "—" : num(i.l.km)}</TableCell>
                    <TableCell className="text-right text-xs">{i.veiculo ? num(i.veiculo.km_atual) : "—"}</TableCell>
                    <TableCell className="space-x-1 text-xs">
                      {i.acao === "novo" && <Badge>Novo</Badge>}
                      {i.acao === "duplicada" && <Badge variant="secondary">Repetida</Badge>}
                      {i.ganhaContrato && <Badge variant="secondary">Vincula</Badge>}
                      {i.mudaContrato && <Badge variant="destructive">Troca</Badge>}
                      {i.kmSobe && <Badge variant="outline">Km ↑</Badge>}
                      {i.filialDiverge && <Badge variant="destructive">Filial</Badge>}
                      {i.l.localizacao && i.l.localizacao !== "EM UTILIZAÇÃO" && <Badge variant="outline">{i.l.localizacao}</Badge>}
                    </TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            </div>
          </Card>
        </>
      )}

      <HistoricoImportacoes />
    </div>
  );
}

function Kpi({ l, v, alerta }: { l: string; v: number; alerta?: boolean }) {
  return (
    <div className={`rounded border p-2 ${alerta ? "border-destructive" : ""}`}>
      <div className="text-xs text-muted-foreground">{l}</div>
      <div className="text-lg font-bold text-primary">{num(v)}</div>
    </div>
  );
}

function HistoricoImportacoes() {
  const q = useQuery({
    queryKey: ["locacao-importacoes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_locacao_importacoes").select("*").order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });
  if (!q.data?.length) return null;
  return (
    <Card className="space-y-2 p-4">
      <h3 className="font-semibold">Importações anteriores</h3>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Importado em</TableHead><TableHead>Arquivo</TableHead><TableHead>Relatório de</TableHead><TableHead className="text-right">Linhas</TableHead><TableHead className="text-right">Atualizados</TableHead><TableHead className="text-right">Novos</TableHead><TableHead className="text-right">Vinculados</TableHead><TableHead className="text-right">Trocas</TableHead><TableHead className="text-right">Km</TableHead><TableHead className="text-right">Sem contrato</TableHead></TableRow></TableHeader>
          <TableBody>{q.data.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="text-xs">{new Date(r.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</TableCell>
              <TableCell className="text-xs">{r.arquivo_nome}</TableCell>
              <TableCell className="text-xs">{fd(r.data_relatorio)}</TableCell>
              <TableCell className="text-right text-xs">{r.qtd_linhas}</TableCell>
              <TableCell className="text-right text-xs">{r.qtd_atualizados}</TableCell>
              <TableCell className="text-right text-xs">{r.qtd_novos}</TableCell>
              <TableCell className="text-right text-xs">{r.qtd_vinculados}</TableCell>
              <TableCell className="text-right text-xs">{r.qtd_trocas}</TableCell>
              <TableCell className="text-right text-xs">{r.qtd_km}</TableCell>
              <TableCell className="text-right text-xs" title={(r.pendencias as { cliente: string; contrato: string }[]).map((p) => `${p.cliente} · ${p.contrato}`).join("\n")}>{r.qtd_sem_contrato}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      </div>
    </Card>
  );
}
