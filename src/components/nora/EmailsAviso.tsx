import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { adicionarEmailAvisoQr, alterarEmailAvisoQr, confirmarEmailAvisoQr, emailsAvisoQr } from "@/lib/area-cliente.functions";

type Dados = Extract<Awaited<ReturnType<typeof emailsAvisoQr>>, { ok: true }>;

/** E-mails que recebem os avisos: o próprio (pode desligar) e outros, cada um confirmado por código. */
export function EmailsAviso({ token, sessao }: { token: string; sessao: string }) {
  const ler = useServerFn(emailsAvisoQr), add = useServerFn(adicionarEmailAvisoQr), conf = useServerFn(confirmarEmailAvisoQr), alt = useServerFn(alterarEmailAvisoQr);
  const [d, setD] = useState<Dados | null>(null), [falhou, setFalhou] = useState(false);
  const [novo, setNovo] = useState(""), [pendente, setPendente] = useState<{ id: string; email: string } | null>(null), [codigo, setCodigo] = useState(""), [ocupado, setOcupado] = useState(false);
  const carregar = () => { setFalhou(false); ler({ data: { token, sessao } }).then((r) => (r.ok ? setD(r) : setFalhou(true))).catch(() => setFalhou(true)); };
  useEffect(carregar, [token, sessao]); // eslint-disable-line react-hooks/exhaustive-deps
  const rodar = async (f: () => Promise<void>) => { setOcupado(true); try { await f(); } catch { toast.error("Sem conexão. Tente de novo."); } finally { setOcupado(false); } };
  const enviarCodigo = (email: string) => rodar(async () => {
    const r = await add({ data: { token, sessao, email } });
    if (!r.ok) return void toast.error(r.mensagem);
    setPendente({ id: r.id, email }); setCodigo(""); setNovo(""); toast.success(`Código enviado para ${email}.`); carregar();
  });
  const confirmar = () => rodar(async () => {
    if (!pendente) return;
    const r = await conf({ data: { token, sessao, id: pendente.id, codigo } });
    if (!r.ok) return void toast.error(r.mensagem);
    toast.success("E-mail confirmado. Ele passa a receber os avisos."); setPendente(null); carregar();
  });
  return (
    <Card className="space-y-2 p-4">
      <b>E-mails que recebem os avisos</b>
      {falhou ? <div role="alert" className="text-sm text-destructive">Não foi possível carregar. <button type="button" className="underline" onClick={carregar}>Tentar de novo</button></div>
        : !d ? <p className="text-sm text-muted-foreground"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Carregando…</p>
        : <>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={d.proprio.ativo} disabled={ocupado}
            onCheckedChange={(v) => rodar(async () => { const r = await alt({ data: { token, sessao, proprioAtivo: !!v } }); if (!r.ok) toast.error("Não foi possível salvar."); carregar(); })} />
            <span className="break-all">{d.proprio.email}</span><Badge variant="secondary">seu e-mail</Badge></label>
          {d.extras.map((x) => (
            <div key={x.id} className="flex flex-wrap items-center gap-2 border-t pt-2 text-sm">
              <span className="break-all">{x.email}</span>
              {x.confirmado ? <Badge variant="secondary">Confirmado</Badge> : <><Badge variant="outline">Aguardando código</Badge>
                <Button size="sm" variant="link" className="h-auto p-0" onClick={() => setPendente({ id: x.id, email: x.email })}>Digitar código</Button>
                <Button size="sm" variant="link" className="h-auto p-0" disabled={ocupado} onClick={() => enviarCodigo(x.email)}>Reenviar</Button></>}
              <Button size="icon" variant="ghost" aria-label={`Remover ${x.email}`} disabled={ocupado} className="ml-auto"
                onClick={() => rodar(async () => { await alt({ data: { token, sessao, id: x.id } }); carregar(); })}><Trash2 className="h-4 w-4" /></Button>
            </div>))}
          {pendente && <div className="space-y-1 rounded-md border p-2 text-sm"><div>Digite o código de 8 números enviado para <b className="break-all">{pendente.email}</b>:</div>
            <div className="flex gap-2"><Input inputMode="numeric" maxLength={8} aria-label="Código de confirmação" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))} />
              <Button disabled={ocupado || codigo.length !== 8} onClick={confirmar}>Confirmar</Button></div></div>}
          <div className="flex gap-2 border-t pt-2"><Input type="email" aria-label="Novo e-mail" placeholder="Incluir outro e-mail" value={novo} onChange={(e) => setNovo(e.target.value)} />
            <Button variant="outline" disabled={ocupado || !/^\S+@\S+\.\S+$/.test(novo.trim())} onClick={() => enviarCodigo(novo.trim())}>Enviar código</Button></div>
          <p className="text-xs text-muted-foreground">Para trocar de e-mail, inclua o novo, confirme o código e desmarque o seu. Só e-mails confirmados recebem avisos.</p>
        </>}
    </Card>
  );
}
