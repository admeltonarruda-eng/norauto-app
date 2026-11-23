import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { FilePlus2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { CATEGORIAS, type Categoria } from '@/lib/sgq/modelo';
import { sugerirCadastro } from '@/lib/sgq/autonomia';
import { criarDocumentoSgq } from '@/lib/sgq/sgq.functions';
import { mensagemErroSgq } from '@/lib/sgq/arquivo';
import type { ReconhecimentoDocumento } from '@/lib/sgq/reconhecimento';

/** Cadastro pré-preenchido com o que foi lido do arquivo; só é criado quando a pessoa confirma. */
export function CadastroSugerido({ nome, texto, r, disabled, onCriado }: { nome: string; texto: string; r: ReconhecimentoDocumento | null; disabled?: boolean; onCriado: (id: string) => Promise<void> }) {
  const s = sugerirCadastro(nome, texto, r), criar = useServerFn(criarDocumentoSgq);
  const [codigo, setCodigo] = useState(s.codigo), [titulo, setTitulo] = useState(s.titulo), [categoria, setCategoria] = useState<Categoria>(s.categoria), [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  return (
    <div className="space-y-2 rounded-md border border-dashed p-3 text-sm">
      <p className="font-medium">Cadastro sugerido (documento não está na lista mestre)</p>
      <div className="grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)_180px]">
        <Input aria-label="Código sugerido" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Código" />
        <Input aria-label="Título sugerido" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título" />
        <NativeSelect aria-label="Categoria sugerida" value={categoria} onChange={(e) => setCategoria(e.target.value as Categoria)}>{(Object.keys(CATEGORIAS) as Categoria[]).map((k) => <option key={k} value={k}>{CATEGORIAS[k]}</option>)}</NativeSelect>
      </div>
      <p className="text-xs text-muted-foreground">Tirado de: {s.fontes.join(' · ')}. Revise antes de confirmar.</p>
      {erro && <p className="text-xs text-destructive">{erro}</p>}
      <Button size="sm" variant="outline" disabled={disabled || busy || titulo.trim().length < 3} onClick={async () => {
        setBusy(true); setErro('');
        try { const id = await criar({ data: { codigo: codigo.trim(), titulo: titulo.trim(), categoria } }); window.__lovableEvents?.track?.('project.sgq_cadastro_sugerido_confirmado', { categoria }); await onCriado(String(id)); }
        catch (e) { setErro(mensagemErroSgq(e)); }
        setBusy(false);
      }}><FilePlus2 className="h-4 w-4" />{busy ? 'Criando…' : 'Confirmar cadastro e usar como destino'}</Button>
    </div>
  );
}
