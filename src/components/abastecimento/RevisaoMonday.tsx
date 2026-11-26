import { Fragment, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { formatoAmbiguo } from "@/lib/formato-ambiguo";
import { buscaTemPlaca } from "@/lib/placa";
import { confirmar } from "@/components/Confirmar";
import { AJUSTES_KEY, useAjustesPrecos } from "./RevisaoPrecos";
import { useServerFn } from "@tanstack/react-start";
import { importarCuponsMondayAgora } from "@/lib/abastecimento-precos.functions";
import { atualizarTotaisAbastecimento } from "./atualizar-totais";
import { ConferenciaCupons } from "./ConferenciaCupons";
import { tipoAvisoCupons } from "./aviso-cupons";

type Linha = { id: string; data: string; placa: string; motorista: string | null; litros: number; valor_total: number; combustivel: string | null; filial_id: string | null };
const MONDAY_KEY = ["abastecimento-monday-revisao"];
const fd = (d: string) => d.split("-").reverse().join("/");
const L = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} L`;
const R = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 });
const PL = (l: number, v: number) => (l > 0 ? `R$ ${(v / l).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}/L` : "—");
const numBR = (s: string) => Number(s.trim().replace(/\./g, "").replace(",", "."));

/** Revisão dos lançamentos do Monday com litros/valor em formato duvidoso: compara original × sugestão e corrige ou confirma (pelo mesmo registro de correções, com desfazer). */
export function RevisaoMonday() {
  const qc = useQueryClient();
  const aj = useAjustesPrecos();
  const q = useQuery({
    queryKey: MONDAY_KEY,
    queryFn: async () => {
      const desde = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
      const out: Linha[] = [];
      for (let f = 0; ; f += 1000) {
        const { data, error } = await supabase.from("frota_abastecimentos").select("id,data,placa,motorista,litros,valor_total,combustivel,filial_id").eq("origem", "monday").gte("data", desde).order("data", { ascending: false }).range(f, f + 999);
        if (error) throw error;
        out.push(...((data ?? []) as Linha[]));
        if (!data || data.length < 1000) return out;
      }
    },
  });
  const decididos = useMemo(() => new Set((aj.data ?? []).filter((a) => a.status === "aplicada" || a.status === "mantido").map((a) => a.abastecimento_id)), [aj.data]);
  const [busca, setBusca] = useState("");
  const ambiguos = useMemo(() => (q.data ?? []).filter((l) => !decididos.has(l.id)).flatMap((l) => { const f = formatoAmbiguo(l); return f ? [{ l, f }] : []; }), [q.data, decididos]);
  // Lançamentos corretos já existentes (outra origem) com os mesmos dados da sugestão: a linha já está corrigida, não precisa de pessoa.
  const datas = useMemo(() => [...new Set(ambiguos.filter((x) => x.f.sugestao).map((x) => x.l.data))].sort(), [ambiguos]);
  const iguais = useQuery({
    queryKey: [...MONDAY_KEY, "ja-corrigidos", datas.join(",")],
    enabled: datas.length > 0,
    queryFn: async () => {
      const out: { id: string; placa: string; data: string; litros: number; valor_total: number }[] = [];
      for (let i = 0; i < datas.length; i += 100) {
        const { data, error } = await supabase.from("frota_abastecimentos").select("id,placa,data,litros,valor_total").in("data", datas.slice(i, i + 100)).limit(5000);
        if (error) throw error;
        out.push(...((data ?? []) as typeof out));
      }
      return out;
    },
  });
  const jaCorrigido = useMemo(() => {
    const set = new Set<string>();
    for (const { l, f } of ambiguos) {
      if (!f.sugestao) continue;
      if ((iguais.data ?? []).some((o) => o.id !== l.id && o.placa === l.placa && o.data === l.data && Math.abs(Number(o.litros) - f.sugestao!.litros) < 0.01 && Math.abs(Number(o.valor_total) - f.sugestao!.valor_total) < 0.01)) set.add(l.id);
    }
    return set;
  }, [ambiguos, iguais.data]);
  const itens = useMemo(() => ambiguos.filter(({ l }) => !jaCorrigido.has(l.id))
    .filter(({ l }) => !busca || buscaTemPlaca(l.placa, busca) || (l.motorista ?? "").toLowerCase().includes(busca.trim().toLowerCase())), [ambiguos, jaCorrigido, busca]);
  const pag = usePaginacao(itens);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id: string; litros: string; valor: string } | null>(null);
  const atualizar = () => { void qc.invalidateQueries({ queryKey: AJUSTES_KEY }); void qc.invalidateQueries({ queryKey: MONDAY_KEY }); void qc.invalidateQueries(); };

  const corrigir = async (l: Linha, litros: number, valor: number, motivo: string) => {
    if (!(litros > 0) || !(valor > 0)) return toast.error("Informe litros e valor maiores que zero.");
    setOcupado(l.id);
    const { error } = await supabase.rpc("abastecimento_ajustar", { _id: l.id, _litros: litros, _valor: valor, _combustivel: null as unknown as string, _excluir: false, _regra: "formato_monday", _motivo: motivo, _confianca: "media" });
    setOcupado(null);
    if (error) return toast.error(error.message);
    setEdit(null); toast.success("Corrigido. Já entra nas médias; dá para desfazer em \"Correções feitas\"."); atualizar();
  };
  const confirmar = async (l: Linha) => {
    setOcupado(l.id);
    const { error } = await supabase.rpc("abastecimento_manter", { _id: l.id, _motivo: "Monday: conferido no cupom, litros e valor estão certos" });
    setOcupado(null);
    if (error) return toast.error(error.message);
    toast.success("Confirmado como certo. Passa a contar nas médias."); atualizar();
  };

  return (<div className="space-y-4">
    <CuponsMonday />
    <ConferenciaCupons />
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-semibold">Revisão do Monday — litros e valores duvidosos ({itens.length})</h3>
          <p className="text-xs text-muted-foreground">Só aparecem as linhas que o robô não conseguiu resolver. Ficam fora das médias até você corrigir ou confirmar.</p>
          {jaCorrigido.size > 0 && <p className="text-xs text-success">{jaCorrigido.size} linha(s) já estão 100% atualizadas: o lançamento correto já existe no sistema, por isso não aparecem aqui.</p>}
        </div>
        <Input className="h-9 w-56" placeholder="Buscar placa ou motorista" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      {q.isLoading || aj.isLoading ? <Carregando /> : !itens.length ? <EstadoVazio texto="Nenhum lançamento do Monday aguardando revisão." dica="Novos casos aparecem aqui depois da sincronização diária do Monday." /> : (<>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Motorista</TableHead>
              <TableHead>Original</TableHead><TableHead>Sugestão</TableHead><TableHead>Motivo</TableHead><TableHead className="text-right">Ação</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {pag.itens.map(({ l, f }) => (
                <TableRow key={l.id}>
                  <TableCell>{fd(l.data)}</TableCell>
                  <TableCell className="font-medium">{l.placa}</TableCell>
                  <TableCell>{l.motorista ?? "—"}</TableCell>
                  <TableCell className="text-destructive">{L(Number(l.litros))}<br />{R(Number(l.valor_total))}<br /><span className="text-xs">{PL(Number(l.litros), Number(l.valor_total))}</span></TableCell>
                  <TableCell className="text-success">{f.sugestao ? <>{L(f.sugestao.litros)}<br />{R(f.sugestao.valor_total)}<br /><span className="text-xs">{PL(f.sugestao.litros, f.sugestao.valor_total)}</span></> : <span className="text-muted-foreground">Sem sugestão — conferir cupom</span>}</TableCell>
                  <TableCell className="max-w-xs text-xs text-muted-foreground">{f.motivo}</TableCell>
                  <TableCell className="text-right">
                    {edit?.id === l.id ? (
                      <div className="flex flex-col items-end gap-1">
                        <Input className="h-8 w-28" inputMode="decimal" aria-label="Litros" placeholder="Litros" value={edit.litros} onChange={(e) => setEdit({ ...edit, litros: e.target.value })} />
                        <Input className="h-8 w-28" inputMode="decimal" aria-label="Valor" placeholder="Valor R$" value={edit.valor} onChange={(e) => setEdit({ ...edit, valor: e.target.value })} />
                        <div className="flex gap-1">
                          <Button size="sm" disabled={ocupado === l.id} onClick={() => corrigir(l, numBR(edit.litros), numBR(edit.valor), "Monday: corrigido manualmente conforme cupom")}>Salvar</Button>
                          <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-1">
                        {f.sugestao && <Button size="sm" disabled={ocupado === l.id} onClick={() => corrigir(l, f.sugestao!.litros, f.sugestao!.valor_total, `Monday: ${f.motivo}`)}>Aplicar sugestão</Button>}
                        <Button size="sm" variant="outline" disabled={ocupado === l.id} onClick={() => setEdit({ id: l.id, litros: String(f.sugestao?.litros ?? l.litros).replace(".", ","), valor: String(f.sugestao?.valor_total ?? l.valor_total).replace(".", ",") })}>Editar</Button>
                        <Button size="sm" variant="ghost" disabled={ocupado === l.id} onClick={() => confirmar(l)}>Está certo</Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Paginacao {...(pag as ReturnType<typeof usePaginacao<unknown>>)} />
      </>)}
    </Card>
    <HistoricoMonday aoMudar={atualizar} />
  </div>);
}

type Reg = { id: string; abastecimento_id: string | null; placa: string | null; data: string | null; litros_orig: number | null; valor_orig: number | null; litros_novo: number | null; valor_novo: number | null;
  status: string; motivo: string; criado_por: string | null; criado_em: string; decidido_por: string | null; decidido_em: string | null };
const ST: Record<string, { t: string; c: string }> = { aplicada: { t: "Corrigido", c: "text-success" }, mantido: { t: "Confirmado — está certo", c: "text-success" }, desfeita: { t: "Desfeito", c: "text-muted-foreground" }, superada: { t: "Corrigido no Monday", c: "text-muted-foreground" }, substituida: { t: "Substituído", c: "text-muted-foreground" } };
const dh = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

/** Histórico das correções/confirmações dos lançamentos do Monday (lido do registro de correções; desfazer usa a mesma função auditada). */
function HistoricoMonday({ aoMudar }: { aoMudar: () => void }) {
  const q = useQuery({
    queryKey: [...AJUSTES_KEY, "monday-historico"],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_abastecimento_ajustes")
        .select("id,abastecimento_id,placa,data,litros_orig,valor_orig,litros_novo,valor_novo,status,motivo,criado_por,criado_em,decidido_por,decidido_em")
        .eq("origem", "monday").ilike("motivo", "Monday:%").order("criado_em", { ascending: false }).limit(2000);
      if (error) throw error;
      const regs = (data ?? []) as Reg[];
      const ids = [...new Set(regs.flatMap((r) => [r.criado_por, r.decidido_por]).filter((x): x is string => !!x))];
      const nomes = new Map<string, string>();
      if (ids.length) { const { data: p } = await supabase.from("profiles").select("id,full_name,email").in("id", ids); (p ?? []).forEach((x) => nomes.set(x.id, x.full_name || x.email || "Usuário")); }
      const abIds = [...new Set(regs.map((r) => r.abastecimento_id).filter((x): x is string => !!x))];
      const motoristas = new Map<string, string | null>();
      for (let i = 0; i < abIds.length; i += 200) {
        const { data: a } = await supabase.from("frota_abastecimentos").select("id,motorista").in("id", abIds.slice(i, i + 200));
        (a ?? []).forEach((x) => motoristas.set(x.id, x.motorista));
      }
      return { regs, nomes, motoristas };
    },
  });
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const regsBusca = (q.data?.regs ?? []).filter((r) => {
    if (busca && !buscaTemPlaca(r.placa ?? "", busca)) return false;
    const dia = r.criado_em ? new Date(r.criado_em).toLocaleDateString("sv-SE") : "";
    if (de && dia < de) return false;
    if (ate && dia > ate) return false;
    return true;
  });
  const conta = (st: string) => regsBusca.filter((r) => r.status === st).length;
  const lista = filtro === "todos" ? regsBusca : regsBusca.filter((r) => r.status === filtro);
  const pag = usePaginacao(lista);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const nome = (id: string | null) => (id ? q.data?.nomes.get(id) ?? "Usuário" : "Robô");
  const desfazer = async (r: Reg) => {
    if (!await confirmar(`Desfazer esta ${r.status === "mantido" ? "confirmação" : "correção"} da placa ${r.placa}?\n\nO lançamento volta para ${L(Number(r.litros_orig))} e ${R(Number(r.valor_orig))} e retorna à revisão. O histórico é preservado.`)) return;
    setOcupado(r.id);
    const { error } = await supabase.rpc("abastecimento_desfazer_ajuste", { _ajuste: r.id });
    setOcupado(null);
    if (error) return toast.error(error.message);
    toast.success("Desfeito. O lançamento voltou para a revisão."); void q.refetch(); aoMudar();
  };
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-semibold">Histórico das correções do Monday ({lista.length})</h3>
          <p className="text-xs text-muted-foreground">Valores anteriores e novos, quem fez e quando. Desfazer devolve o valor original e o lançamento volta para a revisão.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-muted-foreground">De<Input type="date" className="h-9 w-40" value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label className="text-xs text-muted-foreground">Até<Input type="date" className="h-9 w-40" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
          {(de || ate) && <Button size="sm" variant="ghost" onClick={() => { setDe(""); setAte(""); }}>Limpar datas</Button>}
          <Input className="h-9 w-48" placeholder="Buscar placa" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {([["todos", "Todos", regsBusca.length], ["aplicada", "Correções", conta("aplicada")], ["mantido", "Confirmações", conta("mantido")], ["desfeita", "Desfeitos", conta("desfeita")], ["superada", "Corrigidos no Monday", conta("superada")]] as const).map(([k, t, n]) => (
          <Button key={k} size="sm" variant={filtro === k ? "default" : "outline"} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{t} ({n})</Button>
        ))}
      </div>
      {q.isLoading ? <Carregando /> : !lista.length ? <EstadoVazio texto={filtro === "todos" ? "Nenhuma correção feita ainda." : "Nenhum registro neste filtro."} dica="As correções e confirmações da revisão acima aparecem aqui." /> : (<>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Quando</TableHead><TableHead>Placa / data</TableHead><TableHead>Antes</TableHead><TableHead>Depois</TableHead><TableHead>Quem</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Ação</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {pag.itens.map((r) => {
                const lo = Number(r.litros_orig), vo = Number(r.valor_orig);
                const ln = r.status === "mantido" ? lo : Number(r.litros_novo ?? lo), vn = r.status === "mantido" ? vo : Number(r.valor_novo ?? vo);
                const st = ST[r.status] ?? { t: r.status, c: "" };
                return (
                  <Fragment key={r.id}><TableRow>
                    <TableCell className="text-xs">{dh(r.criado_em)}</TableCell>
                    <TableCell><span className="font-medium">{r.placa ?? "—"}</span><br /><span className="text-xs text-muted-foreground">{r.data ? fd(r.data) : "—"}</span></TableCell>
                    <TableCell className="text-xs">{L(lo)}<br />{R(vo)}<br />{PL(lo, vo)}</TableCell>
                    <TableCell className="text-xs">{r.status === "mantido" ? <span className="text-muted-foreground">sem alteração</span> : <>{L(ln)}<br />{R(vn)}<br />{PL(ln, vn)}</>}</TableCell>
                    <TableCell className="text-xs">{nome(r.criado_por)}{r.status === "desfeita" && <><br /><span className="text-muted-foreground">desfeito por {nome(r.decidido_por)} em {dh(r.decidido_em)}</span></>}</TableCell>
                    <TableCell className={`text-xs font-medium ${st.c}`}>{st.t}</TableCell>
                    <TableCell className="space-x-1 whitespace-nowrap text-right"><Button size="sm" variant="ghost" aria-expanded={aberto === r.id} onClick={() => setAberto(aberto === r.id ? null : r.id)}>{aberto === r.id ? "Ocultar" : "Detalhes"}</Button>{(r.status === "aplicada" || r.status === "mantido") && <Button size="sm" variant="outline" disabled={ocupado === r.id} onClick={() => desfazer(r)}>Desfazer</Button>}</TableCell>
                  </TableRow>
                  {aberto === r.id && (
                    <TableRow className="bg-muted/40"><TableCell colSpan={7}>
                      <dl className="grid gap-2 text-sm sm:grid-cols-3">
                        <div><dt className="text-xs text-muted-foreground">Motorista</dt><dd className="font-medium">{q.data?.motoristas.get(r.abastecimento_id ?? "") || "—"}</dd></div>
                        <div><dt className="text-xs text-muted-foreground">Data do abastecimento</dt><dd className="font-medium">{r.data ? fd(r.data) : "—"}</dd></div>
                        <div><dt className="text-xs text-muted-foreground">Registrado em</dt><dd>{dh(r.criado_em)} por {nome(r.criado_por)}</dd></div>
                        <div className="sm:col-span-3"><dt className="text-xs text-muted-foreground">Motivo da correção</dt><dd>{(r.motivo ?? "").replace(/^Monday:\s*/, "") || "—"}</dd></div>
                      </dl>
                    </TableCell></TableRow>
                  )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Paginacao {...(pag as ReturnType<typeof usePaginacao<unknown>>)} />
      </>)}
    </Card>
  );
}

/** Traz do monday as fotos/PDF dos cupons para os lançamentos sem foto — depois dá para conferir o cupom com o lançamento. */
function CuponsMonday() {
  const qc = useQueryClient();
  const importar = useServerFn(importarCuponsMondayAgora);
  const [ocupado, setOcupado] = useState(false);
  const rodar = async () => {
    setOcupado(true);
    try {
      const r = await importar();
      toast[tipoAvisoCupons(r.falhas)](`${r.anexados} cupom(ns) trazido(s) do Monday · ${r.sem_anexo} sem anexo lá${r.falhas ? ` · ${r.falhas} falha(s)` : ""}. ${r.falhas > 0 ? "Importação parcial: tente novamente os cupons pendentes." : "Clique de novo para o próximo lote."}`);
      atualizarTotaisAbastecimento(qc);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível trazer os cupons."); }
    setOcupado(false);
  };
  return <Card className="flex flex-wrap items-center justify-between gap-2 p-4">
    <div><h3 className="font-semibold">Fotos dos cupons do Monday</h3><p className="text-xs text-muted-foreground">O robô diário traz a foto da nota anexada no Monday para cada lançamento. Use o botão para trazer agora (60 por vez).</p></div>
    <Button size="sm" disabled={ocupado} onClick={rodar}>{ocupado ? "Trazendo…" : "Trazer cupons agora"}</Button>
  </Card>;
}
