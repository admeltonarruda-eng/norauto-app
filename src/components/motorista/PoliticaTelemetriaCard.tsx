import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSignature } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";

export const POLITICA_VERSAO = "POL-OPE-TEL-001 v2.0";
export const TERMO_POLITICA = "Li e compreendi a Política POL-OPE-TEL-001 versão 2.0. Estou ciente do monitoramento por telemetria e câmeras (frontal e interna), do uso dos dados conforme a LGPD e do protocolo de fadiga (parar em local seguro ao ser alertado, sem prejuízo). Comprometo-me a não violar os equipamentos e a cumprir a política.";
export const POLITICA_PDF = "/docs/politica-consequencias-telemetria-v2.pdf";

export function PoliticaTelemetriaCard({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState("");
  const [li, setLi] = useState(false);
  const [env, setEnv] = useState(false);
  const q = useQuery({
    queryKey: ["politica-telemetria", userId],
    queryFn: async () => (await supabase.from("telemetria_politica_aceites").select("aceito_em").eq("user_id", userId).eq("versao", POLITICA_VERSAO).maybeSingle()).data,
  });
  const pendente = !q.isLoading && !q.data;
  useEffect(() => { if (pendente) window.__lovableEvents?.track?.("project.politica_pendente_exibida", { origem: "app" }); }, [pendente]);
  if (q.isLoading) return null;
  if (q.data) return (
    <Card className="flex items-center gap-2 p-4 text-sm"><FileSignature className="h-5 w-5 text-primary" />
      Política de consequências assinada em {new Date(q.data.aceito_em).toLocaleString("pt-BR")}. <a className="underline" href={POLITICA_PDF} target="_blank" rel="noreferrer">Ver</a></Card>
  );
  async function assinar() {
    setEnv(true);
    const { error } = await supabase.rpc("telemetria_aceitar_politica", { _versao: POLITICA_VERSAO, _nome: nome, _cpf: cpf });
    setEnv(false);
    if (error) return toast.error(error.message);
    toast.success("Assinatura registrada.");
    window.__lovableEvents?.track?.("project.politica_assinada", { origem: "app" });
    qc.invalidateQueries({ queryKey: ["politica-telemetria", userId] });
  }
  return (
    <Card className="space-y-3 border-primary p-4">
      <div className="flex items-center gap-2 font-semibold"><FileSignature className="h-5 w-5 text-primary" />Assinatura pendente: Política de consequências</div>
      <p className="text-sm">Leia a política (telemetria, fadiga e videomonitoramento) e assine que está ciente e se responsabiliza pelas regras.</p>
      <Button asChild variant="outline" className="h-12 w-full"><a href={POLITICA_PDF} target="_blank" rel="noreferrer" onClick={() => window.__lovableEvents?.track?.("project.politica_visualizada", { origem: "app" })}>Ler a política (PDF)</a></Button>
      <Input className="h-12" placeholder="Nome completo" value={nome} onChange={(e) => setNome(e.target.value)} />
      <Input className="h-12" placeholder="CPF" inputMode="numeric" value={cpf} onChange={(e) => setCpf(e.target.value)} />
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={li} onCheckedChange={(v) => setLi(v === true)} />{TERMO_POLITICA}</label>
      <Button className="h-12 w-full" disabled={!li || env || nome.trim().length < 5 || cpf.replace(/\D/g, "").length !== 11} onClick={assinar}>Assinar</Button>
    </Card>
  );
}
