// Veículos disponíveis para locação: ativos, sem contrato, sem O.S. aberta e sem locação vigente. Só consulta.
// Usa a mesma regra de "veículo parado" (veiculosParados) sem o mínimo de dias.
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { confirmar } from "@/components/Confirmar";
import { useAuth } from "@/hooks/use-auth";
import { usePermissoes } from "@/hooks/use-permissoes";
import { inativarVeiculo } from "@/lib/inativar-veiculo";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { useQuery } from "@tanstack/react-query";
import { Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { veiculosParados, type OsParadoIn, type VeiculoParadoIn } from "@/lib/veiculo-parado";

export const Route = createFileRoute("/_app/operacoes/veiculos-disponiveis")({
  head: () => ({ meta: [
    { title: "Frota disponível — Operações | Norauto" },
    { name: "description", content: "Frota em três grupos: proposta e locação, manutenção sem contrato e à venda." },
    { property: "og:title", content: "Frota disponível — Operações | Norauto" },
    { property: "og:description", content: "Frota pronta para alugar, com filial, modelo, km e dias parados." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

type V = VeiculoParadoIn & { filial_id: string | null; km_atual: number | null; disponivel_venda: boolean };
type Grupo = "locacao" | "manutencao" | "venda";
const FECHADAS = new Set(["concluida", "cancelada", "fechada", "finalizada"]);

type Linha = { id: string; placa: string; modelo: string | null; km: number | null; venda: boolean; filial: string; desde: number | null; dias: number | null };

function Pagina() {
  const [agora] = useState(() => Date.now());
  const [busca, setBusca] = useState("");
  const [filial, setFilial] = useState("");
  const [grupo, setGrupo] = useState<Grupo>("locacao");
  const qc = useQueryClient();
  const { user, rolesLoading, isAnyRole } = useAuth();
  const { ready, pode } = usePermissoes();
  const podeInativar = ready && !rolesLoading && isAnyRole(["admin", "gestor", "gerente_geral"]) && pode("frota", "editar");
  const contexto = useRef({ uid: user?.id, permitido: podeInativar });
  contexto.current = { uid: user?.id, permitido: podeInativar };
  const trava = useRef(false);
  const [salvando, setSalvando] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["veiculos-disponiveis"],
    queryFn: async () => {
      const [vs, os, fs] = await Promise.all([
        buscarTodas<V>((a, b) => supabase.from("manut_veiculos").select("id,placa,modelo,ativo,contract_id,locacao_termino,km_atual,km_atual_atualizado_em,data_entrada,created_at,filial_id,disponivel_venda").eq("ativo", true).order("placa").range(a, b) as never),
        buscarTodas<OsParadoIn>((a, b) => supabase.from("manut_os").select("veiculo_id,status,concluida_em").range(a, b) as never),
        supabase.from("filiais").select("id,nome").order("nome"),
      ]);
      return { vs, os, filiais: (fs.data ?? []) as { id: string; nome: string }[] };
    },
  });
  const grupos = useMemo(() => {
    const vazio = { locacao: [], manutencao: [], venda: [] } as Record<Grupo, Linha[]>;
    if (!q.data) return vazio;
    const nomeFilial = new Map(q.data.filiais.map((f) => [f.id, f.nome]));
    const livres = new Map(veiculosParados(q.data.vs, q.data.os, agora, -1).map((p) => [p.id, p]));
    const aberta = new Set(q.data.os.filter((o) => o.veiculo_id && !FECHADAS.has(String(o.status ?? "").toLowerCase())).map((o) => o.veiculo_id as string));
    const t = busca.trim().toUpperCase();
    for (const v of q.data.vs) {
      if (filial && v.filial_id !== filial) continue;
      if (t && !v.placa.toUpperCase().includes(t) && !(v.modelo ?? "").toUpperCase().includes(t)) continue;
      const p = livres.get(v.id);
      const linha: Linha = { id: v.id, placa: v.placa, modelo: v.modelo ?? null, km: v.km_atual ?? null, venda: v.disponivel_venda, filial: v.filial_id ? nomeFilial.get(v.filial_id) ?? "—" : "—", desde: p?.desde ?? null, dias: p?.dias ?? null };
      if (v.disponivel_venda) vazio.venda.push(linha);
      else if (!v.contract_id && aberta.has(v.id)) vazio.manutencao.push(linha);
      else if (p) vazio.locacao.push(linha);
    }
    return vazio;
  }, [q.data, agora, busca, filial]);
  const lista = grupos[grupo];
  const inativar = async (v: Linha) => {
    if (trava.current || !contexto.current.permitido) return;
    const uid = contexto.current.uid;
    trava.current = true; setSalvando(v.id);
    try {
      if (!(await confirmar(`Inativar o veículo ${v.placa}?\n\nEle sairá das listas de veículos ativos. O cadastro e o histórico serão preservados. Esta ação não vende o veículo, não encerra contratos nem cancela O.S. existentes.`))) return;
      if (contexto.current.uid !== uid || !contexto.current.permitido) throw new Error("Seu acesso mudou. Atualize a tela antes de continuar.");
      await inativarVeiculo(supabase, v.id);
      toast.success(`Veículo ${v.placa} inativado.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível confirmar a inativação. Atualize a lista antes de tentar novamente.");
    } finally {
      invalidarVeiculos(qc);
      void qc.invalidateQueries({ queryKey: ["veiculos-disponiveis"] });
      void qc.invalidateQueries({ queryKey: ["operacoes-ociosidade"] });
      trava.current = false; setSalvando(null);
    }
  };
  const marcarVenda = async (id: string, valor: boolean) => {
    if (trava.current) return;
    trava.current = true; setSalvando(id);
    try {
      const { error } = await supabase.from("manut_veiculos").update({ disponivel_venda: valor }).eq("id", id);
      if (error) throw new Error(error.message);
      toast.success(valor ? "Veículo marcado como disponível para venda" : "Veículo retirado da venda");
      void qc.invalidateQueries({ queryKey: ["veiculos-disponiveis"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { trava.current = false; setSalvando(null); }
  };
  const pag = usePaginacao(lista);

  return (
    <PaginaInterna titulo="Frota disponível" icone={Truck} descricao="Disponíveis para proposta e locação: sem contrato, sem O.S. aberta e sem locação vigente. Em manutenção: sem contrato e com O.S. aberta. À venda: marcados pela gestão da frota.">
      {q.error ? <QueryErrorCard error={q.error as Error} /> : q.isLoading ? <Carregando /> : (
        <Card className="space-y-3 p-4">
          <Tabs value={grupo} onValueChange={(v) => setGrupo(v as Grupo)}>
            <TabsList>
              <TabsTrigger value="locacao">Proposta e locação ({grupos.locacao.length})</TabsTrigger>
              <TabsTrigger value="manutencao">Em manutenção sem contrato ({grupos.manutencao.length})</TabsTrigger>
              <TabsTrigger value="venda">À venda ({grupos.venda.length})</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex flex-wrap items-center gap-2">
            <Input className="max-w-xs" placeholder="Buscar placa ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <NativeSelect className="max-w-xs" value={filial} onChange={(e) => setFilial(e.target.value)}>
              <option value="">Todas as filiais</option>
              {q.data?.filiais.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </NativeSelect>
            <span className="text-sm text-muted-foreground">{lista.length} veículo(s)</span>
          </div>
          {lista.length === 0 ? <EstadoVazio texto="Nenhum veículo neste grupo" /> : (
            <>
              <Table>
                <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead>Filial</TableHead><TableHead className="text-right">Km</TableHead><TableHead>Parado desde</TableHead><TableHead className="text-right">Dias parado</TableHead><TableHead className="text-right">Venda</TableHead>{podeInativar && <TableHead className="text-right">Cadastro</TableHead>}</TableRow></TableHeader>
                <TableBody>
                  {pag.itens.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="font-medium">{v.placa}</TableCell>
                      <TableCell>{v.modelo ?? "—"}</TableCell>
                      <TableCell>{v.filial}</TableCell>
                      <TableCell className="text-right">{v.km == null ? "—" : v.km.toLocaleString("pt-BR")}</TableCell>
                      <TableCell>{v.desde == null ? "—" : new Date(v.desde).toLocaleDateString("pt-BR")}</TableCell>
                      <TableCell className="text-right">{v.dias ?? "—"}</TableCell>
                      <TableCell className="text-right"><Button size="sm" variant="outline" disabled={salvando !== null} onClick={() => void marcarVenda(v.id, !v.venda)}>{v.venda ? "Retirar da venda" : "Colocar à venda"}</Button></TableCell>
                      {podeInativar && <TableCell className="text-right"><Button size="sm" variant="outline" className="text-destructive" aria-label={`Inativar veículo ${v.placa}`} disabled={salvando !== null} onClick={() => void inativar(v)}>{salvando === v.id ? "Aguarde…" : "Inativar veículo"}</Button></TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Paginacao {...pag} />
            </>
          )}
        </Card>
      )}
    </PaginaInterna>
  );
}
