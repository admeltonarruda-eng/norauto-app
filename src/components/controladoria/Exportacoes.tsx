import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { ExportObserver, type ExportEvent } from '@/components/ExportObserver';
import { registrarExportacaoControladoria } from '@/lib/controladoria/notificacoes.functions';
import { exportacaoControladoriaSchema } from '@/lib/controladoria/notificacoes';

export function ExportacoesControladoria({ id, children }: { id: string; children: ReactNode }) {
 const cache = useQueryClient();
 async function registrar(event: ExportEvent) {
  const data = exportacaoControladoriaSchema.parse({ ...event, id, evento: crypto.randomUUID() });
  async function enviar(): Promise<void> {
   try {
    await registrarExportacaoControladoria({ data });
    await Promise.all([cache.invalidateQueries({ queryKey: ['controladoria-notificacoes'] }), cache.invalidateQueries({ queryKey: ['controladoria-auditoria', id] })]);
   } catch {
    toast.error('Arquivo gerado, mas o aviso de exportação não foi registrado.', { action: { label: 'Tentar registrar', onClick: () => void enviar() } });
   }
  }
  await enviar();
 }
 return <ExportObserver.Provider value={registrar}>{children}</ExportObserver.Provider>;
}