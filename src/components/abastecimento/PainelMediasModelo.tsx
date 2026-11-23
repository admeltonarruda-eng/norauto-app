import { produtoPadrao } from "@/lib/produto-padrao";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { brl, num } from "@/components/frota/data";
import { Button } from "@/components/ui/button";
import { FileDown } from "lucide-react";
import { toast } from "sonner";
import { alertasVariacaoContratos, LIMITES_VARIACAO_PADRAO, type LimitesVariacao, variacaoContratos, type PontoEvolucao, evolucaoPorContrato, mediasPorContrato, evolucaoMensalMotorista, rankingPorMotorista, alertasConsumoModelo, LIMITE_DESVIO_MODELO, compararPeriodos, linhaDoTempoPlaca, rankingPorModelo, type Variacao } from "@/lib/ranking-modelos";
import { gerarPdfContratos, gerarPdfMedias, gerarPdfMotoristas } from "@/lib/ranking-modelos-export";
import { buscaTemPlaca } from "@/lib/placa";
const dataBR = (d: string) => new Date(d + "T12:00").toLocaleDateString("pt-BR");

type Lanc = { id: string; placa: string; veiculo_id: string | null; data: string; litros: number; valor_total: number; km: number | null; combustivel: string | null; posto: string | null; motorista: string | null };
type Veic = { id: string; placa: string; modelo: string | null; contract_id?: string | null };

const medalha = ["🥇", "🥈", "🥉"];

export function PainelMediasModelo({ lancs, veiculos, periodo }: { lancs: Lanc[]; veiculos: Veic[]; periodo: string }) {
  const veic = useMemo(() => new Map(veiculos.map((v) => [v.id, v])), [veiculos]);
  const modeloDe = (id: string | null) => (id && veic.get(id)?.modelo?.trim()) || "Sem modelo";
  const rank = useMemo(() => rankingPorModelo(lancs, modeloDe), [lancs, veic]); // eslint-disable-line react-hooks/exhaustive-deps
  const comKml = rank.filter((r) => r.kml != null);
  const melhor = comKml[0]?.kml ?? 0;
  const maxLitrosMes = Math.max(1, ...rank.map((r) => r.litrosMes));
  const geral = comKml.length ? comKml.reduce((s, r) => s + r.km, 0) / comKml.reduce((s, r) => s + r.km / (r.kml as number), 0) : null;
  const corVs = (k: number | null, ref: number | null) => (k == null || ref == null ? "bg-muted" : k >= ref * 1.05 ? "bg-success" : k >= ref * 0.85 ? "bg-warning" : "bg-destructive");
  const cor = (k: number | null) => corVs(k, geral);

  const placas = useMemo(() => [...new Set(lancs.map((a) => a.placa))].sort(), [lancs]);
  const [busca, setBusca] = useState("");
  const filtradas = placas.filter((p) => !busca || buscaTemPlaca(p, busca));
  const [placa, setPlaca] = useState("");
  const sel = placa && placas.includes(placa) ? placa : (filtradas[0] ?? "");
  const linha = useMemo(() => linhaDoTempoPlaca(lancs.filter((a) => a.placa === sel)), [lancs, sel]);
  const kmls = linha.map((l) => l.kml).filter((k): k is number => k != null);
  const mediaPlaca = (() => { const r = linha.filter((l) => l.kml != null); const km = r.reduce((s, l) => s + (l.rodado ?? 0), 0); const lt = r.reduce((s, l) => s + Number(l.litros), 0); return lt ? km / lt : null; })();
  const maxK = Math.max(1, ...kmls);
  const modeloSel = linha[0] ? modeloDe(linha[0].veiculo_id) : "—";
  const mediaModelo = rank.find((r) => r.modelo === modeloSel)?.kml ?? null;

  const meses = useMemo(() => [...new Set(lancs.map((a) => a.data.slice(0, 7)))].sort(), [lancs]);
  const [mesA, setMesA] = useState(""); const [mesB, setMesB] = useState("");
  const mA = mesA || meses[meses.length - 2] || meses[0] || ""; const mB = mesB || meses[meses.length - 1] || "";
  const comp = useMemo(() => (mA && mB ? compararPeriodos(lancs, { ini: `${mA}-01`, fim: `${mA}-31` }, { ini: `${mB}-01`, fim: `${mB}-31` }, modeloDe) : null), [lancs, mA, mB, veic]); // eslint-disable-line react-hooks/exhaustive-deps
  const alertas = useMemo(() => alertasConsumoModelo(lancs, modeloDe), [lancs, veic]); // eslint-disable-line react-hooks/exhaustive-deps
  const [motIni, setMotIni] = useState(""); const [motFim, setMotFim] = useState(""); const [motBusca, setMotBusca] = useState(""); const [motSel, setMotSel] = useState("");
  const motPeriodo = motIni || motFim ? { ini: motIni ? `${motIni}-01` : "0000-01-01", fim: motFim ? `${motFim}-31` : "9999-12-31" } : undefined;
  const motoristasTodos = useMemo(() => rankingPorMotorista(lancs, modeloDe, motPeriodo), [lancs, veic, motIni, motFim]); // eslint-disable-line react-hooks/exhaustive-deps
  const motoristas = motoristasTodos.filter((m) => !motBusca || m.motorista.toLowerCase().includes(motBusca.trim().toLowerCase()));
  const motAtual = motoristas.find((m) => m.motorista === motSel) ?? motoristas[0];
  const evolucao = useMemo(() => (motAtual ? evolucaoMensalMotorista(motAtual) : []), [motAtual]);
  const rotuloMot = `${motIni || motFim ? `Período: ${motIni ? rotMesG(motIni) : "início"} a ${motFim ? rotMesG(motFim) : "hoje"}` : periodo}${motBusca ? ` · Busca: "${motBusca}"` : ""}`;
  const [gerando, setGerando] = useState(false);
  const [gIni, setGIni] = useState(""); const [gFim, setGFim] = useState(""); const [gContrato, setGContrato] = useState(""); const [gComp, setGComp] = useState<"periodo" | "mesAnterior" | "ambos">("periodo");
  const [nomesContratos, setNomesContratos] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    import("@/integrations/supabase/client").then(({ supabase }) => supabase.from("contracts").select("id,numero_contrato,contratada")).then(({ data }) =>
      setNomesContratos(new Map((data ?? []).map((c) => [c.id, [c.contratada, c.numero_contrato].filter(Boolean).join(" · ")]))));
  }, []);
  const [limites, setLimites] = useState<LimitesVariacao>(LIMITES_VARIACAO_PADRAO);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem("limites-variacao-contrato") ?? "null"); if (v) setLimites({ ...LIMITES_VARIACAO_PADRAO, ...v }); } catch { /* padrão */ } }, []);
  const mudarLimite = (k: keyof LimitesVariacao, v: string) => { const x = { ...limites, [k]: Math.max(0, Number(v.replace(",", ".")) || 0) }; setLimites(x); localStorage.setItem("limites-variacao-contrato", JSON.stringify(x)); };
  const alertasContrato = useMemo(() => {
    const contratoDe = (id: string | null) => (id && veic.get(id)?.contract_id) || null;
    const base = gIni || gFim ? lancs.filter((a) => a.data >= (gIni ? `${gIni}-01` : "0000") && a.data <= (gFim ? `${gFim}-31` : "9999")) : motPeriodo ? lancs.filter((a) => a.data >= motPeriodo.ini && a.data <= motPeriodo.fim) : lancs;
    const ev = evolucaoPorContrato(base, modeloDe, contratoDe, "mes");
    const modos: ("periodo" | "mesAnterior")[] = gComp === "ambos" ? ["mesAnterior", "periodo"] : [gComp];
    const vistos = new Set<string>();
    return modos.flatMap((m) => alertasVariacaoContratos(variacaoContratos(ev, m), limites).map((a) => ({ ...a, modo: m })))
      .filter((a) => (!gContrato || a.contractId === gContrato) && !vistos.has(a.contractId) && !!vistos.add(a.contractId));
  }, [lancs, veic, gIni, gFim, motIni, motFim, gComp, gContrato, limites]); // eslint-disable-line react-hooks/exhaustive-deps
  const contratosFrota = useMemo(() => [...new Set(veiculos.map((v) => v.contract_id).filter((c): c is string => !!c))].sort((a, b) => (nomesContratos.get(a) ?? "").localeCompare(nomesContratos.get(b) ?? "")), [veiculos, nomesContratos]);
  const baixarMot = async (detalhado: boolean) => {
    setGerando(true);
    try {
      const blob = await gerarPdfMotoristas({ periodo: rotuloMot, ranking: motoristas, detalhado });
      const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url;
      a.download = detalhado ? "motoristas-detalhado.pdf" : "motoristas-resumo.pdf"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e) { toast.error(`Não foi possível gerar o PDF: ${(e as Error).message}`); } finally { setGerando(false); }
  };
  const baixarContratos = async () => {
    setGerando(true);
    try {
      const nomes = nomesContratos;
      const lista = motPeriodo ? lancs.filter((a) => a.data >= motPeriodo.ini && a.data <= motPeriodo.fim) : lancs;
      const contratoDe = (id: string | null) => (id && veic.get(id)?.contract_id) || null;
      const grupos = mediasPorContrato(lista, modeloDe, contratoDe).filter((g) => !gContrato || g.contractId === gContrato);
      // Gráficos: período próprio (De/até dos gráficos) e, com contrato escolhido, só ele (sem a página da frota toda)
      const listaG = gIni || gFim ? lancs.filter((a) => a.data >= (gIni ? `${gIni}-01` : "0000") && a.data <= (gFim ? `${gFim}-31` : "9999")) : lista;
      const so = (m: Map<string, PontoEvolucao[]>) => { if (gContrato) for (const k of [...m.keys()]) if (k !== gContrato) m.delete(k); return m; };
      const periodoGraficos = gIni || gFim ? `Gráficos de ${gIni ? rotMesG(gIni) : "início"} a ${gFim ? rotMesG(gFim) : "hoje"}` : undefined;
      const blob = await gerarPdfContratos({ periodo: rotuloMot.split(" · Busca")[0]!, grupos, comparacao: gComp, limites, ...(periodoGraficos ? { periodoGraficos } : {}),
        evolucaoMes: so(evolucaoPorContrato(listaG, modeloDe, contratoDe, "mes")), evolucaoAno: so(evolucaoPorContrato(listaG, modeloDe, contratoDe, "ano")), nomeContrato: (id) => (id ? nomes.get(id) ?? "Contrato" : "Sem contrato") });
      const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "medias-por-contrato.pdf"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e) { toast.error(`Não foi possível gerar o PDF: ${(e as Error).message}`); } finally { setGerando(false); }
  };
  const corInd = (i: number | null) => (i == null ? "bg-muted" : i >= 100 ? "bg-success" : i >= 85 ? "bg-warning" : "bg-destructive");
  const baixar = async (comRanking: boolean, comHist: boolean) => {
    setGerando(true);
    try {
      const vSel = comHist && sel ? lancs.find((a) => a.placa === sel)?.veiculo_id : null;
      const blob = await gerarPdfMedias({ periodo, contractId: (vSel && veic.get(vSel)?.contract_id) || null, ...(comRanking ? { ranking: rank, alertas } : {}), ...(comHist && sel ? { historico: { placa: sel, modelo: modeloSel, mediaPlaca, mediaModelo, linhas: linha } } : {}) });
      const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url;
      a.download = comHist && !comRanking ? `historico-${sel}.pdf` : "ranking-modelos.pdf"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e) { toast.error(`Não foi possível gerar o PDF: ${(e as Error).message}`); } finally { setGerando(false); }
  };
  const rotMes = (m: string) => (m ? new Date(`${m}-15T12:00`).toLocaleDateString("pt-BR", { month: "short", year: "numeric" }) : "—");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline" disabled={gerando || !rank.length} onClick={() => baixar(true, false)}><FileDown className="mr-1 h-4 w-4" />PDF do ranking</Button>
        <Button size="sm" variant="outline" disabled={gerando || !sel} onClick={() => baixar(false, true)}><FileDown className="mr-1 h-4 w-4" />PDF do veículo</Button>
        <Button size="sm" disabled={gerando || !rank.length} onClick={() => baixar(true, true)}><FileDown className="mr-1 h-4 w-4" />PDF completo</Button>
        <Button size="sm" disabled={gerando || !lancs.length} onClick={baixarContratos}><FileDown className="mr-1 h-4 w-4" />PDF por contrato</Button>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
        <span>PDF por contrato — gráficos de</span>
        <NativeSelect className="w-32" value={gIni} onChange={(e) => setGIni(e.target.value)} aria-label="Mês inicial dos gráficos"><option value="">Início</option>{meses.map((m) => <option key={m} value={m}>{rotMesG(m)}</option>)}</NativeSelect>
        <span>até</span>
        <NativeSelect className="w-32" value={gFim} onChange={(e) => setGFim(e.target.value)} aria-label="Mês final dos gráficos"><option value="">Hoje</option>{meses.map((m) => <option key={m} value={m}>{rotMesG(m)}</option>)}</NativeSelect>
        <NativeSelect className="w-56" value={gContrato} onChange={(e) => setGContrato(e.target.value)} aria-label="Contrato"><option value="">Todos os contratos</option>{contratosFrota.map((c) => <option key={c} value={c}>{nomesContratos.get(c) ?? "Contrato"}</option>)}</NativeSelect>
        <NativeSelect className="w-60" value={gComp} onChange={(e) => setGComp(e.target.value as typeof gComp)} aria-label="Comparação do resumo"><option value="periodo">Resumo: primeiro × último mês</option><option value="mesAnterior">Resumo: último × mês anterior</option><option value="ambos">Resumo: as duas comparações</option></NativeSelect>
      </div>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold">Alertas de variação por contrato</h3>
            <p className="text-xs text-muted-foreground">Usa o período, o contrato e a comparação escolhidos acima. Também vão para o PDF por contrato.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1">Índice acima de <Input className="h-8 w-16" inputMode="decimal" value={String(limites.indicePontos)} onChange={(e) => mudarLimite("indicePontos", e.target.value)} aria-label="Limite do índice em pontos" /> pts</label>
            <label className="flex items-center gap-1">km/l acima de <Input className="h-8 w-16" inputMode="decimal" value={String(limites.kmlPct)} onChange={(e) => mudarLimite("kmlPct", e.target.value)} aria-label="Limite do km/l em %" /> %</label>
          </div>
        </div>
        {alertasContrato.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum contrato passou dos limites.</p> : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {alertasContrato.map((a) => (
              <div key={a.contractId} className={`rounded-md border-l-4 p-3 text-sm ${a.queda ? "border-destructive bg-destructive/10" : "border-success bg-success/10"}`}>
                <div className="font-medium">{nomesContratos.get(a.contractId) ?? (a.contractId ? "Contrato" : "Sem contrato")}</div>
                <div className={a.queda ? "text-destructive" : "text-success"}>{a.queda ? "▼ Queda" : "▲ Alta"}: {a.motivos.join(" · ")}</div>
                <div className="text-xs text-muted-foreground">{a.modo === "mesAnterior" ? "Último × mês anterior" : "Primeiro × último mês"} · {rotMesG(a.de)} → {rotMesG(a.ate)}</div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card className="space-y-3 p-4">
        <div>
          <div className="font-semibold">Alertas de consumo fora da média do modelo</div>
          <p className="text-xs text-muted-foreground">Veículos com km/l mais de {LIMITE_DESVIO_MODELO}% abaixo (vermelho) ou acima (amarelo, possível erro de km ou litros) da média do próprio modelo. Só modelos com 2 ou mais veículos.</p>
        </div>
        {!alertas.length ? <p className="text-sm text-muted-foreground">Nenhum veículo fora da faixa no período.</p> : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {alertas.map((a) => (
              <button key={a.placa} type="button" onClick={() => { setBusca(""); setPlaca(a.placa); }} className={`rounded-md border-l-4 border p-2 text-left text-sm ${a.tipo === "abaixo" ? "border-l-destructive bg-destructive/5" : "border-l-warning bg-warning/5"}`}>
                <div className="flex items-center justify-between gap-2"><b>{a.placa}</b><Badge variant={a.tipo === "abaixo" ? "destructive" : "outline"} className={a.tipo === "acima" ? "border-warning text-warning" : ""}>{a.pct > 0 ? "+" : ""}{num(a.pct, 1)}%</Badge></div>
                <div className="text-xs text-muted-foreground">{a.modelo}</div>
                <div className="text-xs">{num(a.kml, 2)} km/l × modelo {num(a.kmlModelo, 2)} km/l · {a.tipo === "abaixo" ? "consumo muito alto" : "consumo muito baixo"}</div>
              </button>))}
          </div>)}
      </Card>

      <Card className="space-y-3 p-4">
        <div>
          <div className="font-semibold">Ranking por modelo — da melhor para a pior média</div>
          <p className="text-xs text-muted-foreground">{periodo}. Verde: acima da média geral{geral ? ` (${num(geral, 2)} km/l)` : ""}; amarelo: até 15% abaixo; vermelho: mais de 15% abaixo.</p>
        </div>
        {!rank.length && <p className="text-sm text-muted-foreground">Sem abastecimentos no período.</p>}
        <div className="space-y-2">
          {rank.map((r, i) => (
            <div key={r.modelo} className="rounded-md border p-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <span className="w-8 text-center">{r.kml != null && i < 3 ? medalha[i] : `${i + 1}º`}</span>
                  <span>{r.modelo}</span>
                  <Badge variant="outline">{r.veiculos} veículo(s)</Badge>
                </div>
                <div className="text-right"><div className="text-lg font-bold">{r.kml == null ? "—" : `${num(r.kml, 2)} km/l`}</div><div className="text-xs text-muted-foreground">Arla {r.kmlArla == null ? "—" : `${num(r.kmlArla, 0)} km/L`}</div></div>
              </div>
              <div className="mt-1 h-2 rounded bg-muted"><div className={`h-2 rounded ${cor(r.kml)}`} style={{ width: `${r.kml && melhor ? (r.kml / melhor) * 100 : 0}%` }} /></div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div><span className="text-muted-foreground">Volume total</span><br /><b>{num(r.litros, 0)} L</b></div>
                <div><span className="text-muted-foreground">Média por mês</span><br /><b>{num(r.litrosMes, 0)} L</b> <span className="text-muted-foreground">({r.meses} mês/meses)</span>
                  <div className="mt-1 h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${(r.litrosMes / maxLitrosMes) * 100}%` }} /></div></div>
                <div><span className="text-muted-foreground">Km rodado</span><br /><b>{r.km ? num(r.km) : "—"}</b></div>
                <div><span className="text-muted-foreground">Gasto</span><br /><b>{brl(r.valor)}</b> · {r.abastecimentos} abast.</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="font-semibold">Ranking por motorista</div>
            <p className="text-xs text-muted-foreground">Índice 100 = consumo na média dos modelos que o motorista dirigiu. Verde ≥100, amarelo 85–99, vermelho abaixo de 85.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={gerando || !motoristas.length} onClick={() => baixarMot(false)}><FileDown className="mr-1 h-4 w-4" />PDF resumo</Button>
            <Button size="sm" variant="outline" disabled={gerando || !motoristas.length} onClick={() => baixarMot(true)}><FileDown className="mr-1 h-4 w-4" />PDF detalhado</Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs text-muted-foreground">De</span>
          <NativeSelect className="w-36" value={motIni} onChange={(e) => setMotIni(e.target.value)} aria-label="Mês inicial"><option value="">Início</option>{meses.map((m) => <option key={m} value={m}>{rotMesG(m)}</option>)}</NativeSelect>
          <span className="text-xs text-muted-foreground">até</span>
          <NativeSelect className="w-36" value={motFim} onChange={(e) => setMotFim(e.target.value)} aria-label="Mês final"><option value="">Hoje</option>{meses.map((m) => <option key={m} value={m}>{rotMesG(m)}</option>)}</NativeSelect>
          <Input className="w-48" placeholder="Buscar motorista" value={motBusca} onChange={(e) => setMotBusca(e.target.value)} />
          <span className="text-xs text-muted-foreground">{motoristas.length} motorista(s) · os PDFs usam este filtro</span>
        </div>
        {!motoristas.length && <p className="text-sm text-muted-foreground">Nenhum motorista no filtro.</p>}
        <div className="space-y-1">
          {motoristas.slice(0, 10).map((m, i) => (
            <button type="button" key={m.motorista} onClick={() => setMotSel(m.motorista)} className={`flex w-full items-center gap-2 rounded px-1 text-left text-sm ${motAtual?.motorista === m.motorista ? "bg-accent" : ""}`}>
              <span className="w-8 text-center">{m.indice != null && i < 3 ? medalha[i] : `${i + 1}º`}</span>
              <span className="w-40 truncate sm:w-56">{m.motorista}</span>
              <div className="h-2 flex-1 rounded bg-muted"><div className={`h-2 rounded ${corInd(m.indice)}`} style={{ width: `${Math.min(100, ((m.indice ?? 0) / 150) * 100)}%` }} /></div>
              <b className="w-10 text-right">{m.indice == null ? "—" : num(m.indice, 0)}</b>
              <span className="hidden w-32 text-right text-xs text-muted-foreground sm:block">{m.kml == null ? "—" : `${num(m.kml, 2)} km/l`} · {m.abastecimentos} abast.</span>
            </button>))}
          {motoristas.length > 10 && <p className="text-xs text-muted-foreground">Mais {motoristas.length - 10} motorista(s) nos PDFs — use a busca para achar.</p>}
        </div>
        {motAtual && (
          <div className="space-y-2 rounded-md border p-3">
            <div className="text-sm font-semibold">Evolução mensal — {motAtual.motorista}</div>
            <div className="flex h-28 items-end gap-1">
              {evolucao.map((e) => (
                <div key={e.mes} className="flex flex-1 flex-col items-center gap-1" title={`${rotMesG(e.mes)}: índice ${e.indice == null ? "—" : num(e.indice, 0)}`}>
                  <span className="text-[10px]">{e.indice == null ? "—" : num(e.indice, 0)}</span>
                  <div className={`w-full rounded-t ${corInd(e.indice)}`} style={{ height: `${Math.min(100, ((e.indice ?? 0) / 150) * 100)}%` }} />
                  <span className="text-[10px] text-muted-foreground">{rotMesG(e.mes)}</span>
                </div>))}
            </div>
            <div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">Abast.</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">km/l</TableHead><TableHead className="text-right">Índice</TableHead><TableHead className="text-right">Vs mês anterior</TableHead></TableRow></TableHeader>
              <TableBody>{evolucao.map((e) => (
                <TableRow key={e.mes}>
                  <TableCell className="text-xs">{rotMesG(e.mes)}</TableCell>
                  <TableCell className="text-right text-xs">{e.abastecimentos}</TableCell>
                  <TableCell className="text-right text-xs">{num(e.litros, 0)}</TableCell>
                  <TableCell className="text-right text-xs">{e.kml == null ? "—" : num(e.kml, 2)}</TableCell>
                  <TableCell className="text-right text-xs">{e.indice == null ? "—" : num(e.indice, 0)}</TableCell>
                  <TableCell className="text-right text-xs">{e.variacao == null ? "—" : <span className={e.variacao >= 0 ? "text-success" : e.variacao >= -10 ? "text-warning" : "text-destructive"}>{e.variacao >= 0 ? "▲ +" : "▼ "}{num(e.variacao, 0)}</span>}</TableCell>
                </TableRow>))}
              </TableBody>
            </Table></div>
          </div>)}
      </Card>

      <Card className="space-y-3 p-4">
        <div>
          <div className="font-semibold">Comparação entre períodos — mudança no consumo médio</div>
          <p className="text-xs text-muted-foreground">Maiores quedas de km/l aparecem primeiro. Verde: melhorou; amarelo: caiu até 10%; vermelho: caiu mais de 10%.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <NativeSelect className="w-36" value={mA} onChange={(e) => setMesA(e.target.value)} aria-label="Período anterior">{meses.map((m) => <option key={m} value={m}>{rotMes(m)}</option>)}</NativeSelect>
          <span>×</span>
          <NativeSelect className="w-36" value={mB} onChange={(e) => setMesB(e.target.value)} aria-label="Período atual">{meses.map((m) => <option key={m} value={m}>{rotMes(m)}</option>)}</NativeSelect>
        </div>
        {comp && <div className="grid gap-4 lg:grid-cols-2"><TabelaVar titulo="Por modelo" col="Modelo" itens={comp.modelos} a={rotMes(mA)} b={rotMes(mB)} /><TabelaVar titulo="Por veículo" col="Placa" itens={comp.veiculos} a={rotMes(mA)} b={rotMes(mB)} sub /></div>}
      </Card>

      <Card className="space-y-3 p-4">
        <div className="font-semibold">Média por veículo — todos os abastecimentos do período</div>
        <div className="flex flex-wrap gap-2">
          <Input className="w-40" placeholder="Buscar placa" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <NativeSelect className="w-48" value={sel} onChange={(e) => setPlaca(e.target.value)} aria-label="Placa">
            {filtradas.map((p) => <option key={p} value={p}>{p}</option>)}
          </NativeSelect>
        </div>
        {sel && (
          <>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Mini l="Modelo" v={modeloSel} />
              <Mini l="Média do veículo" v={mediaPlaca == null ? "—" : `${num(mediaPlaca, 2)} km/l`} />
              <Mini l="Média do modelo" v={mediaModelo == null ? "—" : `${num(mediaModelo, 2)} km/l`} />
              <Mini l="Abastecimentos" v={`${linha.length} · ${num(linha.reduce((s, l) => s + Number(l.litros), 0), 0)} L`} />
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Produto</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Km</TableHead><TableHead className="text-right">Rodado</TableHead><TableHead className="w-40">km/l</TableHead><TableHead>Posto</TableHead></TableRow></TableHeader>
                <TableBody>
                  {[...linha].reverse().map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="text-xs">{dataBR(l.data)}</TableCell>
                      <TableCell className="text-xs">{produtoPadrao(l.combustivel) ?? "—"}</TableCell>
                      <TableCell className="text-right text-xs">{num(Number(l.litros), 1)}</TableCell>
                      <TableCell className="text-right text-xs">{brl(Number(l.valor_total))}</TableCell>
                      <TableCell className="text-right text-xs">{l.km == null ? "—" : num(l.km)}</TableCell>
                      <TableCell className="text-right text-xs">{l.rodado == null ? "—" : num(l.rodado)}</TableCell>
                      <TableCell className="text-xs">
                        {l.kml == null ? "—" : (
                          <div className="flex items-center gap-2"><b className="w-10">{num(l.kml, 2)}</b>
                            <div className="h-2 flex-1 rounded bg-muted"><div className={`h-2 rounded ${corVs(l.kml, mediaModelo)}`} style={{ width: `${(l.kml / maxK) * 100}%` }} /></div></div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{l.posto ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-muted-foreground">O km/l de cada abastecimento é o km rodado desde o anterior ÷ litros colocados. Cor da barra compara com a média do modelo. Arla e aditivos não entram no km/l.</p>
          </>
        )}
      </Card>
    </div>
  );
}

function rotMesG(m: string) { return new Date(`${m}-15T12:00`).toLocaleDateString("pt-BR", { month: "short", year: "numeric" }); }

function Mini({ l, v }: { l: string; v: string }) {
  return <div className="rounded-md border p-2"><div className="text-xs text-muted-foreground">{l}</div><div className="font-semibold">{v}</div></div>;
}

function TabelaVar({ titulo, col, itens, a, b, sub }: { titulo: string; col: string; itens: Variacao[]; a: string; b: string; sub?: boolean }) {
  const [todos, setTodos] = useState(false);
  const lista = todos ? itens : itens.slice(0, 15);
  const cor = (p: number | null) => (p == null ? "secondary" : p >= 0 ? "default" : p >= -10 ? "outline" : "destructive");
  return (
    <div>
      <div className="mb-1 text-sm font-semibold">{titulo}</div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>{col}</TableHead><TableHead className="text-right">{a}</TableHead><TableHead className="text-right">{b}</TableHead><TableHead className="text-right">Variação</TableHead></TableRow></TableHeader>
        <TableBody>{lista.map((v) => (
          <TableRow key={v.chave}>
            <TableCell className="text-xs"><b>{v.chave}</b>{sub && <div className="text-muted-foreground">{v.modelo}</div>}</TableCell>
            <TableCell className="text-right text-xs">{v.kmlA == null ? "—" : num(v.kmlA, 2)}</TableCell>
            <TableCell className="text-right text-xs">{v.kmlB == null ? "—" : num(v.kmlB, 2)}</TableCell>
            <TableCell className="text-right text-xs">{v.pct == null ? <span className="text-muted-foreground">Sem base</span> : <Badge variant={cor(v.pct)} className={v.pct >= -10 && v.pct < 0 ? "border-warning text-warning" : ""}>{v.pct > 0 ? "+" : ""}{num(v.pct, 1)}%</Badge>}</TableCell>
          </TableRow>))}
        </TableBody>
      </Table></div>
      {itens.length > 15 && <Button variant="link" size="sm" onClick={() => setTodos(!todos)}>{todos ? "Mostrar menos" : `Mostrar todos (${itens.length})`}</Button>}
    </div>
  );
}
