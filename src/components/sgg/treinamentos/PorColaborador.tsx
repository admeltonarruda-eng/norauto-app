import { pedirMotivo } from "@/components/Confirmar";
import { nomeRh } from "@/lib/nome-rh";
import { clicavel } from "@/lib/clicavel";
import { useMemo, useState } from "react";
import { confirmar } from "@/components/Confirmar";
import { Ban, Paperclip, Plus, Search, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PctBadge } from "@/components/sgg/shared";
import { normTexto, pendente, STATUS_LABEL, vencimentoDe } from "@/lib/treinamentos";
import { StatusTreinoBadge, diasTexto } from "./StatusBadge";
import { DispensaDialog, ParticipacaoDialog } from "./Dialogos";
import { abrirCertificado, fmtData, fmtHoras, useInvalidarTreinamentos, type Participacao, type Treino, type useTreinamentos } from "./dados";

type D = ReturnType<typeof useTreinamentos>;

export function PorColaborador({ d, sel, setSel }: { d: D; sel: string | null; setSel: (id: string | null) => void }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const qn = normTexto(busca);
  const visiveis = d.linhas.filter(({ c, conf, avaliacoes }) =>
    (!qn || normTexto(`${c.nome} ${c.funcao ?? ""} ${c.matricula ?? ""} ${c.responsavel ?? ""}`).includes(qn)) &&
    (filtro === "todos" || (filtro === "pendentes" && avaliacoes.some(pendente)) || (filtro === "a_vencer" && conf.aVencer > 0) || (filtro === "sem_exigencia" && conf.exigencias === 0)),
  );
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar por nome, função, matrícula ou gestor" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <Select value={filtro} onValueChange={setFiltro}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os ativos</SelectItem>
            <SelectItem value="pendentes">Com vencido / não realizado</SelectItem>
            <SelectItem value="a_vencer">Com algo a vencer</SelectItem>
            <SelectItem value="sem_exigencia">Função sem exigência</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <ul className="divide-y rounded border sm:hidden">
        {visiveis.map(({ c, conf, avaliacoes }) => {
          const pend = avaliacoes.filter(pendente);
          return (
            <li key={c.id} className="cursor-pointer space-y-1 p-2.5 text-sm" {...clicavel(() => setSel(c.id))}>
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-medium">{c.nome}</span>
                {conf.exigencias ? <PctBadge pct={conf.pct} /> : <span className="shrink-0 text-xs text-muted-foreground">sem exigência</span>}
              </div>
              <div className="text-xs text-muted-foreground">{c.funcao ?? "—"}{c.responsavel && ` · gestor ${c.responsavel}`}</div>
              {(pend.length > 0 || conf.aVencer > 0) && <div className={`text-xs ${pend.length ? "text-destructive" : "text-muted-foreground"}`}>{pend.length ? pend.map((a) => `${a.treinamento.nome} (${STATUS_LABEL[a.status].toLowerCase()})`).join(", ") : `${conf.aVencer} a vencer`}</div>}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground sm:hidden">{visiveis.length} de {d.linhas.length} colaboradores ativos</p>
      <div className="hidden overflow-x-auto sm:block">
        <Table>
          <TableHeader><TableRow><TableHead>Colaborador</TableHead><TableHead>Função principal</TableHead><TableHead>Gestor</TableHead><TableHead>Conformidade</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
          <TableBody>
            {visiveis.map(({ c, conf, avaliacoes }) => {
              const pend = avaliacoes.filter(pendente);
              return (
                <TableRow key={c.id} className="cursor-pointer" {...clicavel(() => setSel(c.id))}>
                  <TableCell className="font-medium">{c.nome}{c.matricula && <span className="block text-xs font-normal text-muted-foreground">Matrícula {c.matricula}</span>}</TableCell>
                  <TableCell className="text-sm">{c.funcao ?? "—"}</TableCell>
                  <TableCell className="text-sm">{nomeRh(c.responsavel)}</TableCell>
                  <TableCell>{conf.exigencias ? <PctBadge pct={conf.pct} /> : <span className="text-xs text-muted-foreground">sem exigência</span>}</TableCell>
                  <TableCell className="max-w-80 text-xs text-muted-foreground">
                    {pend.length ? <span className="text-destructive">{pend.map((a) => `${a.treinamento.nome} (${STATUS_LABEL[a.status].toLowerCase()})`).join(", ")}</span> : conf.aVencer ? `${conf.aVencer} a vencer` : conf.exigencias ? "Em dia" : "—"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <p className="mt-2 text-xs text-muted-foreground">{visiveis.length} de {d.linhas.length} colaboradores ativos</p>
      </div>
      <FichaColaborador d={d} id={sel} onClose={() => setSel(null)} />
    </Card>
  );
}

function FichaColaborador({ d, id, onClose }: { d: D; id: string | null; onClose: () => void }) {
  const { isAnyRole } = useAuth();
  const podeDispensar = isAnyRole(["admin", "gerente_geral"]);
  const invalidar = useInvalidarTreinamentos();
  const linha = d.linhas.find((l) => l.c.id === id);
  const [lancar, setLancar] = useState<{ treino: string | null } | null>(null);
  const [dispensar, setDispensar] = useState<Treino | null>(null);
  const historico = useMemo(() => d.parts.filter((p) => p.colaborador_id === id), [d.parts, id]);
  const treinoPor = useMemo(() => new Map(d.treinos.map((t) => [t.id, t])), [d.treinos]);
  const dispensasDele = d.dispensas.filter((x) => x.colaborador_id === id);

  async function excluir(p: Participacao) {
    if (!(await confirmar(`Apagar o lançamento de ${treinoPor.get(p.treinamento_id)?.nome} em ${fmtData(p.data_conclusao)}?`))) return;
    if (p.certificado_path) await supabase.storage.from("sgg-documentos").remove([p.certificado_path]);
    const { error } = await supabase.from("sgg_treinamento_participacoes").delete().eq("id", p.id);
    if (error) toast.error(error.message); else { toast.success("Lançamento apagado."); invalidar(); }
  }
  async function revogar(dispId: string) {
    const motivo = await pedirMotivo("Revogar dispensa de treinamento\n\nInforme o motivo da revogação; ele fica registrado.");
    if (!motivo) return;
    const { error } = await supabase.rpc("sgg_treinamento_revogar_dispensa", { _dispensa: dispId, _motivo: motivo });
    if (error) toast.error(error.message); else { toast.success("Dispensa revogada."); invalidar(); }
  }
  const abrir = (path: string) => abrirCertificado(path).catch((e) => toast.error(e.message));

  return (
    <Sheet open={!!linha} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        {linha && (
          <>
            <SheetHeader>
              <SheetTitle className="flex flex-wrap items-center gap-2">{linha.c.nome} {linha.conf.exigencias > 0 && <PctBadge pct={linha.conf.pct} />}</SheetTitle>
              <p className="text-sm text-muted-foreground">{linha.c.funcao ?? "Sem função"}{linha.c.matricula && ` · Matrícula ${linha.c.matricula}`}{linha.c.responsavel && ` · Gestor ${linha.c.responsavel}`}</p>
              <div><Button size="sm" onClick={() => setLancar({ treino: null })}><Plus className="mr-1 h-3.5 w-3.5" />Lançar treinamento</Button></div>
            </SheetHeader>
            <h4 className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Situação (exigidos pela função principal)</h4>
            {linha.avaliacoes.length === 0 ? <p className="text-sm text-muted-foreground">A função "{linha.c.funcao ?? "—"}" não tem treinamento obrigatório no catálogo.</p> : (
              <ul className="divide-y rounded-md border text-sm">
                {linha.avaliacoes.map((a) => (
                  <li key={a.treinamento.id} className="flex flex-wrap items-center gap-2 p-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{a.treinamento.nome}{a.treinamento.norma && <span className="font-normal text-muted-foreground"> · {a.treinamento.norma}</span>}</div>
                      <div className="text-xs text-muted-foreground">
                        {a.ultima ? <>Concluído {fmtData(a.ultima.data_conclusao)} · {a.vencimento ? `vence ${fmtData(a.vencimento)} · ${diasTexto(a.dias)}` : "não vence"}</> : "Nenhuma conclusão registrada"}
                        {a.dispensa && <> · dispensado: {a.dispensa.motivo}{a.dispensa.valida_ate && ` (até ${fmtData(a.dispensa.valida_ate)})`}</>}
                      </div>
                    </div>
                    <StatusTreinoBadge s={a.status} exigido={a.exigido} />
                    {a.ultima?.certificado_path && <Button size="icon" variant="ghost" aria-label="Abrir certificado" onClick={() => abrir(a.ultima!.certificado_path!)}><Paperclip className="h-4 w-4" /></Button>}
                    <Button size="sm" variant="outline" onClick={() => setLancar({ treino: a.treinamento.id })}>{a.ultima ? "Reciclar" : "Lançar"}</Button>
                    {podeDispensar && a.exigido && !a.dispensa && a.status !== "em_dia" && <Button size="sm" variant="ghost" onClick={() => setDispensar(a.treinamento as Treino)}><Ban className="mr-1 h-3.5 w-3.5" />Dispensar</Button>}
                  </li>
                ))}
              </ul>
            )}

            <h4 className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Histórico</h4>
            {historico.length === 0 ? <p className="text-sm text-muted-foreground">Sem lançamentos.</p> : (
              <ul className="divide-y rounded-md border text-sm">
                {historico.map((p) => {
                  const t = treinoPor.get(p.treinamento_id);
                  const venc = t && p.presenca === "presente" ? vencimentoDe(p, t) : null;
                  return (
                    <li key={p.id} className="flex flex-wrap items-center gap-2 p-2">
                      <span className="min-w-0 flex-1">
                        {t?.nome ?? "—"} · {fmtData(p.data_conclusao)}
                        <span className="block text-xs text-muted-foreground">
                          {p.presenca === "ausente" ? `Ausente — ${p.justificativa}` : `Presente${venc ? ` · validade ${fmtData(venc)}` : ""}${p.carga_horaria_h ? ` · ${fmtHoras(p.carga_horaria_h)}` : ""}`}
                          {p.origem === "importacao" && ` · importado${p.fonte ? ` de ${p.fonte}` : ""}`}
                        </span>
                      </span>
                      {p.presenca === "ausente" && <Badge variant="outline">Falta</Badge>}
                      {p.certificado_path && <Button size="icon" variant="ghost" aria-label="Abrir certificado" onClick={() => abrir(p.certificado_path!)}><Paperclip className="h-4 w-4" /></Button>}
                      <Button size="icon" variant="ghost" aria-label="Excluir lançamento" onClick={() => excluir(p)}><Trash2 className="h-4 w-4" /></Button>
                    </li>
                  );
                })}
              </ul>
            )}

            {dispensasDele.length > 0 && (
              <>
                <h4 className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Dispensas</h4>
                <ul className="divide-y rounded-md border text-sm">
                  {dispensasDele.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center gap-2 p-2">
                      <span className="min-w-0 flex-1">
                        {treinoPor.get(x.treinamento_id)?.nome} · {x.motivo}
                        <span className="block text-xs text-muted-foreground">Aprovada por {x.aprovado_por_nome ?? "—"} em {fmtData(x.aprovado_em)}{x.valida_ate && ` · até ${fmtData(x.valida_ate)}`}{x.revogada_em && ` · revogada em ${fmtData(x.revogada_em)}: ${x.revogacao_motivo}`}</span>
                      </span>
                      {!x.revogada_em && podeDispensar && <Button size="sm" variant="ghost" onClick={() => revogar(x.id)}><Undo2 className="mr-1 h-3.5 w-3.5" />Revogar</Button>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
        {lancar && linha && <ParticipacaoDialog colaboradorId={linha.c.id} colaboradorNome={linha.c.nome} treinos={d.treinos} treinoInicial={lancar.treino} onClose={() => setLancar(null)} />}
        {dispensar && linha && <DispensaDialog colaboradorId={linha.c.id} colaboradorNome={linha.c.nome} treino={dispensar} onClose={() => setDispensar(null)} />}
      </SheetContent>
    </Sheet>
  );
}
