import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Star } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PERGUNTAS_SATISFACAO } from "@/lib/satisfacao-cliente";
import { responderSatisfacaoQr, satisfacaoStatusQr } from "@/lib/area-cliente.functions";

type St = Extract<Awaited<ReturnType<typeof satisfacaoStatusQr>>, { ok: true }>;
const ROT = ["", "Muito ruim", "Ruim", "Regular", "Bom", "Excelente"];
const SIT: Record<string, string> = { nova: "Recebida", em_analise: "Em análise pela Norauto", concluida: "Tratada" };

/** Avaliação da Norauto pelo cliente (12 perguntas 1–5, recomendação 0–10, sugestão). */
export function SatisfacaoCliente({ token, sessao }: { token: string; sessao: string }) {
  const ler = useServerFn(satisfacaoStatusQr), enviar = useServerFn(responderSatisfacaoQr);
  const [st, setSt] = useState<St | null>(null), [aberto, setAberto] = useState(false), [env, setEnv] = useState(false);
  const [resp, setResp] = useState<Record<string, number>>({}), [nps, setNps] = useState<number | null>(null), [sug, setSug] = useState("");
  const carregar = () => ler({ data: { token, sessao } }).then((r) => r.ok && setSt(r)).catch(() => undefined);
  useEffect(() => { void carregar(); }, [token, sessao]); // eslint-disable-line react-hooks/exhaustive-deps
  const faltam = PERGUNTAS_SATISFACAO.filter((p) => !resp[p.id]).length + (nps == null ? 1 : 0);
  const mandar = async () => {
    setEnv(true);
    try { const r = await enviar({ data: { token, sessao, respostas: resp, nps: nps ?? -1, sugestao: sug } });
      if (!r.ok) return void toast.error(r.mensagem);
      toast.success("Obrigado! Sua avaliação foi enviada à Norauto."); setAberto(false); setResp({}); setNps(null); setSug(""); void carregar();
    } catch { toast.error("Sem conexão. Tente de novo."); } finally { setEnv(false); }
  };
  if (!st) return <Card className="p-4 text-sm text-muted-foreground"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Carregando avaliação…</Card>;
  return (
    <Card className="space-y-3 p-4">
      <b>Avalie a Norauto</b>
      {st.ultima && <div className="text-xs text-muted-foreground">Sua última avaliação: {new Date(st.ultima.created_at).toLocaleDateString("pt-BR")} · média {Number(st.ultima.media).toLocaleString("pt-BR")} de 5 · recomendação {st.ultima.nps}/10
        {st.ultima.sugestao_status !== "sem_sugestao" && <> · sugestão: {SIT[st.ultima.sugestao_status] ?? st.ultima.sugestao_status}</>}
        {st.ultima.tratativa && <div className="mt-1 text-foreground">Resposta da Norauto: {st.ultima.tratativa}</div>}</div>}
      {!st.pode ? <p className="text-sm">Obrigado pela avaliação! A próxima pode ser feita a partir de {new Date(st.proximaEm!).toLocaleDateString("pt-BR")}.</p>
        : !aberto ? <><p className="text-sm text-muted-foreground">São 12 perguntas rápidas sobre a qualidade do serviço de locação. Você pode avaliar a cada 30 dias.</p><Button onClick={() => setAberto(true)}>Começar avaliação</Button></>
        : <>
          {PERGUNTAS_SATISFACAO.map((p, i) => (
            <fieldset key={p.id} className="space-y-1 border-t pt-2">
              <legend className="text-sm"><span className="text-xs text-muted-foreground">{p.dimensao} · </span>{i + 1}. {p.texto}</legend>
              <div className="flex gap-1" role="radiogroup">{[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={resp[p.id] === n} aria-label={`${n} – ${ROT[n]}`} onClick={() => setResp({ ...resp, [p.id]: n })}
                  className="flex h-11 w-11 items-center justify-center rounded-md hover:bg-accent"><Star className={`h-6 w-6 ${(resp[p.id] ?? 0) >= n ? "fill-primary text-primary" : "text-muted-foreground"}`} /></button>))}
                {resp[p.id] && <span className="self-center text-xs text-muted-foreground">{ROT[resp[p.id]!]}</span>}</div>
            </fieldset>))}
          <fieldset className="space-y-1 border-t pt-2"><legend className="text-sm">De 0 a 10, quanto você recomendaria a Norauto a outra empresa?</legend>
            <div className="flex flex-wrap gap-1">{Array.from({ length: 11 }, (_, n) => (
              <Button key={n} type="button" size="sm" variant={nps === n ? "default" : "outline"} aria-pressed={nps === n} className="h-11 w-11" onClick={() => setNps(n)}>{n}</Button>))}</div></fieldset>
          <div className="space-y-1 border-t pt-2"><label htmlFor="sat-sug" className="text-sm">Sugestões de melhoria (opcional)</label>
            <Textarea id="sat-sug" maxLength={2000} value={sug} onChange={(e) => setSug(e.target.value)} placeholder="O que a Norauto pode fazer melhor?" /></div>
          <div className="flex gap-2"><Button disabled={env || faltam > 0} onClick={mandar}>{env ? "Enviando…" : faltam ? `Faltam ${faltam}` : "Enviar avaliação"}</Button><Button variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button></div>
        </>}
    </Card>
  );
}
