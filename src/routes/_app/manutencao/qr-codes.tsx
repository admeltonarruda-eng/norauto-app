import { createFileRoute } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { URL_PUBLICA } from "@/lib/url-publica";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import QRCode from "qrcode";
import { Printer } from "lucide-react";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useVeiculos, type VeiculoRow } from "@/components/manutencao/shared";
import { urlQrAbastecer, urlQrManutencao } from "@/lib/qr-frota";
import { buscaTemPlaca } from "@/lib/placa";
import { useContratos } from "@/components/sgg/shared";
import { ClientLogo } from "@/components/ClientLogo";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Grupo = { chave: string; nome: string; cnpj: string | null; contratos: string[]; ids: string[]; veiculos: VeiculoRow[] };

/** Telefones/e-mails do cliente (nos contratos do grupo) usados para confirmar o cadastro na área do cliente. */
function ContatosCliente({ ids, onSalvo }: { ids: string[]; onSalvo: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [tel, setTel] = useState(""); const [mail, setMail] = useState(""); const [ativo, setAtivo] = useState(true);
  const abrir = async () => {
    const { data } = await supabase.from("contracts").select("cliente_telefones,cliente_emails,area_cliente_qr").in("id", ids);
    setTel([...new Set((data ?? []).flatMap((c) => c.cliente_telefones ?? []))].join(", "));
    setMail([...new Set((data ?? []).flatMap((c) => c.cliente_emails ?? []))].join(", "));
    setAtivo((data ?? []).every((c) => c.area_cliente_qr)); setAberto(true);
  };
  const salvar = async () => {
    const lst = (s: string) => s.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
    const { error } = await supabase.from("contracts").update({ cliente_telefones: lst(tel), cliente_emails: lst(mail).map((e) => e.toLowerCase()), area_cliente_qr: ativo }).in("id", ids);
    if (error) toast.error(error.message); else { toast.success("Contatos do cliente salvos."); setAberto(false); onSalvo(); }
  };
  if (!aberto) return <Button size="sm" variant="outline" className="ml-auto print:hidden" onClick={abrir}>Contatos da área do cliente</Button>;
  return (
    <div className="ml-auto flex w-full max-w-xl flex-col gap-1 print:hidden">
      <Input placeholder="Telefones do cliente (separe por vírgula)" value={tel} onChange={(e) => setTel(e.target.value)} />
      <Input placeholder="E-mails do cliente (separe por vírgula)" value={mail} onChange={(e) => setMail(e.target.value)} />
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />Área do cliente ligada para este cliente</label>
      <div className="flex gap-2"><Button size="sm" onClick={salvar}>Salvar</Button><Button size="sm" variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button></div>
    </div>
  );
}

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

function Etiqueta({ v, token }: { v: VeiculoRow; token?: string }) {
  const o = origemQr();
  const a = useQr(urlQrAbastecer(o, v.placa));
  // Manutenção: área do cliente com código opaco (não expõe a placa); sem código ainda, cai no link antigo.
  const m = useQr(token ? `${o}/c/${token}` : urlQrManutencao(o, v.placa));
  return (
    <div className="break-inside-avoid rounded-lg border-2 border-sidebar p-3 mx-auto w-full max-w-[13rem]" style={{ pageBreakInside: "avoid" }}>
      <div className="mb-2 flex flex-col items-center gap-1">
        <img src={logoNorauto.url} alt="Norauto" className="h-7 w-auto" />
        <div className="font-display text-2xl font-black tracking-wider">{v.placa}</div>
        {v.tag_cliente && <div className="text-xs font-bold tracking-wide">TAG {v.tag_cliente}</div>}
      </div>
      <div className="grid grid-cols-1 gap-2 text-center">
        {[{ src: a, t: "ABASTECIMENTO", d: "3 fotos: bomba, hodômetro e cupom" }, { src: m, t: "MANUTENÇÃO", d: "Pedir conserto, com ou sem cadastro" }].map((q) => (
          <div key={q.t}>
            <div className="mb-1 rounded bg-sidebar py-0.5 text-xs font-bold text-sidebar-foreground">{q.t}</div>
            {q.src ? <img src={q.src} alt={`QR ${q.t} ${v.placa}`} className="mx-auto aspect-square w-full max-w-32" /> : <div className="aspect-square w-full bg-muted" />}
            <div className="text-[10px] leading-tight text-muted-foreground">{q.d}</div>
          </div>
        ))}
      </div>
      <div className="mt-1 text-center text-[10px] text-muted-foreground">Aponte a câmera do celular</div>
    </div>
  );
}

function Page() {
  const veiculos = useVeiculos();
  const contratos = useContratos();
  const [busca, setBusca] = useState("");
  const [cliente, setCliente] = useState("todos");
  const qc = useQueryClient();
  const tokens = useQuery({ queryKey: ["manut-qr-tokens"], queryFn: async () => {
    await supabase.rpc("manut_qr_garantir_tokens");
    const { data, error } = await supabase.from("manut_qr_tokens").select("veiculo_id,token").eq("ativo", true);
    if (error) throw error; return new Map((data ?? []).map((t) => [t.veiculo_id, t.token]));
  } });
  const lista = useMemo(() => (veiculos.data ?? []).filter((v) => v.ativo && (!busca || buscaTemPlaca(v.placa, busca) || `${v.placa} ${v.tag_cliente ?? ""} ${v.modelo ?? ""}`.toLowerCase().includes(busca.toLowerCase()))), [veiculos.data, busca]);
  // Agrupa pelo cliente do contrato do veículo (mesmo cliente com vários contratos = um grupo); "Sem contrato" por último.
  const grupos = useMemo(() => {
    const cMap = new Map((contratos.data ?? []).map((c) => [c.id, c]));
    const m = new Map<string, Grupo>();
    for (const v of lista) {
      const c = v.contract_id ? cMap.get(v.contract_id) : undefined;
      const nome = c?.contratada?.trim() || (c ? "Contrato sem nome" : "Sem contrato");
      const chave = c ? nome.toUpperCase() : "__sem";
      let g = m.get(chave);
      if (!g) { g = { chave, nome, cnpj: c?.cnpj ?? null, contratos: [], ids: [], veiculos: [] }; m.set(chave, g); }
      if (c && !g.ids.includes(c.id)) g.ids.push(c.id);
      if (c?.numero_contrato && !g.contratos.includes(c.numero_contrato)) g.contratos.push(c.numero_contrato);
      g.veiculos.push(v);
    }
    const arr = [...m.values()];
    for (const g of arr) g.veiculos.sort((a, b) => a.placa.localeCompare(b.placa));
    return arr.sort((a, b) => (a.chave === "__sem" ? 1 : 0) - (b.chave === "__sem" ? 1 : 0) || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [lista, contratos.data]);
  const visiveis = cliente === "todos" ? grupos : grupos.filter((g) => g.chave === cliente);
  const total = visiveis.reduce((n, g) => n + g.veiculos.length, 0);
  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-center gap-2 p-3 print:hidden">
        <Input className="w-64" placeholder="Filtrar placa, TAG ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <Select value={cliente} onValueChange={setCliente}>
          <SelectTrigger className="w-72"><SelectValue placeholder="Cliente" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os clientes ({grupos.length})</SelectItem>
            {grupos.map((g) => <SelectItem key={g.chave} value={g.chave}>{g.nome} ({g.veiculos.length})</SelectItem>)}
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground">{total} veículo(s)</span>
        <Button className="ml-auto" onClick={() => window.print()} disabled={!total}><Printer className="mr-1 h-4 w-4" />Imprimir etiquetas</Button>
        <p className="w-full text-xs text-muted-foreground">Placas separadas pelo cliente do contrato do veículo; na impressão cada cliente começa em página nova. Cada etiqueta é estreita, com os 2 QR codes um embaixo do outro: abastecimento (o motorista lança com 3 fotos) e manutenção (o pedido cai na Esteira). O motorista entra com o próprio usuário, criado em Matriz e filiais › Logins com o perfil Motorista.</p>
      </Card>
      {veiculos.isLoading ? <Carregando />
        : !lista.length ? <Card className="p-6 text-sm text-muted-foreground">Nenhum veículo cadastrado ainda. Os QR codes aparecem aqui assim que a frota for cadastrada ou importada em "Veículos e hodômetro".</Card>
        : visiveis.map((g, i) => (
          <section key={g.chave} className="space-y-2" style={i > 0 ? { breakBefore: "page" } : undefined}>
            <div className="flex items-center gap-3 rounded-lg border bg-card p-2">
              {g.chave !== "__sem" && <ClientLogo cnpj={g.cnpj} nome={g.nome} />}
              <div className="min-w-0">
                <div className="font-display text-lg font-bold">{g.nome}</div>
                <div className="text-xs text-muted-foreground">{g.veiculos.length} veículo(s){g.contratos.length ? ` · Contrato ${g.contratos.join(", ")}` : ""}</div>
              </div>
              {g.chave !== "__sem" && <ContatosCliente ids={g.ids} onSalvo={() => qc.invalidateQueries({ queryKey: ["sgg-contratos"] })} />}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-4">{g.veiculos.map((v) => <Etiqueta key={v.id} v={v} token={tokens.data?.get(v.id)} />)}</div>
          </section>
        ))}
    </div>
  );
}
