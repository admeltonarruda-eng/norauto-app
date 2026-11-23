import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Controle } from '@/lib/sgq/controle-iso';
export function useControlesSgq() {
  return useQuery({ queryKey: ['sgq-controles'], queryFn: async () => { const q = await supabase.from('sgq_controles').select('documento_id,periodicidade_meses,obsoleto,obsoleto_motivo'); if (q.error) throw q.error; return (q.data ?? []) as Controle[]; } });
}
