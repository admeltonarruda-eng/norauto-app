import { DataTable, FilterBar, type Coluna } from "@/components/dados";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, Download, Eye, FileSignature, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { SignaturePad } from "@/components/frota/SignaturePad";
import {
  Campo, SituacaoModelo, agruparPorModelo, useContratosFrota, useDocumentosFrota, useInvalidarFrota, useItensFrota, useModelos,
  usePecas, usePecasContrato, usePodeEditar, type ItemRow,
} from "@/components/frota/shared";
import { emitirAnexoOficial } from "@/lib/frota-anexo.functions";
import {
  CONDICOES_PADRAO, montarConteudo, nomeModelo, numeroDocumentoModelo, podeEmitirOficial, proximaVersao,
  type ConteudoDocumento, type ModeloFrota, type PecaVidaUtil,
  pecasEfetivas,
} from "@/lib/vida-util";

type Search = { contrato?: string };

export const Route = createFileRoute("/_app/frota/emissao")({
  component: Page,
  validateSearch: (s: Record<string, unknown>): Search => ({ contrato: typeof s.contrato === "string" ? s.contrato : undefined }),
  head: () => ({
    meta: [
      { title: "Emissão oficial do anexo de vida útil | Norauto" },
      { name: "description", content: "Emita e assine eletronicamente o anexo oficial de vida útil de peças, um por modelo de veículo de cada contrato." },
      { property: "og:title", content: "Emissão oficial do anexo de vida útil | Norauto" },
      { property: "og:description", content: "Anexo oficial numerado e assinado eletronicamente por modelo de veículo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Contrato = NonNullable<ReturnType<typeof useContratosFrota>["data"]>[number];

async function baixar(c: ConteudoDocumento) {
  const id = toast.loading("Gerando PDF…");
  try {
    const { baixarPdfFrota } = await import("@/lib/frota-documento");
    await baixarPdfFrota(c);
    toast.success("PDF gerado.", { id });
  } catch (e) {
    toast.error(`Não foi possível gerar o PDF: ${(e as Error).message}`, { id });
  }
}

const fmtData = (iso: string | null | undefined) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const fmtHora = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");

function Page() {
  const { contrato: contratoParam } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const contratos = useContratosFrota();
  const modelos = useModelos();
  const pecas = usePecas();
  const pecasContrato = usePecasContrato();
  const itens = useItensFrota();
  const docs = useDocumentosFrota();
  const podeEditar = usePodeEditar();
  const [emitir, setEmitir] = useState<ModeloFrota | null>(null);
  const [filtroDocs, setFiltroDocs] = useState({ busca: "", de: "", ate: "", status: "", responsavel: "" });


  const mapaModelos = useMemo(() => new Map((modelos.data ?? []).map((m) => [m.id, m as ModeloFrota])), [modelos.data]);
  const pecasPadrao = useMemo(() => agruparPorModelo(pecas.data ?? []), [pecas.data]);
  const comFrota = useMemo(() => {
    const ids = new Set((itens.data ?? []).map((i) => i.contract_id));
    return (contratos.data ?? []).filter((c) => ids.has(c.id));
  }, [contratos.data, itens.data]);
  const contrato = comFrota.find((c) => c.id === contratoParam) ?? comFrota[0] ?? null;
  const its = (itens.data ?? []).filter((i) => i.contract_id === contrato?.id);
  const pecasPorModelo = pecasEfetivas(pecasPadrao, pecasContrato.data ?? [], contrato?.id ?? "");
  const docsContrato = (docs.data ?? []).filter((d) => d.contract_id === contrato?.id && (d as { oficial?: boolean }).oficial);

  const documentos = docsContrato.map((d) => {
    const c = d.conteudo as ConteudoDocumento;
    const mid = (d as { modelo_id?: string }).modelo_id;
    const vigente = !docsContrato.some((o) => (o as { modelo_id?: string }).modelo_id === mid && o.versao > d.versao);
    return { ...d, c, situacaoTabela: vigente ? "vigente" : "substituido" };
  });
  const colunasDocs: Coluna<(typeof documentos)[number]>[] = [
    { id: "numero", titulo: "Número", valor: (l) => l.numero, celula: (l) => <span className="font-mono text-xs">{l.numero}</span> },
    { id: "modelo", titulo: "Modelo", valor: (l) => l.c.escopo?.modeloNome, celula: (l) => <>{l.c.escopo?.modeloNome ?? "—"}</> },
    { id: "signatario", titulo: "Assinado por", valor: (l) => l.signatario_nome, celula: (l) => <> {l.signatario_nome} </> },
    { id: "data", titulo: "Data", valor: (l) => l.emitido_em, celula: (l) => <>{fmtHora(l.emitido_em)}</> },
    { id: "codigo", titulo: "Código", valor: (l) => l.c.assinatura?.codigo, celula: (l) => <span className="font-mono text-xs">{l.c.assinatura?.codigo}</span>, detalhe: true },
    { id: "situacao", titulo: "Situação", valor: (l) => l.situacaoTabela, celula: (l) => l.situacaoTabela === "vigente" ? <Badge className="rounded-full bg-success text-success-foreground">Vigente</Badge> : <Badge variant="outline" className="rounded-full">Substituído</Badge> }
  ];
  const docsVisiveis = documentos.filter((l) => (!filtroDocs.busca || String(`${l.numero} ${l.c.escopo?.modeloNome ?? ""} ${l.signatario_nome ?? ""} ${l.c.assinatura?.codigo ?? ""}`).toLocaleLowerCase("pt-BR").includes(filtroDocs.busca.trim().toLocaleLowerCase("pt-BR")))
      && (!filtroDocs.de || (l.emitido_em ?? "").slice(0, 10) >= filtroDocs.de)
      && (!filtroDocs.ate || (l.emitido_em ?? "").slice(0, 10) <= filtroDocs.ate)
      && (!filtroDocs.status || l.situacaoTabela === filtroDocs.status)
      && (!filtroDocs.responsavel || (l.signatario_nome ?? "") === filtroDocs.responsavel));

  const porModelo = useMemo(() => {
    const m = new Map<string, ItemRow[]>();
    for (const i of its) m.set(i.modelo_id, [...(m.get(i.modelo_id) ?? []), i]);
    return [...m.entries()].map(([id, lista]) => ({ id, modelo: mapaModelos.get(id), itens: lista.sort((a, b) => a.item - b.item) }))
      .sort((a, b) => a.itens[0].item - b.itens[0].item);
  }, [its, mapaModelos]);

  if (contratos.error) return <QueryErrorCard error={contratos.error} onRetry={() => contratos.refetch()} />;
  if (contratos.isLoading || itens.isLoading || modelos.isLoading) return <Carregando />;
  if (!contrato) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Nenhum contrato tem frota cadastrada. Monte a frota em <Link to="/frota/contratos" className="text-primary underline">Frota por contrato</Link>.
      </Card>
    );
  }

  const conteudoPrevia = (m: ModeloFrota): ConteudoDocumento => {
    const versao = proximaVersao(docsContrato.filter((d) => (d as { modelo_id?: string }).modelo_id === m.id).map((d) => d.versao));
    return montarConteudo({
      versao, minuta: true, emitidoEm: new Date().toISOString().slice(0, 10), local: "Belém/PA", signatario: { nome: "", cargo: "" },
      empresaNorauto: contrato.empresa_norauto || "NORAUTO RENT A CAR LTDA",
      contrato: { id: contrato.id, numero: contrato.numero_contrato, cliente: contrato.contratada, cnpj: contrato.cnpj, objeto: contrato.objeto, inicio: contrato.data_inicio, fim: contrato.data_vencimento },
      itens: its, modelos: mapaModelos, pecasPorModelo: pecasPorModelo as Map<string, PecaVidaUtil[]>, condicoes: CONDICOES_PADRAO,
      modeloId: m.id, numero: numeroDocumentoModelo(contrato.numero_contrato, m, versao),
    });
  };

  const emitidos = new Set(docsContrato.map((d) => (d as { modelo_id?: string }).modelo_id));

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[280px] flex-1">
            <Campo label="Contrato">
              <Select value={contrato.id} onValueChange={(v) => navigate({ search: { contrato: v } })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{comFrota.map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent>
              </Select>
            </Campo>
          </div>
          <div className="text-sm text-muted-foreground">
            Vigência {fmtData(contrato.data_inicio)} a {fmtData(contrato.data_vencimento)} · {porModelo.length} modelo(s) ·{" "}
            <span className="font-semibold text-foreground">{porModelo.filter((p) => emitidos.has(p.id)).length} com anexo oficial</span>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Cada modelo de veículo do contrato tem o seu anexo, com número e versão próprios. A versão oficial só sai com a tabela de vida útil aprovada,
          é assinada eletronicamente pela Norauto (assinatura + confirmação de senha) e recebe um código de verificação com QR code.
        </p>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {porModelo.map(({ id, modelo, itens: lista }) => {
          const ps = (pecasPorModelo.get(id) ?? []) as PecaVidaUtil[];
          const regra = podeEmitirOficial(modelo, ps, lista);
          const ultimo = docsContrato.find((d) => (d as { modelo_id?: string }).modelo_id === id);
          return (
            <Card key={id} className="flex flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold leading-tight">{modelo ? nomeModelo(modelo) : "Modelo removido"}</h3>
                  <p className="text-xs text-muted-foreground">
                    {lista.map((i) => `item ${i.item} (${i.quantidade} un.)`).join(" · ")} · {ps.length} peças
                  </p>
                </div>
                {modelo && <SituacaoModelo s={modelo.situacao} />}
              </div>

              <div className="mt-3 rounded-md border bg-muted/40 p-3 text-sm">
                {ultimo ? (
                  <>
                    <div className="flex items-center gap-1.5 font-semibold text-success"><BadgeCheck className="h-4 w-4" />Anexo oficial vigente</div>
                    <div className="mt-1 font-mono text-xs">{ultimo.numero}</div>
                    <div className="text-xs text-muted-foreground">Assinado por {ultimo.signatario_nome} em {fmtHora(ultimo.emitido_em)}</div>
                  </>
                ) : <div className="text-muted-foreground">Nenhum anexo oficial emitido.</div>}
              </div>

              {!regra.pode && (
                <div className="mt-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
                  {regra.motivo}{" "}
                  <Link to="/frota" search={{ modelo: id }} className="font-semibold text-primary underline">Revisar tabela</Link>
                </div>
              )}

              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                {modelo && <Button variant="outline" size="sm" onClick={() => baixar(conteudoPrevia(modelo))}><Eye className="mr-1 h-4 w-4" />Prévia</Button>}
                {podeEditar && modelo && (
                  <Button size="sm" disabled={!regra.pode} onClick={() => setEmitir(modelo)}>
                    <FileSignature className="mr-1 h-4 w-4" />{ultimo ? "Emitir nova versão" : "Assinar e emitir oficial"}
                  </Button>
                )}
                {ultimo && <Button variant="ghost" size="sm" onClick={() => baixar(ultimo.conteudo as ConteudoDocumento)}><Download className="mr-1 h-4 w-4" />PDF</Button>}
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="p-4">
        <h3 className="mb-2 flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-primary" />Anexos oficiais emitidos neste contrato</h3>
        <FilterBar
            busca={{ value: filtroDocs.busca, onChange: (busca) => setFiltroDocs((f) => ({ ...f, busca })) }}
            periodo={{ de: filtroDocs.de, ate: filtroDocs.ate, onChange: (de, ate) => setFiltroDocs((f) => ({ ...f, de, ate })) }}
            status={{ value: filtroDocs.status, onChange: (status) => setFiltroDocs((f) => ({ ...f, status })), opcoes: [{ value: "vigente", label: "Vigente" }, { value: "substituido", label: "Substituído" }] }}
            responsavel={{ value: filtroDocs.responsavel, onChange: (responsavel) => setFiltroDocs((f) => ({ ...f, responsavel })), opcoes: Array.from(new Set(documentos.map((l) => l.signatario_nome).filter((v): v is string => !!v))).sort().map((value) => ({ value, label: value })) }}
            ativos={Object.values(filtroDocs).filter(Boolean).length}
            onLimpar={() => setFiltroDocs({ busca: "", de: "", ate: "", status: "", responsavel: "" })}
          />
          <DataTable
            linhas={docsVisiveis}
            colunas={colunasDocs}
            chave={(l) => l.id}
            tituloDetalhe={(l) => l.numero}
            textoVazio="Nenhum anexo oficial emitido ainda."
            exportar={{ arquivo: "frota_anexos_oficiais", titulo: "Anexos oficiais emitidos" }}
            visoes={{ id: "frota.emissao.anexos", estado: { ...filtroDocs, contrato: contrato?.id ?? "" }, aplicar: (e) => { setFiltroDocs({ busca: typeof e.busca === "string" ? e.busca : "", de: typeof e.de === "string" ? e.de : "", ate: typeof e.ate === "string" ? e.ate : "", status: typeof e.status === "string" ? e.status : "", responsavel: typeof e.responsavel === "string" ? e.responsavel : "" }); void navigate({ search: { contrato: typeof e.contrato === "string" ? e.contrato : undefined } }); } }}
            ordemInicial={{ coluna: "data", direcao: "desc" }}
            carregando={docs.isLoading} error={docs.error} onRetry={() => docs.refetch()}
            acoesLinha={(d) => [{ id: "pdf", rotulo: "PDF", onClick: () => baixar(d.c) }, ...(d.c.assinatura ? [{ id: "verificar", rotulo: "Verificar", onClick: () => { window.open(`/verificar/${d.c.assinatura!.codigo}`, "_blank", "noopener,noreferrer"); } }] : [])]}
          />
      </Card>

      {emitir && <EmitirOficialDialog contrato={contrato} modelo={emitir} onClose={() => setEmitir(null)} versao={proximaVersao(docsContrato.filter((d) => (d as { modelo_id?: string }).modelo_id === emitir.id).map((d) => d.versao))} />}
    </div>
  );
}

function EmitirOficialDialog({ contrato, modelo, versao, onClose }: { contrato: Contrato; modelo: ModeloFrota; versao: number; onClose: () => void }) {
  const emitirFn = useServerFn(emitirAnexoOficial);
  const inval = useInvalidarFrota();
  const [f, setF] = useState({ nome: "", cargo: "", local: "Belém/PA", empresa: "", condicoes: "", senha: "" });
  const [assinatura, setAssinatura] = useState<string | null>(null);
  const [declaro, setDeclaro] = useState(false);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    setF((o) => ({ ...o, empresa: contrato.empresa_norauto || "NORAUTO RENT A CAR LTDA", condicoes: CONDICOES_PADRAO.join("\n\n") }));
  }, [contrato.empresa_norauto]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  const numero = numeroDocumentoModelo(contrato.numero_contrato, modelo, versao);
  const falta = !f.nome.trim() ? "Informe o nome de quem assina." : !f.cargo.trim() ? "Informe o cargo." : !assinatura ? "Faça a assinatura." : !f.senha ? "Confirme sua senha." : !declaro ? "Marque a declaração." : null;

  async function emitir() {
    if (falta) return toast.error(falta);
    setSalvando(true);
    try {
      const r = await emitirFn({
        data: {
          contractId: contrato.id, modeloId: modelo.id, nome: f.nome.trim(), cargo: f.cargo.trim(), local: f.local.trim(), empresa: f.empresa.trim(),
          condicoes: f.condicoes.split(/\n\s*\n/).map((c) => c.trim()).filter(Boolean), assinatura: assinatura!, senha: f.senha, declaracao: true,
        },
      });
      toast.success(`Anexo ${r.conteudo.numero} emitido e assinado.`);
      inval();
      onClose();
      await baixar(r.conteudo);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-dialog max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Assinar e emitir anexo oficial</DialogTitle>
          <DialogDescription>
            {nomeModelo(modelo)} · {contrato.contratada} · contrato {contrato.numero_contrato}
            <br />Número: <span className="font-mono font-semibold text-foreground">{numero}</span>
            {versao > 1 && " — substitui a versão anterior deste modelo."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Nome completo de quem assina *"><Input value={f.nome} onChange={set("nome")} /></Campo>
          <Campo label="Cargo *"><Input value={f.cargo} onChange={set("cargo")} placeholder="Diretor comercial" /></Campo>
          <Campo label="Empresa (contratada)"><Input value={f.empresa} onChange={set("empresa")} /></Campo>
          <Campo label="Local de emissão"><Input value={f.local} onChange={set("local")} /></Campo>
          <Campo label="Condições gerais (separe as cláusulas com uma linha em branco)" className="sm:col-span-2">
            <Textarea rows={6} value={f.condicoes} onChange={set("condicoes")} />
          </Campo>
          <div className="sm:col-span-2">
            <Campo label="Assinatura *"><SignaturePad nome={f.nome} onChange={setAssinatura} /></Campo>
          </div>
          <Campo label="Confirme sua senha do sistema *">
            <Input type="password" autoComplete="current-password" value={f.senha} onChange={set("senha")} />
          </Campo>
          <label className="flex items-start gap-2 self-end text-sm sm:col-span-2">
            <Checkbox checked={declaro} onCheckedChange={(v) => setDeclaro(v === true)} className="mt-0.5" />
            <span>Declaro que conferi o conteúdo deste anexo e o assino eletronicamente em nome da Norauto, com validade jurídica de assinatura eletrônica.</span>
          </label>
        </div>
        <DialogFooter className="items-center gap-2">
          {falta && <span className="mr-auto text-xs text-muted-foreground">{falta}</span>}
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={emitir} disabled={salvando || !!falta}><FileSignature className="mr-1 h-4 w-4" />{salvando ? "Assinando…" : "Assinar e emitir"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
