// Cadastros reaproveitáveis da O.S.: incluir, excluir e sugerir nomes/contatos nas próximas O.S.
import { useState } from "react";
import { CarregandoInline } from "@/components/EstadosLista";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Contact, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useColaboradoresNomes } from "@/components/sgg/ColaboradoresDatalist";
import { TIPOS_CADASTRO_OS, chaveNome, itensParaAprender, opcoesCadastro, type CadastroOs, type EntradaCadastro, type TipoCadastroOs } from "@/lib/os-cadastros";

const QK = ["manut-os-cadastros"];

export function useCadastrosOs() {
  return useQuery({
    queryKey: QK,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_cadastros").select("id,tipo,nome,contato,ativo,usos,ultimo_uso,cnpj,pagamento_condicao").order("nome");
      if (error) throw error;
      return (data ?? []) as CadastroOs[];
    },
  });
}

/** Grava os nomes usados na O.S. para sugerir nas próximas (nunca reativa um nome excluído). */
export function useAprenderCadastros() {
  const qc = useQueryClient();
  return async (entradas: EntradaCadastro[]) => {
    const itens = itensParaAprender(entradas);
    if (!itens.length) return;
    const { error } = await supabase.rpc("manut_os_cadastro_aprender", { _itens: itens });
    if (!error) qc.invalidateQueries({ queryKey: QK });
  };
}

/** Sugestões para um <Input list={id} />: cadastros do tipo e, para pessoas, os colaboradores ativos. */
export function CadastroOsDatalist({ id, tipo }: { id: string; tipo: TipoCadastroOs }) {
  const q = useCadastrosOs();
  const colabs = useColaboradoresNomes();
  const extras = tipo === "fornecedor" ? [] : (colabs.data ?? []).map((c) => c.nome);
  const opcoes = opcoesCadastro(q.data ?? [], tipo, extras);
  return <datalist id={id}>{opcoes.map((o) => <option key={o.nome} value={o.nome}>{o.contato ?? ""}</option>)}</datalist>;
}

/** Botão pequeno ao lado do campo, abre o cadastro já na aba do tipo. */
export function GerenciarCadastroBotao({ tipo }: { tipo: TipoCadastroOs }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="ml-1 text-xs font-normal text-primary underline-offset-2 hover:underline print:hidden" onClick={() => setOpen(true)}>gerenciar</button>
      <CadastrosOsDialog open={open} onOpenChange={setOpen} tipoInicial={tipo} />
    </>
  );
}

export function CadastrosOsBotao() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Contact className="mr-1 h-4 w-4" />Cadastros da O.S.</Button>
      <CadastrosOsDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

export function CadastrosOsDialog({ open, onOpenChange, tipoInicial = "fornecedor" }: { open: boolean; onOpenChange: (o: boolean) => void; tipoInicial?: TipoCadastroOs }) {
  const [tipo, setTipo] = useState<TipoCadastroOs>(tipoInicial);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) setTipo(tipoInicial); onOpenChange(o); }}>
      <DialogContent className="max-h-dialog max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Cadastros da O.S.</DialogTitle>
          <DialogDescription>Nomes e contatos sugeridos ao abrir e fechar as próximas O.S. Os nomes digitados nas O.S. entram aqui sozinhos; excluir tira da lista de sugestões.</DialogDescription>
        </DialogHeader>
        <Tabs value={tipo} onValueChange={(v) => setTipo(v as TipoCadastroOs)}>
          <TabsList className="flex h-auto flex-wrap">
            {(Object.keys(TIPOS_CADASTRO_OS) as TipoCadastroOs[]).map((t) => <TabsTrigger key={t} value={t}>{TIPOS_CADASTRO_OS[t].plural}</TabsTrigger>)}
          </TabsList>
          {(Object.keys(TIPOS_CADASTRO_OS) as TipoCadastroOs[]).map((t) => <TabsContent key={t} value={t}><ListaCadastro tipo={t} /></TabsContent>)}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function ListaCadastro({ tipo }: { tipo: TipoCadastroOs }) {
  const qc = useQueryClient();
  const q = useCadastrosOs();
  const [nome, setNome] = useState("");
  const [contato, setContato] = useState("");
  const [excluidos, setExcluidos] = useState(false);
  const [busca, setBusca] = useState("");
  const cfg = TIPOS_CADASTRO_OS[tipo];
  const todos = (q.data ?? []).filter((c) => c.tipo === tipo);
  const lista = todos.filter((c) => c.ativo !== excluidos && (!busca || chaveNome(c.nome).includes(chaveNome(busca))))
    .sort((a, b) => b.usos - a.usos || a.nome.localeCompare(b.nome, "pt-BR"));
  const atualizar = () => qc.invalidateQueries({ queryKey: QK });

  const incluir = async () => {
    const n = nome.replace(/\s+/g, " ").trim();
    if (n.length < 2) return toast.error("Informe o nome.");
    const existente = todos.find((c) => chaveNome(c.nome) === chaveNome(n));
    const r = existente
      ? await supabase.from("manut_os_cadastros").update({ ativo: true, nome: n, contato: contato.trim() || existente.contato }).eq("id", existente.id)
      : await supabase.from("manut_os_cadastros").insert({ tipo, nome: n, contato: contato.trim() || null });
    if (r.error) return toast.error(r.error.message);
    toast.success(existente && !existente.ativo ? `${n} voltou para a lista.` : existente ? `${n} atualizado.` : `${n} incluído.`);
    setNome(""); setContato(""); atualizar();
  };
  const ativar = async (c: CadastroOs, ativo: boolean) => {
    const { error } = await supabase.from("manut_os_cadastros").update({ ativo }).eq("id", c.id);
    if (error) return toast.error(error.message);
    toast.success(ativo ? `${c.nome} voltou para a lista.` : `${c.nome} excluído das sugestões.`);
    atualizar();
  };
  const salvarContato = async (c: CadastroOs, v: string) => {
    if ((c.contato ?? "") === v.trim()) return;
    const { error } = await supabase.from("manut_os_cadastros").update({ contato: v.trim() || null }).eq("id", c.id);
    if (error) return toast.error(error.message);
    toast.success("Contato atualizado."); atualizar();
  };

  return (
    <div className="space-y-3 pt-2">
      {!excluidos && (
        <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-md border bg-muted/30 p-2">
          <div><Label className="text-xs">Nome</Label><Input className="h-8" value={nome} onChange={(e) => setNome(e.target.value)} placeholder={tipo === "fornecedor" ? "Ex.: Oficina Central" : "Nome completo"} onKeyDown={(e) => e.key === "Enter" && incluir()} /></div>
          <div><Label className="text-xs">{cfg.contato} (opcional)</Label><Input className="h-8" value={contato} onChange={(e) => setContato(e.target.value)} placeholder="(91) 9 9999-9999" onKeyDown={(e) => e.key === "Enter" && incluir()} /></div>
          <Button size="sm" className="h-8" onClick={incluir}><Plus className="mr-1 h-4 w-4" />Incluir</Button>
        </div>
      )}
      <div className="flex items-center gap-3">
        <Input className="h-8 max-w-xs" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome" aria-label="Buscar nome" />
        <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={excluidos} onCheckedChange={setExcluidos} />Ver excluídos ({todos.filter((c) => !c.ativo).length})</label>
      </div>
      <div className="divide-y rounded-md border">
        {lista.map((c) => (
          <div key={c.id} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 px-2 py-1.5 text-sm">
            <div><div className="font-medium">{c.nome}</div><div className="text-xs text-muted-foreground">{c.usos ? `usado em ${c.usos} O.S.` : "cadastrado manualmente"}</div></div>
            <Input key={`${c.id}-${c.contato ?? ""}`} className="h-8" defaultValue={c.contato ?? ""} disabled={!c.ativo} aria-label={`${cfg.contato} de ${c.nome}`}
              placeholder={cfg.contato} onBlur={(e) => salvarContato(c, e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
            {c.ativo
              ? <Button size="sm" variant="ghost" className="h-8 text-destructive" onClick={() => ativar(c, false)} aria-label={`Excluir ${c.nome}`}><Trash2 className="mr-1 h-4 w-4" />Excluir</Button>
              : <Button size="sm" variant="ghost" className="h-8" onClick={() => ativar(c, true)} aria-label={`Restaurar ${c.nome}`}><RotateCcw className="mr-1 h-4 w-4" />Restaurar</Button>}
          </div>
        ))}
        {!lista.length && <p className="p-3 text-sm text-muted-foreground">{q.isLoading ? <CarregandoInline /> : excluidos ? "Nenhum nome excluído." : "Nenhum cadastro ainda."}</p>}
      </div>
    </div>
  );
}
