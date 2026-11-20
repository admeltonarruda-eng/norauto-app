import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2, Search, Undo2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { normNome, placaChave, sugerir, REGRAS_PADRAO, type RegrasRobo, type ColabRef, type Contexto, type Sugestao } from "@/lib/colaborador-vinculo";

type Grupo = { chave: string; nome: string; abast: number; escalas: number; manut: number; placas: string[]; ultima: string | null; sug: Sugestao | null };
type Apelido = { id: string; nome_norm: string; nome_exemplo: string | null; colaborador_id: string; status: string; origem: string; confianca: number | null; motivo: string | null; updated_at: string };

async function paginas<T>(build: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await build(a, a + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Dados e ações de vínculo nome → colaborador do RH (usado pela tela e pelo robô de nomes). */
export function useRegrasRobo() {
  return useQuery({
    queryKey: ["robo-nomes-config"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("robo_nomes_config").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}
const regrasDe = (c: { nota_minima: number; folga_minima: number; usar_placa: boolean } | null | undefined): RegrasRobo =>
  c ? { notaMinima: Number(c.nota_minima), folgaMinima: Number(c.folga_minima), usarPlaca: c.usar_placa } : REGRAS_PADRAO;

export function useVinculosNomes(ativo = true) {
  const qc = useQueryClient();
  const cfg = useRegrasRobo();
  const dados = useQuery({
    queryKey: ["colaborador-vinculos"],
    enabled: ativo,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const [colabs, ab, esc, os, sol, ctxAb, ap] = await Promise.all([
        paginas<ColabRef & { funcao: string | null }>((a, b) => supabase.from("sgg_colaboradores").select("id,nome,ativo,funcao").order("id").range(a, b)),
        paginas<{ motorista: string | null; placa: string | null; data: string }>((a, b) => supabase.from("frota_abastecimentos").select("motorista,placa,data").is("colaborador_id", null).not("motorista", "is", null).order("id").range(a, b)),
        supabase.from("escalas").select("motorista,placa,colaborador_id"),
        supabase.from("manut_os").select("mecanico,lider,mecanico_id,lider_id"),
        supabase.from("manut_solicitacoes").select("solicitante_nome,responsavel,placa,solicitante_colaborador_id,responsavel_id"),
        paginas<{ placa: string | null; colaborador_id: string | null }>((a, b) => supabase.from("frota_abastecimentos").select("placa,colaborador_id").not("colaborador_id", "is", null).order("id").range(a, b)),
        supabase.from("colaborador_apelidos").select("*").order("updated_at", { ascending: false }),
      ]);
      for (const r of [esc, os, sol, ap]) if (r.error) throw r.error;
      return { colabs, ab, esc: esc.data ?? [], os: os.data ?? [], sol: sol.data ?? [], ctxAb, apelidos: (ap.data ?? []) as Apelido[] };
    },
  });

  const { grupos, nomeColab } = useMemo(() => {
    const d = dados.data;
    if (!d) return { grupos: [] as Grupo[], nomeColab: new Map<string, string>() };
    const nomeColab = new Map(d.colabs.map((c) => [c.id, c.nome]));
    const ctx: Contexto = new Map();
    const addCtx = (placa: string | null, id: string | null) => {
      const p = placaChave(placa);
      if (!p || !id) return;
      ctx.set(p, (ctx.get(p) ?? new Set()).add(id));
    };
    for (const e of d.esc) addCtx(e.placa, e.colaborador_id);
    for (const a of d.ctxAb) addCtx(a.placa, a.colaborador_id);
    const desfeitos = new Set(d.apelidos.filter((a) => a.status === "desfeito").map((a) => `${a.nome_norm}|${a.colaborador_id}`));
    const m = new Map<string, Grupo>();
    const add = (nome: string | null, tipo: "abast" | "escalas" | "manut", placa: string | null, data: string | null) => {
      const chave = normNome(nome);
      if (!chave || !nome) return;
      const g = m.get(chave) ?? { chave, nome: nome.trim(), abast: 0, escalas: 0, manut: 0, placas: [], ultima: null, sug: null };
      g[tipo]++;
      const p = placaChave(placa);
      if (p && !g.placas.includes(p)) g.placas.push(p);
      if (data && (!g.ultima || data > g.ultima)) g.ultima = data;
      m.set(chave, g);
    };
    for (const a of d.ab) add(a.motorista, "abast", a.placa, a.data);
    for (const e of d.esc) if (!e.colaborador_id) add(e.motorista, "escalas", e.placa, null);
    for (const o of d.os) { if (!o.mecanico_id) add(o.mecanico, "manut", null, null); if (!o.lider_id) add(o.lider, "manut", null, null); }
    for (const s of d.sol) { if (!s.solicitante_colaborador_id) add(s.solicitante_nome, "manut", s.placa, null); if (!s.responsavel_id) add(s.responsavel, "manut", s.placa, null); }
    const grupos = [...m.values()].map((g) => ({ ...g, sug: sugerir({ nome: g.nome, placas: g.placas }, d.colabs, ctx, desfeitos, regrasDe(cfg.data)) }))
      .sort((a, b) => (b.abast + b.escalas + b.manut) - (a.abast + a.escalas + a.manut));
    return { grupos, nomeColab };
  }, [dados.data, cfg.data]);

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ["colaborador-vinculos"] });
    qc.invalidateQueries({ queryKey: ["colaborador-atividades"] });
    qc.invalidateQueries({ queryKey: ["escalas"] });
  };

  const vincular = async (g: Grupo, colaboradorId: string, auto: boolean) => {
    const { data, error } = await supabase.rpc("vincular_nome_colaborador", {
      _nome: g.nome, _colaborador: colaboradorId, _automatico: auto,
      _confianca: auto ? g.sug?.confianca : undefined, _motivo: auto ? g.sug?.motivo : "escolhido pelo usuário",
    });
    if (error) throw error;
    return data as { abastecimentos?: number; escalas?: number; manutencoes?: number; ignorado?: boolean };
  };

  return { dados, grupos, nomeColab, recarregar, vincular, robo: cfg.data };
}

/** Robô de nomes: em segundo plano, liga ao RH os nomes com certeza (sem concorrente, não desfeitos), no máximo a cada 30 min. */
export function RoboNomes() {
  const { isAnyRole } = useAuth();
  const pode = isAnyRole(["admin", "gerente_geral", "gestor", "analista", "fiscal", "ti", "agente"]);
  const cfg = useRegrasRobo();
  const ligado = pode && !!cfg.data?.ativo && podeRodarRobo(cfg.data?.intervalo_min ?? 30);
  const { dados, grupos, recarregar, vincular } = useVinculosNomes(ligado);
  const feito = useRef(false);
  useEffect(() => {
    if (!ligado || feito.current || !dados.data) return;
    feito.current = true;
    try { sessionStorage.setItem("robo-nomes", String(Date.now())); } catch { /* sem armazenamento */ }
    const certos = grupos.filter((g) => g.sug?.automatica);
    if (!certos.length) return;
    (async () => {
      let n = 0;
      for (const g of certos) { try { const r = await vincular(g, g.sug!.id, true); if (!r.ignorado) n++; } catch { /* segue */ } }
      if (n) recarregar();
    })();
  }, [ligado, dados.data, grupos, recarregar, vincular]);
  return null;
}
function podeRodarRobo(min: number) {
  if (typeof window === "undefined") return false;
  try { const t = Number(sessionStorage.getItem("robo-nomes") ?? 0); return Date.now() - t > min * 60 * 1000; } catch { return true; }
}

/**
 * Nomes digitados em abastecimentos, escalas e manutenções que ainda não estão ligados a um colaborador.
 * Liga sozinho só o que tem certeza (mostra o motivo e permite desfazer) e aprende cada vínculo para os próximos lançamentos.
 */
export function VincularNomes() {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState<string | null>(null);
  const autoFeito = useRef(false);

  const { dados, grupos, nomeColab, recarregar, vincular, robo } = useVinculosNomes();

  // Liga sozinho, uma vez por abertura da tela, os nomes com certeza (sem concorrente e não desfeitos).
  useEffect(() => {
    if (autoFeito.current || !dados.data || !robo) return;
    autoFeito.current = true;
    if (!robo.ativo) return;
    const certos = grupos.filter((g) => g.sug?.automatica);
    if (!certos.length) return;
    (async () => {
      let n = 0, regs = 0;
      for (const g of certos) {
        try { const r = await vincular(g, g.sug!.id, true); if (!r.ignorado) { n++; regs += (r.abastecimentos ?? 0) + (r.escalas ?? 0) + (r.manutencoes ?? 0); } } catch { /* segue com os demais */ }
      }
      if (n) { toast.success(`${n} nome(s) ligados automaticamente a colaboradores (${regs} lançamentos). Confira em "Vínculos aprendidos".`); recarregar(); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados.data, grupos, robo]);

  const confirmar = async (g: Grupo) => {
    const texto = (escolha[g.chave] ?? g.sug?.nome ?? "").trim();
    const c = (dados.data?.colabs ?? []).filter((x) => x.ativo && normNome(x.nome) === normNome(texto));
    if (c.length !== 1) return toast.error(c.length ? "Há mais de um colaborador com esse nome. Escolha pela lista." : "Escolha um colaborador da lista.");
    setGravando(g.chave);
    try {
      const r = await vincular(g, c[0].id, false);
      toast.success(`"${g.nome}" ligado a ${c[0].nome}: ${r.abastecimentos ?? 0} abastecimentos, ${r.escalas ?? 0} escalas, ${r.manutencoes ?? 0} manutenções.`);
      recarregar();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } finally { setGravando(null); }
  };

  const desfazer = async (a: Apelido) => {
    const { data, error } = await supabase.rpc("desfazer_vinculo_nome", { _nome: a.nome_exemplo ?? a.nome_norm });
    if (error) return toast.error(error.message);
    toast.success(`Vínculo desfeito (${data ?? 0} registros). Esse par não será ligado sozinho de novo.`);
    recarregar();
  };

  if (dados.isLoading) return <Card className="p-4 text-sm text-muted-foreground">Carregando nomes dos lançamentos…</Card>;
  if (dados.error) return <Card className="p-4 text-sm text-destructive">Não foi possível carregar: {dados.error instanceof Error ? dados.error.message : String(dados.error)}</Card>;

  const q = normNome(busca);
  const vis = grupos.filter((g) => !q || g.chave.includes(q) || normNome(g.sug?.nome).includes(q));
  const totalLanc = grupos.reduce((s, g) => s + g.abast + g.escalas + g.manut, 0);
  const ativos = (dados.data?.apelidos ?? []).filter((a) => a.status === "ativo");
  const colabsAtivos = (dados.data?.colabs ?? []).filter((c) => c.ativo).sort((a, b) => a.nome.localeCompare(b.nome));

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div>
          <h3 className="flex items-center gap-2 font-semibold"><Link2 className="h-4 w-4 text-primary" />Nomes sem colaborador</h3>
          <p className="text-sm text-muted-foreground">
            {grupos.length} nome(s) digitados em {totalLanc} lançamentos de abastecimento, escala e manutenção ainda não estão ligados ao cadastro.
            O sistema liga sozinho quando tem certeza (nome igual, ou parecido e o veículo confirma) e aprende cada vínculo: os próximos lançamentos com o mesmo nome já entram ligados.
          </p>
        </div>
        <div className="relative max-w-sm"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar nome" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <datalist id="colabs-vincular">{colabsAtivos.map((c) => <option key={c.id} value={c.nome}>{c.funcao ?? ""}</option>)}</datalist>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Nome no lançamento</TableHead><TableHead>Onde aparece</TableHead><TableHead>Veículos</TableHead>
              <TableHead>Sugestão</TableHead><TableHead className="min-w-64">Colaborador</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {vis.slice(0, 200).map((g) => (
                <TableRow key={g.chave}>
                  <TableCell className="font-medium">{g.nome}</TableCell>
                  <TableCell className="text-xs">{[g.abast && `${g.abast} abast.`, g.escalas && `${g.escalas} escala`, g.manut && `${g.manut} manut.`].filter(Boolean).join(" · ")}{g.ultima && <div className="text-muted-foreground">último {g.ultima.split("-").reverse().join("/")}</div>}</TableCell>
                  <TableCell className="max-w-40 truncate text-xs">{g.placas.slice(0, 4).join(", ")}{g.placas.length > 4 && "…"}</TableCell>
                  <TableCell className="text-xs">
                    {g.sug ? <><b>{g.sug.nome}</b> <Badge variant="secondary">{Math.round(g.sug.confianca * 100)}%</Badge><div className="text-muted-foreground">{g.sug.motivo}{g.sug.concorrentes > 0 && ` · ${g.sug.concorrentes} outro(s) parecido(s)`}</div></> : <span className="text-muted-foreground">Sem nome parecido no cadastro</span>}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Input className="h-8" list="colabs-vincular" placeholder="Digite ou escolha" value={escolha[g.chave] ?? g.sug?.nome ?? ""} onChange={(e) => setEscolha({ ...escolha, [g.chave]: e.target.value })} />
                      <Button size="sm" className="h-8" disabled={gravando === g.chave} onClick={() => confirmar(g)}>Ligar</Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!vis.length && <TableRow><TableCell colSpan={5} className="text-sm text-muted-foreground">Todos os nomes estão ligados a colaboradores.</TableCell></TableRow>}
            </TableBody>
          </Table>
          {vis.length > 200 && <p className="p-2 text-xs text-muted-foreground">Mostrando 200 de {vis.length}. Use a busca.</p>}
        </div>
      </Card>

      <Card className="space-y-2 p-4">
        <h3 className="flex items-center gap-2 font-semibold"><Wand2 className="h-4 w-4 text-primary" />Vínculos aprendidos ({ativos.length})</h3>
        <p className="text-sm text-muted-foreground">Cada nome abaixo já entra ligado ao colaborador em novos abastecimentos, escalas e manutenções. Desfazer tira o vínculo e o sistema não volta a aplicá-lo sozinho.</p>
        <div className="max-h-96 overflow-y-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Nome no lançamento</TableHead><TableHead>Colaborador</TableHead><TableHead>Como</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {ativos.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>{a.nome_exemplo ?? a.nome_norm}</TableCell>
                  <TableCell className="font-medium">{nomeColab.get(a.colaborador_id) ?? "—"}</TableCell>
                  <TableCell className="text-xs">{a.origem === "automatico" ? <Badge variant="secondary">Automático {a.confianca != null && `${Math.round(Number(a.confianca) * 100)}%`}</Badge> : <Badge variant="outline">Manual</Badge>}<div className="text-muted-foreground">{a.motivo}</div></TableCell>
                  <TableCell><Button size="sm" variant="ghost" onClick={() => desfazer(a)}><Undo2 className="mr-1 h-3.5 w-3.5" />Desfazer</Button></TableCell>
                </TableRow>
              ))}
              {!ativos.length && <TableRow><TableCell colSpan={4} className="text-sm text-muted-foreground">Nenhum vínculo aprendido ainda.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}


/** Painel editável do robô de nomes (admin e gerente geral alteram; demais só veem). */
export function RegrasRoboNomes() {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const edita = isAnyRole(["admin", "gerente_geral"]);
  const cfg = useRegrasRobo();
  const [f, setF] = useState<{ ativo: boolean; nota: string; folga: string; placa: boolean; intervalo: string } | null>(null);
  const d = cfg.data;
  const v = f ?? (d ? { ativo: d.ativo, nota: String(d.nota_minima), folga: String(d.folga_minima), placa: d.usar_placa, intervalo: String(d.intervalo_min) } : null);
  if (!v) return null;
  const salvar = async () => {
    const { error } = await supabase.from("robo_nomes_config").update({
      ativo: v.ativo, nota_minima: Number(v.nota.replace(",", ".")), folga_minima: Number(v.folga.replace(",", ".")), usar_placa: v.placa, intervalo_min: Number(v.intervalo),
    }).eq("id", 1);
    if (error) return toast.error(error.message);
    toast.success("Regras do robô de nomes salvas.");
    setF(null);
    qc.invalidateQueries({ queryKey: ["robo-nomes-config"] });
  };
  const set = (k: keyof typeof v, x: string | boolean) => setF({ ...v, [k]: x } as typeof v);
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center gap-2"><Wand2 className="h-4 w-4 text-primary" aria-hidden /><h3 className="font-semibold">Robô de nomes</h3>
        <Badge variant="outline" className="ml-auto">{v.ativo ? "Ligado" : "Desligado"}</Badge></div>
      <p className="text-xs text-muted-foreground">Liga sozinho ao cadastro do RH só os nomes com nota igual ou acima da mínima e sem outro colaborador próximo. Os demais ficam abaixo para aprovação. O texto digitado é sempre guardado.</p>
      <div className="grid gap-3 sm:grid-cols-5">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.ativo} disabled={!edita} onChange={(e) => set("ativo", e.target.checked)} /> Robô ligado</label>
        <label className="text-xs">Nota mínima (0,70–1,30)<Input value={v.nota} disabled={!edita} onChange={(e) => set("nota", e.target.value)} inputMode="decimal" /></label>
        <label className="text-xs">Folga contra outro nome (0–1)<Input value={v.folga} disabled={!edita} onChange={(e) => set("folga", e.target.value)} inputMode="decimal" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.placa} disabled={!edita} onChange={(e) => set("placa", e.target.checked)} /> Placa confirma</label>
        <label className="text-xs">Rodar a cada (min)<Input value={v.intervalo} disabled={!edita} onChange={(e) => set("intervalo", e.target.value)} inputMode="numeric" /></label>
      </div>
      {edita && <div className="flex gap-2"><Button size="sm" onClick={salvar} disabled={!f}>Salvar regras</Button><Button size="sm" variant="outline" onClick={() => setF({ ativo: true, nota: "1", folga: "0.15", placa: true, intervalo: "30" })}>Voltar ao padrão</Button></div>}
    </Card>
  );
}
