import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useContratos } from "@/components/sgg/shared";
import { NivelBadge, alertasDaEscala, horarioTexto, jornadaTexto, useColaboradores } from "@/components/escala/shared";
import { PADROES, nivelMaximo, regraDoPadrao, folgasPadrao, SEMANA_CURTA } from "@/lib/escala";
import { casarContrato, lerEscalas, norm, type EscalaImport } from "@/lib/escala-import";
import { abasDoExcel } from "@/lib/escala-excel";
import { hojeIso } from "@/lib/billing-status";

export const Route = createFileRoute("/_app/escalas/importar")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Importar escalas da planilha | Norauto" },
      { name: "description", content: "Leia a escala mensal colorida ou o quadro operacional e reconheça o padrão de cada motorista." },
      { property: "og:title", content: "Importar escalas | Norauto" },
      { property: "og:description", content: "Reconhecimento automático de 5x2, 6x1, 4x4, 1x1 e revezamentos a partir da planilha." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Linha = EscalaImport & { ok: boolean };
const pad = (n: number) => String(n).padStart(2, "0");

function Page() {
  const contratos = useContratos();
  const colabs = useColaboradores();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [arquivo, setArquivo] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [mesRef, setMesRef] = useState<{ mes: number; ano: number } | null>(null);
  const [mapaContrato, setMapaContrato] = useState<Record<string, string>>({});
  const [inicio, setInicio] = useState(() => `${hojeIso().slice(0, 7)}-01`);
  const [lendo, setLendo] = useState(false);
  const [gravando, setGravando] = useState(false);

  async function ler(file: File) {
    if (/\.ods$/i.test(file.name)) {
      toast.error("Arquivo .ods: abra no LibreOffice/Excel e salve como .xlsx para importar.");
      return;
    }
    setLendo(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const hoje = hojeIso();
      const r = lerEscalas(abasDoExcel(wb as never), Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), file.name);
      setArquivo(file.name);
      setLinhas(r.linhas.map((l) => ({ ...l, ok: l.motorista !== "A definir" || !!l.placa })));
      setAvisos(r.avisos);
      setMesRef({ mes: r.mes, ano: r.ano });
      setInicio(`${r.ano}-${pad(r.mes)}-01`);
      const m: Record<string, string> = {};
      for (const g of new Set(r.linhas.map((l) => l.grupo))) {
        const c = casarContrato(g, contratos.data ?? []);
        if (c) m[g] = c.id;
      }
      setMapaContrato(m);
    } catch (e) {
      toast.error(`Não consegui ler a planilha: ${(e as Error).message}`);
    } finally {
      setLendo(false);
    }
  }

  // casa grupos com contratos também quando a lista de contratos chega depois da leitura
  useEffect(() => {
    if (!contratos.data || !linhas.length) return;
    setMapaContrato((m) => {
      const n = { ...m };
      for (const g of new Set(linhas.map((l) => l.grupo))) {
        if (n[g]) continue;
        const c = casarContrato(g, contratos.data);
        if (c) n[g] = c.id;
      }
      return n;
    });
  }, [contratos.data, linhas]);

  const grupos = useMemo(() => {
    const m = new Map<string, { l: Linha; i: number }[]>();
    linhas.forEach((l, i) => m.set(l.grupo, [...(m.get(l.grupo) ?? []), { l, i }]));
    return [...m.entries()];
  }, [linhas]);
  const marcadas = linhas.filter((l) => l.ok);
  const semContrato = [...new Set(marcadas.filter((l) => !mapaContrato[l.grupo]).map((l) => l.grupo))];

  const upd = (i: number, p: Partial<Linha>) => setLinhas((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));

  async function gravar() {
    if (semContrato.length) return toast.error(`Escolha o contrato de: ${semContrato.join(", ")}.`);
    setGravando(true);
    const porNome = new Map((colabs.data ?? []).map((c) => [norm(c.nome), c]));
    const acharColab = (nome: string) => {
      const n = norm(nome);
      return porNome.get(n) ?? (colabs.data ?? []).find((c) => n.length >= 5 && norm(c.nome).startsWith(n + " "));
    };
    const rows = marcadas.map((l) => {
      const c = acharColab(l.motorista);
      return {
        contract_id: mapaContrato[l.grupo], colaborador_id: c?.id ?? null, motorista: l.motorista, funcao: c?.funcao || "Motorista",
        veiculo: l.veiculo, placa: l.placa, rota: l.rota, tipo: l.tipo, padrao: l.padrao, data_base: l.data_base, folgas_semana: l.folgas_semana,
        horarios: l.horarios as unknown as Json, convencao_coletiva: false, inicio, observacoes: `Importada de ${arquivo}${l.declarado && l.declarado !== l.padrao ? ` (planilha dizia ${l.declarado.toUpperCase()})` : ""}.`,
      };
    });
    const { error } = await supabase.from("escalas").insert(rows);
    setGravando(false);
    if (error) return toast.error(error.message);
    toast.success(`${rows.length} escala(s) gravada(s).`);
    qc.invalidateQueries({ queryKey: ["escalas"] });
    navigate({ to: "/escalas" });
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <FileSpreadsheet className="h-8 w-8 text-primary" />
          <div className="min-w-64 flex-1">
            <p className="font-semibold">Planilha de escala (.xlsx)</p>
            <p className="text-sm text-muted-foreground">Aceita a escala mensal colorida (verde = trabalho, vermelho/azul = folga), o mapa de horários e o quadro operacional com TURNO/REGIME. Arquivos .ods: salve como .xlsx antes.</p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            <Upload className="h-4 w-4" />{lendo ? "Lendo…" : "Escolher arquivo"}
            <input type="file" accept=".xlsx,.xlsm,.ods" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) ler(f); e.target.value = ""; }} />
          </label>
        </div>
        {avisos.map((a) => <p key={a} className="mt-2 rounded-md bg-warning/20 p-2 text-sm">{a}</p>)}
      </Card>

      {!!linhas.length && (
        <>
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <p className="text-sm"><b>{arquivo}</b> · {linhas.length} linha(s) lida(s){mesRef && <> · grade de {pad(mesRef.mes)}/{mesRef.ano}</>}</p>
            <div className="flex items-center gap-2 text-sm">Valer a partir de <Input type="date" className="w-40" value={inicio} onChange={(e) => setInicio(e.target.value)} /></div>
            <Button className="ml-auto" disabled={gravando || !marcadas.length} onClick={gravar}>{gravando ? "Gravando…" : `Gravar ${marcadas.length} escala(s)`}</Button>
          </Card>
          {grupos.map(([g, ls]) => (
            <Card key={g} className="p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <p className="font-semibold">{g}</p>
                <span className="text-sm text-muted-foreground">→</span>
                <Select value={mapaContrato[g] ?? ""} onValueChange={(v) => setMapaContrato((m) => ({ ...m, [g]: v }))}>
                  <SelectTrigger className="w-96"><SelectValue placeholder="Escolha o contrato deste grupo" /></SelectTrigger>
                  <SelectContent>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent>
                </Select>
                {!mapaContrato[g] && <Badge variant="outline">Sem contrato</Badge>}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-muted-foreground"><th className="p-1" /><th className="p-1">Motorista</th><th className="p-1">Veículo</th><th className="p-1">Planilha</th><th className="p-1">Padrão reconhecido</th><th className="p-1">Horário</th><th className="p-1">Lei</th></tr></thead>
                  <tbody>
                    {ls.map(({ l, i }) => {
                      const r = regraDoPadrao(l.padrao);
                      const al = alertasDaEscala({ ...l, convencao_coletiva: false, inicio: null, fim: null }).filter((a) => a.nivel !== "info");
                      return (
                        <tr key={i} className="border-t border-border">
                          <td className="p-1"><Checkbox checked={l.ok} onCheckedChange={(v) => upd(i, { ok: !!v })} aria-label={`Importar ${l.motorista}`} /></td>
                          <td className="p-1 font-medium">{l.motorista}<div className="max-w-64 truncate text-xs font-normal text-muted-foreground">{l.rota}</div></td>
                          <td className="whitespace-nowrap p-1 text-xs">{l.veiculo ?? "—"} <span className="font-mono">{l.placa}</span></td>
                          <td className="p-1 text-xs">{l.declarado?.toUpperCase() ?? "—"}</td>
                          <td className="p-1">
                            <div className="flex items-center gap-2">
                              <Select value={l.padrao} onValueChange={(p) => upd(i, { padrao: p, folgas_semana: folgasPadrao(regraDoPadrao(p)) })}>
                                <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  {PADROES.map((p) => <SelectItem key={p.padrao} value={p.padrao}>{p.padrao === "sob_demanda" ? "Sob demanda" : p.padrao}</SelectItem>)}
                                  {!PADROES.some((p) => p.padrao === l.padrao) && <SelectItem value={l.padrao}>{l.padrao}</SelectItem>}
                                </SelectContent>
                              </Select>
                              <span className="text-xs text-muted-foreground">
                                {r.tipo === "semanal" && l.folgas_semana.length ? `folga ${l.folgas_semana.map((w) => SEMANA_CURTA[w]).join("/")}` : r.tipo === "ciclo" ? `ciclo desde ${l.data_base.split("-").reverse().join("/")}` : ""}
                                {l.reconhecido && l.sequencia.length > 0 && <> · {Math.round(l.reconhecido.aderencia * 100)}% igual à grade{l.reconhecido.divergencias.length ? ` (${l.reconhecido.divergencias.length} dia(s) fora do padrão)` : ""}</>}
                              </span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap p-1 text-xs">{horarioTexto(l.horarios)}{l.horarios.length ? ` · ${jornadaTexto(l.horarios)}` : ""}</td>
                          <td className="p-1" title={al.map((a) => a.titulo).join("\n")}><NivelBadge nivel={nivelMaximo(al)} n={al.length} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
