import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BookOpenCheck, Sparkles, Check, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { sugerirFichasPorIa, decidirFicha } from "@/lib/frota-ficha-tecnica.functions";
import { classificarConsumo, consumoReal, modeloChave, type ClasseConsumo } from "@/lib/frota-ficha-tecnica";

export const Route = createFileRoute("/_app/revisao-preco/fichas")({
  head: () => ({ meta: [
    { title: "Ficha técnica da frota — tanque e consumo | Norauto" },
    { name: "description", content: "Tanque e consumo Inmetro por modelo, comparados ao consumo real do histórico." },
    { property: "og:title", content: "Ficha técnica da frota | Norauto" },
    { property: "og:description", content: "Tanque e consumo Inmetro por modelo × consumo real." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

type Ficha = { id: string; modelo_chave: string; modelo_texto: string; tanque_l: number | null; consumo_cidade_km_l: number | null;
  consumo_estrada_km_l: number | null; combustivel: string | null; fonte: string | null; situacao: string };
const COR: Record<ClasseConsumo, string> = {
  excelente: "bg-success/15 text-success border-success/30", regular: "bg-warning/15 text-warning border-warning/30",
  ruim: "bg-destructive/15 text-destructive border-destructive/30", sem_base: "bg-muted text-muted-foreground",
};
const ROT: Record<ClasseConsumo, string> = { excelente: "Excelente", regular: "Regular", ruim: "Ruim", sem_base: "Sem base" };
const n1 = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

async function paginar<T>(q: (de: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) { const { data, error } = await q(de); if (error) throw error; out.push(...(data ?? [])); if (!data || data.length < 1000) break; }
  return out;
}

function Pagina() {
  const qc = useQueryClient();
  const sugerir = useServerFn(sugerirFichasPorIa), decidir = useServerFn(decidirFicha);
  const [ocupado, setOcupado] = useState(false);
  const dados = useQuery({ queryKey: ["frota-fichas"], queryFn: async () => {
    const [fichas, veics, abast] = await Promise.all([
      paginar<Ficha>((de) => supabase.from("frota_ficha_tecnica").select("*").order("modelo_texto").range(de, de + 999)),
      paginar<{ placa: string; modelo: string | null }>((de) => supabase.from("manut_veiculos").select("placa, modelo").range(de, de + 999)),
      paginar<{ placa: string | null; km: number | null; litros: number | null; km_suspeito: boolean | null }>((de) =>
        supabase.from("frota_abastecimentos").select("placa, km, litros, km_suspeito").range(de, de + 999) as never),
    ]);
    const porPlaca = new Map<string, typeof abast>();
    for (const a of abast) { const p = (a.placa ?? "").replace(/\W/g, "").toUpperCase(); if (!p) continue; (porPlaca.get(p) ?? porPlaca.set(p, []).get(p)!).push(a); }
    const porModelo = new Map<string, { placas: number; real: number[] }>();
    for (const v of veics) {
      const k = modeloChave(v.modelo); if (!k) continue;
      const m = porModelo.get(k) ?? { placas: 0, real: [] }; m.placas++;
      const r = consumoReal(porPlaca.get(v.placa.replace(/\W/g, "").toUpperCase()) ?? []).kmL; if (r != null && r < 80) m.real.push(r);
      porModelo.set(k, m);
    }
    return { fichas, porModelo, semFicha: [...porModelo.keys()].filter((k) => !fichas.some((f) => f.modelo_chave === k)).length };
  } });

  async function pesquisar() {
    setOcupado(true);
    try { const r = await sugerir({ data: { limite: 10 } }); toast.success(`${r.gravados} modelos pesquisados. Faltam ${r.restantes}.`); qc.invalidateQueries({ queryKey: ["frota-fichas"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setOcupado(false); }
  }
  async function marcar(id: string, situacao: "aprovado" | "rejeitado") {
    try { await decidir({ data: { id, situacao } }); qc.invalidateQueries({ queryKey: ["frota-fichas"] }); } catch (e) { toast.error((e as Error).message); }
  }

  async function aprovarTodas() {
    const ids = (dados.data?.fichas ?? []).filter((f) => f.situacao === "sugerido" && f.tanque_l != null).map((f) => f.id);
    if (!ids.length) return;
    setOcupado(true);
    try { for (const id of ids) await decidir({ data: { id, situacao: "aprovado" } }); toast.success(`${ids.length} fichas aprovadas.`); }
    catch (e) { toast.error((e as Error).message); } finally { setOcupado(false); qc.invalidateQueries({ queryKey: ["frota-fichas"] }); }
  }
  const pendAprov = (dados.data?.fichas ?? []).filter((f) => f.situacao === "sugerido" && f.tanque_l != null).length;
  return (
    <PaginaInterna titulo="Ficha técnica da frota" icone={BookOpenCheck}
      descricao="Tanque e consumo Inmetro por modelo (pesquisa por IA, vale só após aprovação) comparados ao consumo real do histórico. Verde ≥ 95% do Inmetro, amarelo 80–95%, vermelho < 80%.">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button onClick={pesquisar} disabled={ocupado}><Sparkles className="mr-2 h-4 w-4" />{ocupado ? "Pesquisando…" : "Pesquisar próximos 10 modelos"}</Button>
        {pendAprov > 0 && <Button variant="outline" onClick={aprovarTodas} disabled={ocupado}><Check className="mr-2 h-4 w-4" />Aprovar {pendAprov} sugeridas com tanque</Button>}
        <span className="text-sm text-muted-foreground">{dados.data ? `${dados.data.semFicha} modelos ainda sem ficha` : "Carregando…"}</span>
      </div>
      {dados.error && <p className="text-destructive text-sm">Não foi possível carregar as fichas.</p>}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left"><tr>
            <th className="p-2">Modelo</th><th className="p-2">Placas</th><th className="p-2">Tanque (L)</th><th className="p-2">Inmetro cidade/estrada</th>
            <th className="p-2">Real (histórico)</th><th className="p-2">Avaliação</th><th className="p-2">Fonte</th><th className="p-2">Situação</th>
          </tr></thead>
          <tbody>
            {(dados.data?.fichas ?? []).map((f) => {
              const m = dados.data!.porModelo.get(f.modelo_chave);
              const real = m && m.real.length ? m.real.sort((a, b) => a - b)[Math.floor(m.real.length / 2)]! : null;
              const ref = f.consumo_cidade_km_l != null && f.consumo_estrada_km_l != null ? (f.consumo_cidade_km_l + f.consumo_estrada_km_l) / 2 : f.consumo_cidade_km_l ?? f.consumo_estrada_km_l;
              const c = classificarConsumo(real, ref);
              return (
                <tr key={f.id} className="border-t">
                  <td className="p-2 font-medium">{f.modelo_texto}</td>
                  <td className="p-2">{m?.placas ?? 0}</td>
                  <td className="p-2">{n1(f.tanque_l)}</td>
                  <td className="p-2">{n1(f.consumo_cidade_km_l)} / {n1(f.consumo_estrada_km_l)}</td>
                  <td className="p-2">{n1(real)}{m?.real.length ? <span className="text-muted-foreground"> ({m.real.length} placas)</span> : null}</td>
                  <td className="p-2"><Badge variant="outline" className={COR[c.classe]}>{ROT[c.classe]}{c.razao != null ? ` ${Math.round(c.razao * 100)}%` : ""}</Badge></td>
                  <td className="p-2 text-xs text-muted-foreground">{f.fonte ?? "—"}</td>
                  <td className="p-2">
                    {f.situacao === "sugerido" ? (
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" onClick={() => marcar(f.id, "aprovado")} aria-label="Aprovar"><Check className="h-4 w-4" /></Button>
                        <Button size="sm" variant="ghost" onClick={() => marcar(f.id, "rejeitado")} aria-label="Rejeitar"><X className="h-4 w-4" /></Button>
                      </div>
                    ) : <Badge variant={f.situacao === "aprovado" ? "default" : "secondary"}>{f.situacao === "aprovado" ? "Aprovado" : "Rejeitado"}</Badge>}
                  </td>
                </tr>
              );
            })}
            {dados.data && dados.data.fichas.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">Nenhuma ficha ainda. Clique em "Pesquisar próximos 10 modelos".</td></tr>}
          </tbody>
        </table>
      </div>
    </PaginaInterna>
  );
}
