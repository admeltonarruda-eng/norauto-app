import { useState, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { confirmar } from "@/components/Confirmar";
import { useContratos } from "@/components/sgg/shared";
import { usePermissoes } from "@/hooks/use-permissoes";
import { useAuth } from "@/hooks/use-auth";
import { lerChecklistSgg } from "@/lib/sgg-checklist.functions";
import { readBmFile } from "@/lib/bm-file-reader";
import { itensDeModelo, novoItemRanking, novoRanking, validarRanking, type DadosRanking } from "@/lib/sgg-ranking";
import type { Json } from "@/integrations/supabase/types";
import { rankingDb, useInvalidarRanking, useModelosRanking, useRankings, type Ranking } from "./dados";

export function EditorRanking({ ranking, onCancel }: { ranking?: Ranking; onCancel?: () => void }) {
 const [dados, setDados] = useState<DadosRanking>(() => ranking?.dados ?? novoRanking());
 const [contrato, setContrato] = useState(ranking?.contract_id ?? "");
 const [ocupado, setOcupado] = useState(false);
 const trava = useRef(false);
 const [nomeModelo, setNomeModelo] = useState("");
 const [global, setGlobal] = useState(false);
 const [origem, setOrigem] = useState("");
 const contratos = useContratos(); const modelos = useModelosRanking(); const anteriores = useRankings();
 const invalidar = useInvalidarRanking(); const navigate = useNavigate();
 const { pode, ready } = usePermissoes(); const { isAnyRole } = useAuth();
 const ler = useServerFn(lerChecklistSgg);
 const fechado = ranking?.status === "concluido";
 const bloqueado = ocupado || fechado || !ready || !pode("sgg", "editar") || contratos.isLoading;
 const mudar = (key: keyof DadosRanking, value: string) => setDados(d => ({ ...d, [key]: value }));
 const atualizarItem = (id: string, key: string, value: string) => setDados(d => ({ ...d, itens: d.itens.map(i => i.id === id ? { ...i, [key]: value } : i) }));
 async function copiarModelo(valor: string) {
  setOrigem(valor); if (!valor) return;
  const [tipo, id] = valor.split(":");
  const origemItens = tipo === "modelo" ? modelos.data?.find(m => m.id === id)?.itens : anteriores.data?.find(r => r.id === id)?.dados.itens;
  if (!origemItens || !(await confirmar("Substituir os itens do rascunho pela estrutura escolhida? Resultados e observações do outro cliente não serão copiados."))) return;
  setDados(d => ({ ...d, modelo_origem: valor, itens: itensDeModelo(origemItens) }));
 }
 async function importar(file: File) {
  if (bloqueado) return; setOcupado(true);
  try {
   const conteudo = await readBmFile(file);
   const lido = await ler({ data: { fileName: file.name, text: conteudo.text, images: conteudo.images.slice(0, 4) } });
   if (!lido.itens?.length) throw new Error("Nenhum critério encontrado. Você pode criar os itens manualmente.");
   if (!(await confirmar(`Incluir ${lido.itens.length} itens extraídos no rascunho para revisão? Nenhuma nota ou posição será inferida.`))) return;
   setDados(d => ({ ...d, titulo: d.titulo || lido.titulo || "", fonte: d.fonte || file.name, itens: [...d.itens, ...lido.itens.map(i => ({ ...novoItemRanking(), descricao: i.pergunta, categoria: i.categoria || "Geral", referencia: i.referencia || "" }))] }));
   toast.info("Itens carregados no rascunho. Revise e salve; nota e posição são informadas separadamente.");
  } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao ler relação."); }
  finally { trava.current = false; setOcupado(false); }
 }
 async function salvar(finalizar: boolean) {
  if (bloqueado || trava.current) return;
  const erros = validarRanking(dados, finalizar);
  if (!contrato) erros.unshift("Escolha o cliente/contrato.");
  if (erros.length) return toast.error(erros.join(" "));
  trava.current = true;
  if (finalizar && !(await confirmar("Finalizar e congelar esta avaliação? Correções posteriores exigirão reabertura com motivo."))) { trava.current = false; return; }
  setOcupado(true);
  try {
   const r = await rankingDb.rpc("sgg_ranking_salvar", { _id: ranking?.id ?? null, _contrato: contrato, _dados: dados as unknown as Json, _revisao: ranking?.revisao ?? 0, _finalizar: finalizar });
   if (r.error || !r.data) throw new Error(r.error?.message ?? "Gravação não confirmada.");
   await invalidar(); toast.success(finalizar ? "Avaliação finalizada." : "Rascunho salvo.");
   await navigate({ to: "/sgg/ranking/$id", params: { id: r.data } });
  } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao salvar."); }
  finally { trava.current = false; setOcupado(false); }
 }
 async function publicarModelo() {
  if (bloqueado || !nomeModelo.trim() || (!global && !contrato)) return;
  if (!(await confirmar("Publicar uma nova versão do modelo? Apenas critérios serão compartilhados, sem resultados, notas ou evidências."))) return;
  setOcupado(true);
  try {
   const r = await rankingDb.rpc("sgg_ranking_modelo_criar", { _nome: nomeModelo.trim(), _contrato: global ? null : contrato, _itens: dados.itens as unknown as Json, _anterior: origem.startsWith("modelo:") ? origem.slice(7) : null });
   if (r.error || !r.data) throw new Error(r.error?.message ?? "Publicação não confirmada.");
   await invalidar(); setNomeModelo(""); toast.success("Versão de modelo publicada. Avaliações existentes não foram alteradas.");
  } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao publicar modelo."); }
  finally { trava.current = false; setOcupado(false); }
 }
 if (contratos.error) return <QueryErrorCard error={contratos.error} onRetry={() => void contratos.refetch()} />;
 return <div className="space-y-4">
  <Card className="space-y-3 p-4">
   <h2 className="font-semibold">{ranking ? "Avaliação recebida do cliente" : "Nova avaliação da Norauto"}</h2>
   <p className="text-sm text-muted-foreground">Nota, posição e classificação são informadas pelo cliente. Não há cálculo automático nem comparação entre escalas diferentes.</p>
   <div className="grid gap-3 md:grid-cols-2">
    <label className="grid gap-1"><Label>Cliente / contrato de referência</Label><NativeSelect value={contrato} disabled={bloqueado || !!ranking} onChange={e => setContrato(e.target.value)}><option value="">Escolha…</option>{contratos.data?.map(c => <option key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</option>)}</NativeSelect></label>
    <label className="grid gap-1"><Label>Título</Label><Input disabled={bloqueado} value={dados.titulo} onChange={e => mudar("titulo", e.target.value)} /></label>
    {([['periodo','Período recebido'],['data','Data da avaliação'],['nota','Nota recebida (texto original)'],['escala','Escala / unidade da nota'],['posicao','Posição recebida'],['participantes','Total de participantes informado'],['classificacao','Classificação recebida'],['fonte','Fonte / documento de referência']] as const).map(([key,label]) => <label key={key} className="grid gap-1"><Label>{label}</Label><Input type={key === 'data' ? 'date' : 'text'} disabled={bloqueado} value={dados[key]} onChange={e => mudar(key,e.target.value)} /></label>)}
   </div>
   <Label>Observações da avaliação</Label><Textarea disabled={bloqueado} value={dados.observacoes} onChange={e => mudar('observacoes',e.target.value)} />
  </Card>
  {!fechado && <Card className="space-y-3 p-4"><h3 className="font-semibold">Começar de um modelo, relação ou avaliação anterior</h3>
   {(modelos.error || anteriores.error) && <QueryErrorCard error={modelos.error || anteriores.error} onRetry={() => { void modelos.refetch(); void anteriores.refetch(); }} />}
   <NativeSelect className="w-full" disabled={bloqueado || modelos.isLoading || anteriores.isLoading} value={origem} onChange={e => void copiarModelo(e.target.value)}><option value="">Criar do zero / escolher estrutura…</option>{modelos.data?.filter(m => !m.contract_id || m.contract_id === contrato).map(m => <option key={m.id} value={`modelo:${m.id}`}>{m.nome} · {m.contract_id ? 'cliente' : 'compartilhado'}</option>)}{anteriores.data?.map(r => <option key={r.id} value={`avaliacao:${r.id}`}>Copiar critérios: {r.cliente_nome} · {r.dados.titulo}</option>)}</NativeSelect>
   <label className="grid gap-1 text-sm">Importar critérios de relação/modelo (PDF, foto ou planilha)<Input type="file" accept=".pdf,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp" disabled={bloqueado} onChange={e => { const f=e.target.files?.[0]; if(f) void importar(f); e.target.value=''; }} /></label>
   <p className="text-xs text-muted-foreground">A leitura externa extrai apenas os critérios para revisão. O arquivo não é publicado como modelo; não envie dados sensíveis desnecessários.</p>
  </Card>}
  <Card className="space-y-3 p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">Critérios e resultados ({dados.itens.length})</h3><Button disabled={bloqueado} variant="outline" onClick={() => setDados(d=>({...d,itens:[...d.itens,novoItemRanking()]}))}>Adicionar item</Button></div>
   {dados.itens.map((item,index) => <fieldset disabled={bloqueado} key={item.id} className="space-y-2 rounded-md border p-3"><legend className="px-1 text-xs">Item {index+1}</legend>
    <div className="grid gap-2 md:grid-cols-2">{([['categoria','Seção / categoria'],['descricao','Descrição do critério'],['referencia','Referência'],['resultado','Resultado recebido'],['nota','Nota do item (se informada)'],['observacao','Observação']] as const).map(([key,label])=><label key={key} className="grid gap-1 text-xs">{label}<Input value={item[key]} onChange={e=>atualizarItem(item.id,key,e.target.value)} /></label>)}</div>
    <div className="flex gap-2"><Button size="sm" variant="outline" disabled={bloqueado || index===0} onClick={()=>setDados(d=>{const itens=[...d.itens];[itens[index-1],itens[index]]=[itens[index],itens[index-1]];return {...d,itens};})}>Subir</Button><Button size="sm" variant="ghost" onClick={()=>setDados(d=>({...d,itens:d.itens.filter(i=>i.id!==item.id)}))}>Remover item do rascunho</Button></div>
   </fieldset>)}
   {!dados.itens.length && <p className="text-sm text-muted-foreground">Nenhum item. Adicione critérios ou importe uma estrutura.</p>}
  </Card>
  {!fechado && <Card className="space-y-2 p-4"><h3 className="font-semibold">Publicar estrutura reutilizável</h3><Input placeholder="Nome da nova versão do modelo" value={nomeModelo} disabled={bloqueado} onChange={e=>setNomeModelo(e.target.value)} />
   {isAnyRole(['admin','gerente_geral']) && <label className="flex gap-2 text-sm"><input type="checkbox" checked={global} disabled={bloqueado} onChange={e=>setGlobal(e.target.checked)} />Compartilhar padrão com todos os clientes</label>}
   <Button variant="outline" disabled={bloqueado || !nomeModelo.trim()} onClick={()=>void publicarModelo()}>Publicar nova versão</Button>
   {origem.startsWith('modelo:') && <Button variant="ghost" disabled={bloqueado} onClick={async()=>{if(!(await confirmar('Desativar esta versão para novas avaliações? Histórico e avaliações existentes permanecem intactos.')))return;setOcupado(true);try{const r=await rankingDb.rpc('sgg_ranking_modelo_desativar',{_id:origem.slice(7)});if(r.error)throw r.error;await invalidar();setOrigem('');toast.success('Modelo desativado.');}catch(e){toast.error(e instanceof Error?e.message:'Falha ao desativar.');}finally{setOcupado(false);}}}>Desativar modelo selecionado</Button>}
  </Card>}
  <div className="flex flex-wrap gap-2">{onCancel && <Button variant="ghost" onClick={onCancel}>Voltar</Button>}{!fechado && <><Button disabled={bloqueado} onClick={()=>void salvar(false)}>Salvar rascunho</Button><Button variant="outline" disabled={bloqueado || !pode('sgg','aprovar')} onClick={()=>void salvar(true)}>Finalizar avaliação</Button></>}</div>
 </div>;
}
