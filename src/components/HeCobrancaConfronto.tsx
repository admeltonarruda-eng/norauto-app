import { useMemo, useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ExportMenu } from "@/components/ExportMenu";
import type { ExportColumn } from "@/lib/export-report";
import { round3 } from "@/lib/round";
import type { HeCoberturaLinha } from "@/lib/he-audit.functions";

const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

/** Normaliza "dez/23", "DEZ/2023", "12/2023" → "DEZ/2023". */
function normComp(raw: string): string | null {
  const s = raw.trim().toUpperCase().replace(/\./g, "");
  let m = /^([A-Z]{3})[\/\-\s]?(\d{2,4})$/.exec(s);
  if (m) {
    const idx = MESES.indexOf(m[1]);
    if (idx < 0) return null;
    let ano = parseInt(m[2], 10);
    if (ano < 100) ano += 2000;
    return `${MESES[idx]}/${ano}`;
  }
  m = /^(\d{1,2})[\/\-](\d{2,4})$/.exec(s);
  if (m) {
    const mes = parseInt(m[1], 10);
    let ano = parseInt(m[2], 10);
    if (ano < 100) ano += 2000;
    if (mes >= 1 && mes <= 12) return `${MESES[mes - 1]}/${ano}`;
  }
  return null;
}

const toNum = (raw: string): number => {
  const neg = /^-|^\(/.test(raw.trim());
  const clean = raw.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", ".");
  const n = Number(clean.replace(/-/g, ""));
  if (!isFinite(n)) return 0;
  return neg ? -n : n;
};

export interface CobrancaLinha {
  competencia: string;
  pago: number;
  real: number;
  rotulo: string;
}

/** Extrai linhas "competência | valor pago | valor real | status" de um texto colado. */
export function parseCobranca(text: string): CobrancaLinha[] {
  const out: CobrancaLinha[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = line.split(/\t|\s{2,}|;/).map((c) => c.trim()).filter(Boolean);
    const tokens = cells.length >= 3 ? cells : line.trim().split(/\s+/);
    const comp = normComp(tokens[0] ?? "");
    if (!comp) continue;
    const nums = line
      .slice((tokens[0] ?? "").length)
      .match(/-?R?\$?\s*-?\d[\d.,]*/g)
      ?.map(toNum) ?? [];
    if (nums.length < 2) continue;
    const rotulo = (line.match(/REEMBOLSO\s+[A-ZÇÃÕ]+/i)?.[0] ?? "").toUpperCase();
    out.push({ competencia: comp, pago: round3(nums[0]), real: round3(nums[1]), rotulo });
  }
  return out;
}

const COLS: ExportColumn[] = [
  { header: "Competência", key: "competencia" },
  { header: "Status medição", key: "status" },
  { header: "Itens medição", key: "itensMedicao", align: "right" },
  { header: "Itens HE", key: "itensHe", align: "right" },
  { header: "HE no sistema", key: "heLancado", align: "right" },
  { header: "HE correto (QQP)", key: "heCorreto", align: "right" },
  { header: "Pago (contratada)", key: "cobPago", align: "right" },
  { header: "Real (contratada)", key: "cobReal", align: "right" },
  { header: "Dif. cobrada", key: "difCobrada", align: "right" },
  { header: "Dif. sistema", key: "difSistema", align: "right" },
  { header: "Gap de base", key: "gapBase", align: "right" },
  { header: "Origem da diferença", key: "origem" },
];

const PEND_COLS: ExportColumn[] = [
  { header: "Competência", key: "competencia" },
  { header: "Situação", key: "situacao" },
  { header: "Origem", key: "origem" },
  { header: "Tratativa", key: "acao" },
  { header: "Pago (contratada)", key: "cobPago", align: "right" },
  { header: "Real (contratada)", key: "cobReal", align: "right" },
  { header: "Gap de base", key: "gapBase", align: "right" },
  { header: "Valor pendente", key: "pendente", align: "right" },
];

const SITUACAO_LABEL: Record<"ok" | "pagar" | "recuperar" | "bloqueado", string> = {
  ok: "Conciliado",
  pagar: "Falta pagar",
  recuperar: "Pago a mais",
  bloqueado: "Bloqueado — sem base",
};

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" | "blue" }) {
  return (
    <div className="rounded-lg border bg-card p-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <p
        className={`text-base font-bold tabular-nums ${
          tone === "bad" ? "text-destructive" : tone === "blue" ? "text-blue-600" : tone === "good" ? "text-emerald-600" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}


export function HeCobrancaConfronto({
  contractId,
  cobertura,
}: {
  contractId: string;
  cobertura: HeCoberturaLinha[];
}) {
  const storageKey = `he-cobranca:${contractId}`;
  const [text, setText] = useState("");

  useEffect(() => {
    try {
      setText(localStorage.getItem(storageKey) ?? "");
    } catch {
      /* ignore */
    }
  }, [storageKey]);

  const save = (v: string) => {
    setText(v);
    try {
      localStorage.setItem(storageKey, v);
    } catch {
      /* ignore */
    }
  };

  const cobrado = useMemo(() => {
    const map = new Map<string, CobrancaLinha>();
    for (const l of parseCobranca(text)) map.set(l.competencia, l);
    return map;
  }, [text]);

  const rows = useMemo(() => {
    const comps = new Set<string>([...cobertura.map((c) => c.competencia), ...cobrado.keys()]);
    const byComp = new Map(cobertura.map((c) => [c.competencia, c]));
    const ord = (c: string) => {
      const [m, a] = c.split("/");
      return `${a}-${String(MESES.indexOf(m) + 1).padStart(2, "0")}`;
    };
    return [...comps]
      .sort((a, b) => ord(a).localeCompare(ord(b)))
      .map((competencia) => {
        const sys = byComp.get(competencia);
        const cob = cobrado.get(competencia);
        const heLancado = sys?.heLancado ?? 0;
        const heCorreto = sys?.heCorreto ?? 0;
        const cobPago = cob?.pago ?? null;
        const cobReal = cob?.real ?? null;
        const difCobrada = cob ? round3(cob.real - cob.pago) : null;
        const difSistema = sys ? round3(heCorreto - heLancado) : null;
        const gapBase = cobPago != null && sys ? round3(cobPago - heLancado) : null;

        let origem = "Conciliado";
        let acao = "Nada a tratar — valores conciliados.";
        let situacao: "ok" | "pagar" | "recuperar" | "bloqueado" = "ok";
        if (!sys) {
          origem = "Competência não existe no sistema — criar medição";
          acao = "Criar a medição desta competência e importar os lançamentos antes de qualquer pagamento.";
          situacao = "bloqueado";
        } else if (sys.itensMedicao === 0) {
          origem = "Medição sem lançamentos importados no sistema";
          acao = "Importar o BM/medição da competência (aba Medições) para gerar a base de conferência.";
          situacao = "bloqueado";
        } else if (sys.itensHe === 0) {
          origem = "Medição sem linhas de HE lançadas";
          acao = "Lançar as linhas de hora extra da competência com data e centro de custo.";
          situacao = "bloqueado";
        } else if (gapBase != null && Math.abs(gapBase) > 0.5) {
          origem = "Base de pagamento divergente — medição incompleta no sistema";
          acao = "Solicitar a memória de cálculo da contratada e completar a medição; só então liberar o ajuste.";
          situacao = "bloqueado";
        } else if (cobReal != null && Math.abs(round3(cobReal - heCorreto)) > 0.5) {
          origem = "Critério de cálculo da contratada difere do preço/percentual da QQP";
          acao = "Prevalece a QQP: notificar a contratada e pagar pelo valor correto apurado pelo sistema.";
          situacao = heCorreto - heLancado > 0 ? "pagar" : "recuperar";
        } else if (difSistema != null && Math.abs(difSistema) > 0.5) {
          origem = "Divergência interna de HE (ver auditoria)";
          acao =
            difSistema > 0
              ? "Corrigir os lançamentos (botão Corrigir) e pagar a diferença na próxima medição."
              : "Corrigir os lançamentos e abater o valor pago a mais no próximo pagamento.";
          situacao = difSistema > 0 ? "pagar" : "recuperar";
        } else if (difCobrada != null && Math.abs(difCobrada) > 0.5) {
          origem = "Diferença apontada apenas pela contratada";
          acao = "Sistema e QQP conferem: pedir detalhamento item a item da diferença cobrada.";
          situacao = "bloqueado";
        }

        // Valor pendente reconhecido pelo sistema (só quando a base confere).
        const pendente = situacao === "pagar" || situacao === "recuperar" ? (difSistema ?? 0) : 0;

        return {
          competencia,
          status: sys?.status ?? "—",
          itensMedicao: sys?.itensMedicao ?? 0,
          itensHe: sys?.itensHe ?? 0,
          heLancado,
          heCorreto,
          cobPago,
          cobReal,
          difCobrada,
          difSistema,
          gapBase,
          origem,
          acao,
          situacao,
          pendente,
        };
      });
  }, [cobertura, cobrado]);


  const tot = useMemo(
    () =>
      rows.reduce(
        (a, r) => ({
          heLancado: round3(a.heLancado + r.heLancado),
          heCorreto: round3(a.heCorreto + r.heCorreto),
          cobPago: round3(a.cobPago + (r.cobPago ?? 0)),
          cobReal: round3(a.cobReal + (r.cobReal ?? 0)),
          difCobrada: round3(a.difCobrada + (r.difCobrada ?? 0)),
          difSistema: round3(a.difSistema + (r.difSistema ?? 0)),
          gapBase: round3(a.gapBase + (r.gapBase ?? 0)),
        }),
        { heLancado: 0, heCorreto: 0, cobPago: 0, cobReal: 0, difCobrada: 0, difSistema: 0, gapBase: 0 },
      ),
    [rows],
  );

  const semDados = rows.filter((r) => r.cobPago != null && (r.itensMedicao === 0 || r.itensHe === 0));

  /** Pendências = tudo que exige tratativa (pagar, recuperar ou desbloquear). */
  const pendencias = useMemo(() => rows.filter((r) => r.situacao !== "ok"), [rows]);

  const plano = useMemo(() => {
    let aPagar = 0, aRecuperar = 0, bloqueadas = 0;
    for (const r of pendencias) {
      if (r.situacao === "pagar") aPagar = round3(aPagar + Math.abs(r.pendente));
      else if (r.situacao === "recuperar") aRecuperar = round3(aRecuperar + Math.abs(r.pendente));
      else bloqueadas += 1;
    }
    return { aPagar, aRecuperar, bloqueadas, liquido: round3(aPagar - aRecuperar) };
  }, [pendencias]);


  return (
    <div className="space-y-3 rounded-lg border p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">Confronto com a cobrança da contratada</h4>
          <p className="text-xs text-muted-foreground">
            Cole a planilha da contratada (competência · valor pago · valor real) para identificar de onde vêm as
            diferenças mensais de horas.
          </p>
        </div>
        {rows.some((r) => r.cobPago != null) && (
          <ExportMenu
            cliente={{ contractId }}
            filename="he-confronto-cobranca"
            title="Horas extras — confronto com a cobrança da contratada"
            columns={COLS}
            rows={rows.map((r) => ({
              ...r,
              heLancado: fmt(r.heLancado),
              heCorreto: fmt(r.heCorreto),
              cobPago: r.cobPago == null ? "—" : fmt(r.cobPago),
              cobReal: r.cobReal == null ? "—" : fmt(r.cobReal),
              difCobrada: r.difCobrada == null ? "—" : fmt(r.difCobrada),
              difSistema: r.difSistema == null ? "—" : fmt(r.difSistema),
              gapBase: r.gapBase == null ? "—" : fmt(r.gapBase),
            }))}
          />
        )}
      </div>

      <Textarea
        rows={4}
        value={text}
        onChange={(e) => save(e.target.value)}
        placeholder={"dez/23\t8.639,08\t12.286,43\njan/24\t9.209,71\t10.023,78"}
        className="font-mono text-xs"
      />
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="secondary">{cobrado.size} competência(s) lida(s)</Badge>
        {text && (
          <Button size="sm" variant="ghost" onClick={() => save("")}>
            Limpar
          </Button>
        )}
      </div>

      {semDados.length > 0 && (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
          {semDados.length} competência(s) cobrada(s) sem lançamentos no sistema (
          {semDados.map((r) => r.competencia).join(", ")}). Enquanto essas medições não forem importadas, a diferença
          apontada pela contratada não pode ser validada pelo sistema.
        </p>
      )}

      {/* Indicadores da tratativa */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label="Falta pagar (validado)" value={fmt(plano.aPagar)} tone={plano.aPagar > 0.005 ? "blue" : "good"} />
        <Kpi label="A recuperar (pago a mais)" value={fmt(plano.aRecuperar)} tone={plano.aRecuperar > 0.005 ? "bad" : "good"} />
        <Kpi
          label={plano.liquido >= 0 ? "Líquido a pagar" : "Líquido a abater"}
          value={fmt(Math.abs(plano.liquido))}
          tone={Math.abs(plano.liquido) > 0.005 ? (plano.liquido > 0 ? "blue" : "bad") : "good"}
        />
        <Kpi label="Bloqueadas (sem base)" value={String(plano.bloqueadas)} tone={plano.bloqueadas ? "bad" : "good"} />
      </div>

      {/* Relatório de pendências e tratativa */}
      <div className="space-y-2 rounded-md border bg-muted/30 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h5 className="text-xs font-semibold uppercase tracking-wider">
            Relatório de pendências ({pendencias.length})
          </h5>
          <ExportMenu
            cliente={{ contractId }}
            filename="he-pendencias-tratativa"
            title="Horas extras — pendências e tratativa"
            columns={PEND_COLS}
            rows={pendencias.map((r) => ({
              competencia: r.competencia,
              situacao: SITUACAO_LABEL[r.situacao],
              origem: r.origem,
              acao: r.acao,
              cobPago: r.cobPago == null ? "—" : fmt(r.cobPago),
              cobReal: r.cobReal == null ? "—" : fmt(r.cobReal),
              gapBase: r.gapBase == null ? "—" : fmt(r.gapBase),
              pendente: fmt(r.pendente),
            }))}
          />
        </div>
        {pendencias.length === 0 ? (
          <p className="text-xs text-emerald-600">Nenhuma pendência: cobrança, medição e QQP conciliadas.</p>
        ) : (
          <ol className="space-y-1 text-xs">
            {pendencias.map((r) => (
              <li key={`p-${r.competencia}`} className="flex flex-wrap items-baseline gap-2">
                <Badge variant={r.situacao === "bloqueado" ? "outline" : "secondary"}>{SITUACAO_LABEL[r.situacao]}</Badge>
                <span className="font-medium">{r.competencia}</span>
                <span className="text-muted-foreground">{r.acao}</span>
                {Math.abs(r.pendente) > 0.005 && (
                  <span className={r.pendente > 0 ? "font-medium text-blue-600" : "font-medium text-destructive"}>
                    {fmt(r.pendente)}
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          <strong>Como tratar:</strong> 1) desbloqueie as competências sem base (importe a medição / lance a HE com data
          e CC); 2) rode <em>Analisar todas as medições</em> e use <em>Corrigir lançamentos</em> para alinhar percentual
          (domingo/feriado 100%, demais 50%) e preço da QQP; 3) para diferenças de critério, prevalece a QQP — notifique
          a contratada; 4) o valor <em>Líquido a pagar</em> entra como complemento na próxima medição e o{" "}
          <em>Líquido a abater</em> como glosa do pago a mais.
        </p>
      </div>



      <div className="-mx-3 overflow-x-auto sm:mx-0">
        <Table className="min-w-[1040px]">
          <TableHeader>
            <TableRow>
              <TableHead>Competência</TableHead>
              <TableHead className="text-right">Itens</TableHead>
              <TableHead className="text-right">Itens HE</TableHead>
              <TableHead className="text-right">HE sistema</TableHead>
              <TableHead className="text-right">HE correto (QQP)</TableHead>
              <TableHead className="text-right">Pago (contratada)</TableHead>
              <TableHead className="text-right">Real (contratada)</TableHead>
              <TableHead className="text-right">Dif. cobrada</TableHead>
              <TableHead className="text-right">Gap de base</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Origem da diferença</TableHead>

            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.competencia} className={r.itensHe === 0 && r.cobPago != null ? "bg-destructive/5" : ""}>
                <TableCell className="whitespace-nowrap font-medium">{r.competencia}</TableCell>
                <TableCell className="text-right">{r.itensMedicao}</TableCell>
                <TableCell className="text-right">{r.itensHe}</TableCell>
                <TableCell className="whitespace-nowrap text-right">{fmt(r.heLancado)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">{fmt(r.heCorreto)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">{r.cobPago == null ? "—" : fmt(r.cobPago)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">{r.cobReal == null ? "—" : fmt(r.cobReal)}</TableCell>
                <TableCell
                  className={`whitespace-nowrap text-right font-medium ${
                    r.difCobrada == null
                      ? ""
                      : Math.abs(r.difCobrada) < 0.005
                        ? "text-emerald-600"
                        : r.difCobrada > 0
                          ? "text-blue-600"
                          : "text-destructive"
                  }`}
                >
                  {r.difCobrada == null ? "—" : fmt(r.difCobrada)}
                </TableCell>
                <TableCell
                  className={`whitespace-nowrap text-right ${
                    r.gapBase == null ? "" : Math.abs(r.gapBase) < 0.5 ? "text-emerald-600" : "text-destructive"
                  }`}
                >
                  {r.gapBase == null ? "—" : fmt(r.gapBase)}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <Badge variant={r.situacao === "bloqueado" ? "outline" : r.situacao === "ok" ? "secondary" : "default"}>
                    {SITUACAO_LABEL[r.situacao]}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs">{r.origem}</TableCell>

              </TableRow>
            ))}
            {rows.some((r) => r.cobPago != null) && (
              <TableRow className="font-semibold">
                <TableCell>Total</TableCell>
                <TableCell />
                <TableCell />
                <TableCell className="whitespace-nowrap text-right">{fmt(tot.heLancado)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">{fmt(tot.heCorreto)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">{fmt(tot.cobPago)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">{fmt(tot.cobReal)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">{fmt(tot.difCobrada)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">{fmt(tot.gapBase)}</TableCell>
                <TableCell />
                <TableCell />

              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        <strong>Dif. cobrada</strong> = valor real − valor pago informado pela contratada. <strong>Gap de base</strong> =
        valor pago informado − HE lançada no sistema; quando ≠ 0, a base usada pela contratada não corresponde ao que
        está registrado na medição (medição incompleta, itens fora do sistema ou outra rubrica).
      </p>
    </div>
  );
}
