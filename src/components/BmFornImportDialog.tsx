import { useEffect, useMemo, useState, type ReactElement } from "react";
import { confirmar } from "@/components/Confirmar";
import { NativeSelect } from "@/components/ui/native-select";
import { useGlobalBusy, beginGlobalBusy, endGlobalBusy } from "@/lib/global-busy";
import { useServerFn } from "@tanstack/react-start";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { getMeasurementCcHistory } from "@/lib/measurement-cc-history.functions";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Upload, FileSpreadsheet, Download, AlertTriangle, Loader2 } from "lucide-react";
import { BmFornecedorComparacaoDialog } from "@/components/BmFornecedorComparacaoDialog";
import { findSupplierHeader, parseSupplierClosing, type SupplierClosing } from "@/lib/supplier-bm";


const LOTUS_CONTRACT = "4600013141";
const LOTUS_TEMPLATE_URL = "/templates/MODELO_BM_FORNECEDOR_LOTUS_4600013141.xlsx";
const FZ_CONTRACTS = new Set(["4600012767", "4600010857"]); // F. Zero Benefício (4600012767) / Operacional (4600010857)
const BOA_CONTRACTS = new Set(["4600011390"]); // Comércio e Transportes Boa Esperança
const XCARROS_CONTRACTS = new Set(["4600011046"]); // XCARROS - Lucas De Jesus Soares Da Cruz

type TplMode = "default" | "fz_frota" | "fz_despesas" | "boa_passagens" | "xcarros_rides";

type QqpItem = {
  id: string;
  linha: string;
  descricao: string;
  unidade: string;
  preco_unitario: number;
};

type RawRow = Record<string, unknown>;

const norm = (s: string) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const cleanText = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "object") {
    const obj = v as { result?: unknown; text?: unknown; richText?: Array<{ text: string }> };
    if ("richText" in obj && Array.isArray(obj.richText)) return obj.richText.map((t) => t.text).join("").trim();
    if ("text" in obj && obj.text != null) return String(obj.text).trim();
    if ("result" in obj && obj.result != null) return String(obj.result).trim();
  }
  return String(v).trim();
};

const normalizeCcCode = (v: unknown): string => {
  const s = cleanText(v)
    .toUpperCase()
    .replace(/\s+/g, "")
    .split(/[-–—|/]/)[0]
    .trim();
  return s === "-" || s === "—" ? "" : s;
};

const bumpCcCount = (bucket: Map<string, Map<string, number>>, key: string, cc: string) => {
  if (!key || !cc || cc === "—") return;
  const byCc = bucket.get(key) ?? new Map<string, number>();
  byCc.set(cc, (byCc.get(cc) ?? 0) + 1);
  bucket.set(key, byCc);
};

const collapseCcCounts = (bucket: Map<string, Map<string, number>>) =>
  new Map(
    Array.from(bucket.entries())
      .map(([key, counts]) => {
        const best = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
        return best ? ([key, best] as const) : null;
      })
      .filter((entry): entry is readonly [string, string] => !!entry),
  );

const isAdminCc = (cc: string) => /^P11/.test(cc) || cc === "P1200024" || cc === "P3520011";
const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// Busca um item da QQP que melhor corresponda ao MODELO do veículo.
// Estratégia: 1) inclusão direta; 2) maior número de tokens (>=3 chars) em comum.
const findQqpByModelo = <T extends { descricao: string; linha: string; preco_unitario?: number | null }>(
  qqp: T[],
  modelo: string,
): T | undefined => {
  const nm = norm(modelo);
  if (!nm) return undefined;
  const direct = qqp.find((x) => {
    const dq = norm(x.descricao);
    return dq && (dq.includes(nm) || nm.includes(dq));
  });
  if (direct) return direct;
  const tokens = nm.split(" ").filter((t) => t.length >= 3);
  if (tokens.length === 0) return undefined;
  let best: { item: T; score: number } | null = null;
  for (const x of qqp) {
    const dq = norm(x.descricao);
    if (!dq) continue;
    const score = tokens.reduce((acc, t) => acc + (dq.includes(t) ? 1 : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { item: x, score };
  }
  return best && best.score >= Math.min(2, tokens.length) ? best.item : undefined;
};

const toNum = (v: unknown): number => {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return isNaN(v) ? 0 : round3(v);
  let s = cleanText(v);
  if (!s || s === "-" || s === "—") return 0;
  const neg = /^\(.*\)$/.test(s);
  s = s.replace(/[()R$\s]/g, "").replace(/\./g, "").replace(/,/g, ".");
  const n = parseFloat(s);
  if (isNaN(n)) return 0;
  return round3(neg ? -n : n);
};

// Normaliza data para AAAA-MM-DD (aceita Date, "DD/MM/AAAA", "AAAA-MM-DD[ HH:MM]", etc.)
const toDateKey = (v: unknown): string => {
  if (v == null || v === "") return "";
  if (v instanceof Date && !isNaN(v.getTime())) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  }
  const s = cleanText(v);
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (iso) return iso[0];
  const d = new Date(s);
  if (!isNaN(d.getTime())) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return s;
};

// tenta sugerir colunas
const guess = (headers: string[], needles: string[]) => {
  for (const n of needles) {
    const needle = norm(n);
    const i = headers.findIndex((h) => norm(h).includes(needle));
    if (i >= 0) return headers[i];
  }
  return "";
};

const hasAnyHeader = (headers: string[], needles: string[]) =>
  needles.some((n) => {
    const needle = norm(n);
    return headers.some((h) => norm(h).includes(needle));
  });

const inferBoaMode = (_headers: string[], isBoa: boolean): boolean => {
  // Para contratos BOA, SEMPRE usa o fluxo de Passagens Abertas
  // (cada linha = 1 passagem, quantidade é contagem simples por CC).
  return isBoa;
};

const inferFzMode = (headers: string[], fileName: string, isFZ: boolean): TplMode => {
  if (!isFZ) return "default";
  const fileHint = norm(fileName);
  const hasCc = hasAnyHeader(headers, [
    "centro de custo", "cod centro de custo", "codigo centro de custo",
    "cod centro custo", "cc hydro", "cc norauto", "cost center", "cc",
  ]);
  const hasQqp = hasAnyHeader(headers, ["qqp", "linha qqp", "item qqp", "cod qqp", "codigo qqp", "linha"]);
  const hasCobranca = hasAnyHeader(headers, ["qual o tipo de cobranca", "tipo de cobranca"]);
  const hasValor = hasAnyHeader(headers, ["valor autorizado fiscal", "valor autorizado", "valor f zero", "valor f. zero"]);
  const hasStatus = hasAnyHeader(headers, ["status de aprovacao", "status aprovacao", "status"]);
  const hasModelo = hasAnyHeader(headers, ["modelo"]);
  const hasDiarias = hasAnyHeader(headers, ["qtde de diarias", "qtd de diarias", "quantidade de diarias", "diarias"]);

  const despesasHint = fileHint.includes("despesa");
  const frotaHint = fileHint.includes("frota");
  const despesasScore = [hasCobranca, hasValor, hasStatus, hasQqp, hasCc, despesasHint].filter(Boolean).length;
  const frotaScore = [hasModelo, hasDiarias, hasQqp, hasCc, frotaHint].filter(Boolean).length;

  if (despesasScore >= 2 && (hasValor || hasCobranca || despesasHint)) {
    return despesasScore >= frotaScore ? "fz_despesas" : frotaScore >= 3 ? "fz_frota" : "fz_despesas";
  }
  if (frotaScore >= 2 && (hasDiarias || hasModelo || frotaHint)) {
    return "fz_frota";
  }
  return "default";
};

export function BmFornImportDialog({
  measurementId,
  qqp,
  onImported,
  numeroContrato,
  contractId,
  triggerLabel,
  triggerVariant,
}: {
  measurementId: string;
  qqp: QqpItem[];
  onImported: () => void;
  numeroContrato?: string;
  contractId?: string;
  triggerLabel?: string;
  triggerVariant?: "default" | "outline" | "secondary";
}) {
  const isLotus = (numeroContrato ?? "").trim() === LOTUS_CONTRACT;
  const isFZ = FZ_CONTRACTS.has((numeroContrato ?? "").trim());
  const isBoa = BOA_CONTRACTS.has((numeroContrato ?? "").trim());
  const isXcarros = XCARROS_CONTRACTS.has((numeroContrato ?? "").trim());
  const fetchCcHistory = useServerFn(getMeasurementCcHistory);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<RawRow[]>([]);
  const [colLinha, setColLinha] = useState("");
  const [colQtd, setColQtd] = useState("");
  const [colCcOverride, setColCcOverride] = useState("");
  const [colCorrida, setColCorrida] = useState("");
  const [colData, setColData] = useState("");
  const [tplMode, setTplMode] = useState<TplMode>("default");
  const [boaQqpItemId, setBoaQqpItemId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [exportingComplete, setExportingComplete] = useState(false);
  useGlobalBusy(busy);
  const [dupCheck, setDupCheck] = useState(false);
  const [ccHistoryByItemId, setCcHistoryByItemId] = useState<Map<string, string>>(new Map());
  const [ccHistoryByLinha, setCcHistoryByLinha] = useState<Map<string, string>>(new Map());
  const [medCompetencia, setMedCompetencia] = useState<string>("");
  // Para cada linha (índice em rawRows): tipo + info da medição onde já existe (se "db")
  type DupInfo = { tipo: "db" | "file"; medicao?: string; competencia?: string };
  const [dupMap, setDupMap] = useState<Record<number, DupInfo>>({});

  const [fzSheet, setFzSheet] = useState<"boletim" | "despesa">("boletim");
  const [fzSheetsFound, setFzSheetsFound] = useState<string[]>([]);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [supplierClosing, setSupplierClosing] = useState<SupplierClosing | null>(null);

  const handleFile = async (file: File, sheetPref: "boletim" | "despesa" = fzSheet) => {
    setLastFile(file);
    beginGlobalBusy();
    try {
    setFileName(file.name);
    setHeaders([]);
    setRawRows([]);
    setSupplierClosing(null);
    const buf = await file.arrayBuffer();

    let raw: unknown[][] = [];
    if (file.name.toLowerCase().endsWith(".csv")) {
      const text = new TextDecoder().decode(buf);
      raw = text.split(/\r?\n/).map((ln) => ln.split(/[;,\t]/));
    } else {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);
      const normName = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
      const boletimWs = wb.worksheets.find((w: any) => normName(w.name).includes("BOLETIM DE MEDICAO"));
      const despesaWs = wb.worksheets.find((w: any) => normName(w.name).includes("DESPESA"));
      setFzSheetsFound(isFZ ? [boletimWs?.name, despesaWs?.name].filter(Boolean) as string[] : []);
      const preferred = sheetPref === "despesa" ? despesaWs ?? boletimWs : boletimWs ?? despesaWs;
      const ws = (isFZ && preferred) || wb.worksheets[0];
      if (!ws) {
        toast.error("Planilha vazia.");
        return;
      }
      ws.eachRow({ includeEmpty: true }, (row: any) => {
        const arr: unknown[] = [];
        row.eachCell({ includeEmpty: true }, (cell: any, col: number) => {
          arr[col - 1] = cell.value ?? "";
        });
        raw.push(arr);
      });
      if (isFZ && boletimWs && despesaWs) {
        const sheetValues = (sheet: typeof ws): unknown[][] => {
          const values: unknown[][] = [];
          sheet.eachRow({ includeEmpty: true }, (row: any) => {
            const cells: unknown[] = [];
            row.eachCell({ includeEmpty: true }, (cell: any, col: number) => {
              const value = cell.value;
              cells[col - 1] = value && typeof value === "object" && "result" in value ? value.result : value;
            });
            values.push(cells);
          });
          return values;
        };
        const bm = sheetValues(boletimWs);
        const h = findSupplierHeader(bm);
        if (h >= 0 && bm[h].some((v) => norm(cleanText(v)) === "total do veiculo")) {
          const parsed = parseSupplierClosing(bm, sheetValues(despesaWs));
          setSupplierClosing(parsed);
          toast.success(`${parsed.services.length} veículos e ${parsed.expenses.length} despesas autorizadas reconhecidos`);
          return;
        }
      }
    }

    // localizar linha de cabeçalho (primeira linha com >=2 textos não numéricos)
    // escolhe a linha com mais textos (ignora títulos/carimbos acima do cabeçalho real)
    const headerIdx = findSupplierHeader(raw.map((r) => r.map(cleanText)));
    if (headerIdx === -1) {
      toast.error("Cabeçalho não encontrado.");
      return;
    }

    const hdrs = (raw[headerIdx] as unknown[]).map((c, i) => cleanText(c) || `Coluna ${i + 1}`);
    const rows: RawRow[] = [];
    for (let i = headerIdx + 1; i < raw.length; i++) {
      const r = raw[i] as unknown[];
      if (!r) continue;
      const obj: RawRow = {};
      let hasAny = false;
      hdrs.forEach((h, j) => {
        const v = r[j];
        obj[h] = v;
        if (cleanText(v)) hasAny = true;
      });
      if (hasAny) rows.push(obj);
    }

    setHeaders(hdrs);
    setRawRows(rows);
    setDupMap({});

    // Detecta modelo BOA (Passagens Abertas) — contrato 4600011390
    if (inferBoaMode(hdrs, isBoa)) {
      setTplMode("boa_passagens");
      setColLinha(""); setColQtd(""); setColCorrida(""); setColData("");
      toast.success(`${rows.length} passagem(ns) carregada(s) (Modelo Passagens Abertas)`);
      return;
    }

    // Detecta modelo XCARROS — contrato 4600011046
    if (isXcarros) {
      setTplMode("xcarros_rides");
      setColLinha(""); setColQtd(""); setColCorrida(""); setColData("");
      toast.success(`${rows.length} corrida(s) carregada(s) (Modelo XCARROS)`);
      return;
    }

    // Detecta modelo F. Zero pelas colunas
    const mode = inferFzMode(hdrs, file.name, isFZ);
    setTplMode(mode);

    if (mode !== "default") {
      // Modelos F. Zero: cálculo dedicado (não usa colLinha/colQtd manuais)
      setColLinha("");
      setColQtd("");
      setColCorrida("");
      setColData("");
      toast.success(`${rows.length} linhas carregadas (${mode === "fz_frota" ? "Modelo Frota F. Zero" : "Modelo Despesas F. Zero"})`);
      return;
    }

    const linhaCol = guess(hdrs, ["item qqp", "linha", "item sap", "codigo item"]);
    setColLinha(linhaCol);
    setColCorrida(guess(hdrs, ["n da corrida", "numero da corrida", "numero corrida", "n corrida", "corrida"]));
    setColData(guess(hdrs, ["data e hora agenda", "data agenda", "data da corrida", "data"]));
    const qtdGuess = guess(hdrs, ["qtd", "quantidade", "quant"]);
    // Modelo Lotus: 1 linha = 1 corrida. Se não houver coluna de quantidade
    // (ou estivermos no contrato Lotus), usamos contagem de ocorrências.
    if (!qtdGuess && (isLotus || linhaCol)) {
      setColQtd("__COUNT__");
    } else {
      setColQtd(qtdGuess);
    }
    toast.success(`${rows.length} linhas carregadas`);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Não foi possível ler a planilha.");
      } finally {
      endGlobalBusy();
    }
  };

  // Verifica duplicidades (Nº Corrida + Data + ITEM QQP) contra toda a base
  // do fornecedor (todas as medições deste contrato) e dentro do próprio arquivo.
  useEffect(() => {
    if (tplMode !== "default" || rawRows.length === 0 || !colCorrida || !colData || !colLinha) {
      setDupMap({});
      return;
    }
    let cancelled = false;
    (async () => {
      setDupCheck(true);
      try {
        // Coleta chaves do arquivo
        const fileKeys: { idx: number; key: string; numero: string; data: string; item: string }[] = [];
        for (let i = 0; i < rawRows.length; i++) {
          const r = rawRows[i];
          const numero = cleanText(r[colCorrida]);
          const data = toDateKey(r[colData]);
          const item = cleanText(r[colLinha]);
          if (!numero && !data && !item) continue;
          fileKeys.push({ idx: i, key: `${numero}|${data}|${item}`, numero, data, item });
        }

        // Busca registros existentes na base do fornecedor (todas as medições
        // deste contrato), filtrando pelos nº de corrida presentes no arquivo.
        const dbInfo = new Map<string, { medicao: string; competencia: string }>();
        if (contractId) {
          const { data: ms } = await supabase
            .from("measurements").select("id,competencia").eq("contract_id", contractId);
          const mids = (ms ?? []).map((m: any) => m.id);
          const mCompMap = new Map<string, string>((ms ?? []).map((m: any) => [m.id, m.competencia]));
          if (mids.length) {
            const numeros = Array.from(new Set(fileKeys.map((k) => k.numero).filter(Boolean)));
            for (let i = 0; i < numeros.length; i += 500) {
              const chunk = numeros.slice(i, i + 500);
              const { data: rrs } = await supabase
                .from("ride_records")
                .select("measurement_id,numero_corrida,data_agenda,item_qqp")
                .in("measurement_id", mids)
                .in("numero_corrida", chunk);
              for (const r of rrs ?? []) {
                const k = `${cleanText(r.numero_corrida)}|${toDateKey(r.data_agenda)}|${cleanText(r.item_qqp)}`;
                if (!dbInfo.has(k)) {
                  dbInfo.set(k, {
                    medicao: r.measurement_id,
                    competencia: mCompMap.get(r.measurement_id) ?? "",
                  });
                }
              }
            }
          }
        }

        // Dentro do arquivo: chave repetida ⇒ duplicada (todas as ocorrências marcadas)
        const fileCount = new Map<string, number>();
        for (const f of fileKeys) fileCount.set(f.key, (fileCount.get(f.key) ?? 0) + 1);

        const next: Record<number, DupInfo> = {};
        for (const f of fileKeys) {
          const info = dbInfo.get(f.key);
          if (info) next[f.idx] = { tipo: "db", medicao: info.medicao, competencia: info.competencia };
          else if ((fileCount.get(f.key) ?? 0) > 1) next[f.idx] = { tipo: "file" };
        }
        if (!cancelled) {
          setDupMap(next);
          const n = Object.keys(next).length;
          if (n > 0) toast.warning(`${n} linha(s) duplicada(s) detectada(s) — confira em vermelho`);
        }
      } finally {
        if (!cancelled) setDupCheck(false);
      }
    })();
    return () => { cancelled = true; };
  }, [tplMode, rawRows, colCorrida, colData, colLinha, contractId]);

  // Detecta colunas auxiliares usadas em cálculos especiais (linha 50 = horas).
  const colTempoParado = useMemo(
    () => guess(headers, ["tempo parado", "tempo de parada", "minutos parado", "min parado"]),
    [headers],
  );
  const colHorasFiscal = useMemo(
    () => guess(headers, ["qtd de horas fiscal", "qtde de horas fiscal", "qtd horas fiscal", "qtde horas fiscal", "horas fiscal"]),
    [headers],
  );

  // Detecta colunas dos modelos F. Zero / BOA
  const fzCols = useMemo(() => {
    const ccAuto = guess(headers, [
      "centro de custo", "cod centro de custo", "codigo centro de custo",
      "cod centro custo", "cc hydro", "cc norauto", "cost center", "cc",
    ]);
    // Modelo BOA Passagens: a coluna "Documento" representa o Centro de Custo
    const docCol = guess(headers, ["documento", "doc cliente", "doc"]);
    const ccForBoa = colCcOverride && headers.includes(colCcOverride) ? colCcOverride : (docCol || ccAuto);
    return {
      cobranca: guess(headers, ["qual o tipo de cobranca", "tipo de cobranca"]),
      valorAut: guess(headers, ["valor autorizado fiscal", "valor autorizado", "valor f zero", "valor f. zero"]),
      status: guess(headers, ["status de aprovacao", "status aprovacao", "status"]),
      data: guess(headers, ["data"]),
      placa: guess(headers, ["placa oficial", "placa"]),
      modelo: guess(headers, ["modelo"]),
      diarias: guess(headers, [
        "qtd validada pelo fiscal", "qtde validada pelo fiscal", "quantidade validada pelo fiscal",
        "qtd validada fiscal", "validada pelo fiscal",
        "qtde de diarias", "qtd de diarias", "quantidade de diarias", "diarias",
        "diarias disponiveis", "diaria disponivel", "diarias disponivel", "qtd diarias disponiveis",
        "qtde diarias disponiveis", "quantidade de diarias disponiveis", "dias disponiveis",
      ]),
      qqp: guess(headers, ["qqp", "linha qqp", "item qqp", "cod qqp", "codigo qqp"]),
      cc: tplMode === "boa_passagens" ? ccForBoa : (colCcOverride && headers.includes(colCcOverride) ? colCcOverride : ccAuto),
      documento: docCol,
      passagem: guess(headers, ["numero passagem", "n passagem", "passagem", "n bilhete", "numero bilhete", "bilhete", "numero voucher", "voucher"]),
      passageiro: guess(headers, ["passageiro", "nome"]),
      dataVenda: guess(headers, ["data voucher", "data da venda", "data venda", "dt venda"]),
      serie: guess(headers, ["serie bloco", "serie voucher", "serie", "série"]),
      origem: guess(headers, ["codigo origem", "origem"]),
      destino: guess(headers, ["codigo destino", "destino"]),
      formaPagto: guess(headers, ["forma de pagamento", "forma pagamento", "forma pgto", "pagamento", "nome fantasia"]),
      linhaBoa: guess(headers, ["trecho", "linha"]),
      dataViagem: guess(headers, ["data marcacao", "data da viagem", "data viagem", "dt viagem", "data de partida", "partida"]),
      tipoServico: guess(headers, ["tipo de servico", "tipo servico", "tipo de serviço", "serviço", "servico"]),
      historico: guess(headers, ["historico", "histórico", "obs", "observacao", "observação"]),
      valor: guess(headers, ["valor tarifa", "valor", "valor total", "vlr", "preco", "preço"]),
      // Chaves de duplicidade para despesas/frota
      os: guess(headers, ["n ordem de servico", "numero ordem de servico", "n os", "numero os", "ordem de servico", "os "]),
      infracao: guess(headers, ["numero infracao", "n infracao", "n auto", "numero auto", "auto infracao", "infracao", "ait", "n multa", "numero multa"]),
    };
  }, [headers, colCcOverride, tplMode]);

  // Verifica duplicidades em DESPESAS / FROTA / PASSAGENS contra expense_records
  // (todas as medições do mesmo contrato). Chaves: O.S., Infração, Passagem,
  // ou (placa + data + tipo cobrança + valor) como fallback.
  useEffect(() => {
    const isExpenseMode =
      tplMode === "fz_despesas" || tplMode === "fz_frota" || tplMode === "boa_passagens";
    if (!isExpenseMode || rawRows.length === 0 || !contractId) {
      return;
    }
    let cancelled = false;
    (async () => {
      setDupCheck(true);
      try {
        const buildKey = (r: RawRow): string | null => {
          const os = fzCols.os ? cleanText(r[fzCols.os]) : "";
          if (os) return `os::${norm(os)}`;
          const inf = fzCols.infracao ? cleanText(r[fzCols.infracao]) : "";
          if (inf) return `infr::${norm(inf)}`;
          const pass = fzCols.passagem ? cleanText(r[fzCols.passagem]) : "";
          if (pass) return `pass::${norm(pass)}`;
          const placa = fzCols.placa ? cleanText(r[fzCols.placa]) : "";
          const data = fzCols.data ? toDateKey(r[fzCols.data]) : "";
          const tipo = fzCols.cobranca ? cleanText(r[fzCols.cobranca]) : "";
          const valor = fzCols.valorAut ? toNum(r[fzCols.valorAut]) : (fzCols.valor ? toNum(r[fzCols.valor]) : 0);
          if (placa && data) return `pdv::${norm(placa)}|${data}|${norm(tipo)}|${valor.toFixed(2)}`;
          return null;
        };

        const fileKeys: { idx: number; key: string }[] = [];
        for (let i = 0; i < rawRows.length; i++) {
          const k = buildKey(rawRows[i]);
          if (k) fileKeys.push({ idx: i, key: k });
        }
        if (fileKeys.length === 0) {
          if (!cancelled) setDupMap({});
          return;
        }

        const { data: ms } = await supabase
          .from("measurements").select("id,competencia").eq("contract_id", contractId);
        const mids = (ms ?? []).map((m: any) => m.id).filter((id: string) => id !== measurementId);
        const mCompMap = new Map<string, string>((ms ?? []).map((m: any) => [m.id, m.competencia]));

        const dbInfo = new Map<string, { medicao: string; competencia: string }>();
        if (mids.length) {
          const { data: ers } = await (supabase as any)
            .from("expense_records")
            .select("measurement_id,os_numero,infracao_numero,passagem_numero,placa,data_evento,tipo_cobranca,valor")
            .in("measurement_id", mids);
          for (const e of (ers ?? []) as any[]) {
            const candidates: string[] = [];
            if (e.os_numero) candidates.push(`os::${norm(e.os_numero)}`);
            if (e.infracao_numero) candidates.push(`infr::${norm(e.infracao_numero)}`);
            if (e.passagem_numero) candidates.push(`pass::${norm(e.passagem_numero)}`);
            if (e.placa && e.data_evento) {
              const dk = toDateKey(e.data_evento);
              const val = Number(e.valor ?? 0).toFixed(2);
              candidates.push(`pdv::${norm(e.placa)}|${dk}|${norm(e.tipo_cobranca ?? "")}|${val}`);
            }
            for (const c of candidates) {
              if (!dbInfo.has(c)) {
                dbInfo.set(c, { medicao: e.measurement_id, competencia: mCompMap.get(e.measurement_id) ?? "" });
              }
            }
          }
        }

        const fileCount = new Map<string, number>();
        for (const f of fileKeys) fileCount.set(f.key, (fileCount.get(f.key) ?? 0) + 1);

        const next: Record<number, DupInfo> = {};
        for (const f of fileKeys) {
          const info = dbInfo.get(f.key);
          if (info) next[f.idx] = { tipo: "db", medicao: info.medicao, competencia: info.competencia };
          else if ((fileCount.get(f.key) ?? 0) > 1) next[f.idx] = { tipo: "file" };
        }
        if (!cancelled) {
          setDupMap(next);
          const n = Object.keys(next).length;
          if (n > 0) toast.warning(`${n} despesa(s) duplicada(s) detectada(s) — serão excluídas da importação`);
        }
      } finally {
        if (!cancelled) setDupCheck(false);
      }
    })();
    return () => { cancelled = true; };
  }, [tplMode, rawRows, fzCols, contractId, measurementId]);


  // Colunas específicas do modelo XCARROS
  const xcarrosCols = useMemo(() => {
    const ccPara = guess(headers, [
      "para - centro de custo", "para centro de custo", "para cc",
      "centro de custo destino", "cc destino",
    ]);
    const ccAuto = ccPara || guess(headers, ["centro de custo", "cost center", "cc"]);
    return {
      itemQqp: guess(headers, ["item qqp"]),
      linhaQqp: guess(headers, ["linha qqp"]),
      totalQqp: guess(headers, ["total qqp"]),
      valorUnit: guess(headers, ["valor unitario qqp", "valor unitário qqp", "vlr unit qqp", "unitario qqp"]),
      distRetorno: guess(headers, [
        "distancia total com retorno", "distância total com retorno",
        "distancia total_com retorno", "distancia total",
        "km total com retorno", "km total",
      ]),
      tempoEspera: guess(headers, [
        "tempo de espera (minutos)", "tempo de espera minutos",
        "tempo de espera (min)", "tempo de espera",
      ]),
      valorQqp: guess(headers, ["valor qqp"]),
      tarifaBase: guess(headers, ["tarifa base"]),
      cc: colCcOverride && headers.includes(colCcOverride) ? colCcOverride : ccAuto,
      numero: guess(headers, ["id solicitacao", "id solicitação", "numero corrida", "n corrida"]),
      data: guess(headers, ["data hora inicio", "data hora criacao", "data hora criação", "data agenda"]),
      hrInicio: guess(headers, ["data hora inicio", "hora inicio", "inicio corrida", "início corrida"]),
      hrFim: guess(headers, ["data hora fim", "data hora final", "hora fim", "fim corrida", "termino corrida", "término corrida"]),
      origem: guess(headers, ["origem", "endereco origem", "endereço origem", "local origem", "ponto origem"]),
      destino: guess(headers, ["destino", "endereco destino", "endereço destino", "local destino", "ponto destino"]),
      solicitante: guess(headers, ["solicitante", "nome solicitante", "requisitante"]),
      usuario: guess(headers, ["usuario", "usuário", "passageiro", "nome passageiro"]),
      observacoes: guess(headers, ["observacao", "observação", "observacoes", "observações", "obs"]),
      competencia: guess(headers, [
        "ciclo/competencia da medicao", "ciclo/competência da medição",
        "ciclo competencia da medicao", "ciclo / competencia da medicao",
        "competencia da medicao", "competência da medição",
        "competencia", "competência", "ciclo",
      ]),
    };

  }, [headers, colCcOverride]);


  // Extrai um código de linha QQP (ex.: "30.10") de um valor de célula.
  const extractLinha = (v: unknown): string => {
    const s = cleanText(v);
    if (!s) return "";
    // pega o primeiro token antes de '-' / '–' / '—' / '|' / espaço dupla
    const head = s.split(/[-–—|]/)[0].trim();
    // se já parece um código (números e pontos), retorna direto
    const m = head.match(/^\d+(?:[.,]\d+)*$/);
    if (m) return head.replace(/,/g, ".");
    // fallback: procura padrão tipo 30.10 em qualquer parte
    const any = s.match(/\b\d{1,3}(?:[.,]\d{1,3})+\b/);
    return any ? any[0].replace(/,/g, ".") : head.replace(/\s+/g, "");
  };


  // Catálogo de centros de custo (código → descrição) para enriquecer rateio
  const [ccMap, setCcMap] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!measurementId) { setMedCompetencia(""); return; }
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("measurements").select("competencia").eq("id", measurementId).maybeSingle();
      if (!cancelled) setMedCompetencia((data as any)?.competencia ?? "");
    })();
    return () => { cancelled = true; };
  }, [measurementId]);

  useEffect(() => {
    if (tplMode === "default") return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("cost_centers").select("codigo,descricao");
      if (cancelled) return;
      setCcMap(new Map((data ?? []).map((c: any) => [String(c.codigo).trim(), c.descricao ?? ""])));
    })();
    return () => { cancelled = true; };
  }, [tplMode]);

  useEffect(() => {
    if (tplMode === "default" || (!contractId && !numeroContrato)) {
      setCcHistoryByItemId(new Map());
      setCcHistoryByLinha(new Map());
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const history = await fetchCcHistory({ data: { contractId, numeroContrato } });
        if (cancelled) return;
        setCcHistoryByItemId(new Map((history.ccByItemId ?? []).map((entry) => [entry.key, entry.cc])));
        setCcHistoryByLinha(new Map((history.ccByLinha ?? []).map((entry) => [norm(entry.key), entry.cc])));
      } catch (error) {
        if (!cancelled) {
          setCcHistoryByItemId(new Map());
          setCcHistoryByLinha(new Map());
          console.error("Falha ao carregar histórico de centro de custo", error);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [tplMode, contractId, numeroContrato, fetchCcHistory]);

  const cleanCc = (v: unknown): string => {
    return normalizeCcCode(v);
  };

  type AggRow = {
    linha: string;
    quantidade: number;
    match: boolean;
    qqp_item_id: string | null;
    descricao: string;
    preco: number;
    valor: number;
    valorOverride?: number; // quando definido, sobrescreve quantidade*preco no insert
  };

  // agrupa por linha somando quantidade (ou contando ocorrências quando __COUNT__),
  // excluindo linhas marcadas como duplicadas.
  // Regra especial: para a linha QQP "50" (Horas), a quantidade de cada
  // registro = (Tempo Parado em minutos / 60) + (QTD de Horas Fiscal).
  const aggregated = useMemo<AggRow[]>(() => {
    if (rawRows.length === 0) return [];

    // === Modelo F. Zero - DESPESAS ===
    // Mapeia por prefixo de "QUAL O TIPO DE COBRANÇA" (ex.: "30.40 - 2º TAC Avarias" => "30.40")
    // Filtra somente STATUS = AUTORIZADO. Valor = VALOR AUTORIZADO FISCAL.
    if (tplMode === "fz_despesas") {
      // Aceita arquivos que tragam SÓ a coluna QQP (sem "TIPO DE COBRANÇA").
      if ((!fzCols.cobranca && !fzCols.qqp) || !fzCols.valorAut) return [];
      const acc = new Map<string, { qtd: number; valor: number }>();
      for (let i = 0; i < rawRows.length; i++) {
        if (dupMap[i]) continue; // pula duplicidades detectadas
        const r = rawRows[i];
        const status = norm(cleanText(r[fzCols.status]));
        if (fzCols.status && !status.includes("autorizado")) continue;
        // Prioridade: coluna QQP explícita; fallback: prefixo do "TIPO DE COBRANÇA"
        let linha = fzCols.qqp ? extractLinha(r[fzCols.qqp]) : "";
        if (!linha) {
          const cobr = cleanText(r[fzCols.cobranca]);
          if (!cobr) continue;
          linha = cobr.split(/[-–—]/)[0].trim().replace(/\s+/g, "");
        }
        if (!linha) continue;
        const valor = toNum(r[fzCols.valorAut]);
        const prev = acc.get(linha) ?? { qtd: 0, valor: 0 };
        acc.set(linha, { qtd: prev.qtd + 1, valor: prev.valor + valor });
      }
      return Array.from(acc.entries()).map(([linha, v]) => {
        const q = qqp.find((x) => x.linha === linha || norm(x.linha) === norm(linha));
        return {
          linha,
          quantidade: v.qtd,
          match: !!q,
          qqp_item_id: q?.id ?? null,
          descricao: q?.descricao ?? "(linha QQP não encontrada para esta cobrança)",
          preco: q?.preco_unitario ?? 0,
          valor: v.valor,
          valorOverride: v.valor,
        };
      });
    }

    // === Modelo F. Zero - FROTA ===
    // Cada linha do arquivo = 1 veículo. Qtd considerada = (1/30) × QTD VALIDADA PELO FISCAL.
    // Prioridade: coluna QQP explícita; fallback: matching por MODELO.
    if (tplMode === "fz_frota") {
      if (!fzCols.modelo && !fzCols.qqp) return [];
      const acc = new Map<string, number>();
      for (let i = 0; i < rawRows.length; i++) {
        if (dupMap[i]) continue;
        const r = rawRows[i];
        const d = fzCols.diarias ? toNum(r[fzCols.diarias]) : 0;
        if (d <= 0) continue;
        const linhaExpl = fzCols.qqp ? extractLinha(r[fzCols.qqp]) : "";
        const modelo = fzCols.modelo ? cleanText(r[fzCols.modelo]) : "";
        const key = linhaExpl || modelo;
        if (!key) continue;
        acc.set(key, (acc.get(key) ?? 0) + (d / 30));
      }
      return Array.from(acc.entries()).map(([key, quantidade]) => {
        const isLinha = /^\d+(?:\.\d+)*$/.test(key);
        const q = isLinha
          ? qqp.find((x) => x.linha === key || norm(x.linha) === norm(key))
          : findQqpByModelo(qqp, key);

        return {
          linha: q?.linha ?? key,
          quantidade,
          match: !!q,
          qqp_item_id: q?.id ?? null,
          descricao: q?.descricao ?? `(QQP não encontrada para: ${key})`,
          preco: q?.preco_unitario ?? 0,
          valor: (q?.preco_unitario ?? 0) * quantidade,
        };

      });
    }

    // === Modelo BOA - PASSAGENS ABERTAS ===
    // Cada linha = 1 passagem. A linha QQP vem da coluna QQP da planilha
    // (auto-vínculo com itens cadastrados no contrato). O selector
    // `boaQqpItemId` é usado apenas como fallback quando a planilha não
    // trouxer a coluna QQP em uma linha.
    if (tplMode === "boa_passagens") {
      const qqpByLinha = new Map(qqp.map((q) => [norm(q.linha), q]));
      const fallback = boaQqpItemId ? qqp.find((x) => x.id === boaQqpItemId) : undefined;
      type Agg = { quantidade: number; qqp_item_id: string | null; linha: string; descricao: string; preco: number };
      const agg = new Map<string, Agg>();
      for (let i = 0; i < rawRows.length; i++) {
        if (dupMap[i]) continue;
        const r = rawRows[i];
        const linhaExpl = fzCols.qqp ? extractLinha(r[fzCols.qqp]) : "";
        const q = (linhaExpl ? qqpByLinha.get(norm(linhaExpl)) : undefined) ?? fallback;
        const key = q?.id ?? `__nf__${linhaExpl}`;
        const cur = agg.get(key) ?? {
          quantidade: 0,
          qqp_item_id: q?.id ?? null,
          linha: q?.linha ?? linhaExpl,
          descricao: q?.descricao ?? "(linha QQP não encontrada no contrato)",
          preco: q?.preco_unitario ?? 0,
        };
        cur.quantidade += 1;
        agg.set(key, cur);
      }
      return Array.from(agg.values()).map((a) => ({
        linha: a.linha,
        quantidade: a.quantidade,
        match: !!a.qqp_item_id,
        qqp_item_id: a.qqp_item_id,
        descricao: a.descricao,
        preco: a.preco,
        valor: a.preco * a.quantidade,
      }));
    }

    // === Modelo XCARROS ===
    // Cada corrida gera até 3 alocações no BM:
    //   • Linha original (40.10/20/30/40/70) → qtd = km percorridos, valor = qtd × preço QQP
    //   • Linha .50 (Hora em espera)         → qtd = minutos/60, valor = qtd × R$100
    //   • Linha .60 (Tarifa Base por viagem) → qtd = 1, valor = preço QQP
    if (tplMode === "xcarros_rides") {
      if (!xcarrosCols.itemQqp) return [];
      type Agg = { qtd: number; valor: number };
      const acc = new Map<string, Agg>();
      const compMed = norm(medCompetencia);
      const add = (linha: string, qtd: number, valor: number) => {
        if (qtd <= 0 && valor <= 0) return;
        const prev = acc.get(linha) ?? { qtd: 0, valor: 0 };
        acc.set(linha, { qtd: prev.qtd + qtd, valor: prev.valor + valor });
      };
      for (const r of rawRows) {
        const linha = extractLinha(r[xcarrosCols.itemQqp]);
        if (!linha) continue;
        if (compMed && xcarrosCols.competencia) {
          const rowComp = norm(cleanText(r[xcarrosCols.competencia]));
          if (rowComp && !rowComp.includes(compMed) && !compMed.includes(rowComp)) continue;
        }
        const tacPrefix = linha.split(".")[0]; // "40.10" → "40"
        const linhaEspera = `${tacPrefix}.50`;
        const linhaTarifa = `${tacPrefix}.60`;
        const qKm = qqp.find((x) => norm(x.linha) === norm(linha));
        const qEsp = qqp.find((x) => norm(x.linha) === norm(linhaEspera));
        const qTar = qqp.find((x) => norm(x.linha) === norm(linhaTarifa));
        // Km percorridos: usa Distância Total com retorno; fallback para Total QQP / preço
        let km = xcarrosCols.distRetorno ? toNum(r[xcarrosCols.distRetorno]) : 0;
        if (km <= 0 && xcarrosCols.totalQqp && qKm?.preco_unitario) {
          km = toNum(r[xcarrosCols.totalQqp]) / Number(qKm.preco_unitario);
        }
        add(linha, km, km * Number(qKm?.preco_unitario ?? 0));
        // Hora em espera
        const esperaMin = xcarrosCols.tempoEspera ? toNum(r[xcarrosCols.tempoEspera]) : 0;
        if (esperaMin > 0) {
          const horas = esperaMin / 60;
          add(linhaEspera, horas, horas * Number(qEsp?.preco_unitario ?? 100));
        }
        // Tarifa base por viagem — quando a planilha marcar Tarifa Base
        const tarifaBase = xcarrosCols.tarifaBase ? toNum(r[xcarrosCols.tarifaBase]) : 0;
        if ((tarifaBase > 0 || (!xcarrosCols.tarifaBase && isAdminCc(cleanText(r[xcarrosCols.cc])))) && qTar) {
          add(linhaTarifa, 1, Number(qTar.preco_unitario ?? 20));
        }
      }
      return Array.from(acc.entries()).map(([linha, v]) => {
        const q = qqp.find((x) => norm(x.linha) === norm(linha));
        return {
          linha,
          quantidade: v.qtd,
          match: !!q,
          qqp_item_id: q?.id ?? null,
          descricao: q?.descricao ?? "(linha QQP não encontrada no contrato)",
          preco: q?.preco_unitario ?? 0,
          valor: v.valor,
          valorOverride: v.valor,
        };
      });
    }

    // === Modelo padrão ===
    if (!colLinha || !colQtd) return [];
    const map = new Map<string, number>();
    for (let i = 0; i < rawRows.length; i++) {
      if (dupMap[i]) continue;
      const r = rawRows[i];
      const linha = cleanText(r[colLinha]);
      if (!linha) continue;
      let qtd: number;
      if (linha === "50") {
        const tp = colTempoParado ? toNum(r[colTempoParado]) : 0;
        const hf = colHorasFiscal ? toNum(r[colHorasFiscal]) : 0;
        qtd = tp / 60 + hf;
      } else {
        qtd = colQtd === "__COUNT__" ? 1 : toNum(r[colQtd]);
      }
      map.set(linha, (map.get(linha) ?? 0) + qtd);
    }
    return Array.from(map.entries()).map(([linha, quantidade]) => {
      const q = qqp.find((x) => x.linha === linha);
      return {
        linha,
        quantidade,
        match: !!q,
        qqp_item_id: q?.id ?? null,
        descricao: q?.descricao ?? "(item não encontrado na QQP)",
        preco: q?.preco_unitario ?? 0,
        valor: (q?.preco_unitario ?? 0) * quantidade,
      };
    });
  }, [tplMode, fzCols, xcarrosCols, rawRows, colLinha, colQtd, qqp, dupMap, colTempoParado, colHorasFiscal, boaQqpItemId, medCompetencia]);

  type RejeicaoRow = {
    idx: number;
    numero: string;
    data: string;
    item: string;
    motivo: string;
    competencia: string;
    tipo: "db" | "file" | "no_qqp";
  };

  const dupRows = useMemo<RejeicaoRow[]>(() => {
    const out: RejeicaoRow[] = [];
    const qqpSet = new Set(qqp.map((q) => q.linha));
    for (let i = 0; i < rawRows.length; i++) {
      const t = dupMap[i];
      const r = rawRows[i];
      const numero = colCorrida ? cleanText(r[colCorrida]) : "";
      const data = colData ? toDateKey(r[colData]) : "";
      const item = colLinha ? cleanText(r[colLinha]) : "";
      if (t) {
        out.push({
          idx: i,
          numero,
          data,
          item,
          tipo: t.tipo,
          competencia: t.competencia ?? "",
          motivo:
            t.tipo === "db"
              ? `Já paga na medição ${t.competencia ?? "—"}`
              : "Duplicada dentro do próprio arquivo",
        });
      } else if (item && !qqpSet.has(item)) {
        out.push({
          idx: i,
          numero,
          data,
          item,
          tipo: "no_qqp",
          competencia: "",
          motivo: "Item não encontrado na QQP do contrato",
        });
      }
    }
    return out;
  }, [dupMap, rawRows, colCorrida, colData, colLinha, qqp]);

  const downloadDupReport = () => {
    if (dupRows.length === 0) return;
    const head = ["linha_planilha", "numero_corrida", "data", "item_qqp", "competencia_origem", "motivo_recusa"].join(";");
    const body = dupRows
      .map((d) => [d.idx + 2, d.numero, d.data, d.item, d.competencia, d.motivo].join(";"))
      .join("\n");
    const csv = "\ufeff" + head + "\n" + body;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `recusas_${(fileName || "import").replace(/\.[^.]+$/, "")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };


  // ===== Relatório de auditoria do import F. Zero (FROTA / DESPESAS) =====
  type FzAuditRow = {
    idx: number;
    chave: string;
    cc: string;
    cc_desc: string;
    cc_source: "planilha" | "historico" | "ausente";
    valor: number;
    qtd: number;
    qqp_linha: string;
    qqp_descricao: string;
    qqp_item_id: string | null;
    status: "mapeado" | "rejeitado";
    motivo: string;
  };

  const fzAudit = useMemo<FzAuditRow[]>(() => {
    if (tplMode === "default" || rawRows.length === 0) return [];
    const qqpByLinha = new Map(qqp.map((q) => [norm(q.linha), q]));
    const out: FzAuditRow[] = [];

    if (tplMode === "fz_despesas") {
      for (let i = 0; i < rawRows.length; i++) {
        const r = rawRows[i];
        const cobr = cleanText(r[fzCols.cobranca]);
        const statusTxt = cleanText(r[fzCols.status]);
        const status = norm(statusTxt);
        const valor = toNum(r[fzCols.valorAut]);
        const linhaExpl = fzCols.qqp ? extractLinha(r[fzCols.qqp]) : "";
        const linhaPrefix = linhaExpl || cobr.split(/[-–—]/)[0].trim().replace(/\s+/g, "");
        const linhaKey = norm(linhaPrefix || linhaExpl || cobr);
        const q = qqpByLinha.get(linhaKey);
        const ccPlanilha = fzCols.cc ? cleanCc(r[fzCols.cc]) : "";
        const ccHistorico = (q?.id ? ccHistoryByItemId.get(q.id) : undefined)
          || (linhaPrefix ? ccHistoryByLinha.get(norm(linhaPrefix)) : undefined)
          || (linhaExpl ? ccHistoryByLinha.get(norm(linhaExpl)) : undefined)
          || (linhaKey ? ccHistoryByLinha.get(linhaKey) : undefined)
          || "";
        const cc = ccPlanilha || ccHistorico;
        const cc_source: FzAuditRow["cc_source"] = ccPlanilha ? "planilha" : ccHistorico ? "historico" : "ausente";
        const origem = linhaExpl ? "QQP" : "TIPO DE COBRANÇA";
        let motivo = "";
        const dup = dupMap[i];
        if (dup) motivo = dup.tipo === "db" ? `Despesa já paga na medição ${dup.competencia ?? "anterior"}` : "Despesa duplicada dentro do próprio arquivo";
        else if (!cobr && !linhaExpl) motivo = "Sem 'QQP' nem 'TIPO DE COBRANÇA'";
        else if (fzCols.status && !status.includes("autorizado")) motivo = `STATUS = '${statusTxt || "—"}' (somente AUTORIZADO é importado)`;
        else if (!linhaPrefix) motivo = "Linha QQP não pôde ser extraída";
        else if (!q) motivo = `Linha QQP '${linhaPrefix}' (origem: ${origem}) não encontrada no contrato`;
        else if (valor <= 0) motivo = "VALOR AUTORIZADO FISCAL ausente ou zero";
        out.push({
          idx: i, chave: linhaExpl || cobr || "—", cc, cc_desc: cc ? (ccMap.get(cc) ?? "") : "", cc_source,
          valor, qtd: 1,
          qqp_linha: q?.linha ?? linhaPrefix, qqp_descricao: q?.descricao ?? "",
          qqp_item_id: q?.id ?? null,
          status: motivo ? "rejeitado" : "mapeado", motivo,
        });
      }
    } else if (tplMode === "fz_frota") {
      for (let i = 0; i < rawRows.length; i++) {
        const r = rawRows[i];
        const modelo = fzCols.modelo ? cleanText(r[fzCols.modelo]) : "";
        const linhaExpl = fzCols.qqp ? extractLinha(r[fzCols.qqp]) : "";
        const diarias = fzCols.diarias ? toNum(r[fzCols.diarias]) : 0;
        const qtdRow = diarias / 30;
        const q = linhaExpl
          ? qqpByLinha.get(norm(linhaExpl))
          : findQqpByModelo(qqp, modelo);
        const ccPlanilha = fzCols.cc ? cleanCc(r[fzCols.cc]) : "";
        const ccHistorico = (q?.id ? ccHistoryByItemId.get(q.id) : undefined)
          || (linhaExpl ? ccHistoryByLinha.get(norm(linhaExpl)) : undefined)
          || "";
        const cc = ccPlanilha || ccHistorico;
        const cc_source: FzAuditRow["cc_source"] = ccPlanilha ? "planilha" : ccHistorico ? "historico" : "ausente";
        const preco = q?.preco_unitario ?? 0;
        let motivo = "";
        const dup = dupMap[i];
        if (dup) motivo = dup.tipo === "db" ? `Veículo já cobrado na medição ${dup.competencia ?? "anterior"}` : "Linha duplicada dentro do próprio arquivo";
        else if (!modelo && !linhaExpl) motivo = "MODELO e QQP ausentes";
        else if (diarias <= 0) motivo = "QTD VALIDADA PELO FISCAL / DIÁRIAS ausente ou zero (linha descartada)";
        else if (!q) motivo = linhaExpl
          ? `Linha QQP '${linhaExpl}' não encontrada no contrato`
          : `Nenhum item QQP corresponde ao modelo '${modelo}'`;
        out.push({
          idx: i, chave: linhaExpl || modelo || "—", cc, cc_desc: cc ? (ccMap.get(cc) ?? "") : "", cc_source,
          valor: motivo ? 0 : preco * qtdRow, qtd: motivo ? 0 : qtdRow,
          qqp_linha: q?.linha ?? linhaExpl ?? "", qqp_descricao: q?.descricao ?? "",
          qqp_item_id: q?.id ?? null,
          status: motivo ? "rejeitado" : "mapeado", motivo,
        });
      }
    } else if (tplMode === "boa_passagens") {
      // BOA - Passagens Abertas: cada linha = 1 passagem. Linha QQP vem da
      // coluna QQP da planilha; CC = coluna Documento.
      const fallback = boaQqpItemId ? qqp.find((x) => x.id === boaQqpItemId) : undefined;
      for (let i = 0; i < rawRows.length; i++) {
        const r = rawRows[i];
        const ccPlanilha = fzCols.documento ? cleanCc(r[fzCols.documento]) : (fzCols.cc ? cleanCc(r[fzCols.cc]) : "");
        const cc = ccPlanilha;
        const cc_source: FzAuditRow["cc_source"] = ccPlanilha ? "planilha" : "ausente";
        const passagem = fzCols.passagem ? cleanText(r[fzCols.passagem]) : "";
        const passageiro = fzCols.passageiro ? cleanText(r[fzCols.passageiro]) : "";
        const chave = [passagem, passageiro].filter(Boolean).join(" · ") || `Linha ${i + 2}`;
        const linhaExpl = fzCols.qqp ? extractLinha(r[fzCols.qqp]) : "";
        const q = (linhaExpl ? qqpByLinha.get(norm(linhaExpl)) : undefined) ?? fallback;
        const preco = q?.preco_unitario ?? 0;
        let motivo = "";
        const dup = dupMap[i];
        if (dup) {
          motivo = dup.tipo === "db" ? `Passagem já cobrada na medição ${dup.competencia ?? "anterior"}` : "Passagem duplicada dentro do próprio arquivo";
        } else if (!q) {
          motivo = linhaExpl
            ? `Linha QQP '${linhaExpl}' não encontrada no contrato`
            : "Linha sem QQP na planilha (selecione um item QQP padrão)";
        } else if (!cc) {
          motivo = "Documento (Centro de Custo) ausente na linha";
        }
        out.push({
          idx: i, chave, cc, cc_desc: cc ? (ccMap.get(cc) ?? "") : "", cc_source,
          valor: motivo ? 0 : preco, qtd: motivo ? 0 : 1,
          qqp_linha: q?.linha ?? linhaExpl ?? "", qqp_descricao: q?.descricao ?? "",
          qqp_item_id: q?.id ?? null,
          status: motivo ? "rejeitado" : "mapeado", motivo,
        });
      }
    } else if (tplMode === "xcarros_rides") {
      // XCARROS: cada corrida gera ATÉ 3 linhas de auditoria/alocação:
      //   • km percorridos      → linha original (40.10/20/30/40/70)
      //   • hora em espera      → linha .50 do mesmo TAC
      //   • tarifa base / viagem → linha .60 do mesmo TAC
      // CC vem de "PARA - Centro de Custo" (fallback: histórico).
      // Filtra por "Ciclo/COMPETÊNCIA DA MEDIÇÃO".
      const compMed = norm(medCompetencia);
      for (let i = 0; i < rawRows.length; i++) {
        const r = rawRows[i];
        const linhaExpl = xcarrosCols.itemQqp ? extractLinha(r[xcarrosCols.itemQqp]) : "";
        const ccPlanilha = xcarrosCols.cc ? cleanCc(r[xcarrosCols.cc]) : "";
        const qKm = linhaExpl ? qqpByLinha.get(norm(linhaExpl)) : undefined;
        const ccHistorico = (qKm?.id ? ccHistoryByItemId.get(qKm.id) : undefined)
          || (linhaExpl ? ccHistoryByLinha.get(norm(linhaExpl)) : undefined)
          || "";
        const cc = ccPlanilha || ccHistorico;
        const cc_source: FzAuditRow["cc_source"] = ccPlanilha ? "planilha" : ccHistorico ? "historico" : "ausente";
        const numero = xcarrosCols.numero ? cleanText(r[xcarrosCols.numero]) : "";
        const chaveBase = numero ? `Corrida ${numero}` : `Linha ${i + 2}`;
        const rowComp = xcarrosCols.competencia ? norm(cleanText(r[xcarrosCols.competencia])) : "";

        // Validação de pré-requisitos da corrida toda.
        // OBS: Ciclo/Competência da planilha PODE divergir da medição (o ciclo
        // de faturamento XCARROS fecha no mês anterior). Não bloqueia mais —
        // apenas registra aviso informativo no motivo das linhas geradas.
        let motivoBase = "";
        if (!linhaExpl) motivoBase = "Item QQP ausente na linha";
        else if (!qKm) motivoBase = `Linha QQP '${linhaExpl}' não encontrada no contrato`;

        const cicloDifere = !!(compMed && rowComp && !rowComp.includes(compMed) && !compMed.includes(rowComp));
        const avisoCiclo = cicloDifere
          ? ` (ciclo origem ${cleanText(r[xcarrosCols.competencia!])})`
          : "";

        if (motivoBase) {
          out.push({
            idx: i, chave: chaveBase, cc, cc_desc: cc ? (ccMap.get(cc) ?? "") : "", cc_source,
            valor: 0, qtd: 0,
            qqp_linha: qKm?.linha ?? linhaExpl, qqp_descricao: qKm?.descricao ?? "",
            qqp_item_id: qKm?.id ?? null,
            status: "rejeitado", motivo: motivoBase,
          });
          continue;
        }

        const tacPrefix = linhaExpl.split(".")[0];
        const linhaEspera = `${tacPrefix}.50`;
        const linhaTarifa = `${tacPrefix}.60`;
        const qEsp = qqpByLinha.get(norm(linhaEspera));
        const qTar = qqpByLinha.get(norm(linhaTarifa));

        // 1) km
        let km = xcarrosCols.distRetorno ? toNum(r[xcarrosCols.distRetorno]) : 0;
        if (km <= 0 && xcarrosCols.totalQqp && qKm?.preco_unitario) {
          km = toNum(r[xcarrosCols.totalQqp]) / Number(qKm.preco_unitario);
        }
        if (km > 0) {
          const valor = km * Number(qKm!.preco_unitario);
          out.push({
            idx: i, chave: `${chaveBase} · km`, cc, cc_desc: cc ? (ccMap.get(cc) ?? "") : "", cc_source,
            valor, qtd: km,
            qqp_linha: qKm!.linha, qqp_descricao: qKm!.descricao,
            qqp_item_id: qKm!.id,
            status: cc ? "mapeado" : "rejeitado",
            motivo: cc ? "" : "PARA - Centro de Custo ausente",
          });
        }
        // 2) hora em espera
        const esperaMin = xcarrosCols.tempoEspera ? toNum(r[xcarrosCols.tempoEspera]) : 0;
        if (esperaMin > 0 && qEsp) {
          const horas = esperaMin / 60;
          out.push({
            idx: i, chave: `${chaveBase} · espera`, cc, cc_desc: cc ? (ccMap.get(cc) ?? "") : "", cc_source,
            valor: horas * Number(qEsp.preco_unitario), qtd: horas,
            qqp_linha: qEsp.linha, qqp_descricao: qEsp.descricao,
            qqp_item_id: qEsp.id,
            status: cc ? "mapeado" : "rejeitado",
            motivo: cc ? "" : "PARA - Centro de Custo ausente",
          });
        }
        // 3) tarifa base por viagem — respeita a coluna Tarifa Base do arquivo
        const tarifaBase = xcarrosCols.tarifaBase ? toNum(r[xcarrosCols.tarifaBase]) : 0;
        if (qTar && (tarifaBase > 0 || (!xcarrosCols.tarifaBase && isAdminCc(cc)))) {
          out.push({
            idx: i, chave: `${chaveBase} · tarifa base`, cc, cc_desc: cc ? (ccMap.get(cc) ?? "") : "", cc_source,
            valor: Number(qTar.preco_unitario), qtd: 1,
            qqp_linha: qTar.linha, qqp_descricao: qTar.descricao,
            qqp_item_id: qTar.id,
            status: cc ? "mapeado" : "rejeitado",
            motivo: cc ? "" : "PARA - Centro de Custo ausente",
          });
        }
      }
    }

    return out;
  }, [tplMode, rawRows, fzCols, xcarrosCols, qqp, ccMap, ccHistoryByItemId, ccHistoryByLinha, boaQqpItemId, medCompetencia, dupMap]);

  // Rateio por (qqp_item × centro de custo) a partir das linhas mapeadas
  type FzAllocRow = { qqp_item_id: string; cc: string; cc_desc: string; quantidade: number; subtotal: number; preco: number };
  const fzAlloc = useMemo<FzAllocRow[]>(() => {
    if (tplMode === "default") return [];
    // Regra: 1 alocação por (qqp_item_id × centro de custo). Preserva o rateio
    // original da planilha — se o arquivo trouxe 3 CCs para a mesma linha QQP,
    // gravamos 3 allocations distintas com seus respectivos valores/quantidades.
    type Bucket = { qqp_item_id: string; cc: string; cc_desc: string; qtd: number; valor: number };
    const grouped = new Map<string, Bucket>();
    for (const a of fzAudit) {
      if (a.status !== "mapeado" || !a.qqp_item_id) continue;
      const cc = a.cc || "—";
      const key = `${a.qqp_item_id}::${cc}`;
      const b = grouped.get(key) ?? { qqp_item_id: a.qqp_item_id, cc, cc_desc: a.cc_desc, qtd: 0, valor: 0 };
      b.qtd += a.qtd;
      b.valor += a.valor;
      if (!b.cc_desc && a.cc_desc) b.cc_desc = a.cc_desc;
      grouped.set(key, b);
    }
    const out: FzAllocRow[] = [];
    for (const b of grouped.values()) {
      const preco = b.qtd > 0 ? b.valor / b.qtd : 0;
      const quantidade = round3(b.qtd);
      const subtotal = round2(preco * quantidade);
      out.push({ qqp_item_id: b.qqp_item_id, cc: b.cc, cc_desc: b.cc_desc, quantidade, subtotal, preco });
    }
    return out;
  }, [tplMode, fzAudit]);

  const downloadFzAudit = () => {
    if (fzAudit.length === 0) return;
    const head = ["linha_planilha", "modelo_ou_cobranca", "centro_custo", "cc_descricao", "qqp_linha", "qqp_descricao", "qtd", "valor", "status", "motivo"].join(";");
    const esc = (v: unknown) => { const t = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
    const body = fzAudit
      .map((d) =>
        [d.idx + 2, esc(d.chave), d.cc, esc(d.cc_desc), d.qqp_linha, esc(d.qqp_descricao), d.qtd, d.valor.toFixed(2).replace(".", ","), d.status, esc(d.motivo)].join(";"),
      )
      .join("\n");
    const csv = "\ufeff" + head + "\n" + body;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `auditoria_${tplMode}_${(fileName || "import").replace(/\.[^.]+$/, "")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const matched = aggregated.filter((a) => a.match);
  const unmatched = aggregated.filter((a) => !a.match);
  const consolidatedMatched = useMemo<AggRow[]>(() => {
    const grouped = new Map<string, AggRow>();
    for (const row of matched) {
      if (!row.qqp_item_id) continue;
      const key = row.qqp_item_id;
      const rowValor = Number(row.valorOverride ?? row.valor ?? 0);
      const current = grouped.get(key);
      if (current) {
        current.quantidade += Number(row.quantidade ?? 0);
        current.valor += rowValor;
        current.valorOverride = Number(current.valorOverride ?? current.valor) + rowValor;
      } else {
        grouped.set(key, {
          ...row,
          quantidade: Number(row.quantidade ?? 0),
          valor: rowValor,
          valorOverride: rowValor,
        });
      }
    }
    return Array.from(grouped.values());
  }, [matched]);

  const clearImported = async () => {
    if (!(await confirmar(
      "Isto vai apagar TODOS os itens, rateios e corridas importados desta medição. Deseja continuar?"
    ))) return;
    setBusy(true);
    try {
      await supabase.from("allocations").delete().eq("measurement_id", measurementId);
      await supabase.from("ride_records").delete().eq("measurement_id", measurementId);
      await supabase.from("measurement_items").delete().eq("measurement_id", measurementId);
      toast.success("Importação anterior limpa. Você pode importar novamente sem duplicar.");
      onImported();
    } catch (e: any) {
      toast.error(`Erro ao limpar: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  };


  const importAll = async (opts: { validate?: boolean } = {}) => {
    if (supplierClosing) {
      setBusy(true);
      try {
        const byLine = new Map(qqp.map((q) => [q.linha, q.id]));
        const missing = [...supplierClosing.services, ...supplierClosing.expenses].filter((r) => !byLine.has(r.linha));
        if (missing.length) throw new Error(`Linhas QQP não cadastradas: ${[...new Set(missing.map((r) => r.linha))].join(", ")}`);
        const { error } = await supabase.rpc("import_formula_zero_supplier_closing", {
          _measurement_id: measurementId,
          _services: supplierClosing.services.map(({ linha, ...r }) => ({ ...r, qqp_item_id: byLine.get(linha) })),
          _expenses: supplierClosing.expenses.map(({ linha, ...r }) => ({ ...r, qqp_item_id: byLine.get(linha) })),
          _glosa: supplierClosing.glosa,
        });
        if (error) throw error;
        await Promise.all(["mi", "m", "expenses", "measurements", "all-measurements"].map((key) => qc.invalidateQueries({ queryKey: [key, ...(["mi", "m", "expenses"].includes(key) ? [measurementId] : [])] })));
        onImported();
        toast.success("Boletim, despesas e glosa do fornecedor lançados. SLA e Rateio Norauto preservados.");
        setSupplierClosing(null); setOpen(false);
      } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao lançar a medição."); }
      finally { setBusy(false); }
      return;
    }
    const validate = !!opts.validate;
    if (matched.length === 0 && fzAlloc.length === 0 && !validate) {
      toast.error("Nenhuma linha mapeada para itens da QQP.");
      return;
    }
    setBusy(true);
    try {
      // pega itens existentes para decidir entre update/insert
      const { data: existing } = await supabase
        .from("measurement_items")
        .select("id,qqp_item_id,quantidade_glosa")
        .eq("measurement_id", measurementId);
      const byQqp = new Map<string, Array<{ id: string; qqp_item_id: string; quantidade_glosa: number }>>();
      for (const row of existing ?? []) {
        const key = String(row.qqp_item_id ?? "");
        if (!key) continue;
        const bucket = byQqp.get(key) ?? [];
        bucket.push({
          id: row.id,
          qqp_item_id: key,
          quantidade_glosa: Number(row.quantidade_glosa ?? 0),
        });
        byQqp.set(key, bucket);
      }

      const toInsert: Array<{ measurement_id: string; qqp_item_id: string; quantidade: number; quantidade_glosa: number; valor: number; valor_glosa: number }> = [];
      const toUpdate: Array<{ id: string; quantidade: number; valor: number; valor_glosa: number }> = [];
      const duplicateIdsToDelete: string[] = [];

      for (const row of consolidatedMatched) {
        if (!row.qqp_item_id) continue;
        const valor = row.valorOverride ?? row.quantidade * row.preco;
        const existingRows = byQqp.get(row.qqp_item_id) ?? [];
        const [primary, ...duplicates] = existingRows;
        if (primary) {
          const valor_glosa = Number(primary.quantidade_glosa) * row.preco;
          toUpdate.push({ id: primary.id, quantidade: row.quantidade, valor, valor_glosa });
          duplicateIdsToDelete.push(...duplicates.map((dup) => dup.id));
        } else {
          toInsert.push({
            measurement_id: measurementId,
            qqp_item_id: row.qqp_item_id,
            quantidade: row.quantidade,
            quantidade_glosa: 0,
            valor,
            valor_glosa: 0,
          });
        }
      }

      // bulk insert em lotes de 500
      const INSERT_CHUNK = 500;
      for (let i = 0; i < toInsert.length; i += INSERT_CHUNK) {
        const { error } = await supabase
          .from("measurement_items")
          .insert(toInsert.slice(i, i + INSERT_CHUNK));
        if (error) throw error;
      }

      // updates em paralelo, lotes de 25 requisições simultâneas
      const PAR = 25;
      for (let i = 0; i < toUpdate.length; i += PAR) {
        const batch = toUpdate.slice(i, i + PAR);
        const results = await Promise.all(
          batch.map((u) =>
            supabase
              .from("measurement_items")
              .update({ quantidade: u.quantidade, valor: u.valor, valor_glosa: u.valor_glosa })
              .eq("id", u.id),
          ),
        );
        const err = results.find((r) => r.error)?.error;
        if (err) throw err;
      }
      if (duplicateIdsToDelete.length > 0) {
        for (let i = 0; i < duplicateIdsToDelete.length; i += INSERT_CHUNK) {
          const { error } = await supabase
            .from("measurement_items")
            .delete()
            .in("id", duplicateIdsToDelete.slice(i, i + INSERT_CHUNK));
          if (error) throw error;
        }
      }

      // Rateio por Centro de Custo (modelos F. Zero): substitui SOMENTE as
      // allocations dos qqp_items presentes neste import (preserva rateios de
      // imports anteriores — ex.: frota + despesas no mesmo mês).
      if (tplMode !== "default" && fzAlloc.length > 0) {
        const touchedIds = Array.from(new Set(fzAlloc.map((a) => a.qqp_item_id)));
        for (let i = 0; i < touchedIds.length; i += 200) {
          const chunk = touchedIds.slice(i, i + 200);
          const { error } = await supabase
            .from("allocations")
            .delete()
            .eq("measurement_id", measurementId)
            .in("qqp_item_id", chunk);
          if (error) throw error;
        }
        const allocPayload = fzAlloc.map((a) => ({
          measurement_id: measurementId,
          qqp_item_id: a.qqp_item_id,
          cost_center_codigo: a.cc || "—",
          cost_center_descricao: a.cc_desc || null,
          quantidade: a.quantidade,
          quantidade_pos_glosa: a.quantidade,
          preco_unitario: Number(a.preco.toFixed(4)),
          subtotal: Number(a.subtotal.toFixed(2)),
          validado: validate,
          validado_em: validate ? new Date().toISOString() : null,
        }));
        for (let i = 0; i < allocPayload.length; i += 500) {
          const { error } = await supabase.from("allocations").insert(allocPayload.slice(i, i + 500));
          if (error) throw error;
        }
        qc.invalidateQueries({ queryKey: ["alloc", measurementId] });
      } else {
        // Modo padrão/Lotus: sincroniza allocations a partir das measurement_items
        // (1 alocação por item; CC herdado do histórico quando disponível, "—" caso contrário)
        // Garante que BM-Fornecedor alimente Rateio MPSA e Boletim MPSA.
        const { data: miAll } = await supabase
          .from("measurement_items")
          .select("qqp_item_id, quantidade")
          .eq("measurement_id", measurementId);
        const { data: allocExisting } = await supabase
          .from("allocations")
          .select("id, qqp_item_id, cost_center_codigo, quantidade")
          .eq("measurement_id", measurementId);
        const allocByItem = new Map<string, { id: string; cc: string }[]>();
        for (const a of allocExisting ?? []) {
          const k = String(a.qqp_item_id ?? "");
          if (!k) continue;
          const arr = allocByItem.get(k) ?? [];
          arr.push({ id: a.id, cc: a.cost_center_codigo });
          allocByItem.set(k, arr);
        }
        const qqpById = new Map(qqp.map((q) => [q.id, q] as const));
        const allocInserts: Array<{ measurement_id: string; qqp_item_id: string; cost_center_codigo: string; cost_center_descricao: string | null; quantidade: number; quantidade_pos_glosa: number; preco_unitario: number; subtotal: number; validado: boolean; validado_em: string | null }> = [];
        const allocUpdates: Array<{ id: string; quantidade: number; subtotal: number; preco: number }> = [];
        for (const mi of miAll ?? []) {
          const itemId = String(mi.qqp_item_id ?? "");
          if (!itemId) continue;
          const qty = Number(mi.quantidade ?? 0);
          const q = qqpById.get(itemId);
          if (!q) continue;
          const preco = Number(q.preco_unitario);
          const existing = allocByItem.get(itemId);
          if (existing && existing.length === 1) {
            // 1 alocação: atualiza qtd/subtotal
            allocUpdates.push({
              id: existing[0].id,
              quantidade: qty,
              subtotal: Number((qty * preco).toFixed(2)),
              preco,
            });
          } else if (!existing || existing.length === 0) {
            const ccHint = ccHistoryByItemId.get(itemId) || "—";
            allocInserts.push({
              measurement_id: measurementId,
              qqp_item_id: itemId,
              cost_center_codigo: ccHint,
              cost_center_descricao: null,
              quantidade: qty,
              quantidade_pos_glosa: qty,
              preco_unitario: Number(preco.toFixed(4)),
              subtotal: Number((qty * preco).toFixed(2)),
              validado: validate,
              validado_em: validate ? new Date().toISOString() : null,
            });
          }
          // se já existem múltiplas alocações (rateio manual), não mexe nas quantidades
        }
        for (let i = 0; i < allocInserts.length; i += 500) {
          const { error } = await supabase.from("allocations").insert(allocInserts.slice(i, i + 500));
          if (error) throw error;
        }
        const PAR2 = 25;
        for (let i = 0; i < allocUpdates.length; i += PAR2) {
          const batch = allocUpdates.slice(i, i + PAR2);
          const results = await Promise.all(
            batch.map((u) =>
              supabase
                .from("allocations")
                .update({ quantidade: u.quantidade, quantidade_pos_glosa: u.quantidade, preco_unitario: u.preco, subtotal: u.subtotal })
                .eq("id", u.id),
            ),
          );
          const err = results.find((r) => r.error)?.error;
          if (err) throw err;
        }
        qc.invalidateQueries({ queryKey: ["alloc", measurementId] });
      }

      // Validação geral: marca allocations E measurement_items da medição como validadas
      // (persistência no BM - Fornecedor)
      let validatedCount = 0;
      if (validate) {
        const nowIso = new Date().toISOString();
        const { data: vRows, error: vErr } = await supabase
          .from("allocations")
          .update({ validado: true, validado_em: nowIso })
          .eq("measurement_id", measurementId)
          .select("id");
        if (vErr) throw vErr;
        validatedCount = vRows?.length ?? 0;
        const { error: miErr } = await supabase
          .from("measurement_items")
          .update({ validado: true, validado_em: nowIso })
          .eq("measurement_id", measurementId);
        if (miErr) throw miErr;
        qc.invalidateQueries({ queryKey: ["alloc", measurementId] });
      }

      // BOA - Passagens Abertas: persiste o banco de dados de passagens
      if (tplMode === "boa_passagens" && rawRows.length > 0) {
        await supabase.from("passagens").delete().eq("measurement_id", measurementId);
        const parseValor = (v: unknown): number | null => {
          const s = cleanText(v);
          if (!s) return null;
          const n = Number(s.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
          return Number.isFinite(n) ? n : null;
        };
        const { data: contractRow } = await supabase
          .from("measurements").select("contract_id").eq("id", measurementId).single();
        const contractIdLocal = contractRow?.contract_id ?? null;
        const pxPayload = rawRows.map((r) => ({
          measurement_id: measurementId,
          contract_id: contractIdLocal,
          data_venda: fzCols.dataVenda ? cleanText(r[fzCols.dataVenda]) : null,
          serie: fzCols.serie ? cleanText(r[fzCols.serie]) : null,
          numero_bilhete: fzCols.passagem ? cleanText(r[fzCols.passagem]) : null,
          passageiro: fzCols.passageiro ? cleanText(r[fzCols.passageiro]) : null,
          documento: fzCols.documento ? cleanCc(r[fzCols.documento]) : null,
          origem: fzCols.origem ? cleanText(r[fzCols.origem]) : null,
          destino: fzCols.destino ? cleanText(r[fzCols.destino]) : null,
          forma_pagamento: fzCols.formaPagto ? cleanText(r[fzCols.formaPagto]) : null,
          linha: fzCols.linhaBoa ? cleanText(r[fzCols.linhaBoa]) : null,
          data_viagem: fzCols.dataViagem ? cleanText(r[fzCols.dataViagem]) : null,
          tipo_servico: fzCols.tipoServico ? cleanText(r[fzCols.tipoServico]) : null,
          historico: fzCols.historico ? cleanText(r[fzCols.historico]) : null,
          valor: fzCols.valor ? parseValor(r[fzCols.valor]) : null,
          raw: r as any,
        }));
        for (let i = 0; i < pxPayload.length; i += 500) {
          const { error } = await supabase.from("passagens").insert(pxPayload.slice(i, i + 500));
          if (error) throw error;
        }
        qc.invalidateQueries({ queryKey: ["passagens", measurementId] });
      }

      // DESPESAS / FROTA / PASSAGENS: persiste linhas brutas em expense_records
      // para checagem de duplicidade entre medições (O.S., infração, passagem, placa+data).
      if ((tplMode === "fz_despesas" || tplMode === "fz_frota" || tplMode === "boa_passagens") && rawRows.length > 0) {
        await (supabase as any).from("expense_records").delete().eq("measurement_id", measurementId);
        const { data: contractRow } = await supabase
          .from("measurements").select("contract_id,competencia").eq("id", measurementId).single();
        const cid = contractRow?.contract_id ?? null;
        const comp = contractRow?.competencia ?? null;
        const origem = tplMode === "fz_despesas" ? "despesa" : tplMode === "fz_frota" ? "frota" : "passagem";
        const toIsoDate = (v: unknown): string | null => {
          if (v == null || v === "") return null;
          if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString();
          const s = cleanText(v);
          const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
          if (br) return new Date(`${br[3]}-${br[2]}-${br[1]}T00:00:00`).toISOString();
          const d = new Date(s);
          return isNaN(d.getTime()) ? null : d.toISOString();
        };
        const exPayload = rawRows
          .filter((_, i) => !dupMap[i]) // não persiste duplicatas
          .map((r) => ({
            measurement_id: measurementId,
            contract_id: cid,
            competencia: comp,
            origem,
            os_numero: fzCols.os ? cleanText(r[fzCols.os]) || null : null,
            infracao_numero: fzCols.infracao ? cleanText(r[fzCols.infracao]) || null : null,
            passagem_numero: fzCols.passagem ? cleanText(r[fzCols.passagem]) || null : null,
            placa: fzCols.placa ? cleanText(r[fzCols.placa]) || null : null,
            data_evento: fzCols.data ? toIsoDate(r[fzCols.data]) : (fzCols.dataViagem ? toIsoDate(r[fzCols.dataViagem]) : null),
            tipo_cobranca: fzCols.cobranca ? cleanText(r[fzCols.cobranca]) || null : null,
            item_qqp: fzCols.qqp ? extractLinha(r[fzCols.qqp]) || null : null,
            descricao: fzCols.cobranca ? cleanText(r[fzCols.cobranca]) || null : (fzCols.modelo ? cleanText(r[fzCols.modelo]) || null : null),
            passageiro: fzCols.passageiro ? cleanText(r[fzCols.passageiro]) || null : null,
            valor: fzCols.valorAut ? toNum(r[fzCols.valorAut]) : (fzCols.valor ? toNum(r[fzCols.valor]) : null),
            observacoes: fzCols.historico ? cleanText(r[fzCols.historico]) || null : null,
            raw: r as any,
          }));
        for (let i = 0; i < exPayload.length; i += 500) {
          const { error } = await (supabase as any).from("expense_records").insert(exPayload.slice(i, i + 500));
          if (error) throw error;
        }
      }






      // XCARROS: persiste corridas completas em ride_records (para histórico e
      // checagem de duplicidade entre medições)
      if (tplMode === "xcarros_rides" && rawRows.length > 0) {
        await supabase.from("ride_records").delete().eq("measurement_id", measurementId);
        const toIso = (v: unknown): string | null => {
          if (v == null || v === "") return null;
          if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString();
          const s = cleanText(v);
          if (!s) return null;
          const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
          if (br) {
            const [, dd, mm, yy, hh = "00", mi = "00", ss = "00"] = br;
            return new Date(`${yy}-${mm}-${dd}T${hh}:${mi}:${ss}`).toISOString();
          }
          const d = new Date(s);
          return isNaN(d.getTime()) ? null : d.toISOString();
        };
        const ridesPayload = rawRows.map((r) => {
          const linha = xcarrosCols.itemQqp ? extractLinha(r[xcarrosCols.itemQqp]) : "";
          const q = linha ? qqp.find((x) => x.linha === linha) : undefined;
          const valor = xcarrosCols.valorQqp ? toNum(r[xcarrosCols.valorQqp])
            : xcarrosCols.totalQqp ? toNum(r[xcarrosCols.totalQqp]) : null;
          return {
            measurement_id: measurementId,
            competencia: medCompetencia || null,
            numero_corrida: xcarrosCols.numero ? cleanText(r[xcarrosCols.numero]) : null,
            item_qqp: linha || null,
            descricao_qqp: q?.descricao ?? (xcarrosCols.itemQqp ? cleanText(r[xcarrosCols.itemQqp]) : null),
            valor_item: valor,
            km: xcarrosCols.distRetorno ? toNum(r[xcarrosCols.distRetorno]) : null,
            cod_centro_custo: xcarrosCols.cc ? normalizeCcCode(r[xcarrosCols.cc]) || null : null,
            data_agenda: xcarrosCols.data ? toIso(r[xcarrosCols.data]) : null,
            hr_inicio: xcarrosCols.hrInicio ? toIso(r[xcarrosCols.hrInicio]) : null,
            hr_final: xcarrosCols.hrFim ? toIso(r[xcarrosCols.hrFim]) : null,
            origem: xcarrosCols.origem ? cleanText(r[xcarrosCols.origem]) || null : null,
            destino: xcarrosCols.destino ? cleanText(r[xcarrosCols.destino]) || null : null,
            solicitante: xcarrosCols.solicitante ? cleanText(r[xcarrosCols.solicitante]) || null : null,
            usuario: xcarrosCols.usuario ? cleanText(r[xcarrosCols.usuario]) || null : null,
            observacoes: xcarrosCols.observacoes ? cleanText(r[xcarrosCols.observacoes]) || null : null,
            raw: r as any,
          };
        });
        for (let i = 0; i < ridesPayload.length; i += 500) {
          const { error } = await supabase.from("ride_records").insert(ridesPayload.slice(i, i + 500));
          if (error) throw error;
        }
        qc.invalidateQueries({ queryKey: ["rides", measurementId] });
      }

      // recalcula totais
      const [{ data: all }, { data: expenseRows }] = await Promise.all([
        supabase
          .from("measurement_items")
          .select("valor,valor_glosa")
          .eq("measurement_id", measurementId),
        supabase
          .from("expense_records")
          .select("valor")
          .eq("measurement_id", measurementId),
      ]);

      const bruto =
        (all ?? []).reduce((s, x) => s + Number(x.valor), 0) +
        (expenseRows ?? []).reduce((s, x) => s + Number(x.valor), 0);
      const glosa = (all ?? []).reduce((s, x) => s + Number(x.valor_glosa), 0);
      const { data: mRow } = await supabase
        .from("measurements")
        .select("valor_glosa_sla")
        .eq("id", measurementId)
        .single();
      const sla = Number(mRow?.valor_glosa_sla ?? 0);
      await supabase
        .from("measurements")
        .update({ valor_bruto: bruto, valor_glosa: glosa, valor_liquido: bruto - glosa - sla })
        .eq("id", measurementId);

      const importedCount = consolidatedMatched.length + (tplMode !== "default" ? fzAlloc.length : 0);
      if (validate && importedCount === 0) {
        toast.success(`${validatedCount} lançamento(s) validado(s)`);
      } else {
        toast.success(`${importedCount} itens importados${validate ? ` e ${validatedCount} validado(s)` : ""}`);
      }
      qc.invalidateQueries({ queryKey: ["mi", measurementId] });
      qc.invalidateQueries({ queryKey: ["m", measurementId] });
      qc.invalidateQueries({ queryKey: ["expenses", measurementId] });
      onImported();
      setOpen(false);
      setFileName("");
      setHeaders([]);
      setRawRows([]);
      setTplMode("default");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleExportComplete = async () => {
    if (exportingComplete || busy) return;
    setExportingComplete(true);
    try {
      const { exportMedicaoCompletaExcel } = await import("@/lib/export-medicao-completa");
      const result = await exportMedicaoCompletaExcel(measurementId);
      toast.success(`Planilha gerada: ${result.filename} (${result.sheets.length} abas, ${result.rows} linhas de rateio)`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível exportar a medição completa");
    } finally {
      setExportingComplete(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={triggerVariant ?? "outline"}>
          <Upload className="mr-1 h-4 w-4" />
          {triggerLabel ?? "Importar relatório do fornecedor"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Importar BM - Fornecedor
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {isLotus && (
            <div className="flex items-center justify-between gap-3 rounded-md border border-primary/30 bg-primary/5 p-3">
              <div className="text-xs">
                <div className="font-semibold">Modelo Lotus · Contrato {LOTUS_CONTRACT}</div>
                <div className="text-muted-foreground">
                  Cada linha = 1 corrida. As corridas serão contadas por <strong>ITEM QQP</strong> e gravadas como Qtd Mês.
                </div>
              </div>
              <Button asChild size="sm" variant="secondary">
                <a href={LOTUS_TEMPLATE_URL} download>
                  <Download className="mr-1 h-4 w-4" />
                  Baixar modelo Lotus
                </a>
              </Button>
            </div>
          )}

          {isFZ && (
            <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-xs">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="min-w-0 font-semibold">Fórmula Zero · Contrato {numeroContrato}</div>
                {numeroContrato?.trim() === "4600010857" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full sm:w-auto"
                    disabled={exportingComplete || busy}
                    onClick={handleExportComplete}
                  >
                    {exportingComplete ? <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" /> : <Download className="mr-2 h-4 w-4 shrink-0" />}
                    {exportingComplete ? "Gerando arquivo…" : "Exportar medição completa"}
                  </Button>
                )}
                <BmFornecedorComparacaoDialog
                  measurementId={measurementId}
                  contractId={contractId}
                  onApplied={onImported}
                />
              </div>
              <div className="text-muted-foreground">
                Modelos suportados (detecção automática pelas colunas do arquivo):
                <ul className="ml-4 mt-1 list-disc">
                  <li><strong>Modelo Frota</strong>: agrupa por <em>MODELO</em> e considera primeiro a coluna <em>QTD VALIDADA PELO FISCAL</em> (ou <em>DIÁRIAS</em>); se não existir, usa <em>DIÁRIAS DISPONÍVEIS</em>. Cálculo por linha: <code>= 1/30 × [@QTD]</code> (3 casas decimais, ex.: 10/30 = 0,333). Linha/descrição/preço vêm da QQP existente.</li>
                  <li><strong>Modelo Despesas</strong>: importa somente linhas com <em>STATUS DE APROVAÇÃO = AUTORIZADO</em>; mapeia ao item QQP pelo prefixo de <em>QUAL O TIPO DE COBRANÇA</em> (ex.: "30.40"); valor = <em>VALOR AUTORIZADO FISCAL</em>.</li>
                </ul>
                {tplMode !== "default" && (
                  <div className="mt-2 font-semibold text-primary">
                    Modelo detectado: {tplMode === "fz_frota" ? "FROTA" : "DESPESAS"}
                  </div>
                )}
              </div>
            </div>
          )}

          {isBoa && (
            <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">Passagens Abertas · Contrato {numeroContrato}</div>
                <a
                  href="/modelos/MODELO_BOA_ESPERANCA.xlsx"
                  download
                  className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-background px-2 py-1 text-2xs font-medium text-primary hover:bg-primary/10"
                >
                  ⬇ Baixar modelo (.xlsx)
                </a>
              </div>
              <div className="mt-2 text-muted-foreground">
                Cada linha do arquivo é <strong>1 passagem</strong>. A coluna <em>DOC_CLIENTE</em> (ou <em>Documento</em>) é
                interpretada como <strong>Centro de Custo</strong> e usada no rateio.
                Selecione o item da QQP correspondente — todas as passagens serão valorizadas
                como <code>1 × preço unitário</code> desse item.
                {tplMode === "boa_passagens" && (
                  <div className="mt-2 font-semibold text-primary">
                    Modelo detectado: PASSAGENS ABERTAS · {rawRows.length} passagem(ns)
                  </div>
                )}
              </div>
            </div>
          )}

          {isXcarros && (
            <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-xs">
              <div className="font-semibold">XCARROS · Contrato {numeroContrato}</div>
              <div className="mt-1 text-muted-foreground">
                Cada linha do arquivo = <strong>1 corrida</strong>. Agrupamos por <strong>Item QQP</strong>.
                <ul className="ml-4 mt-1 list-disc">
                  <li>Filtro: somente linhas cuja <em>Ciclo/COMPETÊNCIA DA MEDIÇÃO</em> = <strong>{medCompetencia || "—"}</strong></li>
                  <li>Centro de Custo = coluna <em>PARA - Centro de Custo</em></li>
                  <li>Quantidade por corrida = <em>Total QQP</em> (ou <code>Valor unitário QQP × Distância Total com retorno</code> quando ausente) + <code>Tempo de Espera (min) × 1,67</code></li>
                  <li>Valor por corrida = <code>MAX(Valor QQP, Tarifa Base)</code> — Tarifa Base é piso mínimo</li>
                </ul>
                {tplMode === "xcarros_rides" && (
                  <div className="mt-2 font-semibold text-primary">
                    Modelo detectado: XCARROS · {rawRows.length} corrida(s)
                  </div>
                )}
              </div>
            </div>
          )}


          {tplMode === "boa_passagens" && (
            <div className="rounded-md border bg-muted/30 p-3">
              <Label className="text-xs">Item da QQP padrão (fallback)</Label>
              <NativeSelect
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={boaQqpItemId}
                onChange={(e) => setBoaQqpItemId(e.target.value)}
              >
                <option value="">— opcional: usar somente a coluna QQP da planilha —</option>
                {qqp.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.linha} · {q.descricao} ({q.preco_unitario.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})
                  </option>
                ))}
              </NativeSelect>
              <p className="mt-1 text-2xs text-muted-foreground">
                A <strong>linha QQP</strong> é vinculada automaticamente pela coluna <strong>{fzCols.qqp || "QQP"}</strong> da planilha contra os itens cadastrados no contrato.
                Use o seletor acima apenas como fallback para linhas que vierem sem QQP.
                Coluna do Centro de Custo: <strong>{fzCols.documento || fzCols.cc || "não encontrada"}</strong>.
              </p>
            </div>
          )}



          <div>
            <Label>Arquivo (.xlsx, .xls ou .csv)</Label>
            <Input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
            {isFZ && fzSheetsFound.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {([["boletim", "Boletim de medição"], ["despesa", "Despesas reembolsáveis"]] as const).map(([k, label]) => (
                  <Button
                    key={k}
                    type="button"
                    size="sm"
                    variant={fzSheet === k ? "default" : "outline"}
                    onClick={() => { setFzSheet(k); if (lastFile) handleFile(lastFile, k); }}
                  >
                    Aba: {label}
                  </Button>
                ))}
              </div>
            )}

            <p className="mt-1 text-xs text-muted-foreground">
              As quantidades por <strong>linha QQP</strong> serão somadas e gravadas em <strong>Qtd Mês</strong>.
              Itens já existentes terão a quantidade substituída; glosas anteriores são preservadas.
            </p>
          </div>

          {supplierClosing && (
            <div className="space-y-3 rounded-md border p-4">
              <h3 className="font-semibold">Boletim e despesas reconhecidos</h3>
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div><dt className="text-xs text-muted-foreground">Veículos</dt><dd className="font-semibold">{supplierClosing.services.length}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Despesas autorizadas</dt><dd className="font-semibold">{supplierClosing.expenses.length} · {round3(supplierClosing.expenses.reduce((s, r) => s + r.valor, 0)).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 3 })}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Glosa de diárias · fornecedor</dt><dd className="font-semibold text-destructive">{supplierClosing.glosa.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 3 })}</dd></div>
              </dl>
              <p className="text-xs text-muted-foreground">SLA e Rateio: mantidos conforme o BM Norauto. Medição permanece aberta para conferência.</p>
              <Button disabled={busy} onClick={() => importAll()}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{busy ? "Lançando…" : "Lançar boletim e despesas"}
              </Button>
            </div>
          )}

          {headers.length > 0 && (
            <div className="rounded-md border bg-muted/30 p-3">
              <Label className="text-xs">Coluna “Centro de Custo”</Label>
              <NativeSelect
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={colCcOverride || (fzCols.cc ?? "")}
                onChange={(e) => setColCcOverride(e.target.value)}
              >
                <option value="">— detectar automaticamente —</option>
                {headers.map((h) => (
                  <option key={h} value={h}>{h}</option>
                ))}
              </NativeSelect>
              <p className="mt-1 text-2xs text-muted-foreground">
                Coluna usada para o rateio por Centro de Custo. Detecção automática:{" "}
                <strong>{fzCols.cc || "nenhuma encontrada"}</strong>. Selecione manualmente se quiser sobrescrever
                (ex.: planilhas onde <em>CTR</em> é nº de contrato, não CC).
              </p>
            </div>
          )}


          {tplMode === "default" && headers.length > 0 && (
            <div className="grid grid-cols-2 gap-3 rounded-md border bg-muted/30 p-3">
              <div>
                <Label className="text-xs">Coluna “Linha QQP / Item”</Label>
                <NativeSelect
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                  value={colLinha}
                  onChange={(e) => setColLinha(e.target.value)}
                >
                  <option value="">— selecione —</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <Label className="text-xs">Coluna “Quantidade”</Label>
                <NativeSelect
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                  value={colQtd}
                  onChange={(e) => setColQtd(e.target.value)}
                >
                  <option value="">— selecione —</option>
                  <option value="__COUNT__">⚙ Contar linhas (1 corrida por linha)</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </NativeSelect>
              </div>
              <p className="col-span-2 text-2xs text-muted-foreground">
                <strong>Regra especial:</strong> para a linha QQP <strong>50</strong> (Horas), a quantidade é calculada por
                registro como <code>(Tempo Parado ÷ 60) + QTD de Horas Fiscal</code>
                {colTempoParado || colHorasFiscal ? (
                  <> · colunas detectadas: <em>{colTempoParado || "—"}</em> + <em>{colHorasFiscal || "—"}</em></>
                ) : (
                  <> · <span className="text-warning">colunas “Tempo Parado” e “QTD de Horas Fiscal” não encontradas no arquivo</span></>
                )}.
              </p>
            </div>
          )}

          {tplMode === "default" && rawRows.length > 0 && (!colCorrida || !colData) && (
            <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-xs">
              <div className="font-semibold flex items-center gap-1">
                <AlertTriangle className="h-4 w-4" /> Conferência de duplicidades desativada
              </div>
              <div className="text-muted-foreground">
                Para detectar duplicidades é necessário identificar as colunas <strong>Nº da Corrida</strong> e <strong>Data</strong>.
                {!colCorrida && " Coluna do Nº da Corrida não encontrada."}
                {!colData && " Coluna de Data não encontrada."}
              </div>
            </div>
          )}

          {dupRows.length > 0 && (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold flex items-center gap-1 text-destructive">
                  <AlertTriangle className="h-4 w-4" />
                  {dupRows.length} lançamento(s) recusado(s) — não serão importados
                </div>
                <Button size="sm" variant="outline" onClick={downloadDupReport}>
                  <Download className="mr-1 h-4 w-4" /> Baixar relatório de recusas
                </Button>
              </div>
              <div className="max-h-[240px] overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-20">Linha</TableHead>
                      <TableHead>Nº Corrida</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead>ITEM QQP</TableHead>
                      <TableHead>Competência origem</TableHead>
                      <TableHead>Motivo da recusa</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dupRows.slice(0, 300).map((d) => (
                      <TableRow key={`${d.idx}-${d.tipo}`} className="bg-destructive/10 text-destructive">
                        <TableCell className="font-mono text-xs">#{d.idx + 2}</TableCell>
                        <TableCell className="text-xs font-mono">{d.numero}</TableCell>
                        <TableCell className="text-xs">{d.data}</TableCell>
                        <TableCell className="text-xs">{d.item}</TableCell>
                        <TableCell className="text-xs font-mono">{d.competencia || "—"}</TableCell>
                        <TableCell className="text-xs">{d.motivo}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}


          {tplMode !== "default" && fzAudit.length > 0 && (
            <div className="rounded-md border bg-muted/30 p-3">
              {(() => {
                const ccPlanilhaCount = fzAudit.filter((a) => a.cc_source === "planilha" && !!a.cc).length;
                const ccHistoricoCount = fzAudit.filter((a) => a.cc_source === "historico" && !!a.cc).length;
                const ccAusenteCount = fzAudit.filter((a) => !a.cc).length;
                return (
                  <div className="mb-2 flex flex-wrap gap-2 text-2xs">
                    <span className="rounded-md border bg-background px-2 py-0.5">CC planilha: <strong>{ccPlanilhaCount}</strong></span>
                    <span className="rounded-md border bg-background px-2 py-0.5">CC base: <strong>{ccHistoricoCount}</strong></span>
                    <span className="rounded-md border bg-background px-2 py-0.5">Sem CC: <strong>{ccAusenteCount}</strong></span>
                  </div>
                );
              })()}
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold">
                  Relatório de auditoria · {tplMode === "fz_frota" ? "FROTA" : tplMode === "boa_passagens" ? "PASSAGENS ABERTAS" : "DESPESAS"}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md border bg-success/10 px-2 py-0.5 text-success">
                    ✓ {fzAudit.filter((a) => a.status === "mapeado").length} mapeados
                  </span>
                  <span className="rounded-md border bg-destructive/10 px-2 py-0.5 text-destructive">
                    ⚠ {fzAudit.filter((a) => a.status === "rejeitado").length} rejeitados
                  </span>
                  <Button size="sm" variant="outline" onClick={downloadFzAudit}>
                    <Download className="mr-1 h-4 w-4" /> Baixar CSV
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => importAll({ validate: true })}
                    disabled={busy}
                    title="Importa itens, grava rateios por Centro de Custo e marca como validado"
                  >
                    {busy ? "Validando…" : `Importar e Validar (${fzAudit.filter((a) => a.status === "mapeado").length})`}
                  </Button>
                </div>
              </div>
              {fzCols.cc ? (
                <p className="mb-2 text-2xs text-muted-foreground">
                  Centro de Custo lido da coluna <strong>{fzCols.cc}</strong> com fallback pela base histórica do contrato · {fzAlloc.length} rateio(s) por CC serão gravados em <em>Allocations</em>.
                </p>
              ) : (
                <p className="mb-2 text-2xs text-warning">
                  Nenhuma coluna de Centro de Custo encontrada no arquivo. Estou usando fallback pela base histórica do contrato quando existir; sem isso, o rateio ficará como <strong>—</strong>.
                </p>
              )}
              <div className="max-h-[260px] overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16">Linha</TableHead>
                      <TableHead>{tplMode === "fz_frota" ? "Modelo" : tplMode === "boa_passagens" ? "Passagem / Passageiro" : "Cobrança"}</TableHead>
                      <TableHead>CC</TableHead>
                      <TableHead>QQP</TableHead>
                      <TableHead className="text-right">Qtd</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Motivo</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {fzAudit.slice(0, 500).map((a) => (
                      <TableRow
                        key={a.idx}
                        className={a.status === "rejeitado" ? "bg-destructive/5" : ""}
                      >
                        <TableCell className="font-mono text-xs">#{a.idx + 2}</TableCell>
                        <TableCell className="max-w-[200px] truncate text-xs" title={a.chave}>{a.chave}</TableCell>
                        <TableCell className="text-xs" title={a.cc_desc}>
                          {a.cc ? <><span className="font-mono">{a.cc}</span>{a.cc_desc ? <span className="ml-1 text-muted-foreground">· {a.cc_desc}</span> : null}<span className="ml-1 text-3xs uppercase text-muted-foreground">({a.cc_source === "planilha" ? "planilha" : a.cc_source === "historico" ? "base" : "sem origem"})</span></> : "—"}
                        </TableCell>
                        <TableCell className="max-w-[220px] truncate text-xs" title={a.qqp_descricao}>
                          {a.qqp_linha ? <><span className="font-mono">{a.qqp_linha}</span> · {a.qqp_descricao}</> : "—"}
                        </TableCell>
                        <TableCell className="text-right text-xs" title={tplMode === "fz_frota" ? `1/30 × ${(a.qtd * 30).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} diárias = ${a.qtd.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}` : undefined}>
                          {tplMode === "fz_frota"
                            ? a.qtd.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })
                            : a.qtd.toLocaleString("pt-BR")}
                        </TableCell>
                        <TableCell className="text-right text-xs">
                          {a.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                        </TableCell>
                        <TableCell className="text-xs">
                          {a.status === "mapeado" ? (
                            <span className="text-success">✓ mapeado</span>
                          ) : (
                            <span className="text-destructive">⚠ rejeitado</span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">{a.motivo || "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {aggregated.length > 0 && (
            <>
              <div className="flex flex-wrap gap-3 text-sm">
                <div className="rounded-md border bg-muted/30 px-3 py-1">
                  <strong>{fileName}</strong>
                </div>
                {dupCheck && (
                  <div className="rounded-md border bg-muted/30 px-3 py-1">Verificando duplicidades…</div>
                )}
                <div className="rounded-md border bg-success/10 px-3 py-1 text-success">
                  ✓ {consolidatedMatched.length} itens conciliados
                </div>
                {unmatched.length > 0 && (
                  <div className="rounded-md border bg-destructive/10 px-3 py-1 text-destructive">
                    ⚠ {unmatched.length} sem correspondência na QQP
                  </div>
                )}
                {dupRows.length > 0 && (
                  <div className="rounded-md border bg-destructive/10 px-3 py-1 text-destructive">
                    ⚠ {dupRows.length} recusa(s) — ver relatório
                  </div>
                )}
              </div>
              <div className="max-h-[380px] overflow-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-24">QQP</TableHead>
                      <TableHead>Descrição (QQP)</TableHead>
                      <TableHead>Centro de Custo</TableHead>
                      <TableHead className="text-right">Qtd somada</TableHead>
                      <TableHead className="text-right">Preço</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {aggregated.slice(0, 300).flatMap((r) => {
                      // Agrega por CC a partir do fzAudit, casando por qqp_item_id ou pela linha QQP
                      const ccAgg = new Map<string, { qtd: number; valor: number }>();
                      for (const a of fzAudit) {
                        const sameItem = r.qqp_item_id && a.qqp_item_id === r.qqp_item_id;
                        const sameLinha = !sameItem && a.qqp_linha && norm(a.qqp_linha) === norm(r.linha);
                        if (!sameItem && !sameLinha) continue;
                        const cc = a.cc || "—";
                        const prev = ccAgg.get(cc) ?? { qtd: 0, valor: 0 };
                        prev.qtd += a.qtd || 1;
                        prev.valor += a.valor || 0;
                        ccAgg.set(cc, prev);
                      }
                      const ccs = Array.from(ccAgg.entries()).sort(
                        (a, b) => b[1].qtd - a[1].qtd || b[1].valor - a[1].valor || a[0].localeCompare(b[0]),
                      );
                      const rows: ReactElement[] = [];
                      // Linha-cabeçalho do QQP (total)
                      rows.push(
                        <TableRow key={`${r.linha}-total`} className={!r.match ? "bg-destructive/5" : "bg-muted/40"}>
                          <TableCell className="font-mono text-xs font-semibold">{r.linha}</TableCell>
                          <TableCell className="max-w-[260px] truncate text-xs font-semibold" title={r.descricao}>{r.descricao}</TableCell>
                          <TableCell className="text-xs text-muted-foreground italic">{ccs.length} CC · total</TableCell>
                          <TableCell className="text-right text-xs font-semibold">{r.quantidade.toLocaleString("pt-BR")}</TableCell>
                          <TableCell className="text-right text-xs">{r.preco.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</TableCell>
                          <TableCell className="text-right text-xs font-semibold">{r.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</TableCell>
                          <TableCell className="text-xs">{r.match ? "✓ OK" : "Sem QQP"}</TableCell>
                        </TableRow>,
                      );
                      // Uma sub-linha por CC
                      for (const [cc, agg] of ccs) {
                        rows.push(
                          <TableRow key={`${r.linha}-${cc}`} className="bg-background">
                            <TableCell className="text-xs text-muted-foreground pl-6">↳</TableCell>
                            <TableCell className="text-xs text-muted-foreground">por centro de custo</TableCell>
                            <TableCell className="max-w-[220px] truncate text-xs font-mono" title={cc}>{cc}</TableCell>
                            <TableCell className="text-right text-xs">{agg.qtd.toLocaleString("pt-BR")}</TableCell>
                            <TableCell className="text-right text-xs text-muted-foreground">{r.preco.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</TableCell>
                            <TableCell className="text-right text-xs">{agg.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">—</TableCell>
                          </TableRow>,
                        );
                      }
                      return rows;
                    })}
                  </TableBody>

                </Table>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="destructive"
                  onClick={clearImported}
                  disabled={busy}
                  title="Apaga itens, rateios e corridas já importados desta medição"
                >
                  Limpar importação anterior
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setRawRows([]);
                    setHeaders([]);
                    setFileName("");
                    setTplMode("default");
                  }}
                >
                  Limpar tela
                </Button>
                <Button onClick={() => importAll({ validate: false })} disabled={busy || consolidatedMatched.length === 0} variant="outline">
                  {busy ? "Importando…" : `Importar ${consolidatedMatched.length} itens`}
                </Button>
                <Button onClick={() => importAll({ validate: true })} disabled={busy}>
                  {busy ? "Processando…" : `Importar e Validar ${consolidatedMatched.length || fzAudit.filter((a) => a.status === "mapeado").length}`}
                </Button>
              </div>

            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
