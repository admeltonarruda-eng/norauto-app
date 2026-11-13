import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { SignaturePad } from "@/components/frota/SignaturePad";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { assinarOs, dadosAssinaturaOs } from "@/lib/os-assinatura.functions";
import { PAPEIS_ASSINATURA, codigoAssinatura } from "@/lib/os-assinatura";

export const Route = createFileRoute("/assinar/os/$token")({
  ssr: false,
  component: AssinarOs,
  head: () => ({
    meta: [
      { title: "Assinar ordem de serviço | Norauto" },
      { name: "description", content: "Confira os serviços da ordem de serviço e assine eletronicamente pelo link enviado pela Norauto." },
      { property: "og:title", content: "Assinar ordem de serviço | Norauto" },
      { property: "og:description", content: "Assinatura eletrônica da O.S. de manutenção pelo mecânico e pelo responsável Norauto." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

const dataBr = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
const km = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString("pt-BR")} km`);

function AssinarOs() {
  const { token } = Route.useParams();
  const buscar = useServerFn(dadosAssinaturaOs);
  const enviar = useServerFn(assinarOs);
  const valido = /^[a-f0-9]{64}$/.test(token);
  const q = useQuery({ queryKey: ["assinar-os", token], enabled: valido, retry: false, queryFn: () => buscar({ data: { token } }) });
  const [nome, setNome] = useState<string | null>(null);
  const [documento, setDocumento] = useState("");
  const [png, setPng] = useState<string | null>(null);
  const [aceite, setAceite] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ assinado_em: string; conteudo_hash: string } | null>(null);
  const r = q.data;

  const aviso = (t: string) => (
    <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" /><span>{t}</span>
    </div>
  );
  const nomeAtual = nome ?? (r?.encontrado ? r.nome : "");

  const confirmar = async () => {
    setErro(null);
    if (nomeAtual.trim().length < 3) return setErro("Informe seu nome completo.");
    if (!png) return setErro("Faça sua assinatura no quadro.");
    if (!aceite) return setErro("Marque a declaração para assinar.");
    setSalvando(true);
    try {
      const res = await enviar({ data: { token, nome: nomeAtual.trim(), documento: documento.trim() || undefined, assinatura: png, declaracao: true } });
      setFeito(res);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível registrar a assinatura.");
    } finally { setSalvando(false); }
  };

  return (
    <div className="flex min-h-screen items-start justify-center bg-muted/40 p-3 pt-6 sm:pt-10">
      <Card className="w-full max-w-2xl space-y-4 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b pb-3">
          <img src={logoNorauto.url} alt="Norauto" className="h-10" />
          {r?.encontrado && r.contrato?.logo && <img src={r.contrato.logo} alt={r.contrato.contratada ?? "Cliente"} className="h-10 max-w-[140px] object-contain" />}
        </div>
        {!valido && aviso("Link de assinatura inválido. Confira se o endereço foi copiado inteiro.")}
        {valido && q.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando a O.S.…</p>}
        {valido && (q.isError || (r && !r.encontrado)) && aviso("Link de assinatura não encontrado. Peça um novo link à Norauto.")}
        {r?.encontrado && (
          <>
            <div>
              <h1 className="text-xl font-bold">Ordem de serviço nº {r.os.numero}</h1>
              <p className="text-sm text-muted-foreground">
                {r.veiculo?.placa} {r.veiculo?.modelo} · {r.os.tipo === "corretiva" ? `Corretiva${r.os.categoria ? ` — ${r.os.categoria}` : ""}` : `Preventiva ${r.os.planos.join(" + ")}`}
              </p>
              {r.contrato && <p className="text-sm text-muted-foreground">{r.contrato.contratada} · Contrato {r.contrato.numero_contrato}</p>}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Abertura</dt><dd>{dataBr(r.os.aberta_em).slice(0, 10)}</dd>
              <dt className="text-muted-foreground">Km abertura / encerramento</dt><dd>{km(r.os.km_abertura)} / {km(r.os.km_fechamento)}</dd>
              <dt className="text-muted-foreground">Mecânico executor</dt><dd>{r.os.mecanico ?? "—"}</dd>
              <dt className="text-muted-foreground">Fornecedor / oficina</dt><dd>{r.os.fornecedor ?? "—"}</dd>
            </dl>
            {r.os.descricao && <p className="text-sm"><b>{r.os.tipo === "corretiva" ? "Problema relatado:" : "Observação:"}</b> {r.os.descricao}</p>}

            <section>
              <h2 className="mb-1 text-sm font-bold uppercase text-primary">Serviços da O.S. ({r.itens.filter((i) => i.feito).length}/{r.itens.length} feitos)</h2>
              <ul className="divide-y rounded-md border text-sm">
                {r.itens.map((i, k) => (
                  <li key={k} className="flex items-start gap-2 px-2 py-1.5">
                    {i.feito ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                    <span className="w-10 shrink-0 text-muted-foreground">{i.codigo}</span>
                    <span className={i.feito ? "" : "text-muted-foreground"}>{i.descricao}</span>
                  </li>
                ))}
                {!r.itens.length && <li className="px-2 py-1.5 text-muted-foreground">Nenhum item listado.</li>}
              </ul>
            </section>
            {r.compra.length > 0 && (
              <section>
                <h2 className="mb-1 text-sm font-bold uppercase text-primary">Peças e serviços da ordem de compra</h2>
                <ul className="divide-y rounded-md border text-sm">
                  {r.compra.map((i, k) => (
                    <li key={k} className="flex justify-between gap-2 px-2 py-1.5">
                      <span>{i.tipo === "peca" ? "Peça" : "Serviço"}: {i.descricao}</span>
                      <span className="shrink-0 text-muted-foreground">{i.quantidade.toLocaleString("pt-BR")} {i.unidade}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {(feito || r.situacao === "assinado") ? (
              <div className="flex items-start gap-2 rounded-md border border-success/40 bg-success/10 p-3 text-sm">
                <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                <span>
                  <b>O.S. assinada</b> por {feito ? nomeAtual : r.assinado_nome} como {PAPEIS_ASSINATURA[r.papel].rotulo.toLowerCase()} em {dataBr(feito?.assinado_em ?? r.assinado_em)}.
                  <br />Código de conferência: <span className="font-mono">{codigoAssinatura(feito?.conteudo_hash ?? r.conteudo_hash)}</span>. Você já pode fechar esta página.
                </span>
              </div>
            ) : r.situacao === "cancelado" ? aviso("Este link foi cancelado. Peça um novo link à Norauto.")
              : r.situacao === "expirado" ? aviso(`Este link venceu em ${dataBr(r.expira_em)}. Peça um novo link à Norauto.`)
              : r.os.status === "cancelada" ? aviso("Esta O.S. foi cancelada e não precisa mais de assinatura.")
              : (
                <section className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3">
                  <h2 className="font-semibold">Assinatura — {PAPEIS_ASSINATURA[r.papel].rotulo}</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><Label htmlFor="nome">Nome completo</Label><Input id="nome" value={nomeAtual} onChange={(e) => setNome(e.target.value)} /></div>
                    <div><Label htmlFor="doc">CPF ou matrícula (opcional)</Label><Input id="doc" value={documento} onChange={(e) => setDocumento(e.target.value)} /></div>
                  </div>
                  <SignaturePad nome={nomeAtual} onChange={setPng} />
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={aceite} onCheckedChange={(v) => setAceite(!!v)} className="mt-0.5" />
                    <span>{PAPEIS_ASSINATURA[r.papel].declaracao}</span>
                  </label>
                  {erro && aviso(erro)}
                  <Button className="w-full" size="lg" disabled={salvando} onClick={confirmar}>
                    {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Assinar O.S. nº {r.os.numero}
                  </Button>
                  <p className="text-xs text-muted-foreground">Link válido até {dataBr(r.expira_em)}. Registramos data, hora e endereço de acesso junto com a assinatura.</p>
                </section>
              )}
          </>
        )}
      </Card>
    </div>
  );
}
