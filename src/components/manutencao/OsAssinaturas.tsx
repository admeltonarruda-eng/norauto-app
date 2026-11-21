import { pedirMotivo } from "@/components/Confirmar";
// Pedidos de assinatura da O.S. por link. Preventiva: líder da oficina/fornecedor, assistente de manutenção e gestor Norauto; demais: mecânico executor e responsável Norauto.
import { useState } from "react";
import { confirmar } from "@/components/Confirmar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Copy, ExternalLink, Link2, Loader2, Mail, MessageCircle, RotateCcw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PRAZO_LINK_DIAS, papeisAssinatura, rotuloPapel, assinaturaAtual, codigoAssinatura, ehEmail, linkWhatsapp, mensagemConvite,
  situacaoAssinatura, urlAssinatura, type PapelAssinatura,
} from "@/lib/os-assinatura";
import { contatoDoCadastro, type TipoCadastroOs } from "@/lib/os-cadastros";
import { CadastroOsDatalist, GerenciarCadastroBotao, useAprenderCadastros, useCadastrosOs } from "@/components/manutencao/CadastrosOs";

export type AssinaturaRow = {
  id: string; os_id: string; papel: string; nome: string; contato: string | null; token: string; expira_em: string; criado_em: string;
  assinado_em: string | null; assinado_nome: string | null; assinado_documento: string | null; assinatura_png: string | null;
  conteudo_hash: string | null; ip: string | null; revogado_em: string | null;
};

export function useAssinaturasOs(osId: string | undefined) {
  return useQuery({
    queryKey: ["manut-os-assinaturas", osId],
    enabled: !!osId,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_assinaturas").select("*").eq("os_id", osId!).order("criado_em", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AssinaturaRow[];
    },
  });
}

const dataBr = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

export function OsAssinaturas({ os, placa, sugestoes, cancelada }: {
  os: { id: string; numero: number; tipo: string }; placa: string | null; sugestoes: Partial<Record<PapelAssinatura, string>>; cancelada: boolean;
}) {
  const q = useAssinaturasOs(os.id);
  const papeis = papeisAssinatura(os.tipo);
  return (
    <div className="space-y-2 rounded-md border p-3 print:hidden">
      <div>
        <div className="font-semibold">Assinaturas da O.S.</div>
        <p className="text-xs text-muted-foreground">Gere o link e envie por WhatsApp ou e-mail. A pessoa abre no celular, confere os serviços e assina — sem precisar de login. O link vale {PRAZO_LINK_DIAS} dias.</p>
      </div>
      <div className={`grid gap-3 ${papeis.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {papeis.map((p) => (
          <PapelCard key={p} empilhar={papeis.length > 2} papel={p} os={os} placa={placa} sugestao={sugestoes[p] ?? ""} cancelada={cancelada} atual={assinaturaAtual(q.data ?? [], p)} />
        ))}
      </div>
    </div>
  );
}

function PapelCard({ empilhar, papel, os, placa, sugestao, cancelada, atual }: {
  empilhar?: boolean; papel: PapelAssinatura; os: { id: string; numero: number; tipo: string }; placa: string | null; sugestao: string; cancelada: boolean; atual: AssinaturaRow | null;
}) {
  const qc = useQueryClient();
  // Assistente e gestor são da Norauto: usam a mesma lista de nomes do responsável.
  const tipoCad: TipoCadastroOs = papel === "mecanico" ? "mecanico" : papel === "lider" ? "lider" : "responsavel";
  const cadastros = useCadastrosOs();
  const aprender = useAprenderCadastros();
  const [nome, setNome] = useState<string | null>(null);
  const [contato, setContato] = useState("");
  const [gerando, setGerando] = useState(false);
  const [novo, setNovo] = useState(false);
  const sit = atual ? situacaoAssinatura(atual) : null;
  const atualizar = () => qc.invalidateQueries({ queryKey: ["manut-os-assinaturas", os.id] });

  const gerar = async () => {
    const n = (nome ?? sugestao).trim();
    if (n.length < 2) return toast.error("Informe o nome de quem vai assinar.");
    if (atual?.assinado_em && !(await confirmar(`Já existe assinatura de ${atual.assinado_nome}. Gerar um novo link cancela essa assinatura. Continuar?`))) return;
    setGerando(true);
    const { error } = await supabase.rpc("manut_os_link_assinatura", { _os_id: os.id, _papel: papel, _nome: n, _contato: contato.trim() || undefined, _dias: PRAZO_LINK_DIAS });
    setGerando(false);
    if (error) return toast.error(error.message);
    void aprender([{ tipo: tipoCad, nome: n, contato }]);
    setNovo(false); setNome(null);
    toast.success("Link de assinatura gerado. Envie pelo WhatsApp, e-mail ou copie.");
    atualizar();
  };
  const cancelar = async () => {
    if (!atual || !(await confirmar(atual.assinado_em ? "Cancelar a assinatura registrada? Será preciso assinar de novo." : "Cancelar este link? Ele deixa de funcionar."))) return;
    const { error } = await supabase.from("manut_os_assinaturas").update({ revogado_em: new Date().toISOString() }).eq("id", atual.id);
    if (error) return toast.error(error.message);
    toast.success(atual.assinado_em ? "Assinatura cancelada." : "Link cancelado.");
    atualizar();
  };

  const url = atual ? urlAssinatura(atual.token) : "";
  const msg = atual ? mensagemConvite({ nome: atual.nome, papel, numero: os.numero, placa, url, expira_em: atual.expira_em, tipo: os.tipo }) : "";
  const copiar = async () => {
    try { await navigator.clipboard.writeText(url); toast.success("Link copiado."); }
    catch { void pedirMotivo("Copie o link\n\nNão foi possível copiar automaticamente; selecione e copie o link abaixo.", { rotulo: "Link", inicial: url }); }
  };
  const mostrarForm = !cancelada && (!atual || novo || sit === "expirado");

  return (
    <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{rotuloPapel(papel, os.tipo)}</span>
        {sit === "assinado" && <Badge className="bg-success text-success-foreground">Assinado</Badge>}
        {sit === "pendente" && <Badge variant="outline">Aguardando assinatura</Badge>}
        {sit === "expirado" && <Badge variant="destructive">Link vencido</Badge>}
        {!atual && <Badge variant="secondary">Não enviado</Badge>}
      </div>

      {sit === "assinado" && atual && (
        <div className="space-y-1">
          {atual.assinatura_png && <img src={atual.assinatura_png} alt={`Assinatura de ${atual.assinado_nome}`} className="h-14 rounded border bg-card" />}
          <div><BadgeCheck className="mr-1 inline h-4 w-4 text-success" /><b>{atual.assinado_nome}</b>{atual.assinado_documento ? ` · ${atual.assinado_documento}` : ""}</div>
          <div className="text-xs text-muted-foreground">Assinado em {dataBr(atual.assinado_em)} · código {codigoAssinatura(atual.conteudo_hash)}</div>
        </div>
      )}

      {sit === "pendente" && atual && !novo && (
        <div className="space-y-2">
          <div className="text-xs text-muted-foreground">Para <b className="text-foreground">{atual.nome}</b>{atual.contato ? ` · ${atual.contato}` : ""} · vale até {dataBr(atual.expira_em)}</div>
          <Input readOnly value={url} className="h-8 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Link de assinatura" />
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" className="h-8" onClick={copiar}><Copy className="mr-1 h-3.5 w-3.5" />Copiar</Button>
            <Button size="sm" variant="outline" className="h-8" asChild><a href={linkWhatsapp(atual.contato, msg)} target="_blank" rel="noreferrer"><MessageCircle className="mr-1 h-3.5 w-3.5" />WhatsApp</a></Button>
            <Button size="sm" variant="outline" className="h-8" asChild>
              <a href={`mailto:${ehEmail(atual.contato) ? atual.contato : ""}?subject=${encodeURIComponent(`Assinatura da O.S. nº ${os.numero}${placa ? ` — ${placa}` : ""}`)}&body=${encodeURIComponent(msg)}`}><Mail className="mr-1 h-3.5 w-3.5" />E-mail</a>
            </Button>
            <Button size="sm" variant="ghost" className="h-8" asChild><a href={url} target="_blank" rel="noreferrer"><ExternalLink className="mr-1 h-3.5 w-3.5" />Abrir</a></Button>
          </div>
        </div>
      )}

      {mostrarForm && (
        <div className="space-y-2">
          <div className={`grid grid-cols-1 gap-2 ${empilhar ? "" : "sm:grid-cols-2"}`}>
            <div><Label className="text-xs">Nome de quem assina<GerenciarCadastroBotao tipo={tipoCad} /></Label><Input className="h-8" aria-label="Nome de quem assina" list={`cad-os-assina-${papel}`} value={nome ?? (atual?.nome ?? sugestao)}
              onChange={(e) => { const v = e.target.value; setNome(v); const c = contatoDoCadastro(cadastros.data ?? [], tipoCad, v); if (c && !contato.trim()) setContato(c); }} />
              <CadastroOsDatalist id={`cad-os-assina-${papel}`} tipo={tipoCad} /></div>
            <div><Label className="text-xs">Celular ou e-mail (opcional)</Label><Input className="h-8" aria-label="Celular ou e-mail" value={contato} onChange={(e) => setContato(e.target.value)} placeholder="(91) 9 9999-9999" /></div>
          </div>
          <div className="flex gap-1.5">
            <Button size="sm" className="h-8" disabled={gerando} onClick={gerar}>{gerando ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Link2 className="mr-1 h-3.5 w-3.5" />}Gerar link de assinatura</Button>
            {novo && <Button size="sm" variant="ghost" className="h-8" onClick={() => setNovo(false)}>Voltar</Button>}
          </div>
        </div>
      )}

      {atual && !cancelada && !novo && sit !== "expirado" && (
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setNovo(true)}><RotateCcw className="mr-1 h-3.5 w-3.5" />{sit === "assinado" ? "Pedir nova assinatura" : "Novo link"}</Button>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" onClick={cancelar}><XCircle className="mr-1 h-3.5 w-3.5" />{sit === "assinado" ? "Cancelar assinatura" : "Cancelar link"}</Button>
        </div>
      )}
    </div>
  );
}
