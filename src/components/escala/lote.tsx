import { nomeRh } from "@/lib/nome-rh";
import { useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PADROES, SEMANA_CURTA, folgasPadrao, nivelMaximo, regraDoPadrao, type Segmento } from "@/lib/escala";
import { aplicarLote, ajustesEmLote, validarLote, type PatchLote, type TipoLoteDia } from "@/lib/escala-lote";
import { HorariosEditor, TIPO_ESCALA, alertasDaEscala, type Escala } from "./shared";

function Campo({ on, setOn, label, children }: { on: boolean; setOn: (v: boolean) => void; label: string; children: ReactNode }) {
  return (
    <div className={`rounded-md border p-2 ${on ? "border-primary/60 bg-primary/5" : "border-border"}`}>
      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
        <Checkbox checked={on} onCheckedChange={(v) => setOn(!!v)} aria-label={`Alterar ${label}`} />
        Alterar {label}
      </label>
      {on && <div className="mt-2">{children}</div>}
    </div>
  );
}

const useCampo = <T,>(v: T) => useState<{ on: boolean; v: T }>({ on: false, v });

/** Edita várias escalas de uma vez: só os campos marcados mudam. */
export function EditarLoteDialog({ escalas, onClose, onDone }: { escalas: Escala[]; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const primeira = escalas[0];
  const [pegas, setPegas] = useCampo<Segmento[]>(primeira?.horarios.map((h) => ({ ...h })) ?? []);
  const [padrao, setPadrao] = useCampo({ padrao: primeira?.padrao ?? "5x2", folgas: primeira?.folgas_semana ?? [0, 6], data_base: primeira?.data_base ?? "" });
  const [tipo, setTipo] = useCampo(primeira?.tipo ?? "turno");
  const [veiculo, setVeiculo] = useCampo({ veiculo: "", placa: "" });
  const [rota, setRota] = useCampo("");
  const [vig, setVig] = useCampo({ inicio: "", fim: "" });
  const [conv, setConv] = useCampo(false);
  const [ativo, setAtivo] = useCampo(true);
  const [obs, setObs] = useCampo("");
  const [salvando, setSalvando] = useState(false);

  const patch: PatchLote = useMemo(() => {
    const p: PatchLote = {};
    if (pegas.on) p.horarios = pegas.v;
    if (padrao.on) {
      p.padrao = padrao.v.padrao;
      if (regraDoPadrao(padrao.v.padrao).tipo === "semanal") p.folgas_semana = padrao.v.folgas;
      if (regraDoPadrao(padrao.v.padrao).tipo === "ciclo" && padrao.v.data_base) p.data_base = padrao.v.data_base;
    }
    if (tipo.on) p.tipo = tipo.v;
    if (veiculo.on) { p.veiculo = veiculo.v.veiculo; p.placa = veiculo.v.placa; }
    if (rota.on) p.rota = rota.v;
    if (vig.on) { p.inicio = vig.v.inicio || null; p.fim = vig.v.fim || null; }
    if (conv.on) p.convencao_coletiva = conv.v;
    if (ativo.on) p.ativo = ativo.v;
    if (obs.on) p.observacoes = obs.v;
    return p;
  }, [pegas, padrao, tipo, veiculo, rota, vig, conv, ativo, obs]);

  const previa = useMemo(() => {
    const novas = escalas.map((e) => aplicarLote(e, patch));
    const niveis = novas.map((e) => nivelMaximo(alertasDaEscala(e).filter((a) => a.nivel !== "info")));
    return { irregulares: niveis.filter((n) => n === "critico").length, atencao: niveis.filter((n) => n === "atencao").length, novas };
  }, [escalas, patch]);

  const erro = validarLote(patch, escalas.length);
  const regra = regraDoPadrao(padrao.v.padrao);

  async function salvar() {
    if (erro) return toast.error(erro);
    setSalvando(true);
    let falhas = 0;
    for (const e of previa.novas) {
      const { error } = await supabase.from("escalas").update({
        horarios: e.horarios as unknown as Json, padrao: e.padrao, folgas_semana: e.folgas_semana, data_base: e.data_base, tipo: e.tipo,
        veiculo: e.veiculo, placa: e.placa, rota: e.rota, inicio: e.inicio ?? null, fim: e.fim ?? null, convencao_coletiva: e.convencao_coletiva,
        ativo: e.ativo, observacoes: e.observacoes, modelo_nome: e.modelo_nome ?? null,
      }).eq("id", e.id);
      if (error) falhas++;
    }
    setSalvando(false);
    await qc.invalidateQueries({ queryKey: ["escalas"] });
    if (falhas) toast.error(`${falhas} escala(s) não foram salvas. Confira se você tem acesso a esses contratos.`);
    else toast.success(`${escalas.length} escala(s) alteradas.`);
    onDone();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-dialog max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar {escalas.length} escala(s) em lote</DialogTitle>
          <DialogDescription>Marque só o que quer mudar. O resto de cada escala fica como está.</DialogDescription>
        </DialogHeader>
        <p className="line-clamp-2 text-xs text-muted-foreground">{escalas.map((e) => nomeRh(e.motorista)).join(", ")}</p>
        <div className="space-y-2">
          <Campo label="pegas (entrada e saída)" on={pegas.on} setOn={(on) => setPegas({ ...pegas, on })}>
            <HorariosEditor compacto value={pegas.v} onChange={(v) => setPegas({ on: true, v })} />
            <p className="mt-1 text-2xs text-muted-foreground">Substitui as pegas de todas as escalas marcadas por estas.</p>
          </Campo>
          <Campo label="padrão e folgas" on={padrao.on} setOn={(on) => setPadrao({ ...padrao, on })}>
            <div className="grid gap-2">
              <Select value={padrao.v.padrao} onValueChange={(p) => { const r = regraDoPadrao(p); setPadrao({ on: true, v: { ...padrao.v, padrao: p, folgas: r.tipo === "semanal" ? folgasPadrao(r) : [] } }); }}>
                <SelectTrigger aria-label="Padrão"><SelectValue /></SelectTrigger>
                <SelectContent>{PADROES.map((p) => <SelectItem key={p.padrao} value={p.padrao}>{p.padrao === "sob_demanda" ? "Sob demanda" : p.padrao} — {p.descricao}</SelectItem>)}</SelectContent>
              </Select>
              {regra.tipo === "semanal" && <div className="flex flex-wrap items-center gap-1"><span className="mr-1 text-xs text-muted-foreground">Folga(s) — marque {regra.folga}:</span>
                {SEMANA_CURTA.map((d, w) => {
                  const on = padrao.v.folgas.includes(w);
                  return <Button key={d} type="button" size="sm" variant={on ? "default" : "outline"} onClick={() => setPadrao({ on: true, v: { ...padrao.v, folgas: on ? padrao.v.folgas.filter((x) => x !== w) : [...padrao.v.folgas, w].sort() } })}>{d}</Button>;
                })}</div>}
              {regra.tipo === "ciclo" && <label className="grid gap-1 text-xs">Primeiro dia de trabalho do ciclo (vazio = manter o de cada escala)<Input type="date" value={padrao.v.data_base} onChange={(e) => setPadrao({ on: true, v: { ...padrao.v, data_base: e.target.value } })} /></label>}
            </div>
          </Campo>
          <Campo label="tipo" on={tipo.on} setOn={(on) => setTipo({ ...tipo, on })}>
            <Select value={tipo.v} onValueChange={(v) => setTipo({ on: true, v })}>
              <SelectTrigger aria-label="Tipo"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(TIPO_ESCALA).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </Campo>
          <Campo label="veículo e placa" on={veiculo.on} setOn={(on) => setVeiculo({ ...veiculo, on })}>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input aria-label="Veículo" placeholder="Ônibus, micro, van… (vazio = apagar)" value={veiculo.v.veiculo} onChange={(e) => setVeiculo({ on: true, v: { ...veiculo.v, veiculo: e.target.value } })} />
              <Input aria-label="Placa" placeholder="Placa (vazio = apagar)" value={veiculo.v.placa} onChange={(e) => setVeiculo({ on: true, v: { ...veiculo.v, placa: e.target.value } })} />
            </div>
          </Campo>
          <Campo label="rota" on={rota.on} setOn={(on) => setRota({ ...rota, on })}>
            <Input aria-label="Rota" placeholder="Rota (vazio = apagar)" value={rota.v} onChange={(e) => setRota({ on: true, v: e.target.value })} />
          </Campo>
          <Campo label="vigência" on={vig.on} setOn={(on) => setVig({ ...vig, on })}>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-xs">Início<Input type="date" value={vig.v.inicio} onChange={(e) => setVig({ on: true, v: { ...vig.v, inicio: e.target.value } })} /></label>
              <label className="grid gap-1 text-xs">Fim<Input type="date" value={vig.v.fim} onChange={(e) => setVig({ on: true, v: { ...vig.v, fim: e.target.value } })} /></label>
            </div>
          </Campo>
          <Campo label="outro acordo" on={conv.on} setOn={(on) => setConv({ ...conv, on })}>
            <label className="flex items-center gap-2 text-sm"><Switch checked={conv.v} onCheckedChange={(v) => setConv({ on: true, v })} />Regime fora do acordo autorizado por outro instrumento</label>
          </Campo>
          <Campo label="situação (ativa/inativa)" on={ativo.on} setOn={(on) => setAtivo({ ...ativo, on })}>
            <label className="flex items-center gap-2 text-sm"><Switch checked={ativo.v} onCheckedChange={(v) => setAtivo({ on: true, v })} />{ativo.v ? "Ativas" : "Inativas"}</label>
          </Campo>
          <Campo label="observações" on={obs.on} setOn={(on) => setObs({ ...obs, on })}>
            <Textarea rows={2} aria-label="Observações" value={obs.v} onChange={(e) => setObs({ on: true, v: e.target.value })} />
          </Campo>
        </div>
        <div className="rounded-md border border-border p-2 text-sm">
          Depois da mudança: <b className={previa.irregulares ? "text-destructive" : ""}>{previa.irregulares} irregular(es)</b> · <b>{previa.atencao}</b> com atenção · {escalas.length - previa.irregulares - previa.atencao} conforme(s)
          {erro && Object.keys(patch).length > 0 && <p className="text-xs text-destructive">{erro}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={salvando || !!erro} onClick={salvar}>{salvando ? "Salvando…" : `Aplicar em ${escalas.length} escala(s)`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export const TIPOS_DIA_LOTE: { tipo: TipoLoteDia; label: string }[] = [
  { tipo: "horario", label: "Pegas diferentes (mesmo dia de trabalho)" },
  { tipo: "folga", label: "Folga" },
  { tipo: "trabalho", label: "Trabalho extra" },
  { tipo: "ferias", label: "Férias" },
  { tipo: "afastamento", label: "Afastamento / atestado" },
  { tipo: "treinamento", label: "Treinamento / integração" },
  { tipo: "padrao", label: "Voltar ao padrão (apagar ajustes)" },
];

/** Lança o mesmo ajuste para vários motoristas e dias de uma vez. */
export function AjustesLoteDialog({ escalas, de: de0, ate: ate0, onClose }: { escalas: Escala[]; de: string; ate: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [de, setDe] = useState(de0);
  const [ate, setAte] = useState(ate0);
  const [dias, setDias] = useState<number[]>([]);
  const [tipo, setTipo] = useState<TipoLoteDia>("horario");
  const [pegas, setPegas] = useState<Segmento[]>([{ inicio: "06:00", fim: "10:00" }, { inicio: "15:00", fim: "19:00" }]);
  const [soTrabalho, setSoTrabalho] = useState(true);
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);
  const usaPegas = tipo === "horario" || tipo === "trabalho";
  const escolhidas = escalas.filter((e) => sel.has(e.id));
  const r = useMemo(() => ajustesEmLote({ escalas: escolhidas, de, ate, dias, tipo, horarios: usaPegas ? pegas : [], soTrabalho: tipo === "trabalho" ? false : soTrabalho, observacao: obs }),
    [escolhidas, de, ate, dias, tipo, pegas, soTrabalho, obs, usaPegas]); // eslint-disable-line react-hooks/exhaustive-deps

  async function salvar() {
    if (r.erro) return toast.error(r.erro);
    setSalvando(true);
    let falhou: string | null = null;
    for (let i = 0; i < r.gravar.length && !falhou; i += 500) {
      const { error } = await supabase.from("escala_ajustes").upsert(r.gravar.slice(i, i + 500).map((l) => ({ ...l, horarios: l.horarios as unknown as Json })), { onConflict: "escala_id,data" });
      if (error) falhou = error.message;
    }
    if (r.apagar.length && !falhou) {
      const datas = r.apagar.map((a) => a.data);
      const ids = [...new Set(r.apagar.map((a) => a.escala_id))];
      const { error } = await supabase.from("escala_ajustes").delete().in("escala_id", ids).in("data", [...new Set(datas)]);
      if (error) falhou = error.message;
    }
    setSalvando(false);
    await qc.invalidateQueries({ queryKey: ["escala-ajustes"] });
    if (falhou) return toast.error(falhou);
    toast.success(r.apagar.length ? `${r.apagar.length} dia(s) voltaram ao padrão.` : `${r.gravar.length} dia(s) lançados.`);
    onClose();
  }

  const todas = escalas.length > 0 && sel.size === escalas.length;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-dialog max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Lançar dias em lote</DialogTitle>
          <DialogDescription>Escolha os motoristas, o período e o que muda nesses dias (pegas, folga, férias…).</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between"><Label>Motoristas ({sel.size}/{escalas.length})</Label>
              <Button type="button" variant="link" size="sm" onClick={() => setSel(todas ? new Set() : new Set(escalas.map((e) => e.id)))}>{todas ? "Limpar" : "Marcar todos"}</Button></div>
            <div className="grid max-h-44 gap-1 overflow-y-auto rounded-md border border-border p-2 sm:grid-cols-2">
              {escalas.map((e) => (
                <label key={e.id} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={sel.has(e.id)} onCheckedChange={(v) => setSel((s) => { const n = new Set(s); if (v) n.add(e.id); else n.delete(e.id); return n; })} />
                  <span className="truncate">{nomeRh(e.motorista)}<span className="ml-1 text-xs text-muted-foreground">{e.placa ?? ""}</span></span>
                </label>
              ))}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">De<Input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
            <label className="grid gap-1 text-sm">Até<Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
          </div>
          <div className="flex flex-wrap items-center gap-1"><span className="mr-1 text-xs text-muted-foreground">Só nestes dias da semana (nenhum = todos):</span>
            {SEMANA_CURTA.map((d, w) => {
              const on = dias.includes(w);
              return <Button key={d} type="button" size="sm" variant={on ? "default" : "outline"} onClick={() => setDias(on ? dias.filter((x) => x !== w) : [...dias, w].sort())}>{d}</Button>;
            })}
          </div>
          <div className="grid gap-1.5">
            <Label>O que lançar</Label>
            <Select value={tipo} onValueChange={(v) => setTipo(v as TipoLoteDia)}>
              <SelectTrigger aria-label="O que lançar"><SelectValue /></SelectTrigger>
              <SelectContent>{TIPOS_DIA_LOTE.map((t) => <SelectItem key={t.tipo} value={t.tipo}>{t.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {usaPegas && <div className="grid gap-1.5"><Label>Pegas desses dias</Label><HorariosEditor compacto value={pegas} onChange={setPegas} />
            {tipo === "trabalho" && <p className="text-2xs text-muted-foreground">Sem pegas, o extra usa as pegas da própria escala.</p>}</div>}
          {tipo !== "trabalho" && <label className="flex items-center gap-2 text-sm"><Switch checked={soTrabalho} onCheckedChange={setSoTrabalho} />Só nos dias em que o motorista já trabalha pela escala</label>}
          {tipo !== "padrao" && <label className="grid gap-1 text-sm">Observação (opcional)<Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: troca de horário pedida pelo cliente" /></label>}
          <p className={`text-sm ${r.erro && sel.size ? "text-destructive" : "text-muted-foreground"}`}>{r.erro ?? (r.apagar.length ? `${r.apagar.length} dia(s) voltam ao padrão.` : `${r.gravar.length} dia(s) serão lançados. Dias que já tinham ajuste são substituídos.`)}</p>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={salvando || !!r.erro} onClick={salvar}>{salvando ? "Salvando…" : "Lançar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
