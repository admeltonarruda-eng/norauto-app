import { formatarRevisao, rotuloRevisao } from '@/lib/sgq/revisao-inicial';
import { useState } from 'react';
import { Stamp } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { abrirArquivoSgq, registrarVersaoSgq } from '@/lib/sgq/sgq.functions';
import { textoArquivo } from '@/lib/sgq/leitura';
import { reconhecerDocumento } from '@/lib/sgq/reconhecimento';
import { dataDoPdf, dataDoNome } from '@/lib/sgq/nome-padrao';
import { camposCabecalho, proximaRevisao, seloRevisao, type ItemTexto } from '@/lib/sgq/carimbo';
import type { Documento, Versao } from '@/lib/sgq/modelo';

// Helvetica padrão só cobre WinAnsi: troca sinais fora dele.
const ansi = (s: string) => s.replace(/[—–]/g, '-').replace(/[·•]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');

async function carimbar(base: Uint8Array, revisao: string, data: string, historico: { revisao: string; data: string; texto: string }[]) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const tarefa = pdfjs.getDocument({ data: base.slice() });
  const leitura = await tarefa.promise;
  const doc = await PDFDocument.load(base);
  const fonte = await doc.embedFont(StandardFonts.Helvetica), negrito = await doc.embedFont(StandardFonts.HelveticaBold);
    for (let i = 0; i < doc.getPageCount(); i++) {
    const pg = await leitura.getPage(i + 1);
    const itens: ItemTexto[] = (await pg.getTextContent()).items.flatMap((x) => ('str' in x ? [{ str: x.str, x: x.transform[4], y: x.transform[5], w: x.width, h: x.height || Math.abs(x.transform[3]) }] : []));
    const page = doc.getPage(i);
    const campos = camposCabecalho(itens, page.getHeight(), revisao, data);
    if (!campos.length) {
      // Sem cabeçalho de controle (ex.: apresentação): selo no canto superior direito.
      const selo = seloRevisao(revisao, data), w = fonte.widthOfTextAtSize(selo, 8) + 10;
      page.drawRectangle({ x: page.getWidth() - w - 12, y: page.getHeight() - 24, width: w, height: 14, color: rgb(1, 1, 1), borderColor: rgb(0.3, 0.3, 0.3), borderWidth: 0.5 });
      page.drawText(selo, { x: page.getWidth() - w - 7, y: page.getHeight() - 20, size: 8, font: fonte, color: rgb(0, 0, 0) });
    }
    for (const c of campos) {
      const t = c.item;
      page.drawRectangle({ x: t.x - 1, y: t.y - t.h * 0.3, width: Math.max(t.w, fonte.widthOfTextAtSize(c.texto, t.h)) + 2, height: t.h * 1.3, color: rgb(1, 1, 1) });
      page.drawText(c.texto, { x: t.x, y: t.y, size: t.h, font: fonte, color: rgb(0, 0, 0) });
    }
  }
  await tarefa.destroy();
  let p = doc.addPage([595, 842]), y = 790;
  p.drawText('HISTÓRICO DE REVISÕES', { x: 50, y, size: 14, font: negrito }); y -= 30;
  for (const h of historico) {
    if (y < 80) { p = doc.addPage([595, 842]); y = 790; }
    p.drawText(ansi(`Rev. ${h.revisao}  -  ${h.data}`), { x: 50, y, size: 10, font: negrito }); y -= 14;
    for (const linha of ansi(h.texto).split('\n').flatMap((l) => l.match(/.{1,95}(\s|$)/g) ?? [l]).slice(0, 12)) {
      if (y < 60) { p = doc.addPage([595, 842]); y = 790; }
      p.drawText(linha.trim(), { x: 60, y, size: 9, font: fonte }); y -= 12;
    }
    y -= 10;
  }
  return doc.save();
}

/** Gera a próxima revisão a partir da versão base 000: mesmo PDF com cabeçalho carimbado e página de histórico. */
export function GerarRevisaoSgq({ d, versoes, busy, onBusyChange, onSaved }: { d: Documento; versoes: Versao[]; busy: boolean; onBusyChange: (v: boolean) => void; onSaved: () => Promise<void> }) {
  const { user } = useAuth();
  const [alteracao, setAlteracao] = useState(''), [erro, setErro] = useState('');
  const base = versoes.find((v) => v.numero === 1);
  if (!base || !/\.pdf$/i.test(base.arquivo_nome)) return null;
  const revisao = proximaRevisao(versoes.map((v) => v.revisao));
  const hoje = new Date().toLocaleDateString('pt-BR');

  async function gerar() {
    if (!user || busy || alteracao.trim().length < 5) return;
    onBusyChange(true); setErro('');
    try {
      const url = await abrirArquivoSgq({ data: { versao: base!.id } });
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      const fontesBase = reconhecerDocumento(base!.arquivo_nome, await textoArquivo(new File([bytes], base!.arquivo_nome, { type: 'application/pdf' })), []).fontes;
      const dataLida = dataDoPdf(fontesBase);
      const campoData = dataLida ? fontesBase.find((f) => f.valor === dataLida && ['Última revisão', 'Emissão', 'Vigência declarada'].includes(f.campo))?.campo : null;
      const origemData = campoData === 'Última revisão' ? 'data da revisão no PDF' : campoData === 'Emissão' ? 'data de emissão no PDF' : campoData === 'Vigência declarada' ? 'data de vigência no PDF' : 'data de recebimento do PDF';
      const dataBasePdf = dataLida ? dataDoNome(dataLida).replace(/\./g, '/') : null; // data escrita no PDF base; sem ela, a data de recebimento
      const ordem = [...versoes].sort((a, b) => a.numero - b.numero);
      const historico = [...ordem.map((v) => ({ revisao: rotuloRevisao(v.revisao), data: v.numero === 1 && dataBasePdf ? dataBasePdf : new Date(v.enviado_em).toLocaleDateString('pt-BR'), texto: v.numero === 1 ? `Emissão base (arquivo original preservado). Data: ${dataBasePdf ? origemData : 'data de recebimento do PDF'}.` : (v.observacao ?? '').split('\nGerada pelo sistema')[0] ?? '' })), { revisao, data: hoje, texto: alteracao.trim() }];
      const pdf = await carimbar(bytes, revisao, hoje, historico);
      const nome = `${(d.codigo ?? 'documento').replace(/[^\w.-]+/g, '_')}_Rev${revisao}.pdf`;
      const arquivo = new File([pdf as BlobPart], nome, { type: 'application/pdf' });
      const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', pdf as BufferSource))].map((b) => b.toString(16).padStart(2, '0')).join('');
      const destino = `${d.id}/${user.id}/${crypto.randomUUID()}.pdf`;
      const up = await supabase.storage.from('sgq-documentos').upload(destino, arquivo, { upsert: false, contentType: 'application/pdf' });
      if (up.error) throw up.error;
      await registrarVersaoSgq({ data: { documento: d.id, revisao, path: destino, nome, sha, texto: (await textoArquivo(arquivo)).slice(0, 200000), observacao: `${alteracao.trim()}\nGerada pelo sistema a partir da versão base 000 (cabeçalho carimbado: Rev. ${revisao}, Última Revisão ${hoje}). Aguarda aprovação.`.slice(0, 5000) } });
      toast.success(`Revisão ${revisao} gerada. Falta aprovar.`);
      setAlteracao('');
      await onSaved();
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível gerar a revisão.'); } finally { onBusyChange(false); }
  }

  return (
    <section className="space-y-2 rounded-md border p-3">
      <h3 className="font-semibold">Gerar revisão {revisao} pelo sistema</h3>
      <p className="text-sm text-muted-foreground">Copia a versão base 000, atualiza "Rev. Atual" para {revisao} e "Última Revisão" para {hoje} (sem esse cabeçalho, põe um selo de revisão no canto de cada página), e acrescenta a página de histórico. A nova revisão entra para aprovação.</p>
      <Textarea aria-label="O que mudou nesta revisão" placeholder="O que mudou nesta revisão" value={alteracao} onChange={(e) => setAlteracao(e.target.value)} maxLength={2000} />
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      <Button onClick={gerar} disabled={busy || alteracao.trim().length < 5}><Stamp className="mr-2 h-4 w-4" />{busy ? 'Gerando…' : `Gerar revisão ${revisao}`}</Button>
    </section>
  );
}
