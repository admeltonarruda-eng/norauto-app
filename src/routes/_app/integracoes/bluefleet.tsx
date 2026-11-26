import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PaginaInterna } from "@/components/PaginaInterna";
import { testarBlueFleet } from "@/lib/bluefleet-api.functions";
import { EspelhoBlueFleet } from "@/components/integracoes/EspelhoBlueFleet";

export const Route = createFileRoute("/_app/integracoes/bluefleet")({
  head: () => ({ meta: [
    { title: "Integração Blue Fleet | Norauto" },
    { name: "description", content: "Teste da conexão com a API da Blue Fleet." },
    { property: "og:title", content: "Integração Blue Fleet | Norauto" },
    { property: "og:description", content: "Teste da conexão com a API da Blue Fleet." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

type R = Awaited<ReturnType<typeof testarBlueFleet>>;

function Pagina() {
  const testar = useServerFn(testarBlueFleet);
  const [r, setR] = useState<R | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [rodando, setRodando] = useState(false);
  const clicar = async () => {
    setRodando(true); setR(null); setErro(null);
    try { setR(await testar()); } catch (e) { setErro((e as Error).message); } finally { setRodando(false); }
  };
  const msg = r && !r.ok ? r.mensagem : erro;
  return (
    <PaginaInterna titulo="Integração Blue Fleet" icone={PlugZap} descricao="Confere se o sistema consegue se autenticar na API da Blue Fleet. Os dados de acesso ficam guardados só no servidor.">
      <Card className="space-y-4 p-4">
        <Button onClick={clicar} disabled={rodando}>{rodando ? "Testando…" : "Testar conexão"}</Button>
        {r?.ok && (
          <div className="rounded-md border border-success/40 bg-success/10 p-3 text-sm">
            <b>Conectado.</b> Ambiente: {r.env === "production" ? "Produção" : "Sandbox"} · token válido por {Math.round(r.expiresIn / 60)} min.
          </div>
        )}
        {msg && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm space-y-1">
            <b>Falhou{r && !r.ok ? ` (HTTP ${r.status})` : ""}.</b>
            {/origin not allowed/i.test(msg) && <p>O IP de saída do servidor não está na lista de IPs permitidos da Blue Fleet. Informe o IP exibido no erro ao suporte deles.</p>}
            <p className="text-muted-foreground break-words">{msg}</p>
          </div>
        )}
      </Card>
      <EspelhoBlueFleet />
    </PaginaInterna>
  );
}
