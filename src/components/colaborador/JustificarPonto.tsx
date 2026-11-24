import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileDown, Plus, Trash2 } from "lucide-react";
import { gerarPdfJustificativa, type JustificativaPdf } from "@/lib/rh-ponto/justificativa-pdf";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { PadAssinatura } from "@/components/rh-ponto/PadAssinatura";
import { CidSelect } from "@/components/rh-ponto/CidSelect";
import { VerAtestado } from "@/components/rh-ponto/VerAtestado";
import { enviarJustificativa } from "@/lib/rh-ponto/justificativa.functions";
import { ANEXO_MAX_BYTES, ANEXO_TIPOS, BASE_LEGAL_ATESTADO, validarAtestado, PEDE_HORARIO, PRAZO_JUSTIFICATIVA_DIAS, STATUS_JUSTIFICATIVA_LABEL, TIPO_JUSTIFICATIVA_LABEL, validarJustificativa, type Seg, type StatusJustificativa, type TipoJustificativa } from "@/lib/rh-ponto/justificativa";

const hojeSp = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const br = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR");

/** Formulário padrão de justificativa de ponto no portal + histórico das minhas justificativas.
 *  `abertoInicial` abre o formulário já no primeiro desenho — usado pelo diálogo "Incluir justificativa",
 *  que é a própria tela do formulário e não deve exigir um segundo clique em "Justificar". */
export function JustificarPonto({ diaInicial, abertoInicial }: { diaInicial?: string; abertoInicial?: boolean }) {
  const qc = useQueryClient(), enviar = useServerFn(enviarJustificativa), hoje = hojeSp();
  const minhas = useQuery({ queryKey: ["minhas-justificativas"], queryFn: async () => {
    const { data, error } = await supabase.from("rh_ponto_justificativas").select("id,colaborador_id,colab_nome,data,tipo,horarios,motivo,status,colab_assinatura,colab_assinado_em,gestor_nome,gestor_assinatura,gestor_assinado_em,gestor_motivo,rh_nome,rh_em,rh_motivo,conteudo_hash,created_at,anexo_path,atestado_data,atestado_dias,cid_codigo,cid_descricao,anexo_sha256").order("created_at", { ascending: false }).limit(50);
    if (error) throw error; return (data ?? []) as unknown as JustificativaPdf[];
  } });
  const [aberto, setAberto] = useState(abertoInicial ?? false), [data, setData] = useState(diaInicial ?? hoje), [tipo, setTipo] = useState<TipoJustificativa | "">("");
  const [horarios, setHorarios] = useState<Seg[]>([]), [motivo, setMotivo] = useState(""), [png, setPng] = useState(""), [aceite, setAceite] = useState(false), [busy, setBusy] = useState(false);
  const [arquivo, setArquivo] = useState<File | null>(null), [atData, setAtData] = useState(""), [atDias, setAtDias] = useState(""), [cid, setCid] = useState<{ codigo: string; descricao: string } | null>(null), [cidOk, setCidOk] = useState(false);
  const erros = [...validarJustificativa({ data, tipo, horarios, motivo }, hoje), ...validarAtestado(tipo, { temAnexo: !!arquivo, atestado_data: atData, atestado_dias: atDias === "" ? null : Number(atDias), cid_codigo: cid?.codigo ?? "", cid_autorizado: cidOk }, data)];
  const b64 = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = no; r.readAsDataURL(f); });
  const min = new Date(Date.parse(`${hoje}T12:00:00Z`) - PRAZO_JUSTIFICATIVA_DIAS * 864e5).toISOString().slice(0, 10);
  async function mandar() {
    if (erros.length || !png || !aceite || !tipo) return;
    setBusy(true);
    try { const at = tipo === "atestado" && arquivo ? { anexo: { nome: arquivo.name, tipo: arquivo.type as (typeof ANEXO_TIPOS)[number], base64: await b64(arquivo) }, atestado_data: atData, atestado_dias: Number(atDias), cid_autorizado: cidOk, ...(cid ? { cid_codigo: cid.codigo, cid_descricao: cid.descricao } : {}) } : {};
      await enviar({ data: { data, tipo, horarios, motivo, assinatura: png, aceite: true, ...at } }); setArquivo(null); setAtData(""); setAtDias(""); setCid(null); setCidOk(false); toast.success("Justificativa assinada e enviada ao gestor."); setAberto(false); setTipo(""); setHorarios([]); setMotivo(""); setPng(""); setAceite(false); await qc.invalidateQueries({ queryKey: ["minhas-justificativas"] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao enviar."); }
    setBusy(false);
  }
  return (
    <Card className="space-y-3 p-4 text-sm">
      <div className="flex items-center justify-between gap-2"><p className="font-semibold">Justificativa de ponto</p>{!aberto && <Button size="sm" onClick={() => setAberto(true)}><Plus className="h-4 w-4" />Justificar</Button>}</div>
      {aberto && <div className="space-y-3 rounded-md border p-3">
        <p className="text-xs text-muted-foreground">Até {PRAZO_JUSTIFICATIVA_DIAS} dias depois do dia. Você assina, o gestor da filial assina e o RH valida.</p>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1"><Label>Dia</Label><Input type="date" value={data} min={min} max={hoje} onChange={(e) => setData(e.target.value)} /></div>
          <div className="space-y-1"><Label>Tipo</Label><NativeSelect className="w-full" value={tipo} onChange={(e) => setTipo(e.target.value as TipoJustificativa)}><option value="">Escolha…</option>{(Object.keys(TIPO_JUSTIFICATIVA_LABEL) as TipoJustificativa[]).map((k) => <option key={k} value={k}>{TIPO_JUSTIFICATIVA_LABEL[k]}</option>)}</NativeSelect></div>
        </div>
        {(tipo === "" || PEDE_HORARIO.includes(tipo as TipoJustificativa) || horarios.length > 0) && <div className="space-y-1">
          <Label>Horário correto</Label>
          {horarios.map((h, i) => <div key={i} className="flex items-center gap-2"><Input type="time" value={h.inicio} onChange={(e) => setHorarios(horarios.map((x, j) => j === i ? { ...x, inicio: e.target.value } : x))} /><span>até</span><Input type="time" value={h.fim} onChange={(e) => setHorarios(horarios.map((x, j) => j === i ? { ...x, fim: e.target.value } : x))} /><Button size="icon" variant="ghost" aria-label="Remover horário" onClick={() => setHorarios(horarios.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></div>)}
          {horarios.length < 4 && <Button size="sm" variant="outline" onClick={() => setHorarios([...horarios, { inicio: "", fim: "" }])}><Plus className="h-4 w-4" />Entrada e saída</Button>}
        </div>}
        {tipo === "atestado" && <div className="space-y-2 rounded-md bg-muted/40 p-2">
          <div className="space-y-1"><Label>Foto ou PDF do atestado</Label><Input type="file" accept={ANEXO_TIPOS.join(",")} capture="environment" onChange={(e) => { const f = e.target.files?.[0] ?? null; if (f && (f.size > ANEXO_MAX_BYTES || !(ANEXO_TIPOS as readonly string[]).includes(f.type))) { toast.error("Use foto (JPG/PNG) ou PDF de até 8 MB."); e.target.value = ""; return; } setArquivo(f); }} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1"><Label>Data do atestado</Label><Input type="date" value={atData} max={data} onChange={(e) => setAtData(e.target.value)} /></div>
            <div className="space-y-1"><Label>Dias de afastamento</Label><Input type="number" min={0} max={365} value={atDias} onChange={(e) => setAtDias(e.target.value)} /></div>
          </div>
          <div className="space-y-1"><Label>CID (opcional)</Label><CidSelect value={cid} onChange={(v) => { setCid(v); if (!v) setCidOk(false); }} /></div>
          {cid && <label className="flex items-start gap-2 text-xs"><Checkbox checked={cidOk} onCheckedChange={(v) => setCidOk(v === true)} />Autorizo, por vontade própria, que o CID seja visto pelo gestor da filial e pelo RH.</label>}
          <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">O que diz a lei sobre o CID</summary><ul className="mt-1 space-y-1">{BASE_LEGAL_ATESTADO.map((t) => <li key={t}>• {t}</li>)}</ul></details>
        </div>}
        <div className="space-y-1"><Label>Motivo</Label><Textarea maxLength={2000} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: o relógio estava sem energia na entrada." /></div>
        <div className="space-y-1"><Label>Sua assinatura</Label><PadAssinatura onChange={setPng} /></div>
        <label className="flex items-start gap-2 text-xs"><Checkbox checked={aceite} onCheckedChange={(v) => setAceite(v === true)} />Declaro que as informações são verdadeiras.</label>
        {erros.length > 0 && <ul className="text-xs text-muted-foreground">{erros.map((x) => <li key={x}>• {x}</li>)}</ul>}
        <div className="flex gap-2"><Button disabled={!!erros.length || !png || !aceite || busy} onClick={() => void mandar()}>{busy ? "Enviando…" : "Assinar e enviar ao gestor"}</Button><Button variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button></div>
      </div>}
      {(minhas.data ?? []).map((j) => <div key={j.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
        <span>{br(j.data)} · {TIPO_JUSTIFICATIVA_LABEL[j.tipo]}</span>
        <Badge variant={j.status === "recusada" || j.status === "devolvida" ? "destructive" : "outline"}>{STATUS_JUSTIFICATIVA_LABEL[j.status]}</Badge>
        {j.anexo_path && <VerAtestado id={j.id} />}
        <Button size="sm" variant="ghost" aria-label="Baixar PDF" onClick={() => void gerarPdfJustificativa(j)}><FileDown className="h-4 w-4" /></Button>
        {(j.gestor_motivo || j.rh_motivo) && <p className="w-full text-xs text-muted-foreground">{j.rh_motivo ?? j.gestor_motivo}</p>}
      </div>)}
    </Card>
  );
}
