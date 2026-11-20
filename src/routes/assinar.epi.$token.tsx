import { createFileRoute } from "@tanstack/react-router";
import { mascaraCpf } from "@/lib/mascaras";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, HardHat, Loader2, Shirt, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { SignaturePad } from "@/components/frota/SignaturePad";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { assinarEpi, dadosAssinaturaEpi } from "@/lib/epi-assinatura.functions";
import { MOTIVO_LABEL, type Motivo } from "@/lib/epi";
import { codigoAssinatura } from "@/lib/os-assinatura";

export const Route = createFileRoute("/assinar/epi/$token")({
  ssr: false,
  component: AssinarEpi,
  head: () => ({
    meta: [
      { title: "Assinar ficha de EPI e uniformes | Norauto" },
      { name: "description", content: "Confira os EPIs e uniformes recebidos e assine a ficha eletronicamente pelo link enviado pela Norauto." },
      { property: "og:title", content: "Assinar ficha de EPI e uniformes | Norauto" },
      { property: "og:description", content: "Assinatura eletrônica do recebimento de EPI e uniformes pelo colaborador." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

const dataBr = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
const dia = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");

function AssinarEpi() {
  const { token } = Route.useParams();
  const buscar = useServerFn(dadosAssinaturaEpi);
  const enviar = useServerFn(assinarEpi);
  const valido = /^[a-f0-9]{64}$/.test(token);
  const q = useQuery({ queryKey: ["assinar-epi", token], enabled: valido, retry: false, queryFn: () => buscar({ data: { token } }) });
  const [nome, setNome] = useState<string | null>(null);
  const [cpf, setCpf] = useState("");
  const [png, setPng] = useState<string | null>(null);
  const [aceite, setAceite] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ assinado_em: string; conteudo_hash: string } | null>(null);
  const r = q.data;
  const nomeAtual = nome ?? (r?.encontrado ? r.colaborador.nome : "");

  const aviso = (t: string) => (
    <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" /><span>{t}</span>
    </div>
  );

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
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível registrar a assinatura.");
    } finally { setSalvando(false); }
  };

  const grupos = r?.encontrado ? (["epi", "uniforme"] as const).map((cat) => ({ cat, itens: r.entregas.filter((e) => e.categoria === cat) })).filter((g) => g.itens.length) : [];

  return (
    <div className="flex min-h-screen items-start justify-center bg-muted/40 p-3 pt-6 sm:pt-10">
      <Card className="w-full max-w-2xl space-y-4 p-3 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b pb-3">
          <img src={logoNorauto.url} alt="Norauto" className="h-10" />
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ficha de EPI e uniformes</span>
        </div>
        {!valido && aviso("Link de assinatura inválido. Confira se o endereço foi copiado inteiro.")}
        {valido && q.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando sua ficha…</p>}
        {valido && (q.isError || (r && !r.encontrado)) && aviso("Link de assinatura não encontrado. Peça um novo link ao responsável.")}
        {r?.encontrado && (
          <>
            <div>
              <h1 className="text-xl font-bold">{r.colaborador.nome}</h1>
              <p className="text-sm text-muted-foreground">
                {[r.colaborador.funcao, r.colaborador.matricula ? `Matrícula ${r.colaborador.matricula}` : null, r.colaborador.cpf_mascarado ? `CPF ${r.colaborador.cpf_mascarado}` : null].filter(Boolean).join(" · ")}
              </p>
              <p className="text-sm text-muted-foreground">{[r.colaborador.empresa, r.colaborador.filial].filter(Boolean).join(" · ")}</p>
            </div>

            {grupos.map((g) => (
              <section key={g.cat}>
                <h2 className="mb-1 flex items-center gap-1.5 text-sm font-bold uppercase text-primary">
                  {g.cat === "epi" ? <HardHat className="h-4 w-4" /> : <Shirt className="h-4 w-4" />}
                  {g.cat === "epi" ? "EPIs recebidos" : "Uniformes recebidos"}
                </h2>
                <ul className="divide-y rounded-md border text-sm">
                  {g.itens.map((e) => (
                    <li key={e.id} className="flex items-start justify-between gap-3 px-2 py-2">
                      <span className="min-w-0">
                        <span className="font-medium">{e.item_nome}</span>
                        <span className="block text-xs text-muted-foreground">
                          {[`Entregue em ${dia(e.entregue_em)}`, e.ca_numero ? `CA ${e.ca_numero}` : null, e.tamanho ? `Tam. ${e.tamanho}` : null, MOTIVO_LABEL[e.motivo as Motivo] ?? e.motivo, e.troca_prevista ? `troca prevista ${dia(e.troca_prevista)}` : null].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <b className="shrink-0">{e.quantidade} un.</b>
                    </li>
                  ))}
                </ul>
              </section>
            ))}

            <section>
              <h2 className="mb-1 text-sm font-bold uppercase text-primary">Termo de responsabilidade</h2>
              <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">{r.termo.map((p, i) => <p key={i}>{p}</p>)}</div>
            </section>

            {(feito || r.situacao === "assinado") ? (
              <div className="flex items-start gap-2 rounded-md border border-success/40 bg-success/10 p-3 text-sm">
                <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                <span>
                  <b>Ficha assinada</b> por {feito ? nomeAtual : r.assinado_nome} em {dataBr(feito?.assinado_em ?? r.assinado_em)}.
                  <br />Código de conferência: <span className="font-mono">{codigoAssinatura(feito?.conteudo_hash ?? r.conteudo_hash)}</span>. Você já pode fechar esta página.
                </span>
              </div>
            ) : r.situacao === "cancelado" ? aviso("Este link foi cancelado. Peça um novo link ao responsável.")
              : r.situacao === "expirado" ? aviso(`Este link venceu em ${dataBr(r.expira_em)}. Peça um novo link ao responsável.`)
              : (
                <section className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3">
                  <h2 className="font-semibold">Sua assinatura</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><Label htmlFor="nome">Nome completo</Label><Input id="nome" value={nomeAtual} onChange={(e) => setNome(e.target.value)} /></div>
                    <div>
                      <Label htmlFor="cpf">CPF{r.colaborador.pede_cpf ? "" : " (opcional)"}</Label>
                      <Input id="cpf" inputMode="numeric" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} placeholder="000.000.000-00" />
                    </div>
                  </div>
                  <div><Label>Assine com o dedo</Label><SignaturePad nome={nomeAtual} onChange={setPng} tamanho="grande" /></div>
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={aceite} onCheckedChange={(v) => setAceite(!!v)} className="mt-0.5" />
                    <span>Declaro que recebi os itens acima e concordo com o termo de responsabilidade.</span>
                  </label>
                  {erro && aviso(erro)}
                  <Button className="w-full" size="lg" disabled={salvando} onClick={confirmar}>
                    {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Assinar ficha ({r.entregas.length} {r.entregas.length === 1 ? "item" : "itens"})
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
