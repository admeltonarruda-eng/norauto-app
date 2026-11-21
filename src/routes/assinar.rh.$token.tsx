import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, ExternalLink, FileText, Loader2, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { SignaturePad } from "@/components/frota/SignaturePad";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { mascaraCpf } from "@/lib/mascaras";
import { assinarDocumentoRh, dadosAssinaturaRh } from "@/lib/rh-assinatura.functions";
import { TIPO_LABEL, competenciaBr } from "@/lib/rh-assinatura-docs";
import { codigoAssinatura } from "@/lib/os-assinatura";

export const Route = createFileRoute("/assinar/rh/$token")({
  ssr: false,
  component: AssinarRh,
  head: () => ({ meta: [
    { title: "Assinar documento do RH | Norauto" },
    { name: "description", content: "Confira seu holerite, folha ou espelho de ponto e assine eletronicamente pelo link enviado pela Norauto." },
    { property: "og:title", content: "Assinar documento do RH | Norauto" },
    { property: "og:description", content: "Assinatura eletrônica individual de holerite, folha e ponto." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" },
  ] }),
});

const dataBr = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

function AssinarRh() {
  const { token } = Route.useParams();
  const buscar = useServerFn(dadosAssinaturaRh), enviar = useServerFn(assinarDocumentoRh);
  const valido = /^[a-f0-9]{64}$/.test(token);
  const q = useQuery({ queryKey: ["assinar-rh", token], enabled: valido, retry: false, queryFn: () => buscar({ data: { token } }) });
  const [nome, setNome] = useState<string | null>(null);
  const [cpf, setCpf] = useState("");
  const [png, setPng] = useState<string | null>(null);
  const [aceite, setAceite] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ assinado_em: string; conteudo_hash: string } | null>(null);
  const r = q.data;
  const registrado = useRef(false);
  useEffect(() => {
    if (!r?.encontrado || registrado.current) return;
    registrado.current = true;
    window.__lovableEvents?.track?.("project.rh_link_aberto", { tipo: r.tipo, situacao: r.situacao });
    if (r.situacao === "expirado") window.__lovableEvents?.track?.("project.rh_link_vencido", { tipo: r.tipo });
  }, [r]);
  const nomeAtual = nome ?? (r?.encontrado ? r.colaborador.nome : "");
  const aviso = (t: string) => <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm"><XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" /><span>{t}</span></div>;

  const confirmar = async () => {
    if (!r?.encontrado) return;
    setErro(null);
    if (nomeAtual.trim().length < 3) return setErro("Informe seu nome completo.");
    if (r.colaborador.pede_cpf && cpf.replace(/\D/g, "").length !== 11) return setErro("Digite seu CPF completo.");
    if (!png) return setErro("Faça sua assinatura no quadro.");
    if (!aceite) return setErro("Marque a declaração para assinar.");
    setSalvando(true);
    try {
      setFeito(await enviar({ data: { token, nome: nomeAtual.trim(), documento: cpf.trim() || undefined, assinatura: png, declaracao: true } }));
      window.__lovableEvents?.track?.("project.rh_assinatura_concluida", { tipo: r.tipo });
    }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível registrar a assinatura."); }
    finally { setSalvando(false); }
  };

  return (
    <div className="flex min-h-screen items-start justify-center bg-muted/40 p-3 pt-6 sm:pt-10">
      <Card className="w-full max-w-2xl space-y-4 p-3 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b pb-3">
          <img src={logoNorauto.url} alt="Norauto" className="h-10" />
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Documento do RH</span>
        </div>
        {!valido && aviso("Link de assinatura inválido. Confira se o endereço foi copiado inteiro.")}
        {valido && q.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando seu documento…</p>}
        {valido && (q.isError || (r && !r.encontrado)) && aviso("Link não encontrado ou cancelado. Peça um novo link ao RH.")}
        {r?.encontrado && (<>
          <div>
            <h1 className="text-xl font-bold">{TIPO_LABEL[r.tipo]} · {competenciaBr(r.competencia)}</h1>
            <p className="text-sm text-muted-foreground">{[r.colaborador.nome, r.colaborador.matricula ? `Matrícula ${r.colaborador.matricula}` : null, r.colaborador.cpf_mascarado ? `CPF ${r.colaborador.cpf_mascarado}` : null].filter(Boolean).join(" · ")}</p>
          </div>
          {r.pdf_url && (<>
            <iframe src={r.pdf_url} title="Documento" className="hidden h-[70vh] w-full rounded-md border sm:block" />
            <Button asChild variant="outline" className="w-full"><a href={r.pdf_url} target="_blank" rel="noopener noreferrer"><FileText className="h-4 w-4" />Abrir o PDF<ExternalLink className="h-4 w-4" /></a></Button>
          </>)}
          {(feito || r.situacao === "assinado") ? (
            <div className="flex items-start gap-2 rounded-md border border-success/40 bg-success/10 p-3 text-sm">
              <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
              <span><b>Documento assinado</b> por {feito ? nomeAtual : r.assinado_nome} em {dataBr(feito?.assinado_em ?? r.assinado_em)}.<br />Código de conferência: <span className="font-mono">{codigoAssinatura(feito?.conteudo_hash ?? r.conteudo_hash)}</span>.</span>
            </div>
          ) : r.situacao === "expirado" ? aviso(`Este link venceu em ${dataBr(r.expira_em)}. Peça um novo ao RH.`) : (
            <section className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3">
              <h2 className="font-semibold">Sua assinatura</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><Label htmlFor="nome">Nome completo</Label><Input id="nome" value={nomeAtual} onChange={(e) => setNome(e.target.value)} /></div>
                <div><Label htmlFor="cpf">CPF{r.colaborador.pede_cpf ? "" : " (opcional)"}</Label><Input id="cpf" inputMode="numeric" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} placeholder="000.000.000-00" /></div>
              </div>
              <div><Label>Assine com o dedo</Label><SignaturePad nome={nomeAtual} onChange={setPng} tamanho="grande" /></div>
              <label className="flex items-start gap-2 text-sm"><Checkbox checked={aceite} onCheckedChange={(v) => setAceite(!!v)} className="mt-0.5" /><span>Declaro que recebi e conferi este documento.</span></label>
              {erro && aviso(erro)}
              <Button className="w-full" size="lg" disabled={salvando} onClick={confirmar}>{salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Assinar documento</Button>
              <p className="text-xs text-muted-foreground">Link válido até {dataBr(r.expira_em)}. Registramos data, hora e endereço de acesso junto com a assinatura.</p>
            </section>
          )}
        </>)}
      </Card>
    </div>
  );
}
