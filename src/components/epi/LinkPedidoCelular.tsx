import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Smartphone } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { URL_PUBLICA } from "@/lib/url-publica";
import { confirmar } from "@/components/Confirmar";

/** QR/link por filial para o colaborador pedir EPI no celular (CPF identifica). */
export function LinkPedidoCelular() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["epi-pedido-links"], queryFn: async () => {
    const [{ data: f }, { data: l }] = await Promise.all([
      supabase.from("filiais").select("id,nome").order("nome"),
      supabase.from("epi_pedido_links").select("filial_id,token,ativo"),
    ]);
    return { filiais: f ?? [], links: l ?? [] };
  } });
  const [filial, setFilial] = useState(""), [qr, setQr] = useState(""), [aberto, setAberto] = useState(false);
  const fil = filial || q.data?.filiais[0]?.id || "";
  const link = q.data?.links.find((l) => l.filial_id === fil && l.ativo);
  const url = link ? `${URL_PUBLICA.replace(/\/+$/, "")}/pedir-epi/${link.token}` : "";
  useEffect(() => { if (url) void QRCode.toDataURL(url, { width: 280, margin: 1 }).then(setQr); else setQr(""); }, [url]);
  async function gerar(trocar: boolean) {
    if (trocar && !(await confirmar("Trocar o link? O QR code antigo deixa de funcionar."))) return;
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    const { error } = await supabase.from("epi_pedido_links").upsert({ filial_id: fil, token, ativo: true });
    if (error) return toast.error(error.message);
    await qc.invalidateQueries({ queryKey: ["epi-pedido-links"] });
  }
  if (!aberto) return <Button variant="outline" size="sm" onClick={() => setAberto(true)}><Smartphone className="h-4 w-4" />QR para pedir EPI pelo celular</Button>;
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2"><Smartphone className="h-4 w-4" /><p className="font-semibold">Pedido pelo celular</p>
        <NativeSelect aria-label="Filial" value={fil} onChange={(e) => setFilial(e.target.value)} className="w-64">{(q.data?.filiais ?? []).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</NativeSelect>
        <Button variant="ghost" size="sm" onClick={() => setAberto(false)}>Fechar</Button></div>
      <p className="text-sm text-muted-foreground">Cole o QR no mural. O colaborador informa o CPF, escolhe os itens e o pedido cai aqui para aprovar.</p>
      {link ? (
        <div className="flex flex-wrap items-start gap-4">
          {qr && <img src={qr} alt="QR code do pedido de EPI" className="h-44 w-44 rounded border" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success("Link copiado."))}>Copiar link</Button>
              <Button size="sm" variant="outline" onClick={() => void gerar(true)}>Trocar link</Button>
            </div>
          </div>
        </div>
      ) : <Button size="sm" disabled={!fil} onClick={() => void gerar(false)}>Criar QR desta filial</Button>}
    </Card>
  );
}
