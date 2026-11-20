import { createFileRoute, Link } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MotoristaShell, exigirLoginMotorista } from "@/components/motorista/MotoristaShell";
import { CartaoVeiculo, VeiculoNaoEncontrado } from "@/components/motorista/CartaoVeiculo";
import { useVeiculoQr } from "@/components/motorista/useVeiculoQr";
import { useAuth } from "@/hooks/use-auth";
import { enviarFoto, prepararFoto } from "@/lib/foto-evidencia";

export const Route = createFileRoute("/qr/manutencao/$placa")({
  ssr: false,
  beforeLoad: exigirLoginMotorista,
  head: () => ({ meta: [
    { title: "Solicitar manutenção | Norauto" },
    { name: "description", content: "Peça manutenção do veículo pelo QR code e acompanhe cada etapa até a conclusão." },
    { property: "og:title", content: "Solicitar manutenção | Norauto" },
    { property: "og:description", content: "Solicitação de manutenção por placa com acompanhamento em esteira." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: SolicitarManutencao,
});

const CATEGORIAS = ["Revisão", "Motor", "Freio", "Pneu", "Elétrica", "Suspensão", "Ar-condicionado", "Lataria/vidro", "Luz no painel", "Outro"];

function SolicitarManutencao() {
  const { placa } = Route.useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const veic = useVeiculoQr(placa);
  const [categoria, setCategoria] = useState("");
  const [descricao, setDescricao] = useState("");
  const [km, setKm] = useState("");
  const [foto, setFoto] = useState<{ path: string; dataUrl: string } | null>(null);
  const [subindo, setSubindo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [feito, setFeito] = useState<number | null>(null);
  const v = veic.data;

  const abertas = useQuery({
    queryKey: ["motorista-solicitacoes", v?.id],
    enabled: !!v,
    queryFn: async () => {
      const { data } = await supabase.from("manut_solicitacoes").select("id,numero,descricao,categoria,created_at,data_agendada,etapa:manut_etapas(nome,tipo)")
        .eq("veiculo_id", v!.id).is("concluida_em", null).order("created_at", { ascending: false }).limit(10);
      return data ?? [];
    },
  });

  if (veic.isLoading) return <MotoristaShell titulo="Solicitar manutenção"><Carregando /></MotoristaShell>;
  if (!v) return <MotoristaShell titulo="Solicitar manutenção"><VeiculoNaoEncontrado placa={placa} /></MotoristaShell>;

  const tirarFoto = async (file?: File) => {
    if (!file || !user) return;
    setSubindo(true);
    try { const { blob, dataUrl } = await prepararFoto(file); setFoto({ path: await enviarFoto(user.id, "manutencao", blob), dataUrl }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível enviar a foto."); }
    finally { setSubindo(false); }
  };

  const enviar = async () => {
    if (!categoria) return toast.error("Escolha o tipo do problema.");
    if (descricao.trim().length < 5) return toast.error("Conte em poucas palavras o que está acontecendo.");
    const kmN = km ? Number(km) : null;
    setSalvando(true);
    const { data, error } = await supabase.rpc("motorista_solicitar_manutencao", { _placa: v.placa, _descricao: descricao.trim(), _categoria: categoria, _km: kmN as number, _foto: foto?.path ?? "" });
    setSalvando(false);
    if (error) return toast.error(error.message);
    const { data: s } = await supabase.from("manut_solicitacoes").select("numero").eq("id", data as string).maybeSingle();
    qc.invalidateQueries({ queryKey: ["motorista-solicitacoes"] });
    setFeito(s?.numero ?? 0);
  };

  if (feito != null) return (
    <MotoristaShell titulo="Solicitar manutenção">
      <Card className="space-y-3 p-6 text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-primary" />
        <div className="text-xl font-bold">Solicitação nº {feito} enviada!</div>
        <p className="text-sm text-muted-foreground">A equipe de manutenção vai agendar. Acompanhe as etapas na sua área.</p>
        <Button asChild className="h-12 w-full text-base"><Link to="/motorista">Ver minhas solicitações</Link></Button>
      </Card>
    </MotoristaShell>
  );

  return (
    <MotoristaShell titulo="Solicitar manutenção">
      <CartaoVeiculo v={v} />
      {(abertas.data?.length ?? 0) > 0 && (
        <Card className="space-y-2 p-4">
          <div className="text-sm font-semibold">Já em andamento para este veículo</div>
          {abertas.data!.map((s) => {
            const et = s.etapa as unknown as { nome: string } | null;
            return <div key={s.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">nº {s.numero} · {s.categoria}: {s.descricao}</span><Badge variant="secondary">{et?.nome}</Badge></div>;
          })}
        </Card>
      )}
      <div>
        <h1 className="text-xl font-bold">1. O que está acontecendo?</h1>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {CATEGORIAS.map((c) => (
            <button aria-pressed={categoria === c} key={c} type="button" onClick={() => setCategoria(c)} className={`h-12 rounded-md border text-sm font-medium ${categoria === c ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>{c}</button>
          ))}
        </div>
      </div>
      <div>
        <h2 className="text-lg font-bold">2. Explique em poucas palavras</h2>
        <Textarea rows={3} className="mt-2 text-base" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: barulho no freio dianteiro ao parar" />
      </div>
      <div>
        <h2 className="text-lg font-bold">3. Km atual e foto (se puder)</h2>
        <Card className="mt-2 space-y-3 p-4">
          <div><Label>Km do hodômetro</Label><Input inputMode="numeric" className="h-12 text-lg" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, ""))} placeholder="Opcional" /></div>
          {foto && <img src={foto.dataUrl} alt="Foto do problema" className="max-h-60 w-full rounded-md object-contain bg-muted" />}
          <label className="block">
            <input type="file" accept="image/*" capture="environment" className="hidden" disabled={subindo} onChange={(e) => { tirarFoto(e.target.files?.[0]); e.target.value = ""; }} />
            <span className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-md border bg-background font-medium">
              {subindo ? <><Loader2 className="h-4 w-4 animate-spin" />Enviando…</> : <><Camera className="h-4 w-4" />{foto ? "Tirar outra foto" : "Tirar foto do problema"}</>}
            </span>
          </label>
        </Card>
      </div>
      <Button className="h-14 w-full text-lg" disabled={salvando || subindo} onClick={enviar}>{salvando ? "Enviando…" : "Enviar solicitação"}</Button>
    </MotoristaShell>
  );
}
