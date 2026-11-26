import { useFiltrarEmpresa } from "@/hooks/use-empresa-escopo";
import { ClienteNome } from "@/components/ClientLogo";
import { useEffect, useMemo, useState } from "react";
import { Status } from "@/components/dados/StatusPill";
import { ESTADOS } from "@/lib/status-taxonomia";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { mascaraTelefone } from "@/lib/mascaras";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { urlSegura } from "@/lib/url-segura";
import { CadastroOsDatalist, GerenciarCadastroBotao, useAprenderCadastros, useCadastrosOs } from "@/components/manutencao/CadastrosOs";
import { contatoDoCadastro } from "@/lib/os-cadastros";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useContratos } from "@/components/sgg/shared";
import { useFilial } from "@/hooks/use-filial";
import { cn } from "@/lib/utils";
import { normChassi, normRenavam } from "@/lib/relatorio-locacao";
import { normTag, rotuloVeiculo, tagsRepetidas, TAG_MAX } from "@/lib/tag-cliente";
import { comManualEAjustes, type Manual } from "@/lib/manut-manuais";
import { CATEGORIAS_CORRETIVA, CAUSAS_CORRETIVA, GRUPO_CURTO, PRIORIDADE_LABEL, SITUACAO_LABEL, grupoVeiculo, intervaloLabel, planoEfetivo, planoServeAoVeiculo, itensNovaPreventiva, textoNorauto, type AjustePlano, type Agendamento, type ItemCopia, type Plano, type PreventivaAgendada, type SituacaoPlano, type VeiculoManut } from "@/lib/manutencao";

export const PODE_VER = ["admin", "gestor", "fiscal", "analista", "gerente_geral"] as const;

export type PlanoRow = Plano & { id: string; numero_plano: number | null; ordem: number; fonte: string | null; observacoes: string | null; itens: ItemPlano[] };
export type ItemPlano = { id: string; ordem: number; codigo: string | null; descricao: string; acao: string; exige_hodometro: boolean };
export type VeiculoRow = VeiculoManut & {
  id: string; placa: string; modelo: string | null; tipo: string | null; contract_id: string | null; filial_id: string | null;
  km_atualizado_em: string | null; ativo: boolean; observacoes: string | null; data_entrada: string | null;
  montadora?: string | null; ano_modelo?: string | null; chassi?: string | null; renavam?: string | null; cor?: string | null;
  tag_cliente?: string | null;
  /** Manual escolhido na placa (vazio = o manual do modelo). */
  manual_id?: string | null;
  proprietario?: string | null; seguradora?: string | null; locacao_cliente_nome?: string | null; locacao_contrato?: string | null;
  locacao_contrato_comercial?: string | null; locacao_tipo_contrato?: string | null; locacao_inicio?: string | null; locacao_termino?: string | null;
};
export type OsRow = {
  id: string; numero: number; veiculo_id: string; planos: string[]; tipo: string; status: string;
  km_abertura: number | null; km_fechamento: number | null; aberta_em: string; concluida_em: string | null;
  mecanico: string | null; lider: string | null; descricao: string | null; observacoes: string | null;
  fornecedor?: string | null; fornecedor_telefone?: string | null; data_agendada?: string | null;
  /** Contrato do veículo quando a O.S. foi aberta (gravado pelo banco). */
  contract_id?: string | null;
  /** TAG do cliente do veículo na abertura (gravada pelo banco; editável enquanto aberta). */
  tag_cliente?: string | null;
  /** Ordem de compra emitida ao escolher o orçamento (3 ou mais orçamentos). */
  oc_numero?: string | null; oc_emitida_em?: string | null; orcamento_justificativa?: string | null;
  /** Desconto e frete aprovados na ordem de compra (do orçamento escolhido). */
  oc_desconto?: number | null; oc_frete?: number | null;
  categoria: string | null; causa: string | null; prioridade: string; proximas: Agendamento[] | null;
  /** Corretiva de sinistro (acidente com boletim de ocorrência). */
  sinistro?: boolean; sinistro_bo?: string | null; sinistro_data?: string | null; sinistro_local?: string | null; sinistro_condutor?: string | null;
  sinistro_terceiros?: boolean; sinistro_seguradora?: string | null; sinistro_numero?: string | null; sinistro_relato?: string | null;
  /** Identificação/rateio e responsabilidade contratual (regras em os-conformidade). */
  locacao_contrato?: string | null; centro_custo?: string | null; responsavel_locacao?: string | null;
  natureza_despesa?: string | null; responsavel_pagamento?: string | null; base_contratual?: string | null;
  limite_alcada?: number | null; alcada_aprovado_por?: string | null; alcada_aprovado_em?: string | null;
  local_execucao?: string | null; autorizacao_por?: string | null; autorizacao_em?: string | null;
  aceite_parecer?: string | null; aceite_obs?: string | null; aceite_por?: string | null; aceite_em?: string | null;
  /** Custo final validado na conclusão (soma das notas × ordens de compra), gravado pelo banco. */
  custo_final?: number | null; custo_final_oc?: number | null; custo_final_validado_em?: string | null;
  /** Quem abriu a O.S. (pode confirmar ou desfazer o reaproveitamento). */
  created_by?: string | null;
};

export function usePlanos() {
  return useQuery({
    queryKey: ["manut-planos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_planos").select("*, itens:manut_plano_itens(*)").order("ordem");
      if (error) throw error;
      return ((data ?? []) as unknown as PlanoRow[]).map((p) => ({
        ...p,
        nome: textoNorauto(p.nome),
        fonte: p.fonte ? textoNorauto(p.fonte) : null,
        observacoes: p.observacoes ? textoNorauto(p.observacoes) : null,
        itens: [...p.itens].sort((a, b) => a.ordem - b.ordem).map((i) => ({ ...i, descricao: textoNorauto(i.descricao) })),
      }));
    },
  });
}
/** Veículos e O.S. da estrutura escolhida (NRT · LOG · Consolidado), pela filial do veículo. */
export function useVeiculos() {
  return useFiltrarEmpresa(useVeiculosTodos(), (v: { filial_id: string | null }) => v.filial_id);
}
export function useOrdens() {
  const vs = useVeiculosTodos();
  const filialDoVeiculo = useMemo(() => new Map((vs.data ?? []).map((v) => [v.id, v.filial_id])), [vs.data]);
  return useFiltrarEmpresa(useOrdensTodas(), (o: OsRow) => filialDoVeiculo.get(o.veiculo_id) ?? null);
}
export function useVeiculosTodos() {
  return useQuery({
    queryKey: ["manut-veiculos"],
    queryFn: async () => {
      // Cada placa já vem com o manual dela (pelo modelo ou escolhido) e os ajustes de plano vigentes.
      const [vs, ms] = await Promise.all([
        supabase.from("manut_veiculos").select("*, ajustes:manut_veiculo_planos(plano_codigo,acao,intervalo_km,intervalo_meses,removido_em)").order("placa"),
        supabase.from("manut_manuais").select("id,codigo,nome,modelos,status,substitui_gerais,link_url,arquivo_path"),
      ]);
      if (vs.error) throw vs.error;
      if (ms.error) throw ms.error;
      const manuais = (ms.data ?? []) as Pick<Manual, "id" | "codigo" | "nome" | "modelos" | "status" | "substitui_gerais" | "link_url" | "arquivo_path">[];
      return ((vs.data ?? []) as unknown as (VeiculoRow & { ajustes: (AjustePlano & { removido_em: string | null })[] | null })[])
        .map((v) => comManualEAjustes(v, manuais, v.ajustes));
    },
  });
}
export function useOrdensTodas() {
  return useQuery({
    queryKey: ["manut-os"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os").select("*").order("numero", { ascending: false });
      if (error) throw error;
      return (data ?? []) as OsRow[];
    },
  });
}

/** Próximas preventivas gravadas na conclusão das O.S. (com os mesmos itens), ainda não abertas. Chave sob "manut-os": atualiza junto com as O.S. */
export function usePreventivasAgendadas() {
  return useQuery({
    queryKey: ["manut-os", "agendadas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_preventivas_agendadas")
        .select("id,veiculo_id,planos,itens,proximas,created_at,proximo_km,proxima_data,origem:manut_os!manut_preventivas_agendadas_os_origem_id_fkey(numero)")
        .eq("status", "agendada");
      if (error) throw error;
      return (data ?? []).map((r) => ({
        id: r.id, veiculo_id: r.veiculo_id, planos: r.planos, created_at: r.created_at, proximo_km: r.proximo_km, proxima_data: r.proxima_data,
        itens: (Array.isArray(r.itens) ? r.itens : []) as unknown as ItemCopia[],
        proximas: (Array.isArray(r.proximas) ? r.proximas : []) as unknown as Agendamento[],
        origem_numero: (r.origem as { numero: number } | null)?.numero ?? null,
      })) as (PreventivaAgendada & { proximas: Agendamento[]; proximo_km: number | null; proxima_data: string | null })[];
    },
  });
}

export const SITUACAO_CLS: Record<SituacaoPlano, string> = {
  vencido: "bg-destructive text-destructive-foreground",
  proximo: "bg-warning text-warning-foreground",
  em_dia: "bg-success text-success-foreground",
  concluido: "bg-muted text-muted-foreground",
};
export function SituacaoBadge({ s }: { s: SituacaoPlano }) {
  return <Status dominio="plano_manutencao" valor={s} />;
}
export const STATUS_OS: Record<string, string> = { aberta: ESTADOS.aberto.rotulo, em_execucao: ESTADOS.em_andamento.rotulo, concluida: ESTADOS.concluido.rotulo, cancelada: ESTADOS.cancelado.rotulo };
export const TIPO_OS: Record<string, string> = { preventiva: "Preventiva", corretiva: "Corretiva" };
export type TipoOs = "preventiva" | "corretiva";

type VeicForm = { placa: string; modelo: string; tipo: string; contract_id: string; filial_id: string; km_inicial: string; km_atual: string; zero_km: boolean; cambio: string; acessibilidade: boolean; padrao_cattani: boolean; data_entrada: string; intervalo_meses: string;
  montadora: string; ano_modelo: string; chassi: string; renavam: string; cor: string; proprietario: string; seguradora: string; tag_cliente: string };

export function VeiculoDialog({ veiculo, open, onOpenChange }: { veiculo: VeiculoRow | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const { permitidas } = useFilial();
  const filialPadraoId = permitidas[0]?.id ?? "";
  const frota = useVeiculos();
  const [f, setF] = useState<VeicForm | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (!open) return;

    setF({
      placa: veiculo?.placa ?? "", modelo: veiculo?.modelo ?? "", tipo: veiculo?.tipo ?? "Ônibus",
      contract_id: veiculo?.contract_id ?? "", filial_id: veiculo?.filial_id ?? filialPadraoId,
      km_inicial: String(veiculo?.km_inicial ?? 0), km_atual: String(veiculo?.km_atual ?? 0),
      zero_km: veiculo?.zero_km ?? false, cambio: veiculo?.cambio ?? "mineral",
      acessibilidade: veiculo?.acessibilidade ?? false, padrao_cattani: veiculo?.padrao_cattani ?? false,
      data_entrada: veiculo?.data_entrada ?? "",
      intervalo_meses: veiculo?.intervalo_meses ? String(veiculo.intervalo_meses) : "nenhum",
      montadora: veiculo?.montadora ?? "", ano_modelo: veiculo?.ano_modelo ?? "", chassi: veiculo?.chassi ?? "", renavam: veiculo?.renavam ?? "",
      cor: veiculo?.cor ?? "", proprietario: veiculo?.proprietario ?? "", seguradora: veiculo?.seguradora ?? "",
      tag_cliente: veiculo?.tag_cliente ?? "",
    });
  }, [open, veiculo, filialPadraoId]);
  if (!f) return null;
  const set = (p: Partial<VeicForm>) => setF({ ...f, ...p });
  const repetidas = tagsRepetidas(f.tag_cliente, frota.data ?? [], veiculo?.id);
  const salvar = async () => {
    if (!f.placa.trim()) return toast.error("Informe a placa.");
    setSalvando(true);
    const payload = {
      placa: f.placa.trim().toUpperCase(), modelo: f.modelo || null, tipo: f.tipo || null,
      contract_id: f.contract_id || null, filial_id: f.filial_id || null,
      km_inicial: Number(f.km_inicial) || 0, km_atual: Math.max(Number(f.km_atual) || 0, Number(f.km_inicial) || 0),
      km_atualizado_em: new Date().toISOString().slice(0, 10),
      zero_km: f.zero_km, cambio: f.cambio, acessibilidade: f.acessibilidade, padrao_cattani: f.padrao_cattani,
      data_entrada: f.data_entrada || null,
      intervalo_meses: f.intervalo_meses === "6" || f.intervalo_meses === "12" ? Number(f.intervalo_meses) : null,
      montadora: f.montadora.trim() || null, ano_modelo: f.ano_modelo.trim() || null,
      chassi: f.chassi.trim() ? normChassi(f.chassi) : null, renavam: f.renavam.trim() ? normRenavam(f.renavam) : null,
      cor: f.cor.trim() || null, proprietario: f.proprietario.trim() || null, seguradora: f.seguradora.trim() || null,
      tag_cliente: normTag(f.tag_cliente),
    };
    if (f.chassi.trim() && !payload.chassi) { setSalvando(false); return toast.error("Chassi inválido."); }
    if (f.renavam.trim() && !payload.renavam) { setSalvando(false); return toast.error("Renavam inválido: use 9 a 11 números."); }
    if (payload.intervalo_meses && !payload.data_entrada) { setSalvando(false); return toast.error("Informe a data de entrada na frota para o alerta por tempo."); }
    const { error } = veiculo
      ? await supabase.from("manut_veiculos").update(payload).eq("id", veiculo.id)
      : await supabase.from("manut_veiculos").insert(payload);
    setSalvando(false);
    if (error) return toast.error(error.message.includes("duplicate") ? "Já existe um veículo com essa placa." : error.message);
    toast.success("Veículo salvo.");
    invalidarVeiculos(qc);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <PainelLateralContent className="max-h-dialog max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{veiculo ? `Veículo ${veiculo.placa}` : "Novo veículo"}</DialogTitle>
          <DialogDescription>Os itens marcados definem quais planos se aplicam ao veículo.</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Placa</Label><Input value={f.placa} onChange={(e) => set({ placa: e.target.value })} /></div>
          <div><Label>Modelo</Label><Input value={f.modelo} onChange={(e) => set({ modelo: e.target.value })} placeholder="Ex.: VW 17.230 OD" /></div>
          <div><Label>TAG do cliente</Label><Input value={f.tag_cliente} maxLength={TAG_MAX} placeholder="Ex.: FRT-045" onChange={(e) => set({ tag_cliente: e.target.value.toUpperCase() })} />
            {repetidas.length > 0 && <p className="mt-1 text-xs text-destructive">TAG já usada em {repetidas.map((v) => v.placa).join(", ")}.</p>}</div>
          <div><Label>Tipo</Label><Input value={f.tipo} onChange={(e) => set({ tipo: e.target.value })} /></div>
          <div><Label>Câmbio</Label>
            <Select value={f.cambio} onValueChange={(v) => set({ cambio: v })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="mineral">Óleo mineral (LA)</SelectItem><SelectItem value="zf">ZF sintético</SelectItem><SelectItem value="outro">Outro</SelectItem></SelectContent></Select></div>
          <div className="col-span-2"><Label>Contrato</Label>
            <Select value={f.contract_id || "nenhum"} onValueChange={(v) => set({ contract_id: v === "nenhum" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="nenhum">Sem contrato</SelectItem>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent></Select></div>
          <div className="col-span-2"><Label>Filial</Label>
            <Select value={f.filial_id} onValueChange={(v) => set({ filial_id: v })}><SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{permitidas.map((fi) => <SelectItem key={fi.id} value={fi.id}>{fi.nome}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Km na entrada</Label><Input type="number" value={f.km_inicial} onChange={(e) => set({ km_inicial: e.target.value })} /></div>
          <div><Label>Hodômetro atual</Label><Input type="number" value={f.km_atual} onChange={(e) => set({ km_atual: e.target.value })} /></div>
          <div><Label>Entrada na frota</Label><Input type="date" value={f.data_entrada} onChange={(e) => set({ data_entrada: e.target.value })} /></div>
          <div><Label>Manutenção por tempo</Label>
            <Select value={f.intervalo_meses} onValueChange={(v) => set({ intervalo_meses: v })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="nenhum">Só por km</SelectItem><SelectItem value="6">A cada 6 meses</SelectItem><SelectItem value="12">A cada 12 meses</SelectItem></SelectContent></Select></div>
          <p className="col-span-2 -mt-1 text-xs text-muted-foreground">O alerta sai pelo km do plano ou pelo prazo escolhido — o que vencer primeiro.</p>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.zero_km} onCheckedChange={(v) => set({ zero_km: !!v })} />Chegou 0 km (faz MA)</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.acessibilidade} onCheckedChange={(v) => set({ acessibilidade: !!v })} />Tem acessibilidade</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.padrao_cattani} onCheckedChange={(v) => set({ padrao_cattani: !!v })} />Padrão Norauto</label>
          <h4 className="col-span-2 mt-2 border-t pt-3 text-sm font-semibold">Documento do veículo</h4>
          <div><Label>Montadora</Label><Input value={f.montadora} onChange={(e) => set({ montadora: e.target.value })} /></div>
          <div><Label>Ano modelo</Label><Input inputMode="numeric" maxLength={4} value={f.ano_modelo} onChange={(e) => set({ ano_modelo: e.target.value.replace(/\D/g, "") })} /></div>
          <div><Label>Chassi</Label><Input value={f.chassi} onChange={(e) => set({ chassi: e.target.value.toUpperCase() })} /></div>
          <div><Label>Renavam</Label><Input inputMode="numeric" value={f.renavam} onChange={(e) => set({ renavam: e.target.value })} /></div>
          <div><Label>Cor</Label><Input value={f.cor} onChange={(e) => set({ cor: e.target.value })} /></div>
          <div><Label>Proprietário</Label><Input value={f.proprietario} onChange={(e) => set({ proprietario: e.target.value })} /></div>
          <div className="col-span-2"><Label>Seguradora</Label><Input value={f.seguradora} onChange={(e) => set({ seguradora: e.target.value })} /></div>
          {veiculo && (veiculo.locacao_contrato || veiculo.locacao_cliente_nome) && (
            <div className="col-span-2 rounded border bg-muted/40 p-2 text-xs">
              <div className="mb-1 font-semibold">Locação (relatório da locadora)</div>
              <div>Cliente: {veiculo.locacao_cliente_nome ?? "—"} · Contrato comercial: {veiculo.locacao_contrato_comercial ?? "—"}</div>
              <div>Contrato de locação: {veiculo.locacao_contrato ?? "—"} · {veiculo.locacao_tipo_contrato ?? ""}</div>
              <div>Início: {veiculo.locacao_inicio ? veiculo.locacao_inicio.split("-").reverse().join("/") : "—"} · Término: {veiculo.locacao_termino ? veiculo.locacao_termino.split("-").reverse().join("/") : "—"}</div>
            </div>
          )}
        </div>
        <DialogFooter><Button onClick={salvar} disabled={salvando}>Salvar</Button></DialogFooter>
      </PainelLateralContent>
    </Dialog>
  );
}

/** Solicitação da esteira que originou a O.S. corretiva (fica vinculada ao cartão). */
export type OrigemSolicitacao = { id: string; numero: number; descricao: string; categoria: string; prioridade: string; km: number | null };

/**
 * Abre a O.S. preventiva (copia os itens dos planos escolhidos — o checklist fica congelado na O.S.)
 * ou corretiva (problema, categoria, causa, prioridade e os serviços a executar).
 */
export function AbrirOsDialog({ veiculo, sugeridos, planos, open, onOpenChange, tipoInicial = "preventiva", solicitacao = null, onAberta }: {
  veiculo: VeiculoRow | null; sugeridos: string[]; planos: PlanoRow[]; open: boolean; onOpenChange: (o: boolean) => void;
  tipoInicial?: TipoOs; solicitacao?: OrigemSolicitacao | null; onAberta?: () => void;
}) {
  const qc = useQueryClient();
  const cadastros = useCadastrosOs();
  const aprender = useAprenderCadastros();
  const [tipo, setTipo] = useState<TipoOs>(tipoInicial);
  const [sel, setSel] = useState<string[]>([]);
  const [km, setKm] = useState("");
  const [desc, setDesc] = useState("");
  const [servicos, setServicos] = useState("");
  const [categoria, setCategoria] = useState("Outro");
  const [causa, setCausa] = useState("falha");
  const [prioridade, setPrioridade] = useState("normal");
  const [fornecedor, setFornecedor] = useState("");
  const [telefone, setTelefone] = useState("");
  const [agendada, setAgendada] = useState("");
  const [tag, setTag] = useState("");
  const [extras, setExtras] = useState(true);
  const [sinistro, setSinistro] = useState(false);
  const [bo, setBo] = useState("");
  const [condutor, setCondutor] = useState("");
  const [salvando, setSalvando] = useState(false);
  const agendadas = usePreventivasAgendadas();
  useEffect(() => {
    if (!open) return;
    setExtras(true); setSinistro(false); setBo(""); setCondutor("");
    setTipo(tipoInicial); setSel(tipoInicial === "preventiva" ? sugeridos : []);
    setKm(String(Math.max(veiculo?.km_atual ?? 0, solicitacao?.km ?? 0) || ""));
    setDesc(solicitacao?.descricao ?? ""); setServicos("");
    setCategoria(solicitacao && (CATEGORIAS_CORRETIVA as readonly string[]).includes(solicitacao.categoria) ? solicitacao.categoria : "Outro");
    setFornecedor(""); setTelefone(""); setAgendada(new Date().toLocaleDateString("en-CA")); setCausa("falha"); setPrioridade(solicitacao?.prioridade ?? "normal");
    setTag(veiculo?.tag_cliente ?? "");
  }, [open, sugeridos, veiculo, tipoInicial, solicitacao]);
  if (!veiculo) return null;
  // Preventiva já agendada por uma O.S. anterior: a nova O.S. repete os mesmos itens dela.
  const copia = itensNovaPreventiva(sel, planos, (agendadas.data ?? []).filter((a) => a.veiculo_id === veiculo.id), extras);
  const abrir = async () => {
    if (tipo === "preventiva" && !sel.length) return toast.error("Escolha ao menos um plano preventivo.");
    if (tipo === "corretiva" && desc.trim().length < 5) return toast.error("Descreva o problema da manutenção corretiva.");
    if (!agendada) return toast.error("Informe a data de agendamento.");
    if (!(Number(km) > 0)) return toast.error("Informe o km atual do veículo na abertura da O.S.");
    setSalvando(true);
    const { data: { user } } = await supabase.auth.getUser();
    const corretiva = tipo === "corretiva";
    const { data: os, error } = await supabase.from("manut_os").insert({
      veiculo_id: veiculo.id, planos: corretiva ? [] : sel, tipo,
      km_abertura: Number(km), descricao: desc.trim() || null, created_by: user?.id ?? null,
      categoria: corretiva ? categoria : null, causa: corretiva ? (sinistro ? "acidente" : causa) : null, prioridade: corretiva ? prioridade : "normal",
      sinistro: corretiva && sinistro, sinistro_bo: corretiva && sinistro ? bo.trim() || null : null, sinistro_condutor: corretiva && sinistro ? condutor.trim() || null : null,
      fornecedor: fornecedor.trim() || null, fornecedor_telefone: telefone.trim() || null, data_agendada: agendada,
      tag_cliente: normTag(tag),
    }).select("id,numero").single();
    if (error || !os) { setSalvando(false); return toast.error(error?.message ?? "Erro ao abrir O.S."); }
    // Veículo sem TAG: a TAG digitada na O.S. passa a valer no cadastro do veículo.
    if (normTag(tag) && !normTag(veiculo.tag_cliente)) {
      const r = await supabase.from("manut_veiculos").update({ tag_cliente: normTag(tag) }).eq("id", veiculo.id);
      if (!r.error) invalidarVeiculos(qc);
    }
    const itens: { os_id: string; plano_codigo: string | null; ordem: number; codigo: string | null; descricao: string; acao: string }[] = corretiva
      ? servicos.split("\n").map((l) => l.trim()).filter(Boolean).map((l, idx) => ({
          os_id: os.id, plano_codigo: null, ordem: idx, codigo: String(idx + 1), descricao: l, acao: "corrigir",
        }))
      : copia.itens.map((i) => ({ os_id: os.id, plano_codigo: i.plano_codigo, ordem: i.ordem, codigo: i.codigo, descricao: i.descricao, acao: i.acao }));
    if (itens.length) {
      const r = await supabase.from("manut_os_itens").insert(itens);
      if (r.error) toast.error(r.error.message);
    }
    if (solicitacao) {
      const r = await supabase.from("manut_solicitacoes").update({ os_id: os.id }).eq("id", solicitacao.id);
      if (r.error) toast.error(`O.S. aberta, mas não foi possível vincular ao cartão: ${r.error.message}`);
    } else {
      const r = await supabase.rpc("manut_os_para_esteira", { _os: os.id });
      if (r.error) toast.error(`O.S. aberta, mas não entrou na esteira: ${r.error.message}`);
      qc.invalidateQueries({ queryKey: ["manut-esteira"] });
    }
    void aprender([{ tipo: "fornecedor", nome: fornecedor, contato: telefone }]);
    setSalvando(false);
    toast.success(`O.S. ${corretiva ? "corretiva" : "preventiva"} nº ${os.numero} aberta.`);
    qc.invalidateQueries({ queryKey: ["manut-os"] });
    onAberta?.();
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dialog max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>Abrir O.S. — {rotuloVeiculo(veiculo.placa, veiculo.tag_cliente)}</DialogTitle>
          <DialogDescription>
            {tipo === "preventiva" ? "Planos vencidos ou próximos já vêm marcados. M2 entra junto com o M1." : "Para quebras, defeitos e avarias. Não altera o agendamento das preventivas."}
            {solicitacao ? ` Origem: solicitação nº ${solicitacao.numero} da esteira.` : ""}
          </DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de manutenção">
          {(["preventiva", "corretiva"] as const).map((t) => (
            <Button key={t} type="button" role="radio" aria-checked={tipo === t} variant={tipo === t ? "default" : "outline"}
              onClick={() => { setTipo(t); setSel(t === "preventiva" ? sugeridos : []); }}>
              {TIPO_OS[t]}
            </Button>
          ))}
        </div>
        <div className="space-y-3">
          {tipo === "preventiva" ? (
            <div className="space-y-2">
              {/* Só os planos do tipo/modelo deste veículo (ex.: Hilux não recebe planos de micro-ônibus ou IVECO). */}
              <p className="text-xs text-muted-foreground">Planos para {GRUPO_CURTO[grupoVeiculo(veiculo)].toLowerCase()}{veiculo.modelo ? ` · ${veiculo.modelo}` : ""}{(() => { const n = planos.filter((p) => p.ativo && !planoServeAoVeiculo(p, veiculo)).length; return n ? ` (${n} de outros modelos ou manuais ocultos)` : ""; })()}</p>
              {veiculo.manual && (
                <p className="text-xs">Manual: <BotaoManual manual={veiculo.manual} /> {veiculo.manual.aprovado ? "" : <span className="text-warning">(rascunho — os planos dele entram quando for aprovado)</span>}</p>
              )}
              {planos.filter((p) => p.ativo && (planoServeAoVeiculo(p, veiculo) || sel.includes(p.codigo))).map((p) => (
                <label key={p.codigo} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={sel.includes(p.codigo)} onCheckedChange={(v) => setSel(v ? [...sel, p.codigo] : sel.filter((c) => c !== p.codigo))} />
                  <span className="font-semibold">{p.codigo}</span> {p.nome}
                  <span className="text-xs text-muted-foreground">({intervaloLabel(planoEfetivo(p, veiculo)).toLowerCase()} · {p.itens.length} itens)</span>
                </label>
              ))}
              {copia.origens.length > 0 && (
                <div className="rounded-md border border-primary/40 bg-primary/5 p-2 text-xs">
                  <p>Preventiva agendada na conclusão da{copia.origens.length > 1 ? "s" : ""} O.S. nº {copia.origens.map((o) => o.origem_numero ?? "—").join(", ")}: a nova O.S. repete os mesmos itens ({copia.itens.length}).</p>
                  {copia.extras > 0 && (
                    <label className="mt-1 flex items-center gap-2"><Checkbox checked={extras} onCheckedChange={(v) => setExtras(!!v)} />
                      Incluir os {copia.extras} item(ns) adicional(is) da O.S. anterior</label>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Sistema / categoria</Label>
                <Select value={categoria} onValueChange={setCategoria}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIAS_CORRETIVA.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
              <div><Label>Causa</Label>
                <Select value={causa} onValueChange={setCausa}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(CAUSAS_CORRETIVA).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
              <label className="col-span-2 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-sm">
                <Checkbox checked={sinistro} onCheckedChange={(v) => { setSinistro(!!v); if (v) setCausa("acidente"); }} className="mt-0.5" />
                <span><b>Sinistro</b> — acidente ou avaria com boletim de ocorrência. A O.S. passa a exigir B.O., fotos da avaria, CNH do condutor e CRLV, além dos checklists de entrada e saída.</span>
              </label>
              {sinistro && <>
                <div><Label>Nº do boletim de ocorrência</Label><Input value={bo} onChange={(e) => setBo(e.target.value)} placeholder="Pode informar depois" /></div>
                <div><Label>Condutor</Label><Input value={condutor} onChange={(e) => setCondutor(e.target.value)} /></div>
              </>}
              <div className="col-span-2"><Label>Prioridade</Label>
                <Select value={prioridade} onValueChange={setPrioridade}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(PRIORIDADE_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
              <div className="col-span-2"><Label>Problema relatado</Label>
                <Textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ex.: ruído no freio dianteiro, veículo puxando para a direita" /></div>
              <div className="col-span-2"><Label>Serviços a executar (um por linha)</Label>
                <Textarea rows={4} value={servicos} onChange={(e) => setServicos(e.target.value)} placeholder={"Substituir pastilhas dianteiras\nRetificar discos"} />
                <p className="mt-1 text-xs text-muted-foreground">Viram o checklist da O.S. Dá para incluir mais serviços durante a execução.</p></div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Km atual na abertura (obrigatório)</Label><Input type="number" value={km} onChange={(e) => setKm(e.target.value)} /></div>
            <div><Label>Data de agendamento</Label><Input type="date" value={agendada} onChange={(e) => setAgendada(e.target.value)} /></div>
            <div className="col-span-2"><Label>TAG do cliente</Label><Input value={tag} maxLength={TAG_MAX} placeholder="Identificação do veículo no cliente" onChange={(e) => setTag(e.target.value.toUpperCase())} />
              {!veiculo.tag_cliente && <p className="mt-1 text-xs text-muted-foreground">O veículo ainda não tem TAG — a informada aqui fica salva no cadastro dele.</p>}</div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Fornecedor / oficina<GerenciarCadastroBotao tipo="fornecedor" /></Label><Input list="cad-os-fornecedor" value={fornecedor} placeholder="Ex.: Oficina Central"
              onChange={(e) => { const v = e.target.value; setFornecedor(v); const c = contatoDoCadastro(cadastros.data ?? [], "fornecedor", v); if (c && !telefone.trim()) setTelefone(c); }} />
              <CadastroOsDatalist id="cad-os-fornecedor" tipo="fornecedor" /></div>
            <div><Label>Telefone de contato</Label><Input type="tel" value={telefone} onChange={(e) => setTelefone(mascaraTelefone(e.target.value))} placeholder="(91) 99999-9999" /></div>
          </div>
          <p className="-mt-1 text-xs text-muted-foreground">A data de agendamento e o fornecedor entram sozinhos no histórico de manutenção do veículo.</p>
          {tipo === "preventiva" && <div><Label>Observação</Label><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></div>}
        </div>
        <DialogFooter><Button onClick={abrir} disabled={salvando}>Abrir O.S. {tipo}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const dataBR = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");

/** Histórico de manutenção do veículo: todas as O.S. dele (mais recentes primeiro), com data de agendamento e fornecedor informados na abertura. */
export function HistoricoManutencaoDialog({ veiculo, onClose }: { veiculo: VeiculoRow | null; onClose: () => void }) {
  const ordens = useOrdens();
  const contratos = useContratos();
  if (!veiculo) return null;
  const lista = (ordens.data ?? []).filter((o) => o.veiculo_id === veiculo.id);
  const contratoDe = (id: string | null | undefined) => (contratos.data ?? []).find((c) => c.id === id);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="max-h-dialog max-w-4xl overflow-y-auto">
        <DialogHeader><DialogTitle>Histórico de manutenção — {rotuloVeiculo(veiculo.placa, veiculo.tag_cliente)}</DialogTitle>
          <DialogDescription>Cada O.S. aberta entra aqui automaticamente, com o contrato do veículo na abertura, a data de agendamento e o fornecedor.</DialogDescription></DialogHeader>
        {ordens.isLoading ? <Carregando /> : !lista.length ? <EstadoVazio texto="Nenhuma O.S. para este veículo." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1 pr-2">O.S.</th><th className="pr-2">TAG</th><th className="pr-2">Tipo</th><th className="pr-2">Contrato</th><th className="pr-2">Serviço</th><th className="pr-2">Agendada para</th>
                <th className="pr-2">Fornecedor / oficina</th><th className="pr-2">Km</th><th className="pr-2">Concluída</th><th>Status</th>
              </tr></thead>
              <tbody>{lista.map((o) => (
                <tr key={o.id} className="border-b last:border-0 align-top">
                  <td className="py-1.5 pr-2 font-semibold">{o.numero}</td>
                  <td className="pr-2">{o.tag_cliente ?? "—"}</td>
                  <td className="pr-2">{TIPO_OS[o.tipo] ?? o.tipo}</td>
                  <td className="max-w-[12rem] pr-2">{(() => { const c = contratoDe(o.contract_id); return c ? <><ClienteNome nome={c.contratada} tamanho="xs" /><div className="text-xs text-muted-foreground">{c.numero_contrato}</div></> : <span className="text-muted-foreground">Sem contrato</span>; })()}</td>
                  <td className="max-w-[14rem] pr-2">{o.tipo === "corretiva" ? (o.categoria ?? "Corretiva") : o.planos.join(" + ")}</td>
                  <td className="pr-2">{dataBR(o.data_agendada)}</td>
                  <td className="pr-2">{o.fornecedor ?? "—"}{o.fornecedor_telefone && <div className="text-xs text-muted-foreground">{o.fornecedor_telefone}</div>}</td>
                  <td className="pr-2">{(o.km_fechamento ?? o.km_abertura)?.toLocaleString("pt-BR") ?? "—"}</td>
                  <td className="pr-2">{dataBR(o.concluida_em)}</td>
                  <td><Status dominio="os" valor={o.status} /></td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </PainelLateralContent>
    </Dialog>
  );
}

/** Abre o manual do veículo: o PDF enviado (link temporário da pasta privada) ou o link oficial. */
export async function abrirManual(m: { link_url?: string | null; arquivo_path?: string | null }) {
  if (m.arquivo_path) {
    const { data, error } = await supabase.storage.from("manut-manuais").createSignedUrl(m.arquivo_path, 600);
    if (error || !data) return toast.error("Não foi possível abrir o PDF do manual.");
    window.open(data.signedUrl, "_blank", "noopener");
    return;
  }
  if (urlSegura(m.link_url)) window.open(urlSegura(m.link_url), "_blank", "noopener");
  else toast.error("Este manual ainda não tem PDF nem link.");
}

export function BotaoManual({ manual }: { manual: { nome?: string; codigo?: string; link_url?: string | null; arquivo_path?: string | null } }) {
  return (
    <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => abrirManual(manual)}>
      {manual.nome ?? manual.codigo ?? "abrir manual"}
    </button>
  );
}
