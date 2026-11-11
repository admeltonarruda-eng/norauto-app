import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFrotaVeiculos } from "@/components/frota/data";
import { useFilial } from "@/hooks/use-filial";
import { normPlaca, placaValida, placasParecidas } from "@/lib/placa";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { autoCorrigirPlacasAgora } from "@/lib/placa-autocorrecao.functions";

type CorrecaoRow = { placa_origem: string; placa_correta: string | null; motivo: string | null; origem: string; confianca: number | null; evidencias: unknown; rejeitada: boolean; created_at: string };
const evid = (e: unknown): string[] => (e && typeof e === "object" && Array.isArray((e as { evidencias?: unknown }).evidencias) ? (e as { evidencias: string[] }).evidencias : []);

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fd = (d: string) => d.split("-").reverse().join("/");
const ORIGEM: Record<string, string> = { planilha_sharepoint: "Planilha SharePoint", fatura_posto: "Fatura do posto", motorista: "Motorista (QR)", manual: "Manual" };

type Grupo = { placa: string; qtd: number; litros: number; valor: number; de: string; ate: string; origens: string[]; motoristas: string[]; postos: string[] };

/** Lançamentos de abastecimento cuja placa não está na frota: mostra quais são e permite corrigir a placa (fica lembrado). */
export function SemVeiculoDialog({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const frota = useFrotaVeiculos();
  const { ativa, trocar } = useFilial();
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["abast-sem-veiculo"],
    enabled: aberto,
    queryFn: async () => {
      const [{ data, error }, { data: corr, error: e2 }] = await Promise.all([
        supabase.from("frota_abastecimentos").select("placa,data,litros,valor_total,origem,motorista,posto").is("veiculo_id", null).order("data").limit(5000),
        supabase.from("frota_placa_correcoes").select("placa_origem,placa_correta,motivo,origem,confianca,evidencias,rejeitada,created_at").order("created_at", { ascending: false }),
      ]);
      if (error) throw error;
      if (e2) throw e2;
      const m = new Map<string, Grupo>();
      for (const a of data ?? []) {
        const p = normPlaca(a.placa) || "(sem placa)";
        const g = m.get(p) ?? { placa: p, qtd: 0, litros: 0, valor: 0, de: a.data, ate: a.data, origens: [], motoristas: [], postos: [] };
        g.qtd++; g.litros += Number(a.litros); g.valor += Number(a.valor_total); g.ate = a.data > g.ate ? a.data : g.ate; g.de = a.data < g.de ? a.data : g.de;
        if (!g.origens.includes(a.origem)) g.origens.push(a.origem);
        if (a.motorista && !g.motoristas.includes(a.motorista)) g.motoristas.push(a.motorista);
        if (a.posto && !g.postos.includes(a.posto)) g.postos.push(a.posto);
        m.set(p, g);
      }
      const lista = (corr ?? []) as CorrecaoRow[];
      return { grupos: [...m.values()].sort((a, b) => b.qtd - a.qtd), correcoes: new Map(lista.filter((c) => !c.rejeitada).map((c) => [c.placa_origem, c])), lista };
    },
  });
  const veiculos = frota.data ?? [];
  const daFrota = useMemo(() => new Set(veiculos.map((v) => v.placa)), [veiculos]);

  const autoFn = useServerFn(autoCorrigirPlacasAgora);
  const [auto, setAuto] = useState(false);
  const rodou = useRef(false);
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["abast-sem-veiculo"] });
    qc.invalidateQueries({ queryKey: ["frota-abastecimentos"] });
    qc.invalidateQueries({ queryKey: ["aprovacao-posto"] });
    invalidarVeiculos(qc);
  };
  const corrigirAuto = async (silencioso = false) => {
    setAuto(true);
    try {
      const r = await autoFn();
      if (r.corrigidas.length) toast.success(`Corrigidas automaticamente: ${r.corrigidas.map((c) => `${c.origem} → ${c.correta}`).join(", ")}.`);
      else if (!silencioso) toast.info(r.sugestoes ? `Nenhuma placa com evidência suficiente para corrigir sozinha; ${r.sugestoes} ficam como sugestão para você conferir.` : "Nenhuma placa nova para corrigir.");
      if (r.corrigidas.length) atualizar();
    } catch (e) {
      if (!silencioso) toast.error(e instanceof Error ? e.message : "Falha na correção automática.");
    } finally { setAuto(false); }
  };
  // Ao abrir, o sistema já tenta corrigir sozinho as placas novas.
  useEffect(() => {
    if (aberto && !rodou.current) { rodou.current = true; void corrigirAuto(true); }
    if (!aberto) rodou.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);
  const desfazer = async (origem: string) => {
    setSalvando(origem);
    const { data, error } = await supabase.rpc("desfazer_correcao_placa", { _origem: origem });
    setSalvando(null);
    if (error) return toast.error(error.message);
    toast.success(`Correção de ${origem} desfeita${data ? ` (${data} lançamento(s) voltaram a ficar sem veículo)` : ""}. O sistema não vai repetir essa correção sozinho.`);
    atualizar();
  };

  const corrigir = async (origem: string, correta: string | null) => {
    const c = correta ? normPlaca(correta) : null;
    if (correta !== null && !c) return toast.error("Informe a placa correta.");
    if (c && !daFrota.has(c)) return toast.error(`A placa ${c} não está na frota${ativa ? ` da filial ${ativa.nome}` : ""}. Cadastre o veículo antes.`);
    setSalvando(origem);
    const { data, error } = await supabase.rpc("corrigir_placa_abastecimentos", {
      _origem: origem, _correta: c as string, _motivo: c ? `Placa ${origem} corrigida para ${c}` : "Não é veículo da frota",
    });
    setSalvando(null);
    if (error) return toast.error(error.message);
    toast.success(c ? `${data} lançamento(s) de ${origem} passaram para ${c}. As próximas sincronizações também.` : `${origem} marcado como fora da frota.`);
    atualizar();
  };

  const grupos = q.data?.grupos ?? [];
  const pend = grupos.filter((g) => !(q.data?.correcoes.get(g.placa) && q.data.correcoes.get(g.placa)!.placa_correta === null));
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader><DialogTitle>Lançamentos com placa fora da frota</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">
          Estes abastecimentos têm uma placa que não existe no cadastro de veículos (geralmente digitação errada na planilha). As placas já estão no padrão sem "-".
          Escolha a placa correta para vincular — a correção fica guardada e vale para as próximas sincronizações. A planilha original não é alterada.
        </p>
        {ativa && (
          <div className="flex flex-wrap items-center gap-2 rounded border border-destructive/40 bg-destructive/5 p-2 text-sm">
            Com a filial <b>{ativa.nome}</b> no topo, só aparecem lançamentos e veículos dessa filial.
            <Button size="sm" variant="outline" onClick={() => trocar(null)}>Mostrar todas as filiais</Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={auto} onClick={() => corrigirAuto()}>{auto ? "Analisando o histórico…" : "Corrigir automaticamente"}</Button>
          <span className="text-xs text-muted-foreground">
            O sistema compara cada placa desconhecida com os veículos de placa parecida: evolução do hodômetro, motorista que costuma abastecer e posto.
            Só corrige sozinho quando tudo aponta para um único veículo; roda também a cada sincronização da planilha e importação de fatura.
          </span>
        </div>
        {q.error && <p className="text-sm text-destructive">{(q.error as Error).message}</p>}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Placa no lançamento</TableHead><TableHead className="text-right">Lanç.</TableHead><TableHead>Período</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Origem / motorista / posto</TableHead><TableHead>Corrigir para</TableHead></TableRow></TableHeader>
            <TableBody>{grupos.map((g) => {
              const corr = q.data?.correcoes.get(g.placa);
              const sug = placasParecidas(g.placa, veiculos);
              const foraFrota = corr && corr.placa_correta === null;
              return (
                <TableRow key={g.placa} className={foraFrota ? "opacity-60" : ""}>
                  <TableCell className="font-semibold">{g.placa}{!placaValida(g.placa) && <Badge variant="secondary" className="ml-1">não é placa</Badge>}</TableCell>
                  <TableCell className="text-right text-xs">{g.qtd}</TableCell>
                  <TableCell className="text-xs">{fd(g.de)}{g.ate !== g.de ? ` a ${fd(g.ate)}` : ""}</TableCell>
                  <TableCell className="text-right text-xs">{g.litros.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</TableCell>
                  <TableCell className="text-right text-xs">{brl(g.valor)}</TableCell>
                  <TableCell className="text-xs">{g.origens.map((o) => ORIGEM[o] ?? o).join(", ")}<div className="text-muted-foreground">{[...g.motoristas.slice(0, 2), ...g.postos.slice(0, 1)].join(" · ")}</div></TableCell>
                  <TableCell>
                    {foraFrota ? <span className="text-xs text-muted-foreground">Marcado como fora da frota <button className="underline" onClick={() => desfazer(g.placa)}>desfazer</button></span> : (
                      <div className="flex flex-wrap items-center gap-1">
                        {sug.map((v) => (
                          <Button key={v.placa} size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={salvando === g.placa} onClick={() => corrigir(g.placa, v.placa)}>
                            {v.placa}{!v.ativo ? " (inativo)" : ""}
                          </Button>
                        ))}
                        <Input className="h-7 w-24 text-xs" placeholder="Outra placa" value={escolha[g.placa] ?? ""} onChange={(e) => setEscolha({ ...escolha, [g.placa]: e.target.value })} />
                        <Button size="sm" className="h-7 px-2 text-xs" disabled={salvando === g.placa || !escolha[g.placa]} onClick={() => corrigir(g.placa, escolha[g.placa])}>Vincular</Button>
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={salvando === g.placa} onClick={() => corrigir(g.placa, null)}>Não é da frota</Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {!q.isLoading && !grupos.length && <TableRow><TableCell colSpan={7} className="text-sm text-muted-foreground">Nenhum lançamento com placa fora da frota.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
        {!!q.data?.lista.length && (
          <div className="space-y-1">
            <h4 className="text-sm font-semibold">Correções que o sistema já aprendeu</h4>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Placa lida</TableHead><TableHead>Corrigida para</TableHead><TableHead>Como</TableHead><TableHead>Por quê</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>{q.data.lista.map((c) => (
                  <TableRow key={c.placa_origem} className={c.rejeitada ? "opacity-60" : ""}>
                    <TableCell className="font-semibold">{c.placa_origem}</TableCell>
                    <TableCell>{c.placa_correta ?? "Fora da frota"}</TableCell>
                    <TableCell className="text-xs">
                      {c.rejeitada ? <Badge variant="outline">Desfeita — não repete</Badge>
                        : c.origem === "automatica" ? <Badge>Automática{c.confianca != null ? ` · ${Math.round(Number(c.confianca))}%` : ""}</Badge>
                        : <Badge variant="secondary">Confirmada por usuário</Badge>}
                    </TableCell>
                    <TableCell className="max-w-md text-xs text-muted-foreground">{evid(c.evidencias).join(" ") || c.motivo || "—"}</TableCell>
                    <TableCell>{!c.rejeitada && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={salvando === c.placa_origem} onClick={() => desfazer(c.placa_origem)}>Desfazer</Button>}</TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            </div>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{pend.length} placa(s) pendente(s). Botões com placa = sugestões da frota com 1 caractere diferente (ex.: I↔J, 4↔9). Confira antes de vincular.</p>
      </DialogContent>
    </Dialog>
  );
}
