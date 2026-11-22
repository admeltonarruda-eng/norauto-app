import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { EstadoVazio } from "@/components/EstadosLista";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Fuel, QrCode, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MotoristaShell, exigirLoginMotorista } from "@/components/motorista/MotoristaShell";
import { useAuth } from "@/hooks/use-auth";
import { placaSlug } from "@/lib/qr-frota";
import { PoliticaTelemetriaCard } from "@/components/motorista/PoliticaTelemetriaCard";

export const Route = createFileRoute("/motorista")({
  ssr: false,
  beforeLoad: exigirLoginMotorista,
  head: () => ({ meta: [
    { title: "Minha área | Motorista Norauto" },
    { name: "description", content: "Área do motorista: lance abastecimentos e peça manutenção pelo QR code do veículo." },
    { property: "og:title", content: "Minha área | Motorista Norauto" },
    { property: "og:description", content: "Abastecimentos e solicitações de manutenção do motorista." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: AreaMotorista,
});

const dataBR = (d: string) => new Date(d.length === 10 ? d + "T12:00" : d).toLocaleDateString("pt-BR");

function AreaMotorista() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [placa, setPlaca] = useState("");
  const abast = useQuery({
    queryKey: ["motorista-abastecimentos", user?.id],
    enabled: !!user,
    queryFn: async () => (await supabase.from("frota_abastecimentos").select("id,placa,data,litros,valor_total,km").eq("lancado_por", user!.id).order("data", { ascending: false }).limit(10)).data ?? [],
  });
  const sols = useQuery({
    queryKey: ["motorista-solicitacoes", "minhas", user?.id],
    enabled: !!user,
    queryFn: async () => (await supabase.from("manut_solicitacoes").select("id,numero,placa,categoria,descricao,created_at,data_agendada,etapa:manut_etapas(nome,tipo)").eq("solicitante", user!.id).order("created_at", { ascending: false }).limit(10)).data ?? [],
  });
  const p = placaSlug(placa);
  return (
    <MotoristaShell titulo="Minha área">
      {user && <PoliticaTelemetriaCard userId={user.id} />}
      <Button variant="outline" className="w-full" onClick={()=>nav({to:"/colaborador"})}>Meu ponto e assinaturas</Button>
      <Card className="space-y-3 p-4">
        <div className="flex items-center gap-2 font-semibold"><QrCode className="h-5 w-5 text-primary" />Como lançar</div>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Abra a câmera do celular e aponte para o <b>QR code</b> colado no veículo.</li>
          <li>Toque no link que aparecer. Use o QR <b>Abastecimento</b> ou o QR <b>Manutenção</b>.</li>
          <li>Siga os passos na tela. No abastecimento, tire as 3 fotos: <b>bomba</b>, <b>hodômetro</b> e <b>cupom</b>.</li>
        </ol>
      </Card>
      <Card className="space-y-2 p-4">
        <div className="text-sm font-semibold">QR code não funcionou? Digite a placa</div>
        <Input className="h-12 text-lg uppercase" value={placa} onChange={(e) => setPlaca(e.target.value)} placeholder="ABC-1D23" />
        <div className="grid grid-cols-2 gap-2">
          <Button className="h-12" disabled={p.length < 7} onClick={() => nav({ to: "/qr/abastecer/$placa", params: { placa: p } })}><Fuel className="mr-1 h-4 w-4" />Abastecer</Button>
          <Button className="h-12" variant="outline" disabled={p.length < 7} onClick={() => nav({ to: "/qr/manutencao/$placa", params: { placa: p } })}><Wrench className="mr-1 h-4 w-4" />Manutenção</Button>
        </div>
      </Card>
      <Card className="space-y-2 p-4">
        <div className="text-sm font-semibold">Minhas solicitações de manutenção</div>
        {!sols.data?.length ? <EstadoVazio texto="Nenhuma ainda." /> : sols.data.map((s) => {
          const et = s.etapa as unknown as { nome: string; tipo: string } | null;
          return (
            <div key={s.id} className="flex items-start justify-between gap-2 border-t pt-2 text-sm first:border-0 first:pt-0">
              <div className="min-w-0"><div className="font-medium">nº {s.numero} · {s.placa} · {s.categoria}</div><div className="truncate text-muted-foreground">{s.descricao}</div>
                {s.data_agendada && <div className="text-xs">Agendada para {dataBR(s.data_agendada)}</div>}</div>
              <Badge variant={et?.tipo === "final" ? "default" : et?.tipo === "cancelada" ? "destructive" : "secondary"}>{et?.nome}</Badge>
            </div>
          );
        })}
      </Card>
      <Card className="space-y-2 p-4">
        <div className="text-sm font-semibold">Meus últimos abastecimentos</div>
        {!abast.data?.length ? <EstadoVazio texto="Nenhum ainda." /> : abast.data.map((a) => (
          <div key={a.id} className="flex justify-between border-t pt-2 text-sm first:border-0 first:pt-0">
            <span>{dataBR(a.data)} · {a.placa}</span>
            <span className="font-medium">{Number(a.litros).toLocaleString("pt-BR")} L · R$ {Number(a.valor_total).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
          </div>
        ))}
      </Card>
    </MotoristaShell>
  );
}
