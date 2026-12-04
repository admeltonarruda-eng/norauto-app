import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { GitCompareArrows, Download, RefreshCw } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusPill } from "@/components/dados/StatusPill";
import identificacao from "@/generated/system-version.json";
import { PUBLICACAO_REFERENCIA, compararVersoes, consultarPublicacao, validarVersao, type SystemVersion } from "@/lib/system-version";

export const Route = createFileRoute("/_app/versoes")({ component: VersoesPage,
  head: () => ({ meta: [{ title: "Versões do sistema · Norauto" }] }),
});
const mapa = {
  igual: { rotulo: "Mesmo código identificado", tom: "sucesso" as const },
  diferente: { rotulo: "Código diferente", tom: "atencao" as const },
  indisponivel: { rotulo: "Não foi possível verificar", tom: "neutro" as const },
};
function atual(): SystemVersion | null { try { return validarVersao(identificacao); } catch { return null; } }
const data = (s?: string) => s ? new Date(s).toLocaleString("pt-BR") : "Não identificada";
function VersaoBloco({ titulo, versao, origem }: { titulo: string; versao: SystemVersion | null; origem: string }) {
  return <section className="min-w-0 space-y-3"><h2 className="text-lg font-semibold">{titulo}</h2>
    <p className="break-all text-sm text-muted-foreground">{origem}</p>
    <dl className="space-y-3 text-sm">
      <div><dt className="text-muted-foreground">Versão declarada</dt><dd className="text-xl font-semibold">{versao?.releaseVersion ?? "Ainda sem identificação"}</dd></div>
      <div><dt className="text-muted-foreground">Impressão digital do código</dt><dd className="break-all select-all">{versao?.sourceHash ?? "Não gerada; não é possível afirmar igualdade"}</dd></div>
      <div><dt className="text-muted-foreground">Artefato de compilação</dt><dd className="break-all select-all">{versao?.buildId ?? "Não identificado"}</dd></div>
      <div><dt className="text-muted-foreground">Identificação gerada em</dt><dd>{data(versao?.generatedAt)}</dd></div>
      <div><dt className="text-muted-foreground">Commit informado pelo build</dt><dd className="break-all">{versao?.commit ?? "Não informado — não inferido da pasta"}</dd></div>
    </dl></section>;
}
function baixar(v: SystemVersion) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(v, null, 2)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = `norauto-versao-${v.sourceHash.slice(0, 12)}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function VersoesPage() {
  const local = atual();
  const [referencia, setReferencia] = useState<SystemVersion | null>(null);
  const [fonte, setFonte] = useState("Nenhuma evidência carregada");
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [verificado, setVerificado] = useState<string>();
  const geracao = useRef(0);
  const resultado = compararVersoes(local, referencia);
  async function consultar() {
    const n = ++geracao.current; setCarregando(true); setReferencia(null); setErro(null); setVerificado(undefined);
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const v = await consultarPublicacao(controller.signal);
      if (n !== geracao.current) return;
      setReferencia(v); setFonte(`${PUBLICACAO_REFERENCIA}/version.json`); setVerificado(new Date().toISOString());
    } catch { if (n === geracao.current) setErro("Não foi possível consultar a versão web. Pode faltar o manifesto, acesso de rede ou liberação de CORS. Isso não prova que o site está desatualizado. Abra a tela no site publicado e exporte sua identificação para comparar aqui."); }
    finally { clearTimeout(timer); if (n === geracao.current) setCarregando(false); }
  }
  async function carregar(file?: File) {
    if (!file) return;
    const n = ++geracao.current; setCarregando(false); setReferencia(null); setErro(null); setVerificado(undefined);
    try {
      if (file.size > 10000) throw new Error("Arquivo muito grande para identificação de versão.");
      const v = validarVersao(JSON.parse(await file.text()));
      if (n !== geracao.current) return;
      setReferencia(v); setFonte(`Arquivo fornecido: ${file.name} — origem não verificada automaticamente`); setVerificado(new Date().toISOString());
    } catch { if (n === geracao.current) setErro("JSON inválido ou identificação ainda não gerada. Use o arquivo exportado pela tela Versões do sistema."); }
  }
  return <PaginaInterna titulo="Versões do sistema" descricao="Compare a identificação desta cópia com a publicação web, sem alterar nem publicar o sistema." icone={GitCompareArrows}
    acoes={<Button variant="outline" disabled={!local} onClick={() => local && baixar(local)}><Download className="mr-2 h-4 w-4" />Exportar esta identificação</Button>}>
    <Card className="space-y-3 border-l-4 border-l-primary p-4 sm:p-6">
      <div role="status" aria-live="polite"><StatusPill status={resultado} mapa={mapa} className="text-sm" /></div>
      <p className="max-w-3xl text-sm">{resultado === "igual" ? "As impressões digitais das fontes cobertas pelo algoritmo são iguais. Builds diferentes podem conter o mesmo código." : resultado === "diferente" ? "As fontes identificadas não são iguais. O hash não indica qual cópia é mais nova; confira as alterações antes de publicar." : "Sem duas identificações válidas, não há evidência suficiente para dizer se a cópia local e a web são iguais."}</p>
      <p className="text-xs text-muted-foreground">Comparação: {data(verificado)}. Referência web confirmada pelo usuário: {PUBLICACAO_REFERENCIA}.</p>
    </Card>
    {!local && <div role="alert" className="rounded-xl border border-attention/40 p-4 text-sm">A identificação desta cópia ainda não foi gerada. Disponibilize os arquivos do projeto localmente e execute <code>npm run version:generate</code>. Nenhum hash parcial é aceito.</div>}
    <Card className="grid gap-8 p-4 sm:p-6 lg:grid-cols-2">
      <VersaoBloco titulo="Sistema aberto nesta tela" versao={local} origem="Identificação embutida neste build. Em desenvolvimento: snapshot da inicialização, não leitura contínua da pasta do Claude." />
      <VersaoBloco titulo="Referência para comparação" versao={referencia} origem={fonte} />
    </Card>
    <Card className="space-y-4 p-4 sm:p-6"><h2 className="text-lg font-semibold">Conferir a publicação</h2>
      <div className="flex flex-wrap items-center gap-3"><Button disabled={carregando} onClick={consultar}><RefreshCw className="mr-2 h-4 w-4" />{carregando ? "Consultando…" : "Consultar versão web"}</Button>
        <a className="text-sm text-primary underline" href={`${PUBLICACAO_REFERENCIA}/versoes`} target="_blank" rel="noopener noreferrer">Abrir controle no site publicado</a></div>
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      <div className="space-y-2"><label htmlFor="versao-comparar" className="text-sm font-semibold">Ou comparar um JSON exportado da outra cópia</label>
        <Input id="versao-comparar" type="file" accept=".json,application/json" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; void carregar(f); }} />
        <p className="text-xs text-muted-foreground">Para comparar com a pasta trabalhada pelo Claude: gere a identificação na pasta e carregue public/version.json nesta tela. Arquivos enviados são evidência fornecida, não consulta autenticada ao site.</p>
      </div>
    </Card>
    <section className="max-w-3xl space-y-2 text-sm text-muted-foreground"><h2 className="font-semibold text-foreground">O que esta comparação comprova</h2>
      <p>Compara código e arquivos públicos incluídos na lista do algoritmo hash-v1, com finais de linha normalizados. Não compara dados do banco, migrations aplicadas, segredos, variáveis de ambiente, dependências efetivamente instaladas ou saúde das integrações.</p>
      <p>1.0.0 é a identificação inicial deste mecanismo, não uma reconstrução de versões anteriores. Alterações na pasta depois da geração exigem nova identificação. Esta tela não faz commit, push ou deploy.</p>
    </section>
  </PaginaInterna>;
}
