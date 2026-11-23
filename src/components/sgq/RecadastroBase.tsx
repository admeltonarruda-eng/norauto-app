import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { confirmar } from '@/components/Confirmar';
import type { CorrecaoRevisao } from '@/lib/sgq/codigo-revisao';
import type { Versao } from '@/lib/sgq/modelo';

export function useCorrecoesRevisao() {
  return useQuery({
    queryKey: ['sgq-revisao-correcoes'],
    queryFn: async (): Promise<(CorrecaoRevisao & { motivo: string; criado_em: string })[]> => {
      const q = await supabase.from('sgq_revisao_correcoes').select('versao_id,revisao_anterior,revisao_nova,motivo,criado_em');
      if (q.error) throw q.error;
      return q.data ?? [];
    },
  });
}

/** Recadastra a base (versão nº 1) como revisão 000 sem apagar o registro original: grava uma correção auditada. */
export function RecadastroBase({ documento, versoes, correcoes, onSaved }: { documento: string; versoes: Versao[]; correcoes: CorrecaoRevisao[]; onSaved: () => Promise<void> }) {
  const [motivo, setMotivo] = useState(''), [erro, setErro] = useState(''), [busy, setBusy] = useState(false);
  const base = versoes.find((v) => v.numero === 1);
  if (!base || base.revisao === '000' || correcoes.some((c) => c.versao_id === base.id) || versoes.length > 1) return null;
  async function salvar() {
    if (!(await confirmar(`Recadastrar a base como revisão 000? A versão nº 1 (revisão ${base!.revisao}) continua no histórico; passa a valer como revisão 000.`))) return;
    setBusy(true); setErro('');
    const r = await supabase.rpc('sgq_recadastrar_base', { _documento: documento, _motivo: motivo.trim() });
    setBusy(false);
    if (r.error) { setErro(r.error.message); return; }
    setMotivo(''); await onSaved();
  }
  return (
    <div className="space-y-2 rounded-md border border-warning/50 p-3 text-sm">
      <p>A base deste documento está como revisão <b>{base.revisao}</b>. Pela regra atual, a base é <b>000</b>.</p>
      <Input aria-label="Motivo do recadastro" placeholder="Motivo do recadastro" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
      {erro && <p role="alert" className="text-destructive">{erro}</p>}
      <Button size="sm" variant="outline" disabled={busy || motivo.trim().length < 5} onClick={() => void salvar()}>Recadastrar base como 000</Button>
    </div>
  );
}
