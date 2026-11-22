import { KpiCard } from '@/components/dados/KpiCard';
import { diagnosticarLote,type EntradaDiagnostico } from './diagnostico-lote';
export function DiagnosticoLote({linhas}:{linhas:readonly EntradaDiagnostico[]}){
 const d=diagnosticarLote(linhas);
 if(!d.total)return null;
 return <div className="space-y-3" aria-label="Diagnóstico da importação SGQ">
  <h2 className="text-base font-semibold">Diagnóstico do lote</h2>
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-live="polite">
   <KpiCard titulo="Selecionados" valor={d.total} fonte="Lote atual"/>
   <KpiCard titulo="Prontos para envio" valor={d.prontos} fonte="Conferência do lote"/>
   <KpiCard titulo="Recebidos" valor={d.recebidos} tom="sucesso" fonte="Envios concluídos"/>
   <KpiCard titulo="Pendentes de conferência" valor={d.pendentes} tom="atencao" fonte="Lote atual"/>
   <KpiCard titulo="Com falha" valor={d.falhas} tom="perigo" fonte="Leitura ou envio"/>
  </div>
  {!!d.motivos.length&&<details open className="border-b pb-3 text-sm"><summary className="cursor-pointer font-medium text-primary">Pendências para liberar o envio</summary><ul className="mt-2 space-y-1">{d.motivos.map(m=><li key={m.motivo} className="flex items-start justify-between gap-3"><span className="min-w-0 break-words">{m.motivo}</span><strong className="shrink-0 tabular-nums">{m.quantidade}</strong></li>)}</ul></details>}
  <p className="text-sm text-muted-foreground">Reconhecimento não significa recebimento. Os arquivos só são registrados após o envio dos conferidos; pendências podem coexistir no mesmo arquivo.</p>
 </div>;
}