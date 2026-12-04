import { createFileRoute, Link } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MotoristaShell, Progresso, exigirLoginMotorista } from "@/components/motorista/MotoristaShell";
import { CartaoVeiculo, VeiculoNaoEncontrado } from "@/components/motorista/CartaoVeiculo";
import { hojeSP, useVeiculoQr } from "@/components/motorista/useVeiculoQr";
import { useAuth } from "@/hooks/use-auth";
import { enviarFoto, prepararFoto } from "@/lib/foto-evidencia";
import { checarFotoCupom, TEXTO_AVISO } from "@/components/motorista/checar-foto-cupom";
import type { AvisoFoto } from "@/lib/qr-cupom";
import { FOTOS_ABASTECIMENTO, errosLancamento, precoLitro, type TipoFoto } from "@/lib/qr-frota";
import { lerFotosAbastecimento, type LeituraFotos } from "@/lib/abastecimento-motorista.functions";

export const Route = createFileRoute("/qr/abastecer/$placa")({
  ssr: false,
  beforeLoad: exigirLoginMotorista,
  head: () => ({ meta: [
    { title: "Lançar abastecimento | Norauto" },
    { name: "description", content: "Lance o abastecimento do veículo com 3 fotos: bomba, hodômetro e cupom fiscal." },
    { property: "og:title", content: "Lançar abastecimento | Norauto" },
    { property: "og:description", content: "Abastecimento do veículo em poucos passos, com fotos de evidência." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Abastecer,
});

const COMBUSTIVEIS = ["DIESEL S10", "DIESEL S500", "GASOLINA", "ETANOL", "ARLA 32"];
type Foto = { path: string; dataUrl: string };
const TOTAL = 6;

function num(v: string): number | null {
  const t = v.trim().replace(/\./g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const br = (n: number | null | undefined, d = 2) => (n == null ? "" : n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));

function Abastecer() {
  const { placa } = Route.useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const veic = useVeiculoQr(placa);
  const ler = useServerFn(lerFotosAbastecimento);
  const [passo, setPasso] = useState(1);
  const [fotos, setFotos] = useState<Partial<Record<TipoFoto, Foto>>>({});
  const [enviandoFoto, setEnviandoFoto] = useState<TipoFoto | null>(null);
  const [lendo, setLendo] = useState(false);
  const [avisosCupom, setAvisosCupom] = useState<AvisoFoto[]>([]);
  const [leitura, setLeitura] = useState<LeituraFotos | null>(null);
  const [form, setForm] = useState({ data: hojeSP(), litros: "", valor: "", km: "", combustivel: "", posto: "" });
  const [salvando, setSalvando] = useState(false);
  const [feito, setFeito] = useState(false);

  const v = veic.data;
  if (veic.isLoading) return <MotoristaShell titulo="Lançar abastecimento"><Carregando /></MotoristaShell>;
  if (!v) return <MotoristaShell titulo="Lançar abastecimento"><VeiculoNaoEncontrado placa={placa} /></MotoristaShell>;

  const tirarFoto = async (tipo: TipoFoto, file?: File) => {
    if (!file || !user) return;
    setEnviandoFoto(tipo);
    try {
      if (tipo === "cupom") setAvisosCupom(await checarFotoCupom(file));
      const { blob, dataUrl } = await prepararFoto(file);
      const path = await enviarFoto(user.id, `abast-${tipo}`, blob);
      setFotos((f) => ({ ...f, [tipo]: { path, dataUrl } }));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível enviar a foto."); }
    finally { setEnviandoFoto(null); }
  };

  const irParaDados = async () => {
    setPasso(5);
    if (leitura || !fotos.bomba || !fotos.hodometro || !fotos.cupom) return;
    setLendo(true);
    try {
      const r = await ler({ data: { bomba: fotos.bomba.dataUrl, hodometro: fotos.hodometro.dataUrl, cupom: fotos.cupom.dataUrl } });
      setLeitura(r);
      setForm((f) => ({
        ...f,
        litros: f.litros || br(r.litros, 2),
        valor: f.valor || br(r.valor_total, 2),
        km: f.km || (r.km != null ? String(r.km) : ""),
        combustivel: f.combustivel || (COMBUSTIVEIS.find((c) => r.combustivel && c.startsWith(r.combustivel.toUpperCase().replace("-", " ").slice(0, 9))) ?? ""),
        posto: f.posto || (r.posto ?? ""),
      }));
    } catch (e) { toast.info(e instanceof Error ? e.message : "Preencha os números à mão."); }
    finally { setLendo(false); }
  };

  const lanc = { data: form.data, litros: num(form.litros), valor: num(form.valor), km: num(form.km), fotos: Object.fromEntries(Object.entries(fotos).map(([k, f]) => [k, f?.path])) };
  const erros = errosLancamento(lanc, v.km_atual, hojeSP());
  const preco = precoLitro(lanc.litros, lanc.valor);

  const enviar = async () => {
    if (erros.length) return toast.error(erros[0]);
    setSalvando(true);
    const { error } = await supabase.rpc("motorista_lancar_abastecimento", {
      _placa: v.placa, _data: form.data, _litros: lanc.litros!, _valor: lanc.valor!, _km: Math.round(lanc.km!), _combustivel: form.combustivel, _posto: form.posto,
      _fotos: [fotos.bomba!.path, fotos.hodometro!.path, fotos.cupom!.path],
    });
    setSalvando(false);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["motorista-abastecimentos"] });
    qc.invalidateQueries({ queryKey: ["veiculo-qr", placa] });
    setFeito(true);
  };

  if (feito) return (
    <MotoristaShell titulo="Lançar abastecimento">
      <Card className="space-y-3 p-6 text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-primary" />
        <div className="text-xl font-bold">Abastecimento lançado!</div>
        <p className="text-sm text-muted-foreground">{v.placa} · {form.litros} L · R$ {form.valor} · {form.km} km. Obrigado!</p>
        <Button asChild className="h-12 w-full text-base"><Link to="/motorista">Voltar para minha área</Link></Button>
      </Card>
    </MotoristaShell>
  );

  const fotoAtual = passo >= 2 && passo <= 4 ? FOTOS_ABASTECIMENTO[passo - 2] : null;

  return (
    <MotoristaShell titulo="Lançar abastecimento">
      <Progresso passo={passo} total={TOTAL} />

      {passo === 1 && (
        <>
          <h1 className="text-xl font-bold">É este o veículo?</h1>
          <CartaoVeiculo v={v} />
          <Card className="space-y-2 p-4 text-sm">
            <div className="font-semibold">Você vai precisar de 3 fotos:</div>
            <ol className="list-decimal space-y-1 pl-5">{FOTOS_ABASTECIMENTO.map((f) => <li key={f.key}><span className="font-medium">{f.titulo}</span> — {f.dica}</li>)}</ol>
          </Card>
          <Button className="h-14 w-full text-lg" onClick={() => setPasso(2)}>Sim, começar</Button>
        </>
      )}

      {fotoAtual && (() => {
        const f = fotos[fotoAtual.key];
        const ocupado = enviandoFoto === fotoAtual.key;
        return (
          <>
            <h1 className="text-xl font-bold">{passo - 1}. {fotoAtual.titulo}</h1>
            <p className="text-sm text-muted-foreground">{fotoAtual.dica}</p>
            <Card className="overflow-hidden">
              {f ? <img src={f.dataUrl} alt={fotoAtual.titulo} className="max-h-80 w-full object-contain bg-muted" />
                : fotoAtual.key === "cupom" ? (
                <div className="bg-muted p-4">
                  <div className="relative mx-auto flex h-64 w-40 flex-col items-center justify-end rounded-md border-2 border-dashed border-primary bg-background p-2">
                    <span className="absolute left-1 top-1 h-4 w-4 border-l-4 border-t-4 border-primary" />
                    <span className="absolute right-1 top-1 h-4 w-4 border-r-4 border-t-4 border-primary" />
                    <span className="absolute bottom-1 left-1 h-4 w-4 border-b-4 border-l-4 border-primary" />
                    <span className="absolute bottom-1 right-1 h-4 w-4 border-b-4 border-r-4 border-primary" />
                    <div className="mb-auto mt-3 w-full space-y-1 px-2">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-1.5 rounded bg-muted-foreground/30" />)}</div>
                    <div className="mb-2 grid h-14 w-14 place-items-center rounded border-2 border-foreground text-xs font-bold">QR</div>
                  </div>
                  <ul className="mt-3 space-y-1 text-sm">
                    <li>📄 Pegue o cupom inteiro, do topo ao rodapé, dentro da tela.</li>
                    <li>🔳 O QR code (no fim do cupom) precisa aparecer inteiro.</li>
                    <li>💡 Lugar claro, sem sombra nem reflexo do flash.</li>
                    <li>✋ Celular parado e reto sobre o cupom, sem dobras.</li>
                  </ul>
                </div>
              ) : <div className="flex h-56 items-center justify-center bg-muted text-muted-foreground"><Camera className="h-16 w-16" /></div>}
            </Card>
            {fotoAtual.key === "cupom" && f && (avisosCupom.length ? (
              <Card className="border-warning/60 bg-warning/10 p-3 text-sm" role="alert">
                <p className="font-semibold">Confira a foto do cupom</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">{avisosCupom.map((a) => <li key={a}>{TEXTO_AVISO[a]}</li>)}</ul>
                <p className="mt-2 text-xs text-muted-foreground">Se for nota promissória (sem QR code), pode seguir. Se der, toque em "Tirar a foto do cupom de novo" logo abaixo.</p>
              </Card>
            ) : <p className="flex items-center gap-1 text-sm text-success"><CheckCircle2 className="h-4 w-4" />Foto nítida e QR code lido.</p>)}
            <label className="block">
              <input type="file" accept="image/*" capture="environment" className="hidden" disabled={ocupado} onChange={(e) => { tirarFoto(fotoAtual.key, e.target.files?.[0]); e.target.value = ""; }} />
              <span className={`flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-md text-lg font-semibold ${f && !(fotoAtual.key === "cupom" && avisosCupom.length) ? "border-2 border-primary bg-background text-primary" : "bg-primary text-primary-foreground"}`}>
                {ocupado ? <><Loader2 className="h-5 w-5 animate-spin" />{fotoAtual.key === "cupom" ? "Conferindo e enviando…" : "Enviando foto…"}</> : f ? <><RotateCcw className="h-5 w-5" />{fotoAtual.key === "cupom" ? "Tirar a foto do cupom de novo" : "Tirar de novo"}</> : <><Camera className="h-5 w-5" />Tirar foto</>}
              </span>
            </label>
            <div className="flex gap-2">
              <Button variant="outline" className="h-12 flex-1" onClick={() => setPasso(passo - 1)}>Voltar</Button>
              <Button className="h-12 flex-1 text-base" disabled={!f || ocupado} onClick={() => (passo === 4 ? irParaDados() : setPasso(passo + 1))}>Próximo</Button>
            </div>
          </>
        );
      })()}

      {passo === 5 && (
        <>
          <h1 className="text-xl font-bold">Confira os números</h1>
          {lendo ? <Card className="flex items-center gap-2 p-4 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Lendo as fotos para preencher para você…</Card>
            : leitura && <p className="text-sm text-muted-foreground">Preenchemos pelas fotos. Confira e corrija se precisar.</p>}
          {leitura?.avisos?.length ? <Card className="border-destructive/50 bg-destructive/5 p-3 text-sm"><ul className="list-disc pl-5">{leitura.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul></Card> : null}
          <Card className="space-y-3 p-4">
            <div><Label>Litros abastecidos</Label><Input inputMode="decimal" className="h-12 text-lg" value={form.litros} onChange={(e) => setForm({ ...form, litros: e.target.value })} placeholder="Ex.: 52,30" /></div>
            <div><Label>Valor total pago (R$)</Label><Input inputMode="decimal" className="h-12 text-lg" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} placeholder="Ex.: 320,50" /></div>
            {preco != null && <p className="text-xs text-muted-foreground">Preço por litro: R$ {br(preco, 3)}</p>}
            <div><Label>Km do hodômetro</Label><Input inputMode="numeric" className="h-12 text-lg" value={form.km} onChange={(e) => setForm({ ...form, km: e.target.value.replace(/\D/g, "") })} placeholder={v.km_atual != null ? `Último registro: ${v.km_atual.toLocaleString("pt-BR")}` : "Ex.: 45210"} /></div>
            <div><Label>Combustível</Label>
              <Select value={form.combustivel} onValueChange={(c) => setForm({ ...form, combustivel: c })}>
                <SelectTrigger className="h-12"><SelectValue placeholder="Escolha" /></SelectTrigger>
                <SelectContent>{COMBUSTIVEIS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Posto</Label><Input className="h-12" value={form.posto} onChange={(e) => setForm({ ...form, posto: e.target.value })} placeholder="Nome do posto" /></div>
            <div><Label>Data</Label><Input type="date" className="h-12" value={form.data} max={hojeSP()} onChange={(e) => setForm({ ...form, data: e.target.value })} /></div>
          </Card>
          <div className="flex gap-2">
            <Button variant="outline" className="h-12 flex-1" onClick={() => setPasso(4)}>Voltar</Button>
            <Button className="h-12 flex-1 text-base" disabled={lendo} onClick={() => (erros.length ? toast.error(erros[0]) : setPasso(6))}>Próximo</Button>
          </div>
        </>
      )}

      {passo === 6 && (
        <>
          <h1 className="text-xl font-bold">Tudo certo? Envie</h1>
          <p className="text-sm text-muted-foreground">Confira o hodômetro. O servidor avaliará o km e poderá recusar o lançamento ou encaminhá-lo para revisão. Enviar não garante aceitação nem reduz o hodômetro registrado.</p>
          <CartaoVeiculo v={v} />
          <Card className="divide-y text-sm">
            {[["Litros", `${form.litros} L`], ["Valor total", `R$ ${form.valor}`], ["Preço por litro", preco != null ? `R$ ${br(preco, 3)}` : "—"], ["Km", form.km], ["Combustível", form.combustivel || "—"], ["Posto", form.posto || "—"], ["Data", new Date(form.data + "T12:00").toLocaleDateString("pt-BR")]].map(([k, val]) => (
              <div key={k} className="flex justify-between px-4 py-2.5"><span className="text-muted-foreground">{k}</span><span className="font-semibold">{val}</span></div>
            ))}
          </Card>
          <div className="grid grid-cols-3 gap-2">{FOTOS_ABASTECIMENTO.map((f) => <img key={f.key} src={fotos[f.key]?.dataUrl} alt={f.titulo} className="aspect-square w-full rounded-md object-cover" />)}</div>
          <div className="flex gap-2">
            <Button variant="outline" className="h-12 flex-1" onClick={() => setPasso(5)}>Corrigir</Button>
            <Button className="h-14 flex-1 text-lg" disabled={salvando} onClick={enviar}>{salvando ? "Enviando…" : "Enviar abastecimento"}</Button>
          </div>
        </>
      )}
    </MotoristaShell>
  );
}
