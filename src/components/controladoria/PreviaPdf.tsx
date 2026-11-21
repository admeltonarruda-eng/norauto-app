import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, Download, LoaderCircle, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

export function PreviaPdf({ blob, titulo, aberta, fechar, baixar }: { blob: Blob; titulo: string; aberta: boolean; fechar: () => void; baixar: () => void }) {
 const [documento, setDocumento] = useState<PDFDocumentProxy | null>(null);
 const [pagina, setPagina] = useState(1);
 const [zoom, setZoom] = useState(1);
 const [erro, setErro] = useState(false);
 const [carregando, setCarregando] = useState(true);
 const [tentativa, setTentativa] = useState(0);
 const canvas = useRef<HTMLCanvasElement>(null);
 const area = useRef<HTMLDivElement>(null);
 const [largura, setLargura] = useState(0);
 useEffect(() => {
  if (!aberta) return;
  let cancelado = false;
  let tarefa: ReturnType<typeof import('pdfjs-dist')['getDocument']> | undefined;
  setDocumento(null); setPagina(1); setZoom(1); setErro(false); setCarregando(true);
  void (async () => {
   try {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    const data = new Uint8Array(await blob.arrayBuffer());
    if (cancelado) return;
    tarefa = pdfjs.getDocument({ data });
    const pdf = await tarefa.promise;
    if (!cancelado) setDocumento(pdf);
   } catch { if (!cancelado) { setErro(true); setCarregando(false); } }
  })();
  return () => { cancelado = true; void tarefa?.destroy(); };
 }, [aberta, blob, tentativa]);
 useEffect(() => {
  if (!aberta || !area.current) return;
  const elemento = area.current;
  const observar = new ResizeObserver(() => setLargura(elemento.clientWidth));
  observar.observe(elemento);
  setLargura(elemento.clientWidth);
  return () => observar.disconnect();
 }, [aberta, documento]);
 useEffect(() => {
  if (!documento || !canvas.current || largura <= 0) return;
  let cancelado = false;
  let render: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined;
  const elemento = canvas.current;
  setCarregando(true);
  void (async () => {
   try {
    const folha = await documento.getPage(pagina);
    if (cancelado) return;
    const base = folha.getViewport({ scale: 1 });
    const escala = Math.max(0.1, (largura - 16) / base.width) * zoom;
    const viewport = folha.getViewport({ scale: escala });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    elemento.width = Math.ceil(viewport.width * dpr);
    elemento.height = Math.ceil(viewport.height * dpr);
    elemento.style.width = `${viewport.width}px`;
    elemento.style.height = `${viewport.height}px`;
    render = folha.render({ canvas: elemento, viewport, transform: [dpr, 0, 0, dpr, 0, 0] });
    await render.promise;
    if (!cancelado) setCarregando(false);
   } catch { if (!cancelado) { setErro(true); setCarregando(false); } }
  })();
  return () => { cancelado = true; render?.cancel(); };
 }, [documento, pagina, zoom, largura]);
 return <Dialog open={aberta} onOpenChange={open => { if (!open) fechar(); }}>
  <DialogContent className="flex min-w-0 flex-col overflow-hidden sm:h-[85vh] sm:max-w-5xl">
   <DialogTitle className="pr-8">Prévia do PDF combinado</DialogTitle>
   <DialogDescription className="break-words">{titulo}</DialogDescription>
   <div className="flex flex-wrap items-center gap-2">
    <Button size="icon" variant="outline" aria-label="Página anterior" title="Página anterior" disabled={!documento || pagina <= 1 || carregando} onClick={() => setPagina(p => p - 1)}><ChevronLeft /></Button>
    <span className="text-sm tabular-nums" aria-live="polite">Página {pagina} de {documento?.numPages ?? '—'}</span>
    <Button size="icon" variant="outline" aria-label="Próxima página" title="Próxima página" disabled={!documento || pagina >= documento.numPages || carregando} onClick={() => setPagina(p => p + 1)}><ChevronRight /></Button>
    <Button size="icon" variant="outline" aria-label="Diminuir zoom" title="Diminuir zoom" disabled={!documento || zoom <= 1 || carregando} onClick={() => setZoom(z => Math.max(1, z - 0.25))}><ZoomOut /></Button>
    <span className="text-sm tabular-nums">{Math.round(zoom * 100)}%</span>
    <Button size="icon" variant="outline" aria-label="Ampliar zoom" title="Ampliar zoom" disabled={!documento || zoom >= 3 || carregando} onClick={() => setZoom(z => Math.min(3, z + 0.25))}><ZoomIn /></Button>
    <Button onClick={baixar}><Download className="mr-2 h-4 w-4" />Baixar PDF combinado</Button>
   </div>
   <div ref={area} className="min-h-0 min-w-0 flex-1 overflow-auto bg-muted p-2" aria-busy={carregando}>
    {carregando && !erro && <p role="status" className="flex items-center gap-2 text-sm"><LoaderCircle className="h-4 w-4 animate-spin" />Carregando prévia…</p>}
    {erro ? <div role="alert"><p>Não foi possível exibir a prévia.</p><Button variant="outline" onClick={() => setTentativa(t => t + 1)}>Tentar novamente</Button></div> : <canvas ref={canvas} className="mx-auto block" role="img" aria-label={`Página ${pagina} do relatório: ${titulo}`} />}
   </div>
  </DialogContent>
 </Dialog>;
}