import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Send, Star } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { NoraAvatar } from "@/components/nora/NoraAvatar";
import { pedirMotivo, confirmar } from "@/components/Confirmar";
import { brlValor } from "@/lib/format";
import { PlacasAviso } from "./PlacasAviso";
import { EmailsAviso } from "./EmailsAviso";
import { SatisfacaoCliente } from "./SatisfacaoCliente";
import { NativeSelect } from "@/components/ui/native-select";
import { agendaClienteQr, autorizarOsQr, avaliarOsQr, historicoClienteQr, noraClienteQr, pedirCopiaOsQr, type AcaoNora } from "@/lib/area-cliente.functions";

type Hist = Extract<Awaited<ReturnType<typeof historicoClienteQr>>, { ok: true }>;
type Msg = { papel: "cliente" | "nora"; texto: string; acoes?: AcaoNora[] };
const dt = (s: string | null) => (s ? new Date(s).toLocaleDateString("pt-BR") : "—");
const ST: Record<string, string> = { aberta: "Aberta", em_execucao: "Em execução", concluida: "Concluída", cancelada: "Cancelada" };

/** Nora e O.S. do veículo do QR para o cliente verificado. Toda ação é um clique do cliente. */
export function NoraCliente({ token, sessao, onAgendar, onExpirou }: { token: string; sessao: string; onAgendar: () => void; onExpirou: () => void }) {
  const hist = useServerFn(historicoClienteQr), nora = useServerFn(noraClienteQr);
  const copia = useServerFn(pedirCopiaOsQr), avaliar = useServerFn(avaliarOsQr), autorizar = useServerFn(autorizarOsQr);
  const [h, setH] = useState<Hist | null>(null), [falhou, setFalhou] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]), [texto, setTexto] = useState(""), [pensando, setPensando] = useState(false), [erroNora, setErroNora] = useState<string | null>(null);
  const [notaSel, setNotaSel] = useState<Record<string, number>>({});
  const [veiculoId, setVeiculoId] = useState("");
  const agendaFn = useServerFn(agendaClienteQr);
  const [ag, setAg] = useState<Extract<Awaited<ReturnType<typeof agendaClienteQr>>, { ok: true }> | null>(null), [agFalhou, setAgFalhou] = useState(false);
  const carregarAgenda = () => { setAgFalhou(false); setAg(null); agendaFn({ data: { token, sessao, veiculoId } }).then((r) => { if (!r.ok) return setAgFalhou(true); setAg(r); try { window.__lovableEvents?.track?.("project.client_maintenance_viewed", { total: r.itens.length, overdue: r.itens.filter((x) => x.situacao === "vencido").length, due_soon: r.itens.filter((x) => x.situacao === "proximo").length }); } catch { /* analytics never blocks */ } }).catch(() => setAgFalhou(true)); };
  useEffect(carregarAgenda, [token, sessao, veiculoId]); // eslint-disable-line react-hooks/exhaustive-deps

  const carregar = () => { setFalhou(false); hist({ data: { token, sessao, veiculoId } }).then((r) => (r.ok ? setH(r) : onExpirou())).catch(() => setFalhou(true)); };
  useEffect(carregar, [token, sessao, veiculoId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function enviar(t = texto) {
    if (!t.trim() || pensando) return;
    const novas: Msg[] = [...msgs, { papel: "cliente", texto: t.trim() }];
    setMsgs(novas); setTexto(""); setPensando(true); setErroNora(null);
    try {
      const r = await nora({ data: { token, sessao, veiculoId, mensagens: novas.map((m) => ({ papel: m.papel, texto: m.texto })) } });
      if (r.ok) setMsgs([...novas, { papel: "nora", texto: r.texto, acoes: r.acoes }]); else setErroNora(r.mensagem);
    } catch { setErroNora("A Nora não conseguiu responder agora. Tente de novo."); }
    finally { setPensando(false); }
  }
  const os = (id: string) => h?.ordens.find((o) => o.id === id);
  async function fazer(a: AcaoNora) {
    if (a.tipo === "agendar") { try { window.__lovableEvents?.track?.("project.client_schedule_clicked", { source: "nora", situation: "none" }); } catch { /* analytics never blocks */ } return onAgendar(); }
    const o = os(a.osId); if (!o) return;
    if (a.tipo === "copia") return pedirCopia(o.id);
    document.getElementById(`os-${o.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  async function pedirCopia(id: string) {
    const r = await copia({ data: { token, sessao, osId: id } });
    if (r.ok) { toast.success(r.jaPedido ? "Você já pediu esta cópia; a equipe vai enviar." : "Pedido de cópia registrado. A equipe envia o PDF."); carregar(); } else toast.error(r.mensagem);
  }
  async function enviarAvaliacao(id: string) {
    const nota = notaSel[id]; if (!nota) return toast.error("Escolha uma nota de 1 a 5.");
    const comentario = (document.getElementById(`coment-${id}`) as HTMLTextAreaElement | null)?.value ?? "";
    const r = await avaliar({ data: { token, sessao, osId: id, nota, comentario } });
    if (r.ok) { toast.success("Obrigado pela avaliação!"); carregar(); } else toast.error(r.mensagem);
  }
  async function decidir(id: string, decisao: "autorizada" | "recusada") {
    const o = os(id); if (!o) return;
    let motivo = "";
    if (decisao === "recusada") { const m = await pedirMotivo(`Recusar O.S. ${o.numero}\n\nInforme o motivo da recusa; ele fica registrado.`); if (!m) return; motivo = m; }
    else if (!(await confirmar(`Autorizar O.S. ${o.numero}\n\nValor total: ${o.valorTotal != null ? brlValor(o.valorTotal) : "—"}. A decisão fica registrada com seu e-mail e horário e não pode ser alterada.`))) return;
    const r = await autorizar({ data: { token, sessao, osId: id, decisao, motivo } });
    if (r.ok) { toast.success(decisao === "autorizada" ? "O.S. autorizada." : "Recusa registrada."); carregar(); } else toast.error(r.mensagem);
  }

  return (
    <>
      <Card className="space-y-3 p-4">
        <div className="flex items-center gap-2"><NoraAvatar className="h-8 w-8" /><div><b className="block">Fale com a Nora</b><span className="text-xs text-muted-foreground">Dúvidas, histórico, agendamento e autorizações deste veículo.</span></div></div>
        {msgs.length === 0 && <div className="flex flex-wrap gap-1">{["Quando é a próxima preventiva?", "Mostre o histórico de manutenção", "Tem O.S. aguardando minha autorização?"].map((s) => <Button key={s} size="sm" variant="outline" className="h-auto whitespace-normal text-left" onClick={() => enviar(s)}>{s}</Button>)}</div>}
        <div className="space-y-2" aria-live="polite">
          {msgs.map((m, i) => (
            <div key={i} className={m.papel === "cliente" ? "ml-8 rounded-md bg-primary/10 p-2 text-sm" : "mr-8 rounded-md border p-2 text-sm"}>
              <p className="whitespace-pre-line">{m.texto}</p>
              {m.acoes && m.acoes.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{m.acoes.map((a, j) => (
                <Button key={j} size="sm" variant="secondary" className="h-auto whitespace-normal" onClick={() => fazer(a)}>
                  {a.tipo === "agendar" ? "Abrir agendamento" : a.tipo === "copia" ? `Pedir cópia da O.S. ${a.numero}` : a.tipo === "avaliar" ? `Avaliar O.S. ${a.numero}` : `Ver autorização da O.S. ${a.numero}`}
                </Button>))}</div>}
            </div>))}
          {pensando && <p role="status" className="text-sm text-muted-foreground"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />A Nora está consultando o veículo…</p>}
          {erroNora && <p role="alert" className="text-sm text-destructive">{erroNora} <button type="button" className="underline" onClick={() => { const ult = [...msgs].reverse().find((m) => m.papel === "cliente"); if (ult) { setMsgs(msgs.slice(0, msgs.lastIndexOf(ult))); void enviar(ult.texto); } }}>Tentar de novo</button></p>}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
          <Textarea aria-label="Mensagem para a Nora" rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva sua dúvida" maxLength={1500} />
          <Button type="submit" size="icon" aria-label="Enviar" disabled={pensando || !texto.trim()}><Send className="h-4 w-4" /></Button>
        </form>
        <p className="text-2xs text-muted-foreground">A Nora só explica e sugere. Agendar, pedir cópia, avaliar e autorizar acontecem apenas quando você toca no botão.</p>
      </Card>

      <PlacasAviso token={token} sessao={sessao} />
      <EmailsAviso token={token} sessao={sessao} />
      <SatisfacaoCliente token={token} sessao={sessao} />

      <Card className="space-y-2 p-4">
        <b>Manutenções programadas{ag ? ` · ${ag.placa}` : ""}</b>
        {agFalhou ? <div role="alert" className="text-sm text-destructive">Não foi possível consultar a agenda. Isso não significa que não haja manutenção programada. <button type="button" className="underline" onClick={carregarAgenda}>Tentar de novo</button></div>
          : !ag ? <p className="text-sm text-muted-foreground"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Carregando…</p>
          : <>
            <p className="text-xs text-muted-foreground">Km atual registrado: {ag.kmAtual != null ? `${ag.kmAtual.toLocaleString("pt-BR")} km` : "—"} · {ag.itens.filter((x) => x.situacao === "vencido").length} vencida(s), {ag.itens.filter((x) => x.situacao === "proximo").length} próxima(s) a vencer</p>
            {ag.itens.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma manutenção programada para esta placa.</p>
              : ag.itens.map((a) => (
                <div key={a.id} className="rounded-md border p-2 text-sm">
                  <div className="flex items-center justify-between gap-2"><span className="font-medium">{a.plano}</span>
                    <Badge variant={a.situacao === "vencido" ? "destructive" : a.situacao === "proximo" ? "outline" : "secondary"}>{a.situacao === "vencido" ? "Vencida" : a.situacao === "proximo" ? "Próxima a vencer" : a.situacao === "em_dia" ? "Dentro do prazo" : "Sem base"}</Badge></div>
                  <div className="text-xs text-muted-foreground">
                    {a.km != null && <>Por km: {a.km.toLocaleString("pt-BR")} km{a.faltamKm != null ? (a.faltamKm <= 0 ? ` (passou ${Math.abs(a.faltamKm).toLocaleString("pt-BR")} km)` : ` (faltam ${a.faltamKm.toLocaleString("pt-BR")} km)`) : ""}</>}
                    {a.km != null && a.data && " · "}
                    {a.data && <>Por tempo: {a.data.split("-").reverse().join("/")}{a.faltamDias != null ? (a.faltamDias <= 0 ? ` (atrasada ${Math.abs(a.faltamDias)} dia(s))` : ` (faltam ${a.faltamDias} dia(s))`) : ""}</>}
                  </div>
                  {(a.situacao === "vencido" || a.situacao === "proximo") && <Button size="sm" variant="outline" className="mt-1" onClick={() => { try { window.__lovableEvents?.track?.("project.client_schedule_clicked", { source: "maintenance_list", situation: a.situacao }); } catch { /* analytics never blocks */ } onAgendar(); }}>Agendar</Button>}
                </div>))}
          </>}
      </Card>

      <Card className="space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b>Ordens de serviço{h ? ` · ${h.placa}` : ""}</b>
          {h && h.placas.length > 1 && (
            <NativeSelect aria-label="Placa da sua empresa" className="w-auto" value={h.veiculoId} onChange={(e) => { setVeiculoId(e.target.value); setH(null); setMsgs([]); }}>
              {h.placas.map((p) => <option key={p.id} value={p.id}>{p.placa}</option>)}
            </NativeSelect>
          )}
        </div>
        {falhou ? <div role="alert" className="text-sm text-destructive">Não foi possível carregar o histórico. <button type="button" className="underline" onClick={carregar}>Tentar de novo</button></div>
          : !h ? <p className="text-sm text-muted-foreground"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Carregando…</p>
          : h.ordens.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma O.S. registrada para este veículo.</p>
          : h.ordens.map((o) => (
            <div key={o.id} id={`os-${o.id}`} className="space-y-2 border-t pt-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-1"><b>O.S. {o.numero} · {o.tipo}{o.avaria ? " · avaria" : ""}</b><Badge variant={o.aguardaAutorizacao ? "destructive" : "secondary"}>{ST[o.status] ?? o.status}</Badge></div>
              <div className="text-xs text-muted-foreground">Aberta {dt(o.aberta)}{o.concluida ? ` · concluída ${dt(o.concluida)}` : ""}{o.agendada ? ` · agendada ${o.agendada.split("-").reverse().join("/")}` : ""}</div>
              {o.servicos.length > 0 && <ul className="list-disc pl-5 text-xs">{o.servicos.map((s, i) => <li key={i}>{s.descricao}{s.feito ? " ✓" : ""}</li>)}</ul>}
              {o.aguardaAutorizacao && (
                <div className="space-y-2 rounded-md border p-2">
                  <b className="text-xs">Aguardando sua autorização</b>
                  {o.itensValor.length > 0 ? (
                    <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th>Item</th><th className="text-right">Qtd.</th><th className="text-right">Unitário</th><th className="text-right">Total</th></tr></thead>
                      <tbody>{o.itensValor.map((it, i) => <tr key={i} className="border-t"><td>{it.descricao}</td><td className="text-right">{it.quantidade.toLocaleString("pt-BR")}</td><td className="text-right">{it.valorUnitario != null ? brlValor(it.valorUnitario) : "—"}</td><td className="text-right">{it.valorUnitario != null ? brlValor(it.quantidade * it.valorUnitario) : "—"}</td></tr>)}</tbody></table></div>
                  ) : <p className="text-xs text-muted-foreground">Itens com valor ainda não lançados.</p>}
                  <div className="text-right font-semibold">Total: {o.valorTotal != null ? brlValor(o.valorTotal) : "—"}</div>
                  {h.podeAutorizar ? <div className="grid grid-cols-2 gap-2"><Button variant="outline" onClick={() => decidir(o.id, "recusada")}>Recusar</Button><Button onClick={() => decidir(o.id, "autorizada")}>Autorizar</Button></div>
                    : <p className="text-xs text-muted-foreground">Confirme seu e-mail para autorizar.</p>}
                </div>)}
              {o.decisao && <p className="text-xs">Você {o.decisao.decisao === "autorizada" ? "autorizou" : "recusou"} em {dt(o.decisao.em)}.</p>}
              {o.podeAvaliar && (
                <div className="space-y-1 rounded-md border p-2">
                  <b className="text-xs">Como foi este serviço?</b>
                  <div className="flex gap-1" role="radiogroup" aria-label="Nota">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={notaSel[o.id] === n} aria-label={`${n} de 5`} className="p-1" onClick={() => setNotaSel((s) => ({ ...s, [o.id]: n }))}><Star className={`h-6 w-6 ${(notaSel[o.id] ?? 0) >= n ? "fill-primary text-primary" : "text-muted-foreground"}`} /></button>)}</div>
                  <Textarea id={`coment-${o.id}`} rows={2} maxLength={1000} placeholder="Comentário (opcional)" />
                  <Button size="sm" onClick={() => enviarAvaliacao(o.id)}>Enviar avaliação</Button>
                </div>)}
              {o.nota != null && <p className="text-xs">Sua avaliação: {o.nota}/5</p>}
              {o.status === "concluida" && (o.copiaPedida ? <p className="text-xs text-muted-foreground">Cópia solicitada — a equipe vai enviar.</p> : <Button size="sm" variant="ghost" onClick={() => pedirCopia(o.id)}>Pedir cópia desta O.S.</Button>)}
            </div>))}
      </Card>
    </>
  );
}
