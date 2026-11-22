import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, FileSignature, Loader2, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { mascaraCpf } from "@/lib/mascaras";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { assinarPoliticaLink, dadosPoliticaLink } from "@/lib/politica-telemetria.functions";
import { POLITICA_PDF, TERMO_POLITICA } from "@/components/motorista/PoliticaTelemetriaCard";

export const Route = createFileRoute("/assinar/politica/$token")({
  ssr: false,
  component: AssinarPolitica,
  head: () => ({ meta: [
    { title: "Assinar política de consequências | Norauto" },
    { name: "description", content: "Leia e assine a política de consequências de telemetria, fadiga e videomonitoramento da Norauto." },
    { property: "og:title", content: "Assinar política de consequências | Norauto" },
    { property: "og:description", content: "Termo de ciência e responsabilidade do motorista." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
});

const dataBr = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

function AssinarPolitica() {
  const { token } = Route.useParams();
  const buscar = useServerFn(dadosPoliticaLink);
  const enviar = useServerFn(assinarPoliticaLink);
  const valido = /^[a-f0-9]{64}$/.test(token);
  const q = useQuery({ queryKey: ["assinar-politica", token], enabled: valido, retry: false, queryFn: () => buscar({ data: { token } }) });
  const [nome, setNome] = useState<string | null>(null);
  const [cpf, setCpf] = useState("");
  const [aceite, setAceite] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<string | null>(null);
  const r = q.data;
  useEffect(() => {
    if (r?.encontrado && r.situacao === "pendente") window.__lovableEvents?.track?.("project.politica_pendente_exibida", { origem: "whatsapp" });
  }, [r]);
  const nomeAtual = nome ?? (r?.encontrado ? r.nome : "");
  const aviso = (t: string) => (<div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm"><XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" /><span>{t}</span></div>);
  const confirmar = async () => {
    setErro(null);
    if (nomeAtual.trim().length < 5) return setErro("Informe seu nome completo.");
    if (cpf.replace(/\D/g, "").length !== 11) return setErro("Digite seu CPF completo.");
    if (!aceite) return setErro("Marque a declaração para assinar.");
    setSalvando(true);
    try {
      const x = await enviar({ data: { token, nome: nomeAtual.trim(), cpf, declaracao: true } });
      setFeito(x.assinado_em);
      window.__lovableEvents?.track?.("project.politica_assinada", { origem: "whatsapp" });
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível registrar a assinatura."); }
    finally { setSalvando(false); }
  };
  return (
    <div className="flex min-h-screen items-start justify-center bg-muted/40 p-3 pt-6 sm:pt-10">
      <Card className="w-full max-w-2xl space-y-4 p-3 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b pb-3">
          <img src={logoNorauto.url} alt="Norauto" className="h-10" />
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Política de consequências</span>
        </div>
        {!valido && aviso("Link de assinatura inválido. Confira se o endereço foi copiado inteiro.")}
        {valido && q.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p>}
        {valido && (q.isError || (r && !r.encontrado)) && aviso("Link não encontrado. Peça um novo link ao responsável.")}
        {r?.encontrado && (
          <>
            <div><h1 className="text-xl font-bold">{r.nome}</h1><p className="text-sm text-muted-foreground">{r.versao} · Telemetria, fadiga e videomonitoramento</p></div>
            <Button asChild variant="outline" className="h-12 w-full">
              <a href={POLITICA_PDF} target="_blank" rel="noreferrer" onClick={() => window.__lovableEvents?.track?.("project.politica_visualizada", { origem: "whatsapp" })}><FileSignature className="mr-2 h-4 w-4" />Ler a política completa (PDF)</a>
            </Button>
            {(feito || r.situacao === "assinado") ? (
              <div className="flex items-start gap-2 rounded-md border border-success/40 bg-success/10 p-3 text-sm"><BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                <span><b>Política assinada</b> por {feito ? nomeAtual : r.assinado_nome} em {dataBr(feito ?? r.assinado_em)}. Você já pode fechar esta página.</span></div>
            ) : r.situacao === "expirado" ? aviso(`Este link venceu em ${dataBr(r.expira_em)}. Peça um novo link ao responsável.`)
              : r.situacao === "cancelado" ? aviso("Este link foi cancelado.")
              : (
                <section className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3">
                  <h2 className="font-semibold">Termo de ciência e responsabilidade</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><Label htmlFor="nome">Nome completo</Label><Input id="nome" className="h-12" value={nomeAtual} onChange={(e) => setNome(e.target.value)} /></div>
                    <div><Label htmlFor="cpf">CPF</Label><Input id="cpf" className="h-12" inputMode="numeric" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} placeholder="000.000.000-00" /></div>
                  </div>
                  <label className="flex items-start gap-2 text-sm"><Checkbox checked={aceite} onCheckedChange={(v) => setAceite(v === true)} className="mt-0.5" /><span>{TERMO_POLITICA}</span></label>
                  {erro && aviso(erro)}
                  <Button className="h-12 w-full" disabled={salvando} onClick={confirmar}>{salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Assinar</Button>
                  <p className="text-xs text-muted-foreground">Link válido até {dataBr(r.expira_em)}. Registramos data, hora e endereço de acesso junto com a assinatura.</p>
                </section>
              )}
          </>
        )}
      </Card>
    </div>
  );
}
