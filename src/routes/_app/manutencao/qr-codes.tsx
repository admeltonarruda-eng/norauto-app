import { createFileRoute } from "@tanstack/react-router";
import { URL_PUBLICA } from "@/lib/url-publica";
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Printer } from "lucide-react";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useVeiculos, type VeiculoRow } from "@/components/manutencao/shared";
import { urlQrAbastecer, urlQrManutencao } from "@/lib/qr-frota";
import { buscaTemPlaca } from "@/lib/placa";

export const Route = createFileRoute("/_app/manutencao/qr-codes")({
  component: Page,
  head: () => ({
    meta: [
      { title: "QR codes dos veículos | Norauto" },
      { name: "description", content: "Etiquetas com QR code por placa para o motorista lançar abastecimento e pedir manutenção." },
      { property: "og:title", content: "QR codes dos veículos | Norauto" },
      { property: "og:description", content: "Imprima as etiquetas de abastecimento e manutenção de cada veículo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const PUBLICADO = URL_PUBLICA;
/** Link do QR sempre no endereço público (o da pré-visualização exige login do Lovable). */
function origemQr() {
  if (typeof window === "undefined") return PUBLICADO;
  const o = window.location.origin;
  return o.includes("id-preview--") || o.includes("localhost") || o.includes("lovableproject.com") ? PUBLICADO : o;
}

function useQr(url: string) {
  const [src, setSrc] = useState("");
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 360, errorCorrectionLevel: "M" }).then(setSrc); }, [url]);
  return src;
}

function Etiqueta({ v }: { v: VeiculoRow }) {
  const o = origemQr();
  const a = useQr(urlQrAbastecer(o, v.placa));
  const m = useQr(urlQrManutencao(o, v.placa));
  return (
    <div className="break-inside-avoid rounded-lg border-2 border-sidebar p-3 mx-auto w-full max-w-[13rem]" style={{ pageBreakInside: "avoid" }}>
      <div className="mb-2 flex flex-col items-center gap-1">
        <img src={logoNorauto.url} alt="Norauto" className="h-7 w-auto" />
        <div className="font-display text-2xl font-black tracking-wider">{v.placa}</div>
        {v.tag_cliente && <div className="text-xs font-bold tracking-wide">TAG {v.tag_cliente}</div>}
      </div>
      <div className="grid grid-cols-1 gap-2 text-center">
        {[{ src: a, t: "ABASTECIMENTO", d: "3 fotos: bomba, hodômetro e cupom" }, { src: m, t: "MANUTENÇÃO", d: "Pedir conserto ou revisão" }].map((q) => (
          <div key={q.t}>
            <div className="mb-1 rounded bg-sidebar py-0.5 text-xs font-bold text-sidebar-foreground">{q.t}</div>
            {q.src ? <img src={q.src} alt={`QR ${q.t} ${v.placa}`} className="mx-auto aspect-square w-full max-w-32" /> : <div className="aspect-square w-full bg-muted" />}
            <div className="text-[10px] leading-tight text-muted-foreground">{q.d}</div>
          </div>
        ))}
      </div>
      <div className="mt-1 text-center text-[10px] text-muted-foreground">Aponte a câmera do celular e entre com seu usuário</div>
    </div>
  );
}

function Page() {
  const veiculos = useVeiculos();
  const [busca, setBusca] = useState("");
  const lista = useMemo(() => (veiculos.data ?? []).filter((v) => v.ativo && (!busca || buscaTemPlaca(v.placa, busca) || `${v.placa} ${v.tag_cliente ?? ""} ${v.modelo ?? ""}`.toLowerCase().includes(busca.toLowerCase()))), [veiculos.data, busca]);
  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-center gap-2 p-3 print:hidden">
        <Input className="w-64" placeholder="Filtrar placa, TAG ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <span className="text-sm text-muted-foreground">{lista.length} veículo(s)</span>
        <Button className="ml-auto" onClick={() => window.print()} disabled={!lista.length}><Printer className="mr-1 h-4 w-4" />Imprimir etiquetas</Button>
        <p className="w-full text-xs text-muted-foreground">Cada etiqueta é estreita, com os 2 QR codes um embaixo do outro para não criar ponto cego no veículo: abastecimento (o motorista lança com 3 fotos) e manutenção (o pedido cai na Esteira). O motorista entra com o próprio usuário, criado em Matriz e filiais › Logins com o perfil Motorista.</p>
      </Card>
      {veiculos.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p>
        : !lista.length ? <Card className="p-6 text-sm text-muted-foreground">Nenhum veículo cadastrado ainda. Os QR codes aparecem aqui assim que a frota for cadastrada ou importada em "Veículos e hodômetro".</Card>
        : <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-4">{lista.map((v) => <Etiqueta key={v.id} v={v} />)}</div>}
    </div>
  );
}
