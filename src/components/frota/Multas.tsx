// Multas da frota: cadastro, condutor pela escala/abastecimento na data e prazo de indicação D-5/D-2.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { condutorNaData, marcoPrazoMulta, normPlaca } from "@/lib/multas";

type V = { id: string; placa: string; contract_id: string | null };
const SIT = { aberta: "Aberta", condutor_indicado: "Condutor indicado", paga: "Paga", recurso: "Em recurso", cancelada: "Cancelada" } as const;
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const brl = (n: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 }));
const vazio = { placa: "", auto: "", data: "", local: "", descricao: "", valor: "", pontos: "", notificacao: "", prazo: "", condutor: "" };

export function Multas({ veiculos, ctrNome }: { veiculos: V[]; ctrNome: (id: string | null) => string }) {
  const qc = useQueryClient();
  const [f, setF] = useState(vazio);
  const [salvando, setSalvando] = useState(false);
  const q = useQuery({ queryKey: ["frota-multas"], queryFn: async () => {
    const { data, error } = await supabase.from("frota_multas").select("*").order("data_infracao", { ascending: false }).limit(5000);
    if (error) throw error; return data;
  } });
  const porId = useMemo(() => new Map(veiculos.map((v) => [v.id, v])), [veiculos]);
  const h = hoje();
  const linhas = useMemo(() => (q.data ?? []).map((m) => ({ m, ...marcoPrazoMulta(m.prazo_indicacao, h, m.situacao) }))
    .sort((a, b) => ["vencido", "D-2", "D-5"].indexOf(b.marco) - ["vencido", "D-2", "D-5"].indexOf(a.marco)), [q.data, h]);
  const pag = usePaginacao(linhas);
  const cont = { vencido: 0, "D-2": 0, "D-5": 0 } as Record<string, number>;
  for (const l of linhas) if (l.marco in cont) cont[l.marco]!++;

  const v = veiculos.find((x) => normPlaca(x.placa) === normPlaca(f.placa));
  async function sugerir() {
    if (!v || !f.data) return toast.error("Informe placa e data da infração.");
    const d = f.data.slice(0, 10);
    const [e, a] = await Promise.all([
      supabase.from("escalas").select("placa,motorista,inicio,fim").ilike("placa", `%${normPlaca(v.placa)}%`).limit(500),
      supabase.from("frota_abastecimentos").select("placa,data,motorista").eq("veiculo_id", v.id).gte("data", d).lte("data", `${d}T23:59:59`).limit(200),
    ]);
    const c = condutorNaData(v.placa, f.data, e.data ?? [], a.data ?? []);
    if (!c) return toast.info("Não achei um condutor único na escala nem nos abastecimentos do dia. Informe manualmente.");
    setF({ ...f, condutor: c.nome }); toast.success(`Condutor pela ${c.origem}: ${c.nome}`);
  }
  async function salvar() {
    if (!v || !f.data) return toast.error("Informe uma placa da frota e a data da infração.");
    setSalvando(true);
    try {
      const d = f.data.slice(0, 10);
      const [e, a] = await Promise.all([
        supabase.from("escalas").select("placa,motorista,inicio,fim").ilike("placa", `%${normPlaca(v.placa)}%`).limit(500),
        supabase.from("frota_abastecimentos").select("placa,data,motorista").eq("veiculo_id", v.id).gte("data", d).lte("data", `${d}T23:59:59`).limit(200),
      ]);
      const auto = condutorNaData(v.placa, f.data, e.data ?? [], a.data ?? []);
      const manual = f.condutor.trim();
      const { error } = await supabase.from("frota_multas").insert({
        veiculo_id: v.id, auto_infracao: f.auto || null, data_infracao: new Date(f.data).toISOString(), local: f.local || null, descricao: f.descricao || null,
        valor: f.valor ? Number(f.valor.replace(",", ".")) : null, pontos: f.pontos ? Number(f.pontos) : null,
        data_notificacao: f.notificacao || null, prazo_indicacao: f.prazo || null, contract_id: v.contract_id,
        condutor_nome: manual || auto?.nome || null, condutor_origem: manual ? (auto && auto.nome === manual ? auto.origem : "manual") : auto?.origem ?? null,
      });
      if (error) throw error;
      toast.success("Multa lançada."); setF(vazio); qc.invalidateQueries({ queryKey: ["frota-multas"] });
    } catch (e) { toast.error((e as Error).message); } finally { setSalvando(false); }
  }
  async function mudar(id: string, situacao: string) {
    const { error } = await supabase.from("frota_multas").update({ situacao, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["frota-multas"] });
  }
  const campo = (k: keyof typeof vazio, rot: string, type = "text") => (
    <div className="space-y-1"><Label htmlFor={`mt-${k}`}>{rot}</Label><Input id={`mt-${k}`} type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} list={k === "placa" ? "mt-placas" : undefined} /></div>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-3"><p className="text-xs text-muted-foreground">Prazo vencido</p><p className="text-2xl font-semibold text-destructive">{cont["vencido"]}</p></Card>
        <Card className="p-3"><p className="text-xs text-muted-foreground">D-2 (até 2 dias)</p><p className="text-2xl font-semibold text-destructive">{cont["D-2"]}</p></Card>
        <Card className="p-3"><p className="text-xs text-muted-foreground">D-5 (até 5 dias)</p><p className="text-2xl font-semibold text-warning">{cont["D-5"]}</p></Card>
      </div>
      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Lançar multa</h3>
        <datalist id="mt-placas">{veiculos.map((x) => <option key={x.id} value={x.placa} />)}</datalist>
        <div className="grid gap-3 sm:grid-cols-3">
          {campo("placa", "Placa")}{campo("auto", "Nº do auto de infração")}{campo("data", "Data e hora da infração", "datetime-local")}
          {campo("local", "Local")}{campo("descricao", "Infração")}{campo("valor", "Valor (R$)")}
          {campo("pontos", "Pontos", "number")}{campo("notificacao", "Data da notificação", "date")}{campo("prazo", "Prazo para indicar condutor", "date")}
          {campo("condutor", "Condutor (vazio = automático)")}
        </div>
        {v && <p className="text-xs text-muted-foreground">Contrato do veículo: {ctrNome(v.contract_id)}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={sugerir}>Buscar condutor na data</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Lançar multa"}</Button>
        </div>
        <p className="text-xs text-muted-foreground">Condutor: escala vigente da placa na data; se não houver, o motorista do abastecimento no mesmo dia. Se houver mais de um, informe manualmente.</p>
      </Card>
      {q.error ? <QueryErrorCard error={q.error as Error} /> : (
        <Card className="p-4">
          {linhas.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma multa lançada.</p> : (<>
            <Table>
              <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Infração</TableHead><TableHead>Condutor</TableHead><TableHead>Contrato</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Prazo</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
              <TableBody>{pag.itens.map(({ m, marco, dias }) => (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">{porId.get(m.veiculo_id)?.placa ?? "—"}</TableCell>
                  <TableCell><div>{new Date(m.data_infracao).toLocaleString("pt-BR")}</div><div className="text-xs text-muted-foreground">{[m.auto_infracao, m.descricao, m.local].filter(Boolean).join(" · ") || "—"}</div></TableCell>
                  <TableCell>{m.condutor_nome ?? <Badge variant="destructive">não identificado</Badge>}{m.condutor_origem && <div className="text-xs text-muted-foreground">pela {m.condutor_origem}</div>}</TableCell>
                  <TableCell className="text-xs">{ctrNome(m.contract_id)}</TableCell>
                  <TableCell className="text-right">{brl(m.valor)}</TableCell>
                  <TableCell>{m.prazo_indicacao ? new Date(`${m.prazo_indicacao}T12:00:00`).toLocaleDateString("pt-BR") : "—"}
                    {marco === "vencido" && <Badge variant="destructive" className="ml-1">vencido</Badge>}
                    {marco === "D-2" && <Badge variant="destructive" className="ml-1">D-2 · {dias} d</Badge>}
                    {marco === "D-5" && <Badge variant="secondary" className="ml-1">D-5 · {dias} d</Badge>}</TableCell>
                  <TableCell><NativeSelect value={m.situacao} onChange={(e) => mudar(m.id, e.target.value)}>{Object.entries(SIT).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</NativeSelect></TableCell>
                </TableRow>))}</TableBody>
            </Table>
            <Paginacao {...pag} />
          </>)}
        </Card>
      )}
    </div>
  );
}
