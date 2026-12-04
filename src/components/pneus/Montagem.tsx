import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Wrench } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { num } from "@/components/frota/data";
import { LAYOUTS, POSICAO_LABEL, layoutSugerido, situacaoPneu } from "@/lib/pneus";
import { criarContencaoMontagem, kmMontagemValido, type EtapaMontagem } from "./montagem-contencao";
import { LegendaPneus, VeiculoDiagrama } from "@/components/pneus/VeiculoDiagrama";

type P = {
  id: string; numero_fogo: string; marca: string | null; medida: string | null; sulco_atual: number; status: string;
  veiculo_id: string | null; posicao: string | null; km_montagem: number | null; km_acumulado: number; filial_id: string | null;
};
type V = { id: string; placa: string; modelo?: string | null; tag_cliente?: string | null; km_atual: number; filial_id: string | null };

const TIPOS: Record<string, string> = {
  montagem: "Montagem", desmontagem: "Desmontagem", rodizio: "Rodízio", inspecao: "Inspeção", calibragem: "Calibragem",
  balanceamento: "Balanceamento", recapagem: "Recapagem", sucata: "Sucata", transferencia: "Transferência",
};

export function Montagem({ lista, veiculos, onServico, onAlinhar }: {
  lista: P[]; veiculos: V[]; onServico: (p: P) => void; onAlinhar: (veiculoId: string) => void;
}) {
  const qc = useQueryClient();
  const contencao = useRef(criarContencaoMontagem());
  const envio = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const travado = ocupado || !!falha;
  const [vid, setVid] = useState("");
  const [layoutId, setLayoutId] = useState("");
  const [rodizio, setRodizio] = useState(false);
  const [origem, setOrigem] = useState<string | null>(null);
  const [montarEm, setMontarEm] = useState<string | null>(null);
  const v = veiculos.find((x) => x.id === vid);
  const montados = useMemo(() => lista.filter((p) => p.status === "montado" && p.veiculo_id === vid), [lista, vid]);
  const layout = LAYOUTS.find((l) => l.id === layoutId) ?? layoutSugerido(v?.modelo, montados.map((p) => p.posicao ?? ""));
  const naPos = (pos: string) => montados.find((p) => p.posicao === pos);
  const historico = useQuery({
    queryKey: ["frota-pneu-mov-veiculo", vid],
    enabled: !!vid,
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_pneu_movimentos").select("id,tipo,posicao,km_veiculo,created_at,pneu_id,calibragem,sulco")
        .eq("veiculo_id", vid).order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      return data;
    },
  });
  const fogo = new Map(lista.map((p) => [p.id, p.numero_fogo]));

  const registrar = (p: P, tipo: string, posicao: string, km: number, usuario: string) =>
    supabase.from("frota_pneu_movimentos").insert({
      pneu_id: p.id, tipo, veiculo_id: vid, posicao, km_veiculo: km, custo: 0,
      motivo: tipo === "rodizio" ? `Rodízio: ${POSICAO_LABEL[p.posicao ?? ""] ?? p.posicao} → ${POSICAO_LABEL[posicao]}` : null,
      filial_id: p.filial_id, usuario_id: usuario,
    }).select("id").single();
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["frota-pneus"] });
    qc.invalidateQueries({ queryKey: ["frota-pneu-mov-veiculo", vid] });
  };

  // Autoria é obtida antes de iniciar qualquer escrita; não é autorização de banco.
  const executar = async (preparar: (usuario: string) => EtapaMontagem[], sucesso: () => void) => {
    if (travado) return;
    // Ref cobre cliques no mesmo tick, antes de React renderizar disabled.
    if (envio.current) return;
    envio.current = true;
    setOcupado(true);
    let escritaIniciada = false;
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) throw new Error("Não foi possível confirmar o usuário. Nenhuma gravação iniciada.");
      const etapas = preparar(data.user.id);
      escritaIniciada = true;
      const r = await contencao.current.executar(etapas);
      if (r.status === "sucesso") sucesso();
      else if (r.status !== "bloqueado") { setFalha(r.mensagem); toast.error(r.mensagem); }
    } catch {
      if (escritaIniciada) {
        const mensagem = "Resultado incerto após início da operação. Não reenvie. Solicite conferência dos pneus e do histórico antes de qualquer nova operação.";
        setFalha(mensagem); toast.error(mensagem);
      } else toast.error("Não foi possível preparar a operação. Nenhuma gravação iniciada.");
    } finally {
      // Mesmo após uma falha, recarregar não libera a trava nem significa reconciliação.
      atualizar();
      setOcupado(false);
      envio.current = false;
    }
  };
  const clicar = async (pos: string) => {
    if (travado || envio.current) return;
    const atual = naPos(pos);
    if (!rodizio) { if (atual) onServico(atual); else setMontarEm(pos); return; }
    if (!origem) { if (!atual) return toast.error("Escolha primeiro uma posição com pneu."); setOrigem(pos); return; }
    if (origem === pos) { setOrigem(null); return; }
    const a = naPos(origem); const b = atual; const km = v?.km_atual ?? null;
    if (!a || !kmMontagemValido(km)) return toast.error("Confira a seleção e o km do veículo antes de continuar.");
    const origemPos = origem;
    await executar((usuario) => [
      { nome: "posição do pneu de origem", executar: () => supabase.from("frota_pneus").update({ posicao: pos }).eq("id", a.id).eq("status", "montado").eq("veiculo_id", vid).eq("posicao", origemPos).select("id").single() },
      { nome: "histórico do pneu de origem", executar: () => registrar(a, "rodizio", pos, km, usuario) },
      ...(b ? [
        { nome: "posição do pneu de destino", executar: () => supabase.from("frota_pneus").update({ posicao: origem }).eq("id", b.id).eq("status", "montado").eq("veiculo_id", vid).eq("posicao", pos).select("id").single() },
        { nome: "histórico do pneu de destino", executar: () => registrar(b, "rodizio", origemPos, km, usuario) },
      ] : []),
    ], () => {
      toast.success(b ? `Rodízio: ${a.numero_fogo} ⇄ ${b.numero_fogo}` : `${a.numero_fogo} movido para ${POSICAO_LABEL[pos]}`);
      setOrigem(null);
    });
  };

  return (
    <div className="space-y-3">
      {falha && <Card role="alert" className="border-destructive p-4 text-sm">{falha}</Card>}
      {ocupado && <p role="status">Gravando operação. Aguarde a confirmação.</p>}
      <Card className="grid gap-3 p-3 md:grid-cols-3">
        <div><Label>Veículo</Label>
          <Select disabled={travado} value={vid} onValueChange={(x) => { setVid(x); setLayoutId(""); setOrigem(null); }}><SelectTrigger><SelectValue placeholder="Escolha a placa" /></SelectTrigger>
            <SelectContent>{veiculos.map((x) => <SelectItem key={x.id} value={x.id}>{x.placa}{x.tag_cliente ? ` · TAG ${x.tag_cliente}` : ""}{x.modelo ? ` — ${x.modelo}` : ""}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Configuração de eixos</Label>
          <Select value={layout.id} onValueChange={setLayoutId} disabled={!vid || travado}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{LAYOUTS.map((l) => <SelectItem key={l.id} value={l.id}>{l.nome}</SelectItem>)}</SelectContent></Select></div>
        <div className="flex items-end gap-2">
          <Button variant={rodizio ? "default" : "outline"} disabled={!vid || travado} onClick={() => { setRodizio(!rodizio); setOrigem(null); }}>
            <ArrowLeftRight className="mr-1 h-4 w-4" />{rodizio ? "Sair do rodízio" : "Fazer rodízio"}</Button>
          <Button variant="outline" disabled={!vid || travado} onClick={() => onAlinhar(vid)}><Wrench className="mr-1 h-4 w-4" />Alinhamento</Button>
        </div>
      </Card>

      {!v ? <Card className="p-4 text-sm text-muted-foreground">Escolha um veículo para ver a montagem por eixo.</Card> : (
        <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
          <Card className="space-y-3 p-4">
            <p className="text-xs text-muted-foreground">
              {rodizio ? (origem ? `Agora clique na posição de destino de ${naPos(origem)?.numero_fogo}. Se houver pneu lá, eles trocam de lugar.` : "Rodízio: clique no pneu que vai sair da posição.")
                : "Clique numa posição vazia para montar um pneu do estoque, ou num pneu para inspeção, calibragem, balanceamento, desmontagem e demais serviços."}
            </p>
            <div className="rounded-xl bg-gradient-to-b from-muted/40 to-transparent py-3">
              <VeiculoDiagrama layout={layout} pneuEm={naPos} onClick={(pos) => clicar(pos)} selecionado={origem} rotulo={v.placa} />
            </div>
            <LegendaPneus />
            <div className="flex flex-wrap gap-2 text-2xs">
              <Badge variant="outline">Km do veículo: {num(v.km_atual)}</Badge>
              <Badge variant="outline">{montados.length} pneus montados</Badge>
              {montados.some((p) => situacaoPneu(p) !== "ok") && <Badge variant="destructive">Há pneus com sulco baixo</Badge>}
            </div>
          </Card>
          <Card className="space-y-2 p-3">
            <div className="text-sm font-semibold">Serviços recentes deste veículo</div>
            {(historico.data ?? []).map((h) => (
              <div key={h.id} className="border-b pb-1 text-xs">
                <b>{TIPOS[h.tipo] ?? h.tipo}</b> · {fogo.get(h.pneu_id) ?? "—"} · {POSICAO_LABEL[h.posicao ?? ""] ?? h.posicao ?? ""}
                <div className="text-muted-foreground">{new Date(h.created_at).toLocaleDateString("pt-BR")}{h.km_veiculo != null && ` · ${num(h.km_veiculo)} km`}{h.calibragem != null && ` · ${h.calibragem} psi`}{h.sulco != null && ` · ${h.sulco} mm`}</div>
              </div>
            ))}
            {historico.data?.length === 0 && <p className="text-xs text-muted-foreground">Nenhum serviço registrado.</p>}
          </Card>
        </div>
      )}

      <MontarDialog pos={montarEm} veiculo={v} estoque={lista.filter((p) => p.status === "estoque")} travado={travado} falha={falha} onClose={() => { if (!travado) setMontarEm(null); }}
        onDone={async (p, pos, km) => {
          if (!v || !kmMontagemValido(km)) return toast.error("Informe um km inteiro, não negativo e válido.");
          const filial = v.filial_id ?? p.filial_id;
          await executar((usuario) => [
            { nome: "montagem do pneu", executar: () => supabase.from("frota_pneus").update({ status: "montado", veiculo_id: vid, posicao: pos, km_montagem: km, filial_id: filial }).eq("id", p.id).eq("status", "estoque").select("id").single() },
            { nome: "histórico de montagem", executar: () => registrar({ ...p, filial_id: filial }, "montagem", pos, km, usuario) },
          ], () => { toast.success(`${p.numero_fogo} montado em ${POSICAO_LABEL[pos]}.`); setMontarEm(null); });
        }} />
    </div>
  );
}

function MontarDialog({ pos, veiculo, estoque, travado, falha, onClose, onDone }: {
  pos: string | null; veiculo?: V; estoque: P[]; travado: boolean; falha: string | null; onClose: () => void; onDone: (p: P, pos: string, km: number | null) => void;
}) {
  const [id, setId] = useState(""); const [km, setKm] = useState("");
  if (!pos) return null;
  const ordenados = [...estoque].sort((a, b) => Number(b.filial_id === veiculo?.filial_id) - Number(a.filial_id === veiculo?.filial_id));
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !travado) { setId(""); setKm(""); onClose(); } }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Montar em {POSICAO_LABEL[pos]} — {veiculo?.placa}</DialogTitle></DialogHeader>
        {falha && <p role="alert" className="text-sm text-destructive">{falha}</p>}
        <div className="space-y-3">
          <div><Label>Pneu em estoque</Label>
            <Select disabled={travado} value={id} onValueChange={setId}><SelectTrigger><SelectValue placeholder={estoque.length ? "Nº de fogo" : "Nenhum pneu em estoque"} /></SelectTrigger>
              <SelectContent>{ordenados.map((p) => <SelectItem key={p.id} value={p.id}>{p.numero_fogo} · {[p.marca, p.medida].filter(Boolean).join(" ")} · {num(p.sulco_atual, 1)} mm{p.filial_id !== veiculo?.filial_id ? " (outra filial)" : ""}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Km do veículo</Label><Input disabled={travado} type="number" min="0" step="1" value={km} placeholder={veiculo ? String(veiculo.km_atual) : ""} onChange={(e) => setKm(e.target.value)} /></div>
        </div>
        <DialogFooter><Button disabled={travado} variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={!id || travado} onClick={() => { const p = estoque.find((x) => x.id === id); if (p) { onDone(p, pos, km ? Number(km) : veiculo?.km_atual ?? null); } }}>Montar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
