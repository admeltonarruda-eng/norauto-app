import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { DataTable } from '@/components/dados/DataTable';
import { KpiCard } from '@/components/dados/KpiCard';
import type { Documento, Painel } from '@/lib/sgq/modelo';
import { compararMesesIso, historicoMensalIso, linhasSituacaoIso, resumoIso, type LinhaIso } from '@/lib/sgq/situacao-iso';
import { useControlesSgq, useEvidenciasSgq, useHistoricoControlesSgq } from './useControlesSgq';

const dt = (d: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—');
const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);

type Mes = ReturnType<typeof historicoMensalIso>[number];
const mesLabel = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;
async function gerarPdf(l: LinhaIso[], hist: Mes[]) {
  const [{ jsPDF }, logos, { default: autoTable }] = await Promise.all([import('jspdf'), import('@/lib/client-logo'), import('jspdf-autotable')]);
  const r = resumoIso(l), doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' }), M = 36;
  let y = logos.desenharFaixaLogos(doc, await logos.prepararFaixaLogos(null)) + 16;
  doc.setFont('helvetica', 'bold').setFontSize(14).text('SGQ · Situação dos controles ISO 9001 (7.5)', M, y); y += 14;
  doc.setFont('helvetica', 'normal').setFontSize(9).text(`Emitido em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`, M, y); y += 10;
  autoTable(doc, { startY: y, margin: { left: M, right: M }, styles: { fontSize: 9 }, head: [['Conformidade', 'Ativos', 'Em dia', 'A vencer (60d)', 'Vencidas', 'Sem aprovação', 'Sem responsável', 'Sem análise crítica', 'Com evidência', 'Obsoletos']],
    body: [[`${pct(r.pctConformidade)} (${r.conformes}/${r.ativos})`, r.ativos, r.emDia, r.aVencer, r.vencidas, r.semAprovacao, r.semResponsavel, r.semAnalise, r.comEvidencia, r.obsoletos]] });
  autoTable(doc, { startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12, margin: { left: M, right: M }, styles: { fontSize: 8 },
    head: [['Código', 'Documento', 'Situação da revisão', 'Próxima revisão', 'Responsável', 'Última análise crítica', 'Evidências', 'Pendências']],
    body: l.map((x) => [x.codigo, x.titulo, x.situacaoLabel, dt(x.proxima), x.responsavel ?? '—', dt(x.ultimaAnalise), x.evidencias, x.situacao === 'obsoleto' ? 'Obsoleto' : x.pendencias.join('; ') || 'Conforme']) });
  autoTable(doc, { startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12, margin: { left: M, right: M }, styles: { fontSize: 8 },
    head: [['Mês', 'Conformidade', 'Ativos', 'Vencidas', 'Sem aprovação', 'Sem responsável', 'Sem análise crítica']],
    body: hist.map((m) => [mesLabel(m.mes), `${pct(m.pctConformidade)} (${m.conformes}/${m.ativos})`, m.ativos, m.vencidas, m.semAprovacao, m.semResponsavel, m.semAnalise]) });
  doc.save(`sgq-controles-iso-${new Date().toISOString().slice(0, 10)}.pdf`);
}

/** Situação dos controles ISO 9001 por documento, com indicadores e relatório PDF. */
export function SituacaoIso({ p, onAbrir }: { p: Painel; onAbrir: (d: Documento) => void }) {
  const [mesAberto, setMesAberto] = useState<string | null>(null);
  const [cmpA, setCmpA] = useState(''), [cmpB, setCmpB] = useState('');
  const c = useControlesSgq(), e = useEvidenciasSgq(), hc = useHistoricoControlesSgq();
  const l = linhasSituacaoIso(p.documentos, p.versoes, p.decisoes, c.data ?? [], e.data ?? [], new Date().toISOString()), r = resumoIso(l), hist = historicoMensalIso(p.documentos, p.versoes, p.decisoes, c.data ?? [], e.data ?? [], new Date().toISOString(), 12, hc.data ?? []);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Situação dos controles ISO 9001</h2>
        <Button variant="outline" size="sm" disabled={!l.length || c.isLoading || e.isLoading || hc.isLoading} onClick={() => void gerarPdf(l, hist)}><FileDown className="h-4 w-4" />Relatório PDF</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard titulo="Conformidade ISO" valor={pct(r.pctConformidade)} fonte={`${r.conformes} de ${r.ativos} ativos sem pendência`} tom={r.pctConformidade != null && r.pctConformidade < 0.8 ? 'atencao' : undefined} />
        <KpiCard titulo="Revisões em dia" valor={r.emDia} fonte={`${r.aVencer} a vencer · ${r.vencidas} vencidas`} tom={r.vencidas ? 'atencao' : undefined} />
        <KpiCard titulo="Sem versão aprovada" valor={r.semAprovacao} fonte="Documentos ativos" tom={r.semAprovacao ? 'atencao' : undefined} />
        <KpiCard titulo="Com evidência registrada" valor={r.comEvidencia} fonte={`de ${r.ativos} ativos`} />
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Histórico mensal (últimos 12 meses)</h3>
        <DataTable linhas={hist} chave={(m) => m.mes} exportar={{ arquivo: 'sgq-iso-historico', titulo: 'Histórico mensal ISO 9001' }} textoVazio="Sem histórico" colunas={[
          { id: 'mes', titulo: 'Mês', valor: (m) => m.mes, celula: (m) => <Button variant="link" className="h-auto p-0" onClick={() => setMesAberto(m.mes)}>{mesLabel(m.mes)} — ver documentos</Button> },
          { id: 'conf', titulo: 'Conformidade', valor: (m) => m.pctConformidade, celula: (m) => { const i = hist.indexOf(m), ant = i > 0 ? hist[i - 1]?.pctConformidade : null, dif = m.pctConformidade != null && ant != null ? Math.round((m.pctConformidade - ant) * 100) : null; return <span><b>{pct(m.pctConformidade)}</b> <span className="text-xs text-muted-foreground">({m.conformes}/{m.ativos}){dif ? ` ${dif > 0 ? '▲' : '▼'} ${Math.abs(dif)} p.p.` : ''}</span></span>; } },
          { id: 'venc', titulo: 'Vencidas', valor: (m) => m.vencidas, celula: (m) => m.vencidas },
          { id: 'sap', titulo: 'Sem aprovação', valor: (m) => m.semAprovacao, celula: (m) => m.semAprovacao },
          { id: 'sresp', titulo: 'Sem responsável', valor: (m) => m.semResponsavel, celula: (m) => m.semResponsavel },
          { id: 'sana', titulo: 'Sem análise crítica', valor: (m) => m.semAnalise, celula: (m) => m.semAnalise },
        ]} />
        <p className="text-xs text-muted-foreground">Cada mês é recalculado com as aprovações, evidências, responsáveis e obsoletos vigentes no último dia dele. Mudanças anteriores a 23/11/2026 não têm data registrada e contam a partir desse dia.</p>
      </div>
      {hist.length > 1 && (() => {
        const b = hist.find((x) => x.mes === cmpB) ?? hist[hist.length - 1]!, a = hist.find((x) => x.mes === cmpA) ?? hist[hist.length - 2]!, c = compararMesesIso(a, b);
        const sinal = (n: number | null, bomSobe: boolean, suf = '') => n == null ? '—' : n === 0 ? 'sem mudança' : <span className={(n > 0) === bomSobe ? 'text-success' : 'text-destructive'}>{n > 0 ? '▲ +' : '▼ '}{n}{suf}</span>;
        const grupos: [string, typeof c.novos][] = [['Ficaram conformes', c.ficaramConformes], ['Deixaram de ser conformes', c.deixaramConformes], ['Revisão venceu', c.revisaoVenceu], ['Revisão regularizada', c.revisaoRegularizada], ['Viraram obsoletos', c.viraramObsoletos], ['Voltaram a ficar ativos', c.reativados], ['Documentos novos', c.novos]];
        return (
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">Comparação mensal</h3>
              <NativeSelect aria-label="Mês de base" value={a.mes} onChange={(e) => setCmpA(e.target.value)}>{hist.map((m) => <option key={m.mes} value={m.mes}>{mesLabel(m.mes)}</option>)}</NativeSelect>
              <span className="text-sm text-muted-foreground">×</span>
              <NativeSelect aria-label="Mês comparado" value={b.mes} onChange={(e) => setCmpB(e.target.value)}>{hist.map((m) => <option key={m.mes} value={m.mes}>{mesLabel(m.mes)}</option>)}</NativeSelect>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm lg:grid-cols-4">
              <div><div className="text-xs text-muted-foreground">Conformidade</div><b>{pct(a.pctConformidade)} → {pct(b.pctConformidade)}</b> <span className="text-xs">{sinal(c.deltaConformidadePp, true, ' p.p.')}</span></div>
              <div><div className="text-xs text-muted-foreground">Revisões em dia</div><b>{a.emDia} → {b.emDia}</b> <span className="text-xs">{sinal(c.deltaEmDia, true)}</span></div>
              <div><div className="text-xs text-muted-foreground">Revisões vencidas</div><b>{a.vencidas} → {b.vencidas}</b> <span className="text-xs">{sinal(c.deltaVencidas, false)}</span></div>
              <div><div className="text-xs text-muted-foreground">Obsoletos</div><b>{a.obsoletos} → {b.obsoletos}</b> <span className="text-xs">{sinal(c.deltaObsoletos, false)}</span></div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {grupos.filter(([, l]) => l.length).map(([t, l]) => (
                <div key={t}><div className="text-xs font-medium">{t} ({l.length})</div>
                  <ul className="text-sm">{l.map((x) => { const doc = p.documentos.find((y) => y.id === x.id); return <li key={x.id}>{doc ? <Button variant="link" className="h-auto p-0 text-left" onClick={() => onAbrir(doc)}>{x.codigo} · {x.titulo}</Button> : `${x.codigo} · ${x.titulo}`}</li>; })}</ul></div>
              ))}
              {!grupos.some(([, l]) => l.length) && <p className="text-sm text-muted-foreground">Nenhum documento mudou de situação entre os dois meses.</p>}
            </div>
          </div>
        );
      })()}
      <Dialog open={!!mesAberto} onOpenChange={(o) => !o && setMesAberto(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {(() => { const m = hist.find((x) => x.mes === mesAberto); if (!m) return null;
            const grupos: [string, string][] = [['Revisão periódica vencida', 'Revisão vencida'], ['Sem versão aprovada', 'Sem aprovação'], ['Sem responsável', 'Sem responsável'], ['Sem análise crítica em 12 meses', 'Sem análise crítica (12 meses)']];
            return <>
              <DialogHeader><DialogTitle>Pendências ISO 9001 · {mesLabel(m.mes)}</DialogTitle></DialogHeader>
              <p className="text-xs text-muted-foreground">Situação em {dt(m.ref)} · conformidade {pct(m.pctConformidade)} ({m.conformes}/{m.ativos})</p>
              {grupos.map(([chave, titulo]) => { const docs = m.linhas.filter((x) => x.pendencias.includes(chave)); return (
                <section key={chave} className="space-y-1">
                  <h3 className="text-sm font-semibold">{titulo} · {docs.length}</h3>
                  {!docs.length ? <p className="text-xs text-muted-foreground">Nenhum documento.</p> : <ul className="space-y-0.5">{docs.map((x) => { const d = p.documentos.find((y) => y.id === x.id); return <li key={x.id} className="text-sm"><span className="font-mono text-xs text-muted-foreground">{x.codigo}</span>{' '}{d ? <Button variant="link" className="h-auto whitespace-normal p-0 text-left" onClick={() => { setMesAberto(null); onAbrir(d); }}>{x.titulo}</Button> : x.titulo}</li>; })}</ul>}
                </section>); })}
            </>; })()}
        </DialogContent>
      </Dialog>
      <DataTable linhas={l} carregando={c.isLoading || e.isLoading} chave={(x) => x.id} exportar={{ arquivo: 'sgq-controles-iso', titulo: 'Controles ISO 9001' }} textoVazio="Nenhum documento cadastrado" colunas={[
        { id: 'codigo', titulo: 'Código', valor: (x) => x.codigo, celula: (x) => <span className="font-mono text-xs">{x.codigo}</span> },
        { id: 'titulo', titulo: 'Documento', valor: (x) => x.titulo, celula: (x) => { const d = p.documentos.find((y) => y.id === x.id); return d ? <Button variant="link" className="h-auto whitespace-normal p-0 text-left" onClick={() => onAbrir(d)}>{x.titulo}</Button> : x.titulo; } },
        { id: 'sit', titulo: 'Situação da revisão', valor: (x) => x.situacaoLabel, celula: (x) => x.situacaoLabel },
        { id: 'prox', titulo: 'Próxima revisão', valor: (x) => x.proxima, celula: (x) => dt(x.proxima) },
        { id: 'resp', titulo: 'Responsável', valor: (x) => x.responsavel, celula: (x) => x.responsavel ?? '—' },
        { id: 'ana', titulo: 'Última análise crítica', valor: (x) => x.ultimaAnalise, celula: (x) => dt(x.ultimaAnalise) },
        { id: 'ev', titulo: 'Evidências', valor: (x) => x.evidencias, celula: (x) => x.evidencias },
        { id: 'pend', titulo: 'Pendências', valor: (x) => x.pendencias.join('; '), celula: (x) => (x.situacao === 'obsoleto' ? <span className="text-muted-foreground">Obsoleto</span> : x.pendencias.length ? <span className="text-destructive">{x.pendencias.join(' · ')}</span> : <span className="text-primary">Conforme</span>) },
      ]} />
    </section>
  );
}
