import { toast } from "sonner";
import { emailTecnicoValido } from "@/lib/lavagem";
import { NoraCliente } from "@/components/nora/NoraCliente";
import { AvisosHistorico } from "@/components/nora/AvisosHistorico";
import { createFileRoute } from "@tanstack/react-router";
import { mascaraTelefone } from "@/lib/mascaras";
import { EstadoVazio } from "@/components/EstadosLista";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ClipboardList, Loader2, Search, ShieldCheck, UserRound } from "lucide-react";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { acompanharQr, adotarSolicitacoesQr, buscarClientesQr, painelClienteQr, resolverQr, agendaPreventivaQr, solicitarQr, iniciarVerificacaoQr, confirmarVerificacaoQr } from "@/lib/area-cliente.functions";
import { descricaoPreventiva, descricaoLavagem, NATUREZAS, PERIODOS, sugestoesDescricao, TAMANHO_FOTO_MAX, TIPOS_SOLICITACAO, type Natureza } from "@/lib/area-cliente-qr";

export const Route = createFileRoute("/c/$token")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Área do cliente · manutenção | Norauto" },
    { name: "description", content: "Peça manutenção do veículo pelo QR code, com ou sem cadastro, e acompanhe pelo protocolo." },
    { property: "og:title", content: "Área do cliente · manutenção | Norauto" },
    { property: "og:description", content: "Solicitação de manutenção e acompanhamento do veículo reserva pelo QR code." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: AreaCliente,
});

type Ctx = { placa: string; tipo: string; modelo: string | null; unidade: string };
type Tela = "escolha" | "sem" | "com" | "painel" | "feito" | "acompanhar";
const dt = (s: string | null | undefined) => s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";

function Casca({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-muted/40 p-4"><div className="mx-auto max-w-md space-y-3">
    <div className="flex justify-center py-2"><img src={logoNorauto.url} alt="Norauto" className="h-9 w-auto" /></div>{children}</div></div>;
}

function AreaCliente() {
  const { token } = Route.useParams();
  const resolver = useServerFn(resolverQr);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tela, setTela] = useState<Tela>("escolha");
  const [sessao, setSessao] = useState<string | null>(null);
  const [protocolo, setProtocolo] = useState<string | null>(null);
  useEffect(() => {
    resolver({ data: { token } }).then((r) => r.ok ? setCtx(r) : setErro(r.mensagem)).catch(() => setErro("Não foi possível abrir agora. Tente de novo."));
    const s = sessionStorage.getItem(`qr-sessao-${token}`); if (s) { setSessao(s); setTela("painel"); }
  }, [token, resolver]);

  if (erro) return <Casca><Card className="p-5 text-sm">{erro}<Button variant="outline" className="mt-4 w-full" onClick={() => setTela("acompanhar")}>Já tenho protocolo</Button></Card>{tela === "acompanhar" && <Acompanhar />}</Casca>;
  if (!ctx) return <Casca><div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin" /></div></Casca>;
  return (
    <Casca>
      <Card className="p-4">
        <div className="text-xs uppercase text-muted-foreground">{ctx.unidade}</div>
        <div className="font-display text-2xl font-black tracking-wider">{ctx.placa}</div>
        <div className="text-sm text-muted-foreground">{[ctx.tipo, ctx.modelo].filter(Boolean).join(" · ")}</div>
      </Card>
      {tela === "escolha" && <>
        <div className="grid gap-3">
          <Button size="lg" className="h-auto justify-start py-4 text-left" onClick={() => setTela("sem")}><ClipboardList className="mr-3 h-6 w-6 shrink-0" /><span><b className="block">Solicitar sem cadastro</b><span className="text-xs font-normal">Só o telefone de contato. Você recebe um protocolo.</span></span></Button>
          <Button size="lg" className="h-auto justify-start py-4 text-left" onClick={() => setTela("com")}><UserRound className="mr-3 h-6 w-6 shrink-0" /><span><b className="block">Solicitar com cadastro (identificar meu cliente)</b><span className="text-xs font-normal">Veja veículos, O.S. e o veículo reserva da sua empresa.</span></span></Button>
        </div>
        <Button variant="ghost" className="w-full" onClick={() => setTela("acompanhar")}><Search className="mr-1 h-4 w-4" />Acompanhar pelo protocolo</Button>
      </>}
      {tela === "sem" && <FormSolicitacao token={token} ctx={ctx} sessao={null} onVoltar={() => setTela("escolha")} onFeito={(p) => { setProtocolo(p); setTela("feito"); }} />}
      {tela === "com" && <ValidarCadastro token={token} onVoltar={() => setTela("escolha")} onSemCadastro={() => setTela("sem")} onOk={(s) => { sessionStorage.setItem(`qr-sessao-${token}`, s); setSessao(s); setTela("painel"); }} />}
      {tela === "painel" && sessao && <Painel token={token} ctx={ctx} sessao={sessao} onSair={() => { sessionStorage.removeItem(`qr-sessao-${token}`); setSessao(null); setTela("escolha"); }} onFeito={(p) => { setProtocolo(p); setTela("feito"); }} />}
      {tela === "feito" && <Card className="space-y-3 p-5 text-center"><CheckCircle2 className="mx-auto h-10 w-10 text-primary" /><div>Solicitação registrada.</div>
        <div className="text-xs text-muted-foreground">Seu protocolo</div><div className="font-mono text-2xl font-bold">{protocolo}</div>
        <p className="text-xs text-muted-foreground">Guarde este número. Para acompanhar, use o protocolo e o mesmo telefone.</p>
        <Button variant="outline" className="w-full" onClick={() => setTela(sessao ? "painel" : "escolha")}>Voltar</Button></Card>}
      {tela === "acompanhar" && <><Acompanhar inicial={protocolo} /><Button variant="ghost" className="w-full" onClick={() => setTela("escolha")}>Voltar</Button></>}
    </Casca>
  );
}

function FormSolicitacao({ token, ctx, sessao, onVoltar, onFeito }: { token: string; ctx: Ctx; sessao: string | null; onVoltar?: () => void; onFeito: (p: string) => void }) {
  const solicitar = useServerFn(solicitarQr);
  const agendaFn = useServerFn(agendaPreventivaQr);
  const [natureza, setNatureza] = useState<Natureza | null>(null);
  const [agenda, setAgenda] = useState<Awaited<ReturnType<typeof agendaPreventivaQr>> | null>(null);
  const [agendaFalhou, setAgendaFalhou] = useState(false);
  const [prevSel, setPrevSel] = useState<string>("");
  const [dataDesejada, setDataDesejada] = useState("");
  const [periodo, setPeriodo] = useState<string>(PERIODOS[2]);
  useEffect(() => {
    if (natureza !== "Preventiva" || agenda || agendaFalhou) return;
    agendaFn({ data: { token } }).then((a) => { setAgenda(a); if (a[0]) { setPrevSel(a[0].id); if (a[0].data) setDataDesejada(a[0].data); } }).catch(() => setAgendaFalhou(true));
  }, [natureza, agenda, agendaFalhou, agendaFn, token]);
  const hojeStr = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const [tipo, setTipo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [km, setKm] = useState("");
  const [emailTecnico, setEmailTecnico] = useState("");
  const [foto, setFoto] = useState<{ base64: string; mime: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [duplicada, setDuplicada] = useState<string | null>(null);
  const enviar = async (forcar = false) => {
    setEnviando(true); setMsg(null);
    try {
      const p = agenda?.find((a) => a.id === prevSel) ?? null;
      const desc = natureza === "Preventiva"
        ? (dataDesejada ? descricaoPreventiva({ plano: p?.plano ?? null, previsto: p?.data ?? null, km: p?.km ?? null, dataDesejada, periodo, obs: descricao }) : "")
        : natureza === "Lavagem" ? (dataDesejada ? descricaoLavagem({ dataDesejada, periodo, obs: descricao }) : "")
        : descricao;
      const r = await solicitar({ data: { token, sessao, natureza: natureza ?? "Corretiva", tipo: natureza === "Corretiva" ? tipo : natureza ?? "", descricao: desc, nome, telefone, foto, forcar, emailTecnico, km: Number(km) } });
      if (r.ok) { if (natureza === "Preventiva") { try { window.__lovableEvents?.track?.("project.client_preventive_requested", { from_schedule: !!p, situation: p?.situacao ?? "none", verified: !!sessao }); } catch { /* analytics never blocks */ } } if (r.emailLavagem === "falhou") toast.error("Pedido registrado, mas o e-mail de autorização não foi enviado. A equipe Norauto vai contatar a área técnica."); onFeito(r.protocolo); }
      else if ("duplicada" in r && r.duplicada) setDuplicada(r.duplicada);
      else setMsg("erro" in r ? r.erro ?? "Falha." : "Falha.");
    } catch { setMsg("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  };
  return (
    <Card className="space-y-3 p-4">
      <div><Label>Tipo de manutenção</Label><div className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-4">{NATUREZAS.map((n) => <Button key={n} type="button" variant={natureza === n ? "default" : "outline"} onClick={() => setNatureza(n)}>{n}</Button>)}</div></div>
      {natureza === "Preventiva" && (<>
        <div><Label>Preventiva programada</Label>
          {agendaFalhou ? <div role="alert" className="mt-1 rounded-md border border-destructive/40 p-2 text-sm text-destructive">Não conseguimos consultar a agenda agora. Isso não significa que não haja preventiva programada.<Button type="button" variant="outline" size="sm" className="mt-2 h-auto w-full whitespace-normal" onClick={() => setAgendaFalhou(false)}>Tentar de novo</Button></div>
            : agenda === null ? <p className="mt-1 text-sm text-muted-foreground"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Buscando a agenda do veículo…</p>
            : agenda.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">Não há preventiva programada para este veículo. Escolha a data desejada e a equipe confirma o plano.</p>
            : <div className="mt-1 space-y-1"><p className="text-xs text-muted-foreground">{agenda.length} compromisso(s) programado(s). Toque para escolher.</p>{agenda.map((a) => (
                <button aria-pressed={prevSel === a.id} key={a.id} type="button" onClick={() => { setPrevSel(a.id); if (a.data && a.data >= hojeStr) setDataDesejada(a.data); }} className={`w-full rounded-md border p-2 text-left text-sm ${prevSel === a.id ? "border-primary bg-primary/10" : ""}`}>
                  <div className="flex items-center justify-between gap-2"><span className="font-medium">{a.plano}</span><Badge variant={a.situacao === "vencido" ? "destructive" : a.situacao === "proximo" ? "outline" : "secondary"}>{a.situacao === "vencido" ? "Vencida" : a.situacao === "proximo" ? "Próxima a vencer" : a.situacao === "em_dia" ? "Dentro do prazo" : "Sem base"}</Badge></div>
                  <div className="text-xs text-muted-foreground">Previsto: {[a.data && a.data.split("-").reverse().join("/"), a.km && `${a.km.toLocaleString("pt-BR")} km`].filter(Boolean).join(" ou ") || "—"}</div>
                  {a.itens.length > 0 && <div className="text-xs text-muted-foreground">{a.itens.join(" · ")}</div>}
                </button>))}</div>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div><Label>Data desejada</Label><Input type="date" min={hojeStr} value={dataDesejada} onChange={(e) => setDataDesejada(e.target.value)} /></div>
          <div><Label>Período</Label><div className="mt-1 flex flex-wrap gap-1">{PERIODOS.map((p) => <Button key={p} type="button" size="sm" variant={periodo === p ? "default" : "outline"} onClick={() => setPeriodo(p)}>{p}</Button>)}</div></div>
        </div>
        <div><Label>Observação (opcional)</Label><Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: veículo disponível só após as 14h" /></div>
      </>)}
      {natureza === "Lavagem" && (<>
        <p className="text-sm text-muted-foreground">Lavagem completa do veículo. A área técnica da sua empresa autoriza pelo link enviado por e-mail e confirma a data; o serviço é registrado com fotos de antes e depois (frente, laterais, traseira, chassi, painel e interior).</p>
        <div className="grid grid-cols-2 gap-2">
          <div><Label>Data desejada</Label><Input type="date" min={hojeStr} value={dataDesejada} onChange={(e) => setDataDesejada(e.target.value)} /></div>
          <div><Label>Período</Label><div className="mt-1 flex flex-wrap gap-1">{PERIODOS.map((p) => <Button key={p} type="button" size="sm" variant={periodo === p ? "default" : "outline"} onClick={() => setPeriodo(p)}>{p}</Button>)}</div></div>
        </div>
        <div><Label htmlFor="email-tecnico">E-mail da área técnica que autoriza (obrigatório)</Label><Input id="email-tecnico" type="email" inputMode="email" value={emailTecnico} onChange={(e) => setEmailTecnico(e.target.value)} placeholder="manutencao@suaempresa.com.br" />
          <p className="mt-1 text-xs text-muted-foreground">Enviaremos um link para esse e-mail autorizar ou recusar a lavagem. A O.S. só é aberta depois da autorização.</p></div>
        <div><Label>Observação (opcional)</Label><Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: veículo disponível só após as 14h" /></div>
      </>)}
      {natureza === "Corretiva" && (<>
        <div><Label>Qual o problema?</Label><div className="mt-1 flex flex-wrap gap-1">{TIPOS_SOLICITACAO.filter((t) => t !== "Revisão").map((t) => <Button key={t} type="button" size="sm" variant={tipo === t ? "default" : "outline"} onClick={() => setTipo(t)}>{t}</Button>)}</div></div>
        <div><Label>O que está acontecendo?</Label><Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          <div className="mt-1 flex flex-wrap gap-1">{sugestoesDescricao(ctx.tipo).map((s) => <button key={s} type="button" className="rounded-full border px-2 py-0.5 text-xs" onClick={() => setDescricao((d) => d ? `${d}; ${s}` : s)}>{s}</button>)}</div></div>
      </>)}
      {natureza === "Sinistro" && (
        <div><Label>O que aconteceu?</Label><Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Data, hora e local do ocorrido, danos no veículo, se houve vítimas e se foi feito B.O." />
          <p className="mt-1 text-xs text-muted-foreground">Mande foto dos danos. A equipe pede o B.O. e os demais documentos.</p></div>
      )}
      <div><Label>Foto (opcional)</Label><Input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => {
        const f = e.target.files?.[0]; if (!f) { setFoto(null); return; }
        if (f.size > TAMANHO_FOTO_MAX) { setMsg("Foto maior que 5 MB: envie sem foto ou outra menor."); setFoto(null); return; }
        const rd = new FileReader(); rd.onload = () => setFoto({ base64: String(rd.result), mime: f.type }); rd.readAsDataURL(f);
      }} /></div>
      <div><Label>Seu nome (opcional)</Label><Input value={nome} onChange={(e) => setNome(e.target.value)} /></div>
      <div><Label htmlFor="km-atual">Km atual do veículo (obrigatório)</Label><Input id="km-atual" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, ""))} placeholder="Ex.: 45210" /></div>
      <div><Label>Telefone de contato (obrigatório)</Label><Input inputMode="tel" placeholder="(91) 98888-7766" value={telefone} onChange={(e) => setTelefone(mascaraTelefone(e.target.value))} /></div>
      {duplicada && <Card className="space-y-2 border-primary p-3 text-sm">Já existe uma solicitação aberta deste tipo para este veículo nas últimas 72 h: <b className="font-mono">{duplicada}</b>.
        <div className="flex gap-2"><Button size="sm" onClick={() => onFeito(duplicada)}>Acompanhar a existente</Button><Button size="sm" variant="outline" disabled={enviando} onClick={() => enviar(true)}>É outro problema, abrir nova</Button></div></Card>}
      {msg && <p className="text-sm text-destructive">{msg}</p>}
      <Button className="w-full" disabled={enviando || !natureza || (natureza === "Corretiva" && !tipo) || ((natureza === "Preventiva" || natureza === "Lavagem") && !dataDesejada) || (natureza === "Lavagem" && !emailTecnicoValido(emailTecnico)) || !telefone} onClick={() => enviar(false)}>{enviando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Enviar solicitação</Button>
      {onVoltar && <Button variant="ghost" className="w-full" onClick={onVoltar}>Voltar</Button>}
    </Card>
  );
}

function ValidarCadastro({ token, onVoltar, onSemCadastro, onOk }: { token: string; onVoltar: () => void; onSemCadastro: () => void; onOk: (s: string) => void }) {
  const buscar = useServerFn(buscarClientesQr);
  const iniciar = useServerFn(iniciarVerificacaoQr);
  const confirmarCodigo = useServerFn(confirmarVerificacaoQr);
  const [desafio, setDesafio] = useState<string | null>(null);
  const [codigo, setCodigo] = useState("");
  const [termo, setTermo] = useState("");
  const [lista, setLista] = useState<{ id: string; nome: string; documento: string; contrato: string | null; unidade: string }[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [sel, setSel] = useState<(typeof lista)[number] | null>(null);
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [validando, setValidando] = useState(false);
  useEffect(() => {
    if (termo.trim().length < 3 || sel) { setLista([]); return; }
    const t = setTimeout(() => { setBuscando(true); buscar({ data: { token, termo } }).then(setLista).finally(() => setBuscando(false)); }, 350);
    return () => clearTimeout(t);
  }, [termo, token, buscar, sel]);
  return (
    <Card className="space-y-3 p-4">
      {!sel ? <>
        <Label>Busque sua empresa (mín. 3 letras)</Label>
        <Input autoFocus value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Nome da empresa ou nº do contrato" />
        {buscando && <p className="text-xs text-muted-foreground">Buscando…</p>}
        <div className="max-h-72 space-y-1 overflow-y-auto">{lista.map((c) => <button key={c.id} type="button" className="w-full rounded-md border p-2 text-left text-sm hover:bg-muted" onClick={() => setSel(c)}>
          <b>{c.nome}</b><div className="text-xs text-muted-foreground">{c.documento}{c.contrato ? ` · contrato ${c.contrato}` : ""}{c.unidade ? ` · ${c.unidade}` : ""}</div></button>)}</div>
        {termo.trim().length >= 3 && !buscando && !lista.length && <p className="text-sm">Não encontramos. <button className="underline" onClick={onSemCadastro}>Solicite sem cadastro</button>.</p>}
      </> : <>
        <div className="rounded-md border p-2 text-sm"><b>{sel.nome}</b><div className="text-xs text-muted-foreground">{sel.documento}</div><button disabled={validando} className="text-xs underline" onClick={() => { setSel(null); setMsg(null); setDesafio(null); setCodigo(""); }}>trocar</button></div>
        <p className="text-xs text-muted-foreground"><ShieldCheck className="mr-1 inline h-3 w-3" />O acesso exige um código enviado ao e-mail cadastrado no contrato. Informar um telefone ou e-mail não libera os dados.</p>
        {!desafio ? <>
        <div><Label htmlFor="qr-telefone">Telefone do cadastro (opcional)</Label><Input id="qr-telefone" inputMode="tel" disabled={validando} value={telefone} onChange={(e) => setTelefone(mascaraTelefone(e.target.value))} /></div>
        <div><Label htmlFor="qr-email">E-mail do cadastro</Label><Input id="qr-email" type="email" disabled={validando} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        </> : <div><Label htmlFor="qr-codigo">Código de verificação</Label><Input id="qr-codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={codigo} onChange={e => setCodigo(e.target.value.replace(/\D/g, ""))} /><p role="status" className="mt-1 text-xs text-muted-foreground">Código enviado ao e-mail informado. Válido por 10 minutos.</p></div>}
        {msg && <p role="alert" className="text-sm text-destructive">{msg}</p>}
        <Button className="w-full" disabled={validando || (desafio ? codigo.length !== 8 : !email)} onClick={async () => {
          setValidando(true); setMsg(null);
          try {
            if (desafio) { const r = await confirmarCodigo({ data: { token, contractId: sel.id, desafio, codigo } }); if (r.ok) onOk(r.sessao); else setMsg(r.mensagem); }
            else { const r = await iniciar({ data: { token, contractId: sel.id, telefone, email } }); if (r.ok) { setDesafio(r.desafio); setCodigo(""); } else setMsg(r.mensagem); }
          }
          catch { setMsg("Sem conexão. Tente de novo."); } finally { setValidando(false); }
        }}>{validando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{desafio ? "Verificar código" : "Enviar código por e-mail"}</Button>
        {desafio && <Button variant="outline" disabled={validando} className="w-full" onClick={() => { setDesafio(null); setCodigo(""); setMsg(null); }}>Solicitar outro código</Button>}
        <Button variant="outline" className="w-full" onClick={onSemCadastro}>Solicitar sem cadastro</Button>
      </>}
      <Button variant="ghost" className="w-full" onClick={onVoltar}>Voltar</Button>
    </Card>
  );
}

type PainelData = Extract<Awaited<ReturnType<typeof painelClienteQr>>, { ok: true }>;
function Painel({ token, ctx, sessao, onSair, onFeito }: { token: string; ctx: Ctx; sessao: string; onSair: () => void; onFeito: (p: string) => void }) {
  const painel = useServerFn(painelClienteQr);
  const adotar = useServerFn(adotarSolicitacoesQr);
  const [d, setD] = useState<PainelData | null>(null);
  const [nova, setNova] = useState(false);
  const carregar = () => painel({ data: { token, sessao } }).then((r) => r.ok ? setD(r) : onSair());
  useEffect(() => { carregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  return (
    <div className="space-y-3">
      <Card className="p-4"><div className="text-xs text-muted-foreground">Cliente</div><div className="font-semibold">{d.cliente}</div>
        <div className="text-xs text-muted-foreground">Contrato {d.contrato} · prazo do veículo reserva: {d.sla} · sessão até {dt(d.expiraEm)}</div>
        <Button size="sm" variant="ghost" className="mt-1 px-0" onClick={onSair}>Sair</Button></Card>
      {!!d.adotaveis.length && <Card className="space-y-2 border-primary p-4 text-sm"><b>Pedidos feitos sem cadastro com o seu telefone</b>
        {d.adotaveis.map((a) => <div key={a.id}>{a.protocolo} · {a.tipo} · {dt(a.em)}</div>)}
        <Button size="sm" onClick={async () => { const r = await adotar({ data: { token, sessao, ids: d.adotaveis.map((a) => a.id) } }); if (r.ok) carregar(); }}>Vincular ao meu cadastro</Button>
        <p className="text-xs text-muted-foreground">Nada do que foi informado é apagado: só ligamos o pedido à sua empresa.</p></Card>}
      {nova ? <FormSolicitacao token={token} ctx={ctx} sessao={sessao} onVoltar={() => setNova(false)} onFeito={onFeito} />
        : <Button className="w-full" onClick={() => setNova(true)}>Nova solicitação para {ctx.placa}</Button>}
      {!nova && <NoraCliente token={token} sessao={sessao} onAgendar={() => setNova(true)} onExpirou={onSair} />}
      {!nova && <AvisosHistorico token={token} sessao={sessao} onExpirou={onSair} />}
      <Card className="space-y-2 p-4"><b>Veículo reserva</b>
        {!d.reservas.length && <EstadoVazio texto="Nenhuma reserva em andamento." />}
        {d.reservas.map((r, i) => <div key={i} className="border-t pt-2 text-sm"><div className="flex justify-between"><span>O.S. {r.os} · {r.placa}</span><Badge variant={r.atrasada ? "destructive" : "secondary"}>{r.status}</Badge></div>
          <div className="text-xs text-muted-foreground">{r.entregue ? `Entregue em ${dt(r.entregue)}` : `Prevista para ${dt(r.prevista)}`}{r.atrasoHoras ? ` · atrasada há ${r.atrasoHoras} h` : ""}</div>
          {r.atrasada && r.motivo && <div className="text-xs">Motivo registrado: {r.motivo}</div>}</div>)}</Card>
      <Card className="space-y-1 p-4"><b>O.S. em aberto</b>
        {!d.ordens.length && <EstadoVazio texto="Nenhuma." />}
        {d.ordens.map((o) => <div key={o.numero} className="flex justify-between border-t pt-1 text-sm"><span>O.S. {o.numero} · {o.placa} · {o.tipo}</span><span className="text-xs">{o.orcamentosPendentes ? `${o.orcamentosPendentes} orçamento(s) em análise` : o.status === "em_execucao" ? "Em execução" : "Aberta"}</span></div>)}</Card>
      <Card className="space-y-1 p-4"><b>Solicitações (90 dias)</b>
        {!d.solicitacoes.length && <EstadoVazio texto="Nenhuma." />}
        {d.solicitacoes.map((s) => <div key={s.protocolo} className="flex justify-between border-t pt-1 text-sm"><span className="font-mono text-xs">{s.protocolo}</span><span>{s.placa} · {s.tipo}</span><span className="text-xs">{s.concluida ? "Concluída" : s.etapa}</span></div>)}</Card>
      <Card className="space-y-1 p-4"><b>Veículos do contrato ({d.veiculos.length})</b>
        <div className="max-h-48 overflow-y-auto text-sm">{d.veiculos.map((v) => <div key={v.placa} className={v.doQr ? "font-semibold" : ""}>{v.placa}{v.tag ? ` · TAG ${v.tag}` : ""} · {v.modelo ?? ""}</div>)}</div></Card>
    </div>
  );
}

function Acompanhar({ inicial }: { inicial?: string | null }) {
  const { token } = Route.useParams();
  const acompanhar = useServerFn(acompanharQr);
  const [protocolo, setProtocolo] = useState(inicial ?? "");
  const [telefone, setTelefone] = useState("");
  const [r, setR] = useState<Awaited<ReturnType<typeof acompanharQr>> | null>(null);
  const [carregando, setCarregando] = useState(false);
  return (
    <Card className="space-y-3 p-4">
      <div><Label>Protocolo</Label><Input value={protocolo} onChange={(e) => setProtocolo(e.target.value)} placeholder="MNT-261120-ABC123" /></div>
      <div><Label>Telefone informado no pedido</Label><Input inputMode="tel" value={telefone} onChange={(e) => setTelefone(mascaraTelefone(e.target.value))} /></div>
      <Button className="w-full" disabled={carregando || !protocolo || !telefone} onClick={async () => { setCarregando(true); try { setR(await acompanhar({ data: { token, protocolo, telefone } })); } catch { setR({ ok: false, mensagem: "Não foi possível consultar agora. Tente de novo." } as never); } finally { setCarregando(false); } }}>Consultar</Button>
      {r && !r.ok && <p className="text-sm text-destructive">{r.mensagem}</p>}
      {r && r.ok && <div className="space-y-1 text-sm">
        <div><b>{r.protocolo}</b> · {r.placa} · {r.tipo}</div>
        <div>Aberta em {dt(r.abertaEm)} · etapa: <b>{r.concluida ? "Concluída" : r.etapa}</b>{r.agendada ? ` · agendada ${r.agendada.split("-").reverse().join("/")}` : ""}</div>
        {r.os && <div>O.S. {r.os.numero} · {r.os.status === "concluida" ? "concluída" : r.os.status === "em_execucao" ? "em execução" : r.os.status}</div>}
        {r.reserva && <div>Veículo reserva: <Badge variant={r.reserva.atrasada ? "destructive" : "secondary"}>{r.reserva.status}</Badge> {r.reserva.entregue ? `entregue ${dt(r.reserva.entregue)}` : `previsto ${dt(r.reserva.prevista)}`}</div>}
      </div>}
    </Card>
  );
}
