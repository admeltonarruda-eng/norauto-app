import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, ShieldX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { brlValor } from "@/lib/format";
import { lancamentoSchema, totalCalculado, totalDiverge } from "@/lib/revisao-preco/lancamento";
import { previaAvaliacao, salvarLancamento } from "@/lib/revisao-preco/lancamento.functions";

type Achado = { codigo: string; mensagem: string; esperado: string | number | null; bloqueio_duro: boolean; bloqueio_suave?: boolean; pontos: number; severidade: string };
type Previa = { decisao: string; score: number; achados: Achado[]; referencia: { nivel_nome?: string; preco?: number | null; amostra_n?: number } | null };
const hoje = () => new Date().toISOString().slice(0, 10);
const agora = () => new Date().toTimeString().slice(0, 5);
const VAZIO = { filial_id: "", data: hoje(), hora: agora(), veiculo_id: "", motorista: "", posto_id: "", produto: "", litros: "", preco_litro: "", valor_total: "", desconto: "0", tipo: "completo", forma_pagamento: "", km: "", horimetro: "", nota_serie: "", nf_numero: "", chave_acesso: "", observacao: "" };
const n = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));
const ROTULO: Record<string, string> = { aprovado: "Aprovado", ressalva: "Aprovado com ressalva", retido: "Retido para revisão", bloqueado: "Bloqueado" };

async function sha256(file: File) {
  const h = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function LancamentoForm() {
  const [f, setF] = useState(VAZIO);
  const [totalManual, setTotalManual] = useState(false);
  const [cupom, setCupom] = useState<File | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [desatualizada, setDesatualizada] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const fnPrevia = useServerFn(previaAvaliacao), fnSalvar = useServerFn(salvarLancamento);
  const set = (k: keyof typeof VAZIO) => (e: { target: { value: string } }) => { setF((x) => ({ ...x, [k]: e.target.value })); setDesatualizada(true); };

  const filiais = useQuery({ queryKey: ["rp-lanc-filiais"], queryFn: async () => (await supabase.from("filiais").select("id,nome").eq("ativo", true).order("nome")).data ?? [] });
  const veiculos = useQuery({ queryKey: ["rp-lanc-veiculos"], queryFn: async () => (await supabase.from("manut_veiculos").select("id,placa,filial_id").order("placa").limit(5000)).data ?? [] });
  const postos = useQuery({ queryKey: ["rp-lanc-postos"], queryFn: async () => (await supabase.from("frota_postos").select("id,nome,filial_id,combustivel").eq("ativo", true).order("nome")).data ?? [] });
  const motoristas = useQuery({ queryKey: ["rp-lanc-motoristas"], queryFn: async () => (await supabase.from("rp_motoristas").select("nome").eq("status", "ativo").order("nome")).data ?? [] });
  const ultimos = useQuery({
    queryKey: ["rp-lanc-ultimos", f.veiculo_id, f.filial_id],
    queryFn: async () => {
      let q = supabase.from("frota_abastecimentos").select("id,data,litros,valor_total,km,posto,placa,combustivel");
      q = f.veiculo_id ? q.eq("veiculo_id", f.veiculo_id) : f.filial_id ? q.eq("filial_id", f.filial_id) : q;
      const r = (await q.order("data", { ascending: false }).order("km", { ascending: false }).limit(f.veiculo_id ? 11 : 10)).data ?? [];
      // km/l só faz sentido na sequência da mesma placa
      return r.slice(0, 10).map((x, i) => { const ant = f.veiculo_id ? r[i + 1] : undefined; const kml = ant?.km != null && x.km != null && x.km > ant.km && x.litros ? (x.km - ant.km) / Number(x.litros) : null; return { ...x, preco: x.litros ? Number(x.valor_total) / Number(x.litros) : null, kml }; });
    },
  });

  const vFil = (veiculos.data ?? []).filter((v) => !f.filial_id || v.filial_id === f.filial_id);
  const pFil = (postos.data ?? []).filter((p) => !f.filial_id || p.filial_id === f.filial_id);
  const litros = n(f.litros), preco = n(f.preco_litro), desconto = n(f.desconto) || 0, total = n(f.valor_total);
  const calc = Number.isFinite(litros) && Number.isFinite(preco) ? totalCalculado(litros, preco, desconto) : null;
  useEffect(() => { if (!totalManual && calc != null) setF((x) => ({ ...x, valor_total: calc.toFixed(2) })); }, [calc, totalManual]);
  const diverge = calc != null && Number.isFinite(total) && totalDiverge(total, litros, preco, desconto);

  const montar = (extra: { cupom_path?: string | null; cupom_sha256?: string | null } = {}) => lancamentoSchema.safeParse({
    ...f, motorista: f.motorista, litros, preco_litro: preco, valor_total: total, desconto, km: f.km ? Math.round(n(f.km)) : null,
    horimetro: f.horimetro ? n(f.horimetro) : null, chave_acesso: f.chave_acesso.replace(/\D/g, "") || null, ...extra,
  });

  const rodarPrevia = async () => {
    const p = montar(); if (!p.success) { setPrevia(null); return; }
    setCarregando(true);
    try { const sha = cupom ? await sha256(cupom) : null; setPrevia(await fnPrevia({ data: { ...p.data, cupom_sha256: sha } }) as Previa); setDesatualizada(false); }
    catch (e) { toast.error((e as Error).message); } finally { setCarregando(false); }
  };
  const duros = desatualizada ? [] : previa?.achados.filter((a) => a.bloqueio_duro) ?? [];

  const salvar = async () => {
    const p0 = montar(); if (!p0.success) return toast.error(p0.error.issues[0]?.message ?? "Confira os campos");
    setSalvando(true);
    try {
      let cupom_path: string | null = null, cupom_sha256: string | null = null;
      if (cupom) {
        const { data: u } = await supabase.auth.getUser();
        cupom_sha256 = await sha256(cupom);
        cupom_path = `${u.user!.id}/${cupom_sha256}.${cupom.name.split(".").pop()?.toLowerCase() ?? "jpg"}`;
        const up = await supabase.storage.from("rp-cupons").upload(cupom_path, cupom, { upsert: false });
        if (up.error && !/exists/i.test(up.error.message)) throw new Error(`Cupom não enviado: ${up.error.message}`);
      }
      const r = await fnSalvar({ data: { ...p0.data, cupom_path, cupom_sha256 } });
      r.avisos.forEach((a) => toast.warning(a));
      if (r.decisao === "aprovado") toast.success(`Lançamento salvo e aprovado (score ${r.score}).`);
      else if (r.decisao === "ressalva") toast.success(`Salvo com ressalva (score ${r.score}): entra no relatório.`);
      else toast.warning(`Salvo e enviado para a fila de revisão: ${ROTULO[r.decisao]} (score ${r.score}).`);
      setF({ ...VAZIO, filial_id: f.filial_id, data: f.data, hora: agora() }); setCupom(null); setPrevia(null); setTotalManual(false); ultimos.refetch();
    } catch (e) { toast.error((e as Error).message); } finally { setSalvando(false); }
  };

  const campo = (k: keyof typeof VAZIO, rotulo: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="space-y-1"><Label htmlFor={k}>{rotulo}</Label><Input id={k} value={f[k]} onChange={set(k)} {...props} /></div>
  );
  const ref = previa?.referencia;
  const cor = useMemo(() => !previa ? "" : previa.decisao === "bloqueado" ? "border-destructive bg-destructive-subtle" : previa.decisao === "retido" ? "border-warning bg-warning-subtle" : "border-success bg-success-subtle", [previa]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card className="space-y-5 p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1"><Label htmlFor="filial">Filial</Label><NativeSelect id="filial" className="w-full" value={f.filial_id} onChange={(e) => setF({ ...f, filial_id: e.target.value, veiculo_id: "", posto_id: "" })}><option value="">Escolha…</option>{(filiais.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</NativeSelect></div>
          {campo("data", "Data", { type: "date" })}
          {campo("hora", "Hora", { type: "time" })}
          <div className="space-y-1"><Label htmlFor="veiculo">Veículo</Label><NativeSelect id="veiculo" className="w-full" value={f.veiculo_id} onChange={set("veiculo_id")}><option value="">Escolha…</option>{vFil.map((x) => <option key={x.id} value={x.id}>{x.placa}</option>)}</NativeSelect></div>
          <div className="space-y-1"><Label htmlFor="motorista">Motorista</Label><Input id="motorista" list="rp-motoristas" value={f.motorista} onChange={set("motorista")} /><datalist id="rp-motoristas">{(motoristas.data ?? []).map((m) => <option key={m.nome} value={m.nome} />)}</datalist></div>
          <div className="space-y-1"><Label htmlFor="posto">Posto</Label><NativeSelect id="posto" className="w-full" value={f.posto_id} onChange={(e) => { const p = pFil.find((x) => x.id === e.target.value); setF({ ...f, posto_id: e.target.value, produto: f.produto || p?.combustivel || "" }); }}><option value="">Escolha…</option>{pFil.map((x) => <option key={x.id} value={x.id}>{f.filial_id ? x.nome : `${x.nome} — ${(filiais.data ?? []).find((fl) => fl.id === x.filial_id)?.nome ?? "sem filial"}`}</option>)}</NativeSelect></div>
          {campo("produto", "Produto", { placeholder: "Diesel S10" })}
          <div className="space-y-1"><Label htmlFor="tipo">Tipo</Label><NativeSelect id="tipo" className="w-full" value={f.tipo} onChange={set("tipo")}><option value="completo">Completo</option><option value="parcial">Parcial</option></NativeSelect></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {campo("litros", "Litros", { inputMode: "decimal" })}
          <div className="space-y-1"><Label htmlFor="preco_litro">Preço por litro (R$)</Label><Input id="preco_litro" inputMode="decimal" value={f.preco_litro} onChange={set("preco_litro")} onBlur={rodarPrevia} /></div>
          {campo("desconto", "Desconto (R$)", { inputMode: "decimal" })}
          <div className="space-y-1"><Label htmlFor="valor_total">Valor total (R$)</Label><Input id="valor_total" inputMode="decimal" value={f.valor_total} onChange={(e) => { setTotalManual(true); set("valor_total")(e); }} />
            {diverge && <p className="text-xs text-warning-foreground">Diferente do calculado ({brlValor(calc)}). <button type="button" className="underline" onClick={() => setTotalManual(false)}>Usar calculado</button></p>}</div>
          {campo("forma_pagamento", "Forma de pagamento", { placeholder: "Cartão frota" })}
          {campo("km", "Odômetro (km)", { inputMode: "numeric" })}
          {campo("horimetro", "Horímetro", { inputMode: "decimal" })}
          {campo("nota_serie", "Série da nota")}
          {campo("nf_numero", "Número da nota")}
          <div className="sm:col-span-2">{campo("chave_acesso", "Chave de acesso (44 dígitos)", { inputMode: "numeric", maxLength: 54 })}</div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="cupom">Cupom (foto ou PDF)</Label><Input id="cupom" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setCupom(e.target.files?.[0] ?? null)} /></div>
        </div>
        <div className="space-y-1"><Label htmlFor="observacao">Observação</Label><Textarea id="observacao" value={f.observacao} onChange={set("observacao")} maxLength={1000} /></div>

        {carregando && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Avaliando prévia…</p>}
        {previa && !carregando && (
          <div className={`space-y-2 rounded-lg border p-4 text-sm ${cor}`} aria-live="polite">
            <p className="flex items-center gap-2 font-medium text-foreground">
              {previa.decisao === "bloqueado" ? <ShieldX className="h-4 w-4 text-destructive" /> : previa.decisao === "retido" ? <AlertTriangle className="h-4 w-4 text-warning" /> : <CheckCircle2 className="h-4 w-4 text-success" />}
              Prévia: {ROTULO[previa.decisao]} · score {previa.score}
            </p>
            <p className="text-muted-foreground">Referência de preço: {ref?.preco != null ? `${brlValor(ref.preco)}/L — ${ref.nivel_nome}${ref.amostra_n ? ` (${ref.amostra_n} amostras)` : ""}` : `nenhuma (${ref?.nivel_nome ?? "sem histórico do posto"})`}</p>
            {previa.decisao === "retido" && <p className="text-foreground">Pode salvar, mas o lançamento irá para a fila de revisão.</p>}
            {previa.achados.length > 0 && <ul className="space-y-1">{previa.achados.map((a, i) => (
              <li key={i} className={a.bloqueio_duro ? "font-medium text-destructive" : "text-foreground"}>{a.bloqueio_duro ? "Bloqueio: " : a.bloqueio_suave ? "Retém: " : ""}{a.mensagem}{a.esperado != null ? ` — esperado: ${a.esperado}` : ""} <span className="text-muted-foreground">(+{a.pontos})</span></li>
            ))}</ul>}
            {desatualizada && <p className="text-xs font-medium text-foreground">Campos alterados depois da prévia — clique em "Avaliar prévia" para atualizar.</p>}
            <p className="text-xs text-muted-foreground">Prévia apenas. Ao salvar, o servidor reavalia e essa é a decisão que vale.</p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={rodarPrevia} disabled={carregando}>Avaliar prévia</Button>
          <Button onClick={salvar} disabled={salvando || duros.length > 0}>{salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{duros.length ? "Bloqueado" : "Salvar lançamento"}</Button>
        </div>
      </Card>

      <Card className="h-fit p-4">
        <h2 className="mb-3 text-base font-medium text-foreground">{f.veiculo_id ? "Últimos 10 da placa" : "Últimos 10 lançamentos"}</h2>
        {ultimos.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : !(ultimos.data ?? []).length ? <p className="text-sm text-muted-foreground">Nenhum abastecimento anterior.</p> : (
          <ul className="divide-y divide-border text-sm">{ultimos.data!.map((x) => (
            <li key={x.id} className="py-2"><div className="flex justify-between text-foreground"><span>{x.data.split("-").reverse().join("/")}{!f.veiculo_id && <span className="ml-2 font-medium">{x.placa}</span>}</span><span>{Number(x.litros).toLocaleString("pt-BR")} L</span></div>
              <div className="flex justify-between text-xs text-muted-foreground"><span>{x.combustivel ?? "Sem combustível"}</span><span>{x.kml != null ? `${x.kml.toFixed(2).replace(".", ",")} km/l` : "—"}</span></div>
              <div className="flex justify-between text-xs text-muted-foreground"><span>{x.preco != null ? `${brlValor(x.preco)}/L` : "—"}</span><span className="font-medium text-foreground">{x.valor_total != null ? brlValor(Number(x.valor_total)) : "—"}</span></div>
              <div className="truncate text-xs text-muted-foreground">{x.posto ?? "—"}</div></li>
          ))}</ul>
        )}
      </Card>
    </div>
  );
}
