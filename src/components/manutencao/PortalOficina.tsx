import { useState } from "react";
import { useQuery, useQueryClient, useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Check, ClipboardCheck, ExternalLink, History, Loader2, Plus, RefreshCw, Save, Send, Signature, UserPlus, Wrench } from "lucide-react";
import { toast } from "sonner";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { EstadoVazio, Carregando } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { pedirMotivo } from "@/components/Confirmar";
import { Status } from "@/components/dados/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useEmpresa } from "@/components/financeiro/dados";
import { empresaDoCnpj, noEscopoEmpresa } from "@/lib/empresa-filial";
import { POSICOES_LAVAGEM } from "@/lib/lavagem";
import { resumoLavagemOficina, resumoServicoOficina } from "@/lib/oficina-servicos";
import { papeisAssinatura, rotuloPapel, type PapelAssinatura } from "@/lib/os-assinatura";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { agirServicoOficina, atribuirServicoOficina, convidarExecutorOficina, detalhesServicoOficina, fontesServicoOficina, listarPortalOficina, opcoesPortalOficina, prepararUploadOficina, registrarUploadOficina, solicitarAssinaturaOficina } from "@/lib/oficina.functions";

export const portalOficinaQuery = (uid: string) => queryOptions({ queryKey: ["portal-oficina", uid], queryFn: () => listarPortalOficina(), staleTime: 10_000, refetchInterval: 30_000 });
type Portal = Awaited<ReturnType<typeof listarPortalOficina>>;
type Servico = Portal["servicos"][number];
const PERFIL: Record<string, string> = { mecanico: "Mecânico", lavador: "Lavador", terceiro: "Fornecedor terceiro" };
const dataBr = (v: string | null) => v ? new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";

export function PortalOficina() {
  const { user } = useAuth();
  if (!user) return <Carregando pagina />;
  return <PortalOficinaConteudo uid={user.id} />;
}
function PortalOficinaConteudo({ uid }: { uid: string }) {
  const { data } = useSuspenseQuery(portalOficinaQuery(uid));
  const { empresa } = useEmpresa();
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState("ativos");
  const [perfil, setPerfil] = useState("");
  const [selecionado, setSelecionado] = useState<Servico | null>(null);
  const [atribuir, setAtribuir] = useState(false);
  const [convite, setConvite] = useState(false);
  const lista = data.servicos.filter((s) => noEscopoEmpresa(empresa, empresaDoCnpj(s.filial_cnpj)) && (!perfil || s.perfil_executor === perfil)
    && (situacao === "todos" || situacao === "ativos" ? situacao === "todos" || !["validado", "cancelado"].includes(s.status) : s.status === situacao)
    && (!busca || `${s.os_numero} ${s.placa} ${s.tag ?? ""} ${s.descricao} ${s.executor_nome} ${s.fornecedor ?? ""} ${s.filial_nome}`.toLowerCase().includes(busca.toLowerCase())));
  const pag = usePaginacao(lista);
  const atualizar = async () => { await qc.invalidateQueries({ queryKey: ["portal-oficina"] }); await qc.invalidateQueries({ queryKey: ["oficina-servico"] }); await qc.invalidateQueries({ queryKey: ["manut-os-fotos"] }); };
  return <PaginaInterna titulo="Portal da Oficina" icone={Wrench} acoes={<>
    <Button variant="outline" size="icon" aria-label="Atualizar serviços" title="Atualizar serviços" onClick={() => void atualizar()}><RefreshCw className="h-4 w-4" /></Button>
    {data.caps.admin && <Button variant="outline" onClick={() => setConvite(true)}><UserPlus className="mr-2 h-4 w-4" />Convidar executor</Button>}
    {data.caps.gerenciar && <Button onClick={() => setAtribuir(true)}><Plus className="mr-2 h-4 w-4" />Atribuir serviço</Button>}
  </>}>
    <div className="flex flex-wrap items-center gap-3">
      <Tabs value={situacao} onValueChange={setSituacao}><TabsList className="h-auto flex-wrap"><TabsTrigger value="ativos">Em aberto</TabsTrigger><TabsTrigger value="aguardando_validacao">Aguardando validação</TabsTrigger><TabsTrigger value="validado">Validados</TabsTrigger><TabsTrigger value="todos">Histórico</TabsTrigger></TabsList></Tabs>
      <Input className="min-w-40 flex-1 sm:max-w-sm" aria-label="Buscar serviço" placeholder="O.S., placa, serviço ou executor" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <NativeSelect className="w-full sm:w-48" aria-label="Perfil do executor" value={perfil} onChange={(e) => setPerfil(e.target.value)}><option value="">Todos os executores</option>{Object.entries(PERFIL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect>
    </div>
    {!pag.itens.length ? <EstadoVazio texto="Nenhum serviço neste filtro" dica={data.caps.gerenciar ? "Nenhuma atribuição encontrada." : "Nenhum serviço foi atribuído à sua conta neste filtro."} /> : <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
      {pag.itens.map((s) => <article key={s.id} className="flex min-w-0 flex-col gap-3 rounded-md border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">O.S. {s.os_numero} · {s.placa}</span><Status dominio="oficina" valor={s.status} /></div>
        <h2 className="text-base font-semibold break-words">{s.descricao}</h2>
        <div className="space-y-1 text-sm"><p>{s.executor_nome} · <span className="text-muted-foreground">{PERFIL[s.perfil_executor]}</span></p>{s.fornecedor && <p className="break-words text-muted-foreground">{s.fornecedor}</p>}<p className="text-xs text-muted-foreground">{s.filial_nome}{s.tag ? ` · TAG ${s.tag}` : ""} · revisão {s.revisao}</p>{s.prazo && <p className="text-xs">Prazo: {s.prazo.split("-").reverse().join("/")}</p>}</div>
        <Button variant="outline" className="mt-auto" onClick={() => setSelecionado(s)}><ClipboardCheck className="mr-2 h-4 w-4" />Abrir serviço</Button>
      </article>)}
    </div>}
    <Paginacao {...pag} />
    {atribuir && <AtribuirServico uid={uid} onClose={() => setAtribuir(false)} onSaved={atualizar} />}
    {convite && <ConvidarExecutor onClose={() => setConvite(false)} />}
    {selecionado && <DetalheServico s={selecionado} caps={data.caps} onClose={() => setSelecionado(null)} onSaved={atualizar} />}
  </PaginaInterna>;
}

function AtribuirServico({ uid, onClose, onSaved }: { uid: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const q = useQuery({ queryKey: ["oficina-opcoes", uid], queryFn: () => opcoesPortalOficina() });
  const criar = useServerFn(atribuirServicoOficina);
  const [osId, setOs] = useState(""); const [executorId, setExecutor] = useState(""); const [perfil, setPerfil] = useState<"mecanico" | "lavador" | "terceiro">("mecanico");
  const [origem, setOrigem] = useState(""); const [fornecedor, setFornecedor] = useState(""); const [prazo, setPrazo] = useState(""); const [busy, setBusy] = useState(false);
  const fontes = useQuery({ queryKey: ["oficina-fontes", uid, osId], queryFn: () => fontesServicoOficina({ data: { osId } }), enabled: !!osId });
  const os = q.data?.ordens.find((o) => o.id === osId);
  const salvar = async () => {
    if (!osId || !executorId || !origem) return toast.error("Selecione O.S., executor e serviço.");
    setBusy(true);
    try { await criar({ data: { osId, executorId, perfil, fornecedor, ...(prazo ? { prazo } : {}), ...(origem.startsWith("oc:") ? { compraId: origem.slice(3) } : origem.startsWith("ck:") ? { checklistId: origem.slice(3) } : {}) } }); await onSaved(); onClose(); toast.success("Serviço atribuído."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível atribuir."); } finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={(open) => !open && !busy && onClose()}><DialogContent className="max-h-dialog content-start overflow-y-auto"><DialogHeader><DialogTitle>Atribuir serviço</DialogTitle></DialogHeader>
    {q.isPending ? <Carregando /> : q.isError ? <QueryErrorCard error={q.error} onRetry={() => void q.refetch()} /> : <div className="min-w-0 space-y-3 [&_label]:block">
      <div><Label htmlFor="of-os">O.S.</Label><NativeSelect className="block w-full min-w-0 max-w-full" id="of-os" value={osId} onChange={(e) => { setOs(e.target.value); setOrigem(""); }}><option value="">Selecione</option>{q.data.ordens.map((o) => <option key={o.id} value={o.id}>O.S. {o.numero} · {o.veiculo?.placa}</option>)}</NativeSelect></div>
      <div><Label htmlFor="of-executor">Conta do executor</Label><NativeSelect className="block w-full min-w-0 max-w-full" id="of-executor" value={executorId} onChange={(e) => setExecutor(e.target.value)}><option value="">Selecione</option>{q.data.pessoas.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email} · {p.email}</option>)}</NativeSelect></div>
      <div><Label htmlFor="of-perfil">Atuação</Label><NativeSelect className="block w-full min-w-0 max-w-full" id="of-perfil" value={perfil} onChange={(e) => setPerfil(e.target.value as typeof perfil)}>{Object.entries(PERFIL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></div>
      <div><Label htmlFor="of-servico">Serviço da O.S.</Label><NativeSelect className="block w-full min-w-0 max-w-full" id="of-servico" value={origem} disabled={!osId || fontes.isPending} onChange={(e) => setOrigem(e.target.value)}><option value="">Selecione</option>{perfil === "lavador" && os?.planos?.includes("LAV") && <option value="lavagem">Lavagem completa</option>}{fontes.data?.compra.map((i) => <option key={i.id} value={`oc:${i.id}`}>OC · {i.descricao}</option>)}{fontes.data?.checklist.map((i) => <option key={i.id} value={`ck:${i.id}`}>Checklist · {i.descricao}</option>)}</NativeSelect>{fontes.isError && <QueryErrorCard error={fontes.error} />}</div>
      <div><Label htmlFor="of-fornecedor">Fornecedor / oficina</Label><Input id="of-fornecedor" maxLength={200} value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} /></div>
      <div><Label htmlFor="of-prazo">Prazo</Label><Input id="of-prazo" type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} /></div>
      <Button className="w-full" disabled={busy} onClick={salvar}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}Atribuir serviço</Button>
    </div>}
  </DialogContent></Dialog>;
}

function ConvidarExecutor({ onClose }: { onClose: () => void }) {
  const convidar = useServerFn(convidarExecutorOficina); const qc = useQueryClient();
  const [nome, setNome] = useState(""); const [email, setEmail] = useState(""); const [busy, setBusy] = useState(false);
  const salvar = async () => { setBusy(true); try { const r = await convidar({ data: { nome, email } }); toast.success(r.existente ? "Esta pessoa já tem conta; selecione-a ao atribuir o serviço." : "Convite enviado para definir a senha de acesso."); await qc.invalidateQueries({ queryKey: ["oficina-opcoes"] }); onClose(); } catch (e) { toast.error(e instanceof Error ? e.message : "Falha no convite."); } finally { setBusy(false); } };
  return <Dialog open onOpenChange={(o) => !o && !busy && onClose()}><DialogContent className="content-start"><DialogHeader><DialogTitle>Convidar executor</DialogTitle></DialogHeader>
    <div><Label htmlFor="of-nome">Nome</Label><Input id="of-nome" maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} /></div>
    <div><Label htmlFor="of-email">E-mail individual</Label><Input id="of-email" type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
    <Button disabled={busy || nome.trim().length < 2 || !email.includes("@")} onClick={salvar}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Enviar convite</Button>
  </DialogContent></Dialog>;
}

function DetalheServico({ s, caps, onClose, onSaved }: { s: Servico; caps: Portal["caps"]; onClose: () => void; onSaved: () => Promise<void> }) {
  const q = useQuery({ queryKey: ["oficina-servico", caps.uid, s.id], queryFn: () => detalhesServicoOficina({ data: { servicoId: s.id } }) });
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-dialog max-w-5xl content-start overflow-y-auto"><DialogHeader><DialogTitle>O.S. {s.os_numero} · {s.placa} · {s.descricao}</DialogTitle></DialogHeader>
    {q.isPending ? <Carregando /> : q.isError ? <QueryErrorCard error={q.error} onRetry={() => void q.refetch()} /> : <ConteudoServico key={q.data.servico.updated_at} s={s} detalhe={q.data} caps={caps} onSaved={onSaved} />}
  </DialogContent></Dialog>;
}

function ConteudoServico({ s, detalhe, caps, onSaved }: { s: Servico; detalhe: Awaited<ReturnType<typeof detalhesServicoOficina>>; caps: Portal["caps"]; onSaved: () => Promise<void> }) {
  const agir = useServerFn(agirServicoOficina); const preparar = useServerFn(prepararUploadOficina); const registrar = useServerFn(registrarUploadOficina); const assinar = useServerFn(solicitarAssinaturaOficina);
  const [execucao, setExecucao] = useState(detalhe.servico.execucao); const [resultado, setResultado] = useState(detalhe.servico.resultado); const [medicao, setMedicao] = useState(detalhe.servico.medicao); const [legenda, setLegenda] = useState("");
  const [posicao, setPosicao] = useState<(typeof POSICOES_LAVAGEM)[number]["id"]>("frente"); const [busy, setBusy] = useState(false);
  const papeis = papeisAssinatura(s.os_tipo); const [papel, setPapel] = useState<PapelAssinatura>(papeis[0] ?? "responsavel");
  const atual = detalhe.servico;
  const fotos = detalhe.evidencias.map((e) => ({ id: e.id, servico_id: e.servico_id, momento: e.momento, posicao: e.posicao }));
  const evidenciasCompletas = atual.perfil_executor === "lavador" ? resumoLavagemOficina(fotos).completa : resumoServicoOficina(atual.id, fotos).paresCompletos;
  const aberto = !["concluida", "cancelada"].includes(s.os_status) && !["validado", "cancelado"].includes(atual.status);
  const executar = aberto && caps.editar && caps.uid === atual.executor_id && ["designado", "em_execucao", "ajustes"].includes(atual.status);
  const validar = aberto && caps.aprovar && caps.uid !== atual.executor_id && atual.status === "aguardando_validacao";
  const acao = async (tipo: "rascunho" | "enviar" | "validar" | "devolver" | "cancelar") => {
    let motivo = "";
    if (tipo === "devolver" || tipo === "cancelar") { const m = await pedirMotivo(tipo === "devolver" ? "Devolver serviço para ajuste" : "Cancelar serviço", { rotulo: "Motivo" }); if (!m) return; motivo = m; }
    setBusy(true); try { await agir({ data: { servicoId: s.id, acao: tipo, execucao, resultado, medicao, motivo } }); await onSaved(); toast.success(tipo === "enviar" ? "Serviço enviado para validação." : tipo === "validar" ? "Serviço validado." : "Registro salvo no histórico."); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível registrar."); } finally { setBusy(false); }
  };
  const enviarFoto = async (momento: "antes" | "depois", files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); let enviados = 0;
    try { for (const file of Array.from(files)) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10485760 || file.size === 0) throw new Error("Envie JPG, PNG ou WebP de até 10 MB.");
      const mime = file.type as "image/jpeg" | "image/png" | "image/webp";
      const up = await preparar({ data: { servicoId: s.id, mime } });
      const r = await supabase.storage.from("manut-os-anexos").uploadToSignedUrl(up.path, up.token, file, { contentType: mime });
      if (r.error) throw new Error("Não foi possível enviar a foto.");
      await registrar({ data: { servicoId: s.id, path: up.path, nome: file.name.slice(0, 200), momento, legenda, ...(atual.perfil_executor === "lavador" ? { posicao } : {}) } }); enviados++;
    } toast.success(`${enviados} foto(s) registrada(s).`); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha no envio."); }
    finally { if (enviados) await onSaved(); setBusy(false); }
  };
  const solicitar = async () => { setBusy(true); try { await assinar({ data: { servicoId: s.id, papel } }); await onSaved(); toast.success("Assinatura oficial vinculada ao serviço."); } catch (e) { toast.error(e instanceof Error ? e.message : "Falha na assinatura."); } finally { setBusy(false); } };
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-2"><Status dominio="oficina" valor={atual.status} /><Badge variant="outline">Revisão {atual.revisao}</Badge><Badge variant={evidenciasCompletas ? "secondary" : "outline"}>{evidenciasCompletas ? "Evidências completas" : "Evidências pendentes"}</Badge><span className="text-sm">{atual.executor_nome} · {PERFIL[atual.perfil_executor]}</span></div>
    {executar && <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="of-legenda">Descrição da evidência</Label><Input id="of-legenda" maxLength={1000} value={legenda} onChange={(e) => setLegenda(e.target.value)} /></div>{atual.perfil_executor === "lavador" && <div><Label htmlFor="of-posicao">Posição da lavagem</Label><NativeSelect id="of-posicao" value={posicao} onChange={(e) => setPosicao(e.target.value as typeof posicao)}>{POSICOES_LAVAGEM.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}</NativeSelect></div>}</div>}
    <div className="grid grid-cols-2 gap-3">
      {(["antes", "depois"] as const).map((m) => <section key={m} className="min-w-0 space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold capitalize">{m}</h3>{executar && <label className="relative"><Button size="sm" variant="outline" disabled={busy} asChild><span><Camera className="mr-1 h-4 w-4" />Foto {m}</span></Button><input type="file" multiple accept="image/jpeg,image/png,image/webp" className="absolute inset-0 w-full cursor-pointer opacity-0" aria-label={`Incluir fotos ${m}`} disabled={busy} onChange={(e) => { void enviarFoto(m, e.target.files); e.target.value = ""; }} /></label>}</div>
        {!detalhe.evidencias.some((e) => e.momento === m) && <div className="grid aspect-[4/3] place-items-center rounded-md border border-dashed bg-muted/30 text-center text-xs text-muted-foreground">Sem evidência {m}</div>}
        {detalhe.evidencias.filter((e) => e.momento === m).map((e) => <figure key={e.id} className="min-w-0 space-y-1">{e.url ? <a href={e.url} target="_blank" rel="noreferrer"><img className="aspect-[4/3] w-full rounded-md border object-contain" src={e.url} alt={`${e.posicao || atual.descricao} — ${m}`} /></a> : <p className="text-xs text-destructive">Arquivo indisponível</p>}<figcaption className="break-words text-xs text-muted-foreground">{e.posicao ? `${POSICOES_LAVAGEM.find((p) => p.id === e.posicao)?.rotulo} · ` : ""}{e.arquivo_nome} · revisão {e.revisao}<br />{dataBr(e.created_at)}<br />{e.legenda}</figcaption></figure>)}
      </section>)}
    </div>
    <div className="grid gap-3 sm:grid-cols-2"><div className="sm:col-span-2"><Label htmlFor="of-execucao">Serviço realizado</Label><Textarea id="of-execucao" maxLength={5000} disabled={!executar || busy} value={execucao} onChange={(e) => setExecucao(e.target.value)} /></div><div><Label htmlFor="of-resultado">Resultado</Label><Textarea id="of-resultado" maxLength={1000} disabled={!executar || busy} value={resultado} onChange={(e) => setResultado(e.target.value)} /></div><div><Label htmlFor="of-medicao">Medição / unidade</Label><Textarea id="of-medicao" maxLength={1000} disabled={!executar || busy} value={medicao} onChange={(e) => setMedicao(e.target.value)} /></div></div>
    <div className="flex flex-wrap gap-2">{executar && <><Button variant="outline" disabled={busy} onClick={() => void acao("rascunho")}><Save className="mr-2 h-4 w-4" />Salvar execução</Button><Button disabled={busy} onClick={() => void acao("enviar")}><Send className="mr-2 h-4 w-4" />Enviar para validação</Button></>}{validar && <><Button disabled={busy} onClick={() => void acao("validar")}><Check className="mr-2 h-4 w-4" />Validar serviço</Button><Button variant="outline" disabled={busy} onClick={() => void acao("devolver")}>Devolver para ajuste</Button></>}{aberto && caps.gerenciar && caps.uid !== atual.executor_id && <Button variant="ghost" disabled={busy} onClick={() => void acao("cancelar")}>Cancelar serviço</Button>}{busy && <Loader2 className="h-5 w-5 animate-spin" aria-label="Registrando" />}</div>
    <section className="space-y-2 border-t pt-4"><h3 className="flex items-center gap-2 font-semibold"><Signature className="h-4 w-4" />Assinatura oficial da O.S.</h3>
      {detalhe.assinatura?.assinado_em ? <p className="text-sm">Assinada por {detalhe.assinatura.nome} · {dataBr(detalhe.assinatura.assinado_em)}</p> : detalhe.assinatura?.url ? <Button asChild variant="outline"><a href={detalhe.assinatura.url} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Conferir e assinar O.S.</a></Button> : <p className="text-sm text-muted-foreground">Nenhuma assinatura vinculada.</p>}
      {aberto && caps.gerenciar && atual.status === "aguardando_validacao" && atual.perfil_executor !== "lavador" && !detalhe.assinatura && <div className="flex flex-wrap gap-2"><NativeSelect className="w-full min-w-0 max-w-full sm:w-64" aria-label="Papel de assinatura" value={papel} onChange={(e) => setPapel(e.target.value as PapelAssinatura)}>{papeis.map((p) => <option key={p} value={p}>{rotuloPapel(p, s.os_tipo)}</option>)}</NativeSelect><Button variant="outline" disabled={busy} onClick={solicitar}>Solicitar assinatura da O.S.</Button></div>}
    </section>
    <details className="border-t pt-3"><summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><History className="h-4 w-4" />Histórico ({detalhe.historico.length})</summary><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Ação</TableHead><TableHead>Responsável</TableHead><TableHead>Revisão / motivo</TableHead></TableRow></TableHeader><TableBody>{detalhe.historico.map((h) => { const d = h.detalhes as Record<string, unknown>; return <TableRow key={h.id}><TableCell className="whitespace-nowrap text-xs">{dataBr(h.created_at)}</TableCell><TableCell>{h.acao.replace(/_/g, " ")}</TableCell><TableCell className="text-xs">{h.autor_nome}</TableCell><TableCell className="text-xs">{h.revisao}{typeof d['motivo'] === "string" && d['motivo'] ? ` · ${d['motivo']}` : ""}</TableCell></TableRow>; })}</TableBody></Table></details>
  </div>;
}