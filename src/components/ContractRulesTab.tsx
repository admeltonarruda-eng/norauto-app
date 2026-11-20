import { usePermissoes } from "@/hooks/use-permissoes";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { RulesEditor } from "@/routes/_app/regras";
import { mergeRules, type MeasurementRules } from "@/lib/measurement-rules";
import { Link } from "@tanstack/react-router";

type Profile = { id: string; nome: string; rules: any; is_default: boolean };

export function ContractRulesTab({ contractId }: { contractId: string }) {
  const { isAnyRole } = useAuth();
  const { pode } = usePermissoes();
  const canEdit = isAnyRole(["admin", "gestor"]) && pode("contratos", "editar");
  const qc = useQueryClient();

  const { data: contract } = useQuery({
    queryKey: ["contract", contractId],
    queryFn: async () => (await supabase.from("contracts").select("id, rule_profile_id, rules_override").eq("id", contractId).single()).data,
  });

  const { data: profiles = [] } = useQuery({
    queryKey: ["rule-profiles"],
    queryFn: async () => (await supabase.from("measurement_rule_profiles").select("id, nome, rules, is_default").order("nome")).data as Profile[] | null ?? [],
  });

  const profile = profiles.find(p => p.id === contract?.rule_profile_id) ?? profiles.find(p => p.is_default);
  const baseRules = mergeRules(profile?.rules);
  const [override, setOverride] = useState<MeasurementRules>(baseRules);

  useEffect(() => {
    const merged = { ...baseRules, ...(contract?.rules_override as any ?? {}) };
    setOverride(mergeRules(merged));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contract?.id, profile?.id]);

  const saveProfile = useMutation({
    mutationFn: async (rule_profile_id: string) => {
      const { error } = await supabase.from("contracts").update({ rule_profile_id }).eq("id", contractId);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["contract", contractId] }); qc.invalidateQueries({ queryKey: ["contract-rules", contractId] }); toast.success("Perfil aplicado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveOverride = useMutation({
    mutationFn: async (rules: MeasurementRules) => {
      const { error } = await supabase.from("contracts").update({ rules_override: rules as any }).eq("id", contractId);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["contract", contractId] }); qc.invalidateQueries({ queryKey: ["contract-rules", contractId] }); toast.success("Regras do contrato atualizadas"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const clearOverride = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("contracts").update({ rules_override: {} as any }).eq("id", contractId);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["contract", contractId] }); qc.invalidateQueries({ queryKey: ["contract-rules", contractId] }); setOverride(baseRules); toast.success("Overrides limpos — usando regras do perfil"); },
  });

  return (
    <Card className="space-y-6 p-6">
      <section className="space-y-2">
        <Label>Perfil de regras</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={contract?.rule_profile_id ?? ""} onValueChange={(v) => canEdit && saveProfile.mutate(v)} disabled={!canEdit}>
            <SelectTrigger className="max-w-md"><SelectValue placeholder="Selecionar perfil" /></SelectTrigger>
            <SelectContent>
              {profiles.map(p => <SelectItem key={p.id} value={p.id}>{p.nome}{p.is_default ? " (padrão)" : ""}</SelectItem>)}
            </SelectContent>
          </Select>
          <Link to="/regras" className="text-xs text-primary hover:underline">Gerenciar perfis →</Link>
        </div>
        <p className="text-xs text-muted-foreground">O perfil define as regras base. Você pode sobrescrever campos específicos abaixo para este contrato.</p>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold">Override deste contrato</h4>
          {canEdit && (
            <Button size="sm" variant="ghost" onClick={() => clearOverride.mutate()}>Limpar overrides</Button>
          )}
        </div>
        <RulesEditor rules={override} onChange={setOverride} />
        {canEdit && (
          <div className="flex justify-end">
            <Button onClick={() => saveOverride.mutate(override)} disabled={saveOverride.isPending}>Salvar regras do contrato</Button>
          </div>
        )}
      </section>
    </Card>
  );
}
