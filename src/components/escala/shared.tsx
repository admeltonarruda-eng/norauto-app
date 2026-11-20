import { nomeRh } from "@/lib/nome-rh";
import { useMemo, useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { confirmar } from "@/components/Confirmar";
import { EstadoVazio } from "@/components/EstadosLista";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Info, Plus, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useContratos } from "@/components/sgg/shared";
import { hojeIso } from "@/lib/billing-status";
import { copiarModelo, modelosDoSistema, validarModelo, type ModeloEscala } from "@/lib/escala-modelos";
import {
  PADROES, SEMANA_CURTA, STATUS_LABEL, conferirPegas, folgasPadrao, gerarDias, hhmm, jornada, minDe, regraDoPadrao, somarDias, validar, nivelMaximo,
  type Alerta, type Ajuste, type EscalaBase, type Nivel, type Segmento, type Status,
} from "@/lib/escala";

export type Escala = {
  id: string; contract_id: string; colaborador_id: string | null; motorista: string; funcao: string; veiculo: string | null; placa: string | null; rota: string | null;
  tipo: string; padrao: string; data_base: string; folgas_semana: number[]; horarios: Segmento[]; convencao_coletiva: boolean;
  inicio: string | null; fim: string | null; ativo: boolean; observacoes: string | null; modelo_nome?: string | null; sexo?: "M" | "F" | null;
};
export type AjusteRow = Ajuste & { id: string; escala_id: string };

export const TIPO_ESCALA: Record<string, string> = { turno: "Turno", adm: "Administrativo", eventual: "Eventual" };

function useModelosEscala() {
  return useQuery({
    queryKey: ["escala-modelos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("escala_modelos").select("*").order("nome");
      if (error) throw error;
      return (data ?? []).map((m) => ({ ...m, horarios: m.horarios as unknown as Segmento[] })) as ModeloEscala[];
    },
  });
}

export function useEscalas() {
  return useQuery({
    queryKey: ["escalas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("escalas").select("*, sgg_colaboradores(sexo)").order("motorista");
      if (error) throw error;
      return (data ?? []).map(({ sgg_colaboradores: col, ...e }) => ({ ...e, sexo: ((col as { sexo?: string } | null)?.sexo ?? null) as "M" | "F" | null, horarios: (Array.isArray(e.horarios) ? e.horarios : []) as unknown as Segmento[] })) as Escala[];
    },
  });
}

export function useAjustes(de: string, ate: string) {
  return useQuery({
    queryKey: ["escala-ajustes", de, ate],
    queryFn: async () => {
      const { data, error } = await supabase.from("escala_ajustes").select("id,escala_id,data,tipo,observacao,horarios").gte("data", de).lte("data", ate);
      if (error) throw error;
      return (data ?? []).map((a) => ({ ...a, horarios: Array.isArray(a.horarios) && a.horarios.length ? (a.horarios as unknown as Segmento[]) : null })) as AjusteRow[];
    },
  });
}

export const agruparAjustes = (lista: AjusteRow[] | undefined) => {
  const m = new Map<string, AjusteRow[]>();
  for (const a of lista ?? []) m.set(a.escala_id, [...(m.get(a.escala_id) ?? []), a]);
  return m;
};

export const STATUS_CLASS: Record<Status, string> = {
  T: "bg-success text-success-foreground",
  EX: "bg-primary text-primary-foreground",
  F: "bg-muted text-muted-foreground",
  FE: "bg-accent/25 text-foreground",
  AF: "bg-destructive/25 text-foreground",
  TR: "bg-warning text-warning-foreground",
  D: "bg-secondary text-secondary-foreground",
};

export function Legenda() {
  return (
    <div className="flex flex-wrap gap-2 text-xs">
      {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
        <span key={s} className="flex items-center gap-1"><span className={`inline-flex h-5 min-w-7 items-center justify-center rounded px-1 font-semibold ${STATUS_CLASS[s]}`}>{s}</span>{STATUS_LABEL[s]}</span>
      ))}
    </div>
  );
}

/** Checa a escala no ano corrente inteiro (contagens de dias seguidos e domingos). */
export function alertasDaEscala(e: EscalaBase, ajustes: Ajuste[] = [], ano = Number(hojeIso().slice(0, 4))): Alerta[] {
  const de = `${ano}-01-01`;
  return validar(e, gerarDias(e, somarDias(de, -7), `${ano}-12-31`, ajustes));
}

export function NivelBadge({ nivel, n }: { nivel: Nivel | null; n?: number }) {
  if (nivel === "critico") return <Badge variant="destructive" className="gap-1"><ShieldAlert className="h-3 w-3" />Irregular{n ? ` · ${n}` : ""}</Badge>;
  if (nivel === "atencao") return <Badge className="gap-1 bg-warning text-warning-foreground hover:bg-warning"><AlertTriangle className="h-3 w-3" />Atenção{n ? ` · ${n}` : ""}</Badge>;
  return <Badge className="gap-1 bg-success text-success-foreground hover:bg-success"><ShieldCheck className="h-3 w-3" />Conforme</Badge>;
}

export function AlertasLista({ alertas }: { alertas: Alerta[] }) {
  if (!alertas.length) return <EstadoVazio texto="Nenhum ponto de atenção na checagem legal." />;
  const ordem: Record<Nivel, number> = { critico: 0, atencao: 1, info: 2 };
  return (
    <ul className="space-y-2">
      {[...alertas].sort((a, b) => ordem[a.nivel] - ordem[b.nivel]).map((a) => (
        <li key={a.codigo} className="flex gap-2 rounded-md border border-border p-2 text-sm">
          {a.nivel === "critico" ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /> : a.nivel === "atencao" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
          <div>
            <p className="font-medium">{a.titulo}</p>
            <p className="text-muted-foreground">{a.detalhe}</p>
            {a.base !== "—" && <p className="text-xs text-muted-foreground">{a.base}</p>}
            {a.sugestao && <p className="mt-1 rounded bg-muted/50 px-2 py-1"><span className="font-medium">{a.nivel === "info" && a.codigo !== "sem_horario" ? "Para continuar atendendo: " : "Como adequar: "}</span>{a.sugestao}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export const horarioTexto = (h: Segmento[]) => (h.length ? h.map((s) => `${s.inicio}–${s.fim}`).join(" · ") : "—");
export const jornadaTexto = (h: Segmento[]) => {
  const j = jornada(h);
  return j ? hhmm(j.trabalhado) : "—";
};

const ORDINAL = (i: number) => `${i + 1}ª pega`;
const GRADE = "grid-cols-[3.25rem_minmax(0,9rem)_minmax(0,9rem)_2.75rem_2rem]";
const duracao = (s: Segmento) => {
  const i = minDe(s.inicio), f = minDe(s.fim);
  if (isNaN(i) || isNaN(f)) return null;
  return (f - i + 1440) % 1440;
};
/** Sugestão para a próxima pega: 1h depois da última saída, com 3h de duração. */
const proximaPega = (v: Segmento[]): Segmento => {
  const ult = v[v.length - 1];
  const f = ult ? minDe(ult.fim) : NaN;
  if (isNaN(f)) return { inicio: v.length ? "13:00" : "07:00", fim: v.length ? "17:00" : "11:00" };
  const i = (f + 60) % 1440;
  return { inicio: hhmm(i), fim: hhmm((i + 180) % 1440) };
};

/** Editor das pegas do dia: cada pega com entrada e saída, quantas forem precisas. */
export function HorariosEditor({ value, onChange, compacto = false }: { value: Segmento[]; onChange: (v: Segmento[]) => void; compacto?: boolean }) {
  const j = jornada(value);
  const problemas = conferirPegas(value);
  const muda = (i: number, campo: keyof Segmento, v: string) => onChange(value.map((x, k) => (k === i ? { ...x, [campo]: v } : x)));
  return (
    <div className="space-y-1.5">
      {!value.length && <p className="text-xs text-muted-foreground">Sem pegas. Adicione a 1ª pega com a entrada e a saída do motorista.</p>}
      {value.length > 0 && (
        <div className={`grid ${GRADE} items-center gap-x-2 text-2xs text-muted-foreground`}><span /><span>Entrada</span><span>Saída</span><span>Duração</span><span /></div>
      )}
      {value.map((s, i) => {
        const d = duracao(s);
        const iv = j && i > 0 ? j.intervalos[i - 1] : null;
        return (
          <div key={i}>
            {iv != null && !isNaN(iv) && <p className="pl-1 text-2xs text-muted-foreground">↳ intervalo {hhmm(Math.max(iv, 0))}</p>}
            <div className={`grid ${GRADE} items-center gap-x-2`}>
              <span className="text-xs font-medium">{ORDINAL(i)}</span>
              <Input type="time" aria-label={`Entrada da ${ORDINAL(i)}`} className={compacto ? "h-8 min-w-0 px-2" : "min-w-0"} value={s.inicio} onChange={(e) => muda(i, "inicio", e.target.value)} />
              <Input type="time" aria-label={`Saída da ${ORDINAL(i)}`} className={compacto ? "h-8 min-w-0 px-2" : "min-w-0"} value={s.fim} onChange={(e) => muda(i, "fim", e.target.value)} />
              <span className="text-xs text-muted-foreground">{d != null ? hhmm(d) : "—"}</span>
              <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remover ${ORDINAL(i)}`} onClick={() => onChange(value.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, proximaPega(value)])}><Plus className="mr-1 h-3.5 w-3.5" />Adicionar pega</Button>
        {j && <span className="text-xs text-muted-foreground">{value.length} pega(s) · trabalho {hhmm(j.trabalhado)} · das {hhmm(j.inicio % 1440)} às {hhmm(j.fim % 1440)}{j.maiorIntervalo ? ` · maior intervalo ${hhmm(j.maiorIntervalo)}` : ""}</span>}
      </div>
      {problemas.length > 0 && <ul className="space-y-0.5 text-xs text-destructive">{problemas.map((p) => <li key={p}>{p}</li>)}</ul>}
    </div>
  );
}

export function useColaboradores() {
  return useQuery({
    queryKey: ["escala-colaboradores"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_colaboradores").select("id,nome,funcao,contract_id,ativo").eq("ativo", true).order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function EscalaDialog({ escala, contratoInicial, onClose }: { escala: Escala | null; contratoInicial?: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const colabs = useColaboradores();
  const modelos = useModelosEscala();
  const existentes = useEscalas();
  const [criandoModelo, setCriandoModelo] = useState(false);
  const [nomeModelo, setNomeModelo] = useState("");
  const [salvandoModelo, setSalvandoModelo] = useState(false);
  const [modeloSelecionado, setModeloSelecionado] = useState("");
  const [f, setF] = useState({
    contract_id: escala?.contract_id ?? contratoInicial ?? "",
    colaborador_id: escala?.colaborador_id ?? "",
    motorista: escala?.motorista ?? "",
    funcao: escala?.funcao ?? "Motorista",
    veiculo: escala?.veiculo ?? "",
    placa: escala?.placa ?? "",
    rota: escala?.rota ?? "",
    tipo: escala?.tipo ?? "turno",
    padrao: escala?.padrao ?? "6x1",
    data_base: escala?.data_base ?? hojeIso(),
    folgas_semana: escala?.folgas_semana ?? [0],
    horarios: escala?.horarios ?? [],
    convencao_coletiva: escala?.convencao_coletiva ?? false,
    inicio: escala?.inicio ?? "",
    fim: escala?.fim ?? "",
    ativo: escala?.ativo ?? true,
    observacoes: escala?.observacoes ?? "",
    modelo_nome: escala?.modelo_nome ?? "",
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((o) => ({ ...o, [k]: v }));
  const regra = regraDoPadrao(f.padrao);
  const base: EscalaBase = { ...f, inicio: f.inicio || null, fim: f.fim || null, folgas_semana: regra.tipo === "semanal" ? f.folgas_semana : [] };
  const alertas = useMemo(() => alertasDaEscala(base), [JSON.stringify(base)]); // eslint-disable-line react-hooks/exhaustive-deps
  const proximos = useMemo(() => gerarDias(base, hojeIso(), somarDias(hojeIso(), 20)), [JSON.stringify(base)]); // eslint-disable-line react-hooks/exhaustive-deps
  const doContrato = (colabs.data ?? []).filter((c) => !f.contract_id || c.contract_id === f.contract_id || c.id === f.colaborador_id);
  const opcoesModelo = [...modelosDoSistema(existentes.data ?? []), ...(modelos.data ?? []).filter((m) => m.contract_id === f.contract_id)];

  function escolherModelo(id: string) {
    const m = opcoesModelo.find((m) => m.id === id);
    if (!m) return;
    setModeloSelecionado(id);
    setF((o) => ({ ...o, ...copiarModelo(m), modelo_nome: m.nome }));
  }

  async function salvarModelo() {
    if (!f.contract_id) return toast.error("Escolha o contrato.");
    const erro = validarModelo(nomeModelo, f);
    if (erro) return toast.error(erro);
    setSalvandoModelo(true);
    const { data, error } = await supabase.from("escala_modelos").insert({
      contract_id: f.contract_id, nome: nomeModelo.trim(), ...copiarModelo(f),
      horarios: f.horarios as unknown as Json,
    }).select("id").single();
    setSalvandoModelo(false);
    if (error) return toast.error(error.code === "23505" ? "Já existe um modelo com esse nome neste contrato." : error.message);
    await qc.invalidateQueries({ queryKey: ["escala-modelos"] });
    setModeloSelecionado(data.id);
    set("modelo_nome", nomeModelo.trim());
    setCriandoModelo(false);
    setNomeModelo("");
    toast.success("Modelo salvo para este contrato.");
  }

  function trocarPadrao(p: string) {
    setModeloSelecionado("");
    const r = regraDoPadrao(p);
    setF((o) => ({ ...o, modelo_nome: "", padrao: p, folgas_semana: r.tipo === "semanal" ? folgasPadrao(r) : [], tipo: p === "5x2" ? "adm" : p === "sob_demanda" ? "eventual" : o.tipo === "adm" || o.tipo === "eventual" ? "turno" : o.tipo }));
  }

  async function salvar() {
    if (!f.contract_id) return toast.error("Escolha o contrato.");
    if (!f.motorista.trim()) return toast.error("Informe o motorista.");
    if (regra.tipo === "semanal" && f.folgas_semana.length !== regra.folga) return toast.error(`Marque ${regra.folga} dia(s) de folga na semana.`);
    const erroPegas = conferirPegas(f.horarios)[0];
    if (erroPegas) return toast.error(erroPegas);
    const row = {
      contract_id: f.contract_id, colaborador_id: f.colaborador_id || null, motorista: f.motorista.trim(), funcao: f.funcao || "Motorista",
      veiculo: f.veiculo || null, placa: f.placa ? f.placa.toUpperCase() : null, rota: f.rota || null, tipo: f.tipo, padrao: f.padrao,
      data_base: f.data_base, folgas_semana: base.folgas_semana, horarios: f.horarios.filter((s) => s.inicio && s.fim) as unknown as Json, convencao_coletiva: f.convencao_coletiva,
      inicio: f.inicio || null, fim: f.fim || null, ativo: f.ativo, observacoes: f.observacoes || null, modelo_nome: f.modelo_nome || null,
    };
    const { error } = escala ? await supabase.from("escalas").update(row).eq("id", escala.id) : await supabase.from("escalas").insert(row);
    if (error) return toast.error(error.message);
    toast.success("Escala salva.");
    qc.invalidateQueries({ queryKey: ["escalas"] });
    onClose();
  }
  async function excluir() {
    if (!escala || !(await confirmar(`Excluir a escala de ${escala.motorista}?`))) return;
    const { error } = await supabase.from("escalas").delete().eq("id", escala.id);
    if (error) return toast.error(error.message);
    toast.success("Escala excluída.");
    qc.invalidateQueries({ queryKey: ["escalas"] });
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="max-h-dialog max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{escala ? `Escala — ${nomeRh(escala.motorista)}` : "Nova escala"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2 [&>div]:min-w-0 [&_[role=combobox]]:w-full [&_[role=combobox]]:min-w-0 [&_[role=combobox]>span]:truncate">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>Contrato / cliente</Label>
            <Select value={f.contract_id} onValueChange={(v) => { setModeloSelecionado(""); setF((o) => ({ ...o, contract_id: v, modelo_nome: "" })); }}>
              <SelectTrigger><SelectValue placeholder="Escolha o contrato" /></SelectTrigger>
              <SelectContent>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>Modelo de escala</Label>
            <div className="flex flex-wrap gap-2">
              <Select value={modeloSelecionado} onValueChange={escolherModelo}>
                <SelectTrigger className="min-w-0 flex-1" aria-label="Modelo de escala"><SelectValue placeholder={f.modelo_nome || "Escolha um modelo"} /></SelectTrigger>
                <SelectContent>{opcoesModelo.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}{m.contract_id ? ` · ${m.padrao} · contrato` : " · padrão"}</SelectItem>)}</SelectContent>
              </Select>
              <Button type="button" variant="outline" disabled={!f.contract_id} onClick={() => setCriandoModelo((v) => !v)}><Plus className="mr-1 h-4 w-4" />Criar modelo</Button>
            </div>
            {modelos.error && <p className="text-xs text-destructive">Não foi possível carregar os modelos do contrato. <Button type="button" variant="link" size="sm" onClick={() => modelos.refetch()}>Tentar novamente</Button></p>}
            {criandoModelo && <div className="flex flex-wrap items-end gap-2">
              <div className="grid min-w-48 flex-1 gap-1.5"><Label htmlFor="nome-modelo-escala">Nome do novo modelo</Label><Input id="nome-modelo-escala" maxLength={100} value={nomeModelo} onChange={(e) => setNomeModelo(e.target.value)} placeholder="Ex.: Administrativo manhã" /></div>
              <Button type="button" variant="secondary" disabled={salvandoModelo} onClick={salvarModelo}>{salvandoModelo ? "Salvando…" : "Salvar modelo"}</Button>
            </div>}
          </div>
          <div className="grid gap-1.5">
            <Label>Motorista</Label>
            <Input list="escala-colabs" value={f.motorista} onChange={(e) => {
              const c = (colabs.data ?? []).find((x) => x.nome === e.target.value);
              setF((o) => ({ ...o, motorista: e.target.value, colaborador_id: c?.id ?? "", funcao: c?.funcao || o.funcao }));
            }} placeholder="Nome ou escolha da lista" />
            <datalist id="escala-colabs">{doContrato.map((c) => <option key={c.id} value={c.nome}>{c.funcao ?? ""}</option>)}</datalist>
            <span className="text-xs text-muted-foreground">{f.colaborador_id ? "Ligado ao cadastro do SGG." : "Escolha da lista para ligar ao cadastro do colaborador."}</span>
          </div>
          <div className="grid gap-1.5"><Label>Função</Label><Input value={f.funcao} onChange={(e) => set("funcao", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Veículo</Label><Input value={f.veiculo} onChange={(e) => set("veiculo", e.target.value)} placeholder="Ônibus, micro, van…" /></div>
          <div className="grid gap-1.5"><Label>Placa</Label><Input value={f.placa} onChange={(e) => set("placa", e.target.value)} /></div>
          <div className="grid gap-1.5 sm:col-span-2"><Label>Rota</Label><Input value={f.rota} onChange={(e) => set("rota", e.target.value)} /></div>
          <div className="grid gap-1.5">
            <Label>Padrão da escala</Label>
            <Select value={PADROES.some((p) => p.padrao === f.padrao) ? f.padrao : "outro"} onValueChange={(v) => v !== "outro" && trocarPadrao(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {PADROES.map((p) => <SelectItem key={p.padrao} value={p.padrao}>{p.padrao === "sob_demanda" ? "Sob demanda" : p.padrao} — {p.descricao}</SelectItem>)}
                {!PADROES.some((p) => p.padrao === f.padrao) && <SelectItem value="outro">{f.padrao}</SelectItem>}
              </SelectContent>
            </Select>
            <Input className="h-8 text-xs" placeholder="Outro padrão (ex.: 8x6)" onBlur={(e) => /^\d+x\d+$/i.test(e.target.value.trim()) && trocarPadrao(e.target.value.trim().toLowerCase())} />
          </div>
          <div className="grid gap-1.5">
            <Label>Tipo</Label>
            <Select value={f.tipo} onValueChange={(v) => set("tipo", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(TIPO_ESCALA).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {regra.tipo === "semanal" ? (
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Folga(s) na semana — marque {regra.folga}</Label>
              <div className="flex flex-wrap gap-1">
                {SEMANA_CURTA.map((d, w) => {
                  const on = f.folgas_semana.includes(w);
                  return <Button key={d} type="button" size="sm" variant={on ? "default" : "outline"} onClick={() => set("folgas_semana", on ? f.folgas_semana.filter((x) => x !== w) : [...f.folgas_semana, w].sort())}>{d}</Button>;
                })}
              </div>
            </div>
          ) : regra.tipo === "ciclo" ? (
            <div className="grid gap-1.5"><Label>Primeiro dia de trabalho do ciclo</Label><Input type="date" value={f.data_base} onChange={(e) => set("data_base", e.target.value)} /></div>
          ) : null}
          <div className="grid gap-1.5"><Label>Vigência — início</Label><Input type="date" value={f.inicio} onChange={(e) => set("inicio", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Vigência — fim</Label><Input type="date" value={f.fim} onChange={(e) => set("fim", e.target.value)} /></div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>Pegas do dia (entrada e saída de cada pega)</Label>
            <HorariosEditor value={f.horarios} onChange={(v) => set("horarios", v)} />
          </div>
          <label className="flex items-start gap-2 text-sm sm:col-span-2"><Switch checked={f.convencao_coletiva} onCheckedChange={(v) => set("convencao_coletiva", v)} /><span>Regime fora do acordo coletivo autorizado por outro instrumento<br /><span className="text-xs text-muted-foreground">O acordo coletivo já vale para todas as escalas (5x2, 6x1, 12x36, 1x1, 2x2, 2x1, 3x1, 7x7, 10x4, 15x15 e pegadas). Marque só se outro acordo ou convenção autoriza um regime diferente (ex.: 4x4) e guarde o documento no SGG.</span></span></label>
          <div className="grid gap-1.5 sm:col-span-2"><Label>Observações</Label><Textarea rows={2} value={f.observacoes} onChange={(e) => set("observacoes", e.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.ativo} onCheckedChange={(v) => set("ativo", v)} />Ativa</label>
        </div>

        <div className="space-y-2 rounded-md border border-border p-3">
          <p className="text-sm font-medium">Próximos 21 dias</p>
          <div className="flex flex-wrap gap-1">
            {proximos.map((d) => (
              <div key={d.data} className="text-center">
                <div className="text-3xs text-muted-foreground">{SEMANA_CURTA[new Date(`${d.data}T12:00:00Z`).getUTCDay()].slice(0, 1)}{d.data.slice(8)}</div>
                <div className={`flex h-6 w-8 items-center justify-center rounded text-xs font-semibold ${d.status ? STATUS_CLASS[d.status] : "bg-background"}`}>{d.status ?? "·"}</div>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 pt-1"><p className="text-sm font-medium">Checagem legal e do acordo coletivo (ano todo)</p><NivelBadge nivel={nivelMaximo(alertas.filter((a) => a.nivel !== "info"))} /></div>
          <AlertasLista alertas={alertas} />
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {escala ? <Button variant="ghost" className="text-destructive" onClick={excluir}><Trash2 className="mr-1 h-4 w-4" />Excluir</Button> : <span />}
          <div className="flex gap-2"><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar escala</Button></div>
        </DialogFooter>
      </PainelLateralContent>
    </Dialog>
  );
}

export function ContratoFiltro({ value, onChange, comTodos = true }: { value: string; onChange: (v: string) => void; comTodos?: boolean }) {
  const contratos = useContratos();
  const escalas = useEscalas();
  const comEscala = new Set((escalas.data ?? []).map((e) => e.contract_id));
  const lista = (contratos.data ?? []).filter((c) => comEscala.has(c.id));
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-72"><SelectValue placeholder="Contrato" /></SelectTrigger>
      <SelectContent>
        {comTodos && <SelectItem value="todos">Todos os contratos com escala</SelectItem>}
        {lista.map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
