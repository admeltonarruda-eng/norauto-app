import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";

const dh = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

/** Registro de quem conferiu: NF (quem anexou/conferiu e quando), linhas validadas pela fatura e assinatura — só leitura. */
export function RegistroConferencia({ faturaId, nfPor, nfEm, nfSituacao, nfNumero, assinante, assinadoEm }: {
  faturaId: string; nfPor: string | null; nfEm: string | null; nfSituacao: string | null; nfNumero: string | null; assinante: string | null; assinadoEm: string | null;
}) {
  const q = useQuery({
    queryKey: ["registro-conferencia", faturaId, nfPor],
    queryFn: async () => {
      const { data: itens } = await supabase.from("frota_fatura_posto_itens").select("abastecimento_id").eq("fatura_id", faturaId);
      const ids = [...new Set((itens ?? []).map((i) => i.abastecimento_id).filter((x): x is string => !!x))];
      const { data: vals } = ids.length
        ? await supabase.from("frota_abastecimentos").select("placa,data,validado_fornecedor_em,validado_fornecedor_por").in("id", ids).not("validado_fornecedor_em", "is", null).order("validado_fornecedor_em", { ascending: false })
        : { data: [] as { placa: string | null; data: string | null; validado_fornecedor_em: string | null; validado_fornecedor_por: string | null }[] };
      const users = [...new Set([nfPor, ...(vals ?? []).map((v) => v.validado_fornecedor_por)].filter((x): x is string => !!x))];
      const { data: perfis } = users.length ? await supabase.from("profiles").select("id,full_name,email").in("id", users) : { data: [] };
      const nome = new Map((perfis ?? []).map((p) => [p.id, p.full_name || p.email || "—"]));
      return { vals: vals ?? [], nome };
    },
  });
  const nome = (id: string | null) => (id ? q.data?.nome.get(id) ?? "—" : "—");
  return (
    <Card className="space-y-1 p-3 text-sm">
      <div className="font-semibold">Registro da conferência</div>
      <div>Nota fiscal {nfNumero ?? "—"}: {nfSituacao === "confere" ? "conferida" : nfSituacao === "divergente" ? "divergente" : "sem arquivo"}{nfEm ? <> por <b>{nome(nfPor)}</b> em {dh(nfEm)}</> : null}</div>
      {(q.data?.vals ?? []).map((v, i) => (
        <div key={i} className="text-xs text-muted-foreground">Validado pela fatura: {v.placa} de {v.data?.slice(0, 10).split("-").reverse().join("/")} por <b>{nome(v.validado_fornecedor_por)}</b> em {dh(v.validado_fornecedor_em)}</div>
      ))}
      {q.data && q.data.vals.length === 0 && <div className="text-xs text-muted-foreground">Nenhuma linha validada pela fatura ainda.</div>}
      <div>Aprovação do pagamento: {assinadoEm ? <>assinada por <b>{assinante ?? "—"}</b> em {dh(assinadoEm)}</> : "ainda não assinada"}</div>
    </Card>
  );
}
