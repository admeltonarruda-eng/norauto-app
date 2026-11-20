import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pencil, Plus, Receipt } from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { brl, fmtData, normEmpresa } from "@/lib/panel-filters";
import { parseEmails } from "@/lib/auto-measurement";
import { hojeIso } from "@/lib/billing-status";

type Front = Record<string, any> & { id: string; nome: string };

const FIELDS: { k: string; label: string; type?: "text" | "number" | "date"; span?: boolean }[] = [
  { k: "nome", label: "Nome da frente", span: true },
  { k: "codigo_sistema", label: "Código no sistema" },
  { k: "numero_contrato_ref", label: "Nº do contrato (cliente)" },
  { k: "cnpj", label: "CNPJ faturado" },
  { k: "empresa_norauto", label: "Empresa Norauto (NRT, LOG, NRT-MANAUS)" },
  { k: "valor_contratual", label: "Valor mensal de referência (R$)", type: "number" },
  { k: "valor_mensal_medio", label: "Média mensal bruta (R$)", type: "number" },
  { k: "data_inicio", label: "Início", type: "date" },
  { k: "data_termino", label: "Término", type: "date" },
  { k: "termino_aditivo_vigente", label: "Término do aditivo vigente", type: "date" },
  { k: "aditivo_vigente", label: "Aditivo vigente (ex.: 2º)" },
  { k: "proximo_reajuste", label: "Próximo reajuste", type: "date" },
  { k: "indice_reajuste", label: "Índice de reajuste" },
  { k: "aplicacao_reajuste", label: "Aplicação do reajuste" },
  { k: "tipo_locacao", label: "Tipo de locação" },
  { k: "periodo_corte", label: "Período (ex.: 16 a 15)" },
  { k: "dia_corte", label: "Dia do corte (0 = fim do mês)", type: "number" },
  { k: "dia_emissao_nf", label: "Dia de emissão da NF", type: "number" },
  { k: "dias_nf_apos_bmm", label: "Dias entre BMM e NF", type: "number" },
  { k: "prazo_vencimento_dias", label: "Vencimento (dias após emissão)", type: "number" },
  { k: "tipo_documento", label: "Documento (NF, FAT, CTE)" },
  { k: "qtd_notas", label: "Quantidade de notas" },
  { k: "impostos", label: "Impostos / retenções" },
  { k: "forma_pagamento", label: "Forma de pagamento" },
  { k: "janela_pagamento", label: "Janela de pagamento" },
  { k: "precisa_pedido", label: "Precisa de pedido?" },
  { k: "responsavel", label: "Responsável" },
  { k: "email_cliente", label: "E-mail(s) do cliente para o fechamento (separe por vírgula)", span: true },
  { k: "email_copia_interna", label: "E-mail(s) interno(s) em cópia", span: true },
  { k: "placa", label: "Placa(s)" },
  { k: "repactuacao_combustivel", label: "Repactuação de combustível", span: true },
  { k: "observacoes_reajuste", label: "Observações do reajuste", span: true },
  { k: "observacoes", label: "Observações", span: true },
];

export function ContractBillingFronts({ contractId, contractCnpj }: { contractId: string; contractCnpj?: string | null }) {
  const { isAnyRole } = useAuth();
  const canEdit = isAnyRole(["admin", "gestor", "analista"]);
  const [edit, setEdit] = useState<Front | null>(null);
  const { data = [], error, refetch } = useQuery({
    queryKey: ["billing-fronts", contractId],
    queryFn: async () => {
      const { data, error } = await supabase.from("billing_fronts").select("*").eq("contract_id", contractId).order("nome");
      if (error) throw error;
      return data as Front[];
    },
  });

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Receipt className="h-4 w-4 text-primary" />
        <h2 className="font-display text-base font-semibold">Frentes de faturamento ({data.length})</h2>
        <Link to="/faturamento" className="text-xs text-primary hover:underline">Abrir controle de faturamento</Link>
        {canEdit && (
          <Button size="sm" variant="outline" className="ml-auto h-8" onClick={() => setEdit({ id: "", nome: "", contract_id: contractId, cnpj: contractCnpj ?? "", dia_corte: 0, dias_nf_apos_bmm: 2, prazo_vencimento_dias: 30, ativo: true })}>
            <Plus className="mr-1 h-3.5 w-3.5" />Nova frente
          </Button>
        )}
      </div>
      {error && <QueryErrorCard error={error} onRetry={() => refetch()} />}
      {data.length === 0 && !error ? (
        <p className="text-sm text-muted-foreground">Sem frentes cadastradas. Cadastre o período de corte, a data da NF e o prazo de vencimento para controlar o faturamento mensal.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>{["Frente", "Empresa", "Mensal", "Período", "NF / vencimento", "Reajuste", "Responsável", ""].map((h) => <th key={h} className="px-2 py-1.5 text-left font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y">
              {data.map((f) => (
                <tr key={f.id} className={f.ativo ? "" : "opacity-50"}>
                  <td className="px-2 py-2"><div className="font-medium">{f.nome}</div><div className="text-xs text-muted-foreground">{f.codigo_sistema ?? "—"} · {f.cnpj ?? "sem CNPJ"}</div>{f.envio_automatico && <div className="text-xs font-medium text-primary">Envio automático ligado</div>}</td>
                  <td className="px-2 py-2 text-xs">{normEmpresa(f.empresa_norauto)}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-xs">{(f.valor_mensal_medio ?? f.valor_contratual) != null ? brl(f.valor_mensal_medio ?? f.valor_contratual) : "—"}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-xs">{f.periodo_corte ?? "—"}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-xs">{f.dia_emissao_nf ? `dia ${f.dia_emissao_nf}` : `${f.dias_nf_apos_bmm}d após BMM`} · {f.prazo_vencimento_dias}d</td>
                  <td className="whitespace-nowrap px-2 py-2 text-xs">{f.proximo_reajuste ? fmtData(f.proximo_reajuste) : "—"}{f.indice_reajuste ? ` · ${f.indice_reajuste}` : ""}</td>
                  <td className="px-2 py-2 text-xs">{f.responsavel ?? "—"}</td>
                  <td className="px-2 py-2 text-right">{canEdit && <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Editar ${f.nome}`} onClick={() => setEdit(f)}><Pencil className="h-3.5 w-3.5" /></Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <FrontDialog front={edit} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function FrontDialog({ front, onClose }: { front: Front; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Front>(front);
  const save = useMutation({
    mutationFn: async () => {
      if (!String(f.nome ?? "").trim()) throw new Error("Informe o nome da frente.");
      const payload: Record<string, unknown> = {};
      for (const { k, type } of FIELDS) {
        const v = f[k];
        if (type === "number") payload[k] = v === "" || v == null ? (["dia_corte", "dias_nf_apos_bmm", "prazo_vencimento_dias"].includes(k) ? 0 : null) : Number(String(v).replace(",", "."));
        else payload[k] = v === "" ? null : v ?? null;
      }
      payload.ativo = f.ativo !== false;
      for (const k of ["email_cliente", "email_copia_interna"] as const) {
        const { validos, invalidos } = parseEmails(f[k]);
        if (invalidos.length) throw new Error(`E-mail inválido: ${invalidos.join(", ")}`);
        payload[k] = validos.length ? validos.join(", ") : null;
      }
      payload.envio_automatico = !!f.envio_automatico;
      if (payload.envio_automatico && !parseEmails(f.email_cliente).validos.length) throw new Error("Para ligar o envio automático, cadastre o e-mail do cliente.");
      payload.envio_automatico_desde = payload.envio_automatico ? (front.envio_automatico && front.envio_automatico_desde ? front.envio_automatico_desde : hojeIso()) : null;
      const d = payload.dia_emissao_nf as number | null;
      if (d != null && (d < 1 || d > 31)) throw new Error("Dia de emissão da NF deve ser entre 1 e 31.");
      if (front.id) {
        const { error } = await supabase.from("billing_fronts").update(payload as never).eq("id", front.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from("billing_fronts").insert({ ...payload, contract_id: front.contract_id } as never);
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => { toast.success("Frente salva"); qc.invalidateQueries({ queryKey: ["billing-fronts"] }); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-dialog max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{front.id ? `Editar ${front.nome}` : "Nova frente de faturamento"}</DialogTitle></DialogHeader>
        <form className="grid grid-cols-1 gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          {FIELDS.map(({ k, label, type, span }) => (
            <div key={k} className={span ? "sm:col-span-3" : ""}>
              <Label htmlFor={`front-${k}`} className="text-xs">{label}</Label>
              <Input id={`front-${k}`} type={type ?? "text"} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            </div>
          ))}
          <label className="flex items-center gap-2 text-sm sm:col-span-3">
            <input type="checkbox" checked={f.ativo !== false} onChange={(e) => setF({ ...f, ativo: e.target.checked })} />
            Frente ativa (entra na geração do faturamento mensal)
          </label>
          <label className="flex items-start gap-2 text-sm sm:col-span-3">
            <input type="checkbox" className="mt-1" checked={!!f.envio_automatico} onChange={(e) => setF({ ...f, envio_automatico: e.target.checked })} />
            <span>Enviar o fechamento por e-mail automaticamente na data do BMM
              <span className="block text-xs text-muted-foreground">Só sai quando a medição do mês estiver aprovada. Vale para fechamentos a partir de hoje.</span>
            </span>
          </label>
          <div className="flex justify-end gap-2 sm:col-span-3">
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={save.isPending}>Salvar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
