import { NOME_ROTULO, ROTULOS, type Rotulo } from "@/lib/revisao-preco/decisao";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Loader2 } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { normProduto } from "@/lib/revisao-preco/referencia-preco";
import { brlValor } from "@/lib/format";
import { ROTULO_ACAO, type Acao } from "@/lib/revisao-preco/decisao";
import { slaRestanteHoras } from "@/lib/revisao-preco/fila";
import { detalheRevisaoFn } from "@/lib/revisao-preco/fila.functions";
import { decidirFluxoAbastecimento } from "@/lib/revisao-preco/avaliacao.functions";
import { fmtSla } from "./FilaRevisao";

type A = { codigo: string; mensagem: string; observado: unknown; esperado: unknown; referencia: string; pontos: number; severidade: string; camada: string; bloqueio_duro: boolean; bloqueio_suave?: boolean; informativo?: boolean };
const br = (d: string) => d.split("-").reverse().join("/");
const v = (x: unknown) => (x == null || x === "" ? "—" : String(x));

export function DetalheRevisao({ id }: { id: string }) {
  const fn = useServerFn(detalheRevisaoFn), fnDecidir = useServerFn(decidirFluxoAbastecimento);
  const q = useQuery({ queryKey: ["rp-detalhe", id], queryFn: async () => JSON.parse(await fn({ data: { avaliacao_id: id } })) as unknown });
  const [acao, setAcao] = useState<Acao>("aprovar"); const [motivo, setMotivo] = useState(""); const [rotulo, setRotulo] = useState<Rotulo | "">(""); const [coment, setComent] = useState("");
  const [anexo, setAnexo] = useState<File | null>(null); const [ocupado, setOcupado] = useState(false);
  const [filialHist, setFilialHist] = useState("");
  const [diasHist, setDiasHist] = useState(90);
  const abq = (q.data as { abastecimento?: Record<string, unknown> } | undefined)?.abastecimento;
  // Período maior que 90 dias: busca só leitura com as regras de acesso do usuário, mesmos critérios (posto + produto).
  const histLongo = useQuery({ enabled: !!abq && diasHist !== 90, queryKey: ["rp-detalhe-hist", id, diasHist], queryFn: async () => {
    const a = abq!, ate = String(a["data"]).slice(0, 10), de = diasHist ? new Date(Date.parse(`${ate}T12:00:00Z`) - diasHist * 864e5).toISOString().slice(0, 10) : "1900-01-01";
    let h = supabase.from("frota_abastecimentos").select("id,data,litros,valor_total,combustivel,filial_id").gte("data", de).lte("data", ate).limit(5000);
    h = a["posto_id"] ? h.eq("posto_id", a["posto_id"] as string) : h.eq("posto", (a["posto"] as string) ?? "");
    const r = await h; if (r.error) throw r.error;
    return (r.data ?? []).filter((x) => normProduto(x.combustivel) === normProduto(a["combustivel"] as string) && Number(x.litros) > 0)
      .map((x) => ({ id: x.id, data: x.data, filial_id: x.filial_id, preco: Math.round((Number(x.valor_total) / Number(x.litros)) * 1000) / 1000 })).sort((x, y) => x.data.localeCompare(y.data));
  } });
  const filiais = useQuery({ queryKey: ["rp-fila-filiais"], queryFn: async () => (await supabase.from("filiais").select("id,nome").order("nome")).data ?? [] });
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (q.error || !q.data) return <p className="text-sm text-destructive">{(q.error as Error)?.message ?? "Não encontrado"}</p>;
  const d = q.data as unknown as { avaliacao: Record<string, unknown>; abastecimento: Record<string, unknown>; detalhe: Record<string, unknown> | null; decisoes: Record<string, unknown>[]; motivos: { codigo: string; descricao: string; exige_anexo: boolean; exige_segundo_aprovador: boolean }[]; historico_preco: { id: string; data: string; preco: number; filial_id?: string | null }[]; veiculo: { id: string; data: string; litros: number; preco: number | null; km: number | null; posto: string | null; kml: number | null; filial_id?: string | null }[]; cupom_url: string | null; eu_lancador: boolean; versao_atual: boolean };
  const av = d.avaliacao, ab = d.abastecimento, det = d.detalhe ?? {};
  const achados = (av["achados"] ?? []) as A[];
  const ref = (av["preco_referencia"] ?? {}) as { preco?: number; nivel_nome?: string; amostra_n?: number };
  const sla = slaRestanteHoras(av["created_at"] as string, av["prazo_sla_horas"] as number | null);
  const nomeFilial = (fid: string | null | undefined) => (filiais.data ?? []).find((x) => x.id === fid)?.nome ?? "sem filial";
  const filiaisHist = [...new Set([...d.historico_preco, ...(histLongo.data ?? []), ...d.veiculo].map((x) => x.filial_id ?? ""))];
  const histPreco = (diasHist !== 90 && histLongo.data ? histLongo.data : d.historico_preco).filter((x) => !filialHist || (x.filial_id ?? "") === filialHist);
  const veicFiltrado = d.veiculo.filter((x) => !filialHist || (x.filial_id ?? "") === filialHist);
  const pontoPreco = histPreco.find((x) => x.id === ab["id"]);
  const pontoKml = d.veiculo.find((x) => x.id === ab["id"]);
  const m = d.motivos.find((x) => x.codigo === motivo);
  const decidir = async () => {
    if (!motivo) return toast.error("Escolha o motivo."); if (!rotulo) return toast.error("Escolha o rótulo.");
    setOcupado(true);
    try {
      let anexo_path: string | null = null;
      if (anexo) { const { data: u } = await supabase.auth.getUser(); anexo_path = `${u.user!.id}/anexos/${Date.now()}-${anexo.name.replace(/[^\w.-]/g, "_")}`; const up = await supabase.storage.from("rp-cupons").upload(anexo_path, anexo); if (up.error) throw new Error(up.error.message); }
      const r = await fnDecidir({ data: { avaliacao_id: id, acao, motivo_codigo: motivo, rotulo, comentario: coment, anexo_path } });
      toast.success(r.etapa === "primeira" ? "Primeira aprovação registrada; falta o segundo aprovador." : "Decisão registrada.");
      setMotivo(""); setRotulo(""); setComent(""); setAnexo(null); q.refetch();
    } catch (e) { toast.error((e as Error).message); } finally { setOcupado(false); }
  };

  return (
    <div className="space-y-4">
      <Link to="/revisao-preco/fila" className="inline-flex items-center gap-1 text-sm text-primary"><ArrowLeft className="h-4 w-4" />Voltar à fila</Link>
      {!d.versao_atual && <Card className="border-warning bg-warning-subtle p-3 text-sm text-foreground">Esta é uma avaliação antiga; existe uma versão mais nova deste abastecimento.</Card>}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h2 className="text-base font-medium text-foreground">{v(ab["placa"])} · {br(ab["data"] as string)}{det["hora"] ? ` ${String(det["hora"]).slice(0, 5)}` : ""}</h2>
              <span className="text-sm text-foreground">Decisão: <b>{v(av["decisao"])}</b> · score <b>{v(av["score"])}</b> · risco {v(av["classe_risco"])}</span>
              <span className={`text-sm ${sla != null && sla < 0 ? "font-medium text-destructive" : "text-muted-foreground"}`}>SLA: {fmtSla(sla)}</span>
            </div>
            <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
              {([["Motorista", ab["motorista"]], ["Posto", ab["posto"]], ["Produto", ab["combustivel"]], ["Litros", ab["litros"]], ["Preço por litro", det["preco_litro"] != null ? brlValor(Number(det["preco_litro"])) : Number(ab["litros"]) ? brlValor(Number(ab["valor_total"]) / Number(ab["litros"])) : null], ["Valor total", brlValor(Number(ab["valor_total"]))],
                ["Desconto", det["desconto"] != null ? brlValor(Number(det["desconto"])) : null], ["Tipo", det["tipo"]], ["Pagamento", det["forma_pagamento"]], ["Odômetro", ab["km"]], ["Horímetro", det["horimetro"]], ["Nota", [det["nota_serie"], ab["nf_numero"]].filter(Boolean).join(" / ") || null],
                ["Chave de acesso", det["chave_acesso"]], ["Origem", ab["origem"]], ["Referência de preço", ref.preco != null ? `${brlValor(ref.preco)} — ${ref.nivel_nome}` : ref.nivel_nome], ["Alçada", av["alcada"]], ["Motor", av["engine_version"]], ["Observação", det["observacao"]]] as [string, unknown][]).map(([k, x]) => (
                <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-all text-foreground">{v(x)}</dd></div>
              ))}
            </dl>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2">
            {!achados.length ? <Card className="p-4 text-sm text-muted-foreground">Nenhum achado: dentro do padrão.</Card> : achados.map((a, i) => (
              <Card key={i} className={`space-y-1 p-4 text-sm ${a.bloqueio_duro ? "border-destructive" : a.bloqueio_suave ? "border-warning" : ""}`}>
                <div className="flex justify-between gap-2"><span className="font-medium text-foreground">{a.codigo}</span><span className="text-muted-foreground">{a.informativo ? "Aviso · sem pontuação até aprovação" : `+${a.pontos} pts · ${a.severidade}`}</span></div>
                <p className="text-foreground">{a.mensagem}</p>
                <p><span className="text-muted-foreground">Observado:</span> {v(a.observado)}</p>
                <p><span className="text-muted-foreground">Esperado:</span> {v(a.esperado)}</p>
                <p><span className="text-muted-foreground">Referência:</span> {v(a.referencia)}</p>
                {a.bloqueio_duro && <p className="text-xs font-medium text-destructive">Bloqueio duro</p>}
              </Card>
            ))}
          </div>

          <Card className="p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-medium text-foreground">Preço do posto — {diasHist ? `últimos ${diasHist} dias` : "todo o histórico"}{histLongo.isFetching ? " · carregando…" : ""}</h3>
              <div className="flex flex-wrap gap-2"><NativeSelect aria-label="Período do histórico" value={String(diasHist)} onChange={(e) => setDiasHist(Number(e.target.value))}>{[[90, "90 dias"], [180, "6 meses"], [365, "12 meses"], [730, "24 meses"], [0, "Todo o histórico"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect>
              <NativeSelect aria-label="Filial do histórico" value={filialHist} onChange={(e) => setFilialHist(e.target.value)}><option value="">Todas as filiais</option>{filiaisHist.map((fid) => <option key={fid} value={fid}>{nomeFilial(fid || null)}</option>)}</NativeSelect></div></div>
            {histPreco.length < 2 ? <p className="text-sm text-muted-foreground">Histórico insuficiente para este posto.</p> : (
              <div className="h-56"><ResponsiveContainer><LineChart data={histPreco}><CartesianGrid stroke="var(--color-border)" /><XAxis dataKey="data" tickFormatter={br} fontSize={11} /><YAxis domain={["auto", "auto"]} fontSize={11} /><Tooltip formatter={(x: number) => brlValor(x)} labelFormatter={(l: string) => br(l)} />
                <Line dataKey="preco" stroke="var(--color-primary)" dot={false} />{pontoPreco && <ReferenceDot x={pontoPreco.data} y={pontoPreco.preco} r={6} fill="var(--color-destructive)" stroke="none" />}</LineChart></ResponsiveContainer></div>
            )}
          </Card>
          <Card className="p-4">
            <h3 className="mb-2 text-sm font-medium text-foreground">Rendimento do veículo (km/l)</h3>
            {d.veiculo.filter((x) => x.kml != null).length < 2 ? <p className="text-sm text-muted-foreground">Histórico de km insuficiente.</p> : (
              <div className="h-56"><ResponsiveContainer><LineChart data={d.veiculo.filter((x) => x.kml != null)}><CartesianGrid stroke="var(--color-border)" /><XAxis dataKey="data" tickFormatter={br} fontSize={11} /><YAxis fontSize={11} /><Tooltip labelFormatter={(l: string) => br(l)} />
                <Line dataKey="kml" stroke="var(--color-primary)" dot={false} />{pontoKml?.kml != null && <ReferenceDot x={pontoKml.data} y={pontoKml.kml} r={6} fill="var(--color-destructive)" stroke="none" />}</LineChart></ResponsiveContainer></div>
            )}
          </Card>
          <Card className="p-4">
            <h3 className="mb-2 text-sm font-medium text-foreground">Abastecimentos anteriores do veículo{filialHist ? ` · ${nomeFilial(filialHist)}` : ""}</h3>
            <ul className="divide-y divide-border text-sm">{veicFiltrado.filter((x) => x.id !== ab["id"]).slice(-10).reverse().map((x) => (
              <li key={x.id} className="grid grid-cols-5 gap-2 py-1.5"><span>{br(x.data)}</span><span>{x.litros.toLocaleString("pt-BR")} L</span><span>{brlValor(x.preco)}</span><span>{x.kml != null ? `${x.kml.toString().replace(".", ",")} km/l` : "—"}</span><span className="truncate text-muted-foreground">{x.posto ?? "—"}<span className="block text-xs">{nomeFilial(x.filial_id)}</span></span></li>
            ))}</ul>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="space-y-3 p-4">
            <h3 className="text-sm font-medium text-foreground">Decisão</h3>
            {d.eu_lancador && <p className="text-sm text-destructive">Você lançou este abastecimento e não pode decidir sobre ele.</p>}
            <div className="grid grid-cols-2 gap-2">{(["aprovar", "aprovar_com_ressalva", "rejeitar", "solicitar_ajuste"] as Acao[]).map((x) => (
              <Button key={x} size="sm" variant={acao === x ? "default" : "outline"} onClick={() => setAcao(x)} disabled={d.eu_lancador}>{ROTULO_ACAO[x]}</Button>
            ))}</div>
            <div className="space-y-1"><Label htmlFor="motivo">Motivo (obrigatório)</Label><NativeSelect id="motivo" className="w-full" value={motivo} onChange={(e) => setMotivo(e.target.value)} disabled={d.eu_lancador}><option value="">Escolha…</option>{d.motivos.map((x) => <option key={x.codigo} value={x.codigo}>{x.descricao}</option>)}</NativeSelect></div>
            <div className="space-y-1"><Label htmlFor="rotulo">Rótulo (obrigatório)</Label><NativeSelect id="rotulo" className="w-full" value={rotulo} onChange={(e) => setRotulo(e.target.value as Rotulo)} disabled={d.eu_lancador}><option value="">Escolha…</option>{ROTULOS.map((r) => <option key={r} value={r}>{NOME_ROTULO[r]}</option>)}</NativeSelect></div>
            {m?.exige_anexo && <div className="space-y-1"><Label htmlFor="anexo">Anexo (exigido pelo motivo)</Label><Input id="anexo" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setAnexo(e.target.files?.[0] ?? null)} /></div>}
            {m?.exige_segundo_aprovador && <p className="text-xs text-muted-foreground">Este motivo exige um segundo aprovador.</p>}
            <div className="space-y-1"><Label htmlFor="coment">Comentário (opcional)</Label><Textarea id="coment" value={coment} onChange={(e) => setComent(e.target.value)} maxLength={2000} disabled={d.eu_lancador} /></div>
            <Button className="w-full" onClick={decidir} disabled={d.eu_lancador || ocupado || !motivo || !rotulo || (m?.exige_anexo && !anexo)}>{ocupado && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Registrar: {ROTULO_ACAO[acao]}</Button>
          </Card>
          <Card className="p-4">
            <h3 className="mb-2 text-sm font-medium text-foreground">Cupom</h3>
            {d.cupom_url ? (/\.pdf(\?|$)/i.test(d.cupom_url) ? <a className="text-sm text-primary underline" href={d.cupom_url} target="_blank" rel="noreferrer">Abrir PDF do cupom</a> : <a href={d.cupom_url} target="_blank" rel="noreferrer"><img src={d.cupom_url} alt="Cupom do abastecimento" className="max-h-96 w-full rounded object-contain" /></a>) : <p className="text-sm text-muted-foreground">Sem cupom anexado.</p>}
          </Card>
          <Card className="p-4">
            <h3 className="mb-2 text-sm font-medium text-foreground">Histórico de decisões</h3>
            {!d.decisoes.length ? <p className="text-sm text-muted-foreground">Nenhuma decisão humana ainda.</p> : <ul className="space-y-2 text-sm">{d.decisoes.map((x) => (
              <li key={x["id"] as string}><span className="text-foreground">{ROTULO_ACAO[x["acao"] as Acao] ?? String(x["acao"])}</span> <span className="text-muted-foreground">· {String(x["motivo_codigo"])} · {new Date(x["created_at"] as string).toLocaleString("pt-BR")}{x["etapa"] !== "unica" ? ` · ${String(x["etapa"])} aprovação` : ""}</span>{x["comentario"] ? <p className="text-muted-foreground">{String(x["comentario"])}</p> : null}</li>
            ))}</ul>}
          </Card>
        </div>
      </div>
    </div>
  );
}
