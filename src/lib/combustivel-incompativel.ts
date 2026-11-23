/** Alerta "combustível incompatível": produto lançado × tipo do veículo, conferido com o R$/L e o histórico da placa (browser-safe, só sinaliza). */
import { familiaProduto, normTipoCombustivel, produtoCompativel, tipoPeloHistorico } from "./tipo-combustivel";
import type { LancProduto } from "./produto-sugerido";

export type AlertaIncompativel = { id: string; produto: string; tipo: string | null; gravidade: "alta" | "media"; motivos: string[] };
const FAM = { diesel: "DIESEL", gasolina: "GASOLINA", etanol: "ETANOL" } as const;

/**
 * Alta = incompatível com o cadastro E (o R$/L parece de outro combustível OU a placa sempre usou outro).
 * Média = só uma das evidências (cadastro, preço ou histórico) aponta problema.
 */
export function alertasIncompativeis(lancs: LancProduto[], tipoCadastro: Map<string, string | null>, historico: Map<string, (string | null)[]>, med: Map<string, number>): AlertaIncompativel[] {
  const out: AlertaIncompativel[] = [];
  for (const l of lancs) {
    if (!l.combustivel || !l.veiculo_id) continue;
    const f = familiaProduto(l.combustivel); if (!f || f === "outro") continue;
    const tipo = normTipoCombustivel(tipoCadastro.get(l.veiculo_id) ?? null);
    const motivos: string[] = [];
    const cad = produtoCompativel(tipo, l.combustivel) === false;
    if (cad) motivos.push(`veículo cadastrado como ${tipo}`);
    const hist = (historico.get(l.veiculo_id) ?? []);
    const ph = tipoPeloHistorico(hist);
    // Pelo histórico só diesel × não diesel conta: gasolina ↔ etanol é normal em carro flex sem tipo cadastrado.
    const histDiverge = ph.tipo != null && ph.tipo.startsWith("Diesel") !== (f === "diesel");
    if (histDiverge) motivos.push(`placa costuma usar ${ph.tipo} (${ph.motivo})`);
    const p = l.litros && l.litros > 0 && l.valor_total != null ? Number(l.valor_total) / Number(l.litros) : null;
    let precoDiverge = false;
    if (p != null) {
      const proprio = med.get(`${l.filial_id ?? ""}|${FAM[f]}`);
      const outros = (Object.keys(FAM) as (keyof typeof FAM)[]).filter((k) => k !== f).map((k) => ({ k, m: med.get(`${l.filial_id ?? ""}|${FAM[k]}`) })).filter((x): x is { k: keyof typeof FAM; m: number } => x.m != null);
      const perto = outros.find((o) => Math.abs(p - o.m) / o.m <= 0.05);
      if (perto && (proprio == null || Math.abs(p - proprio) / proprio > 0.1)) { precoDiverge = true; motivos.push(`R$/L ${p.toFixed(3)} parece ${FAM[perto.k]}`); }
    }
    const n = [cad, histDiverge, precoDiverge].filter(Boolean).length;
    if (!n) continue;
    out.push({ id: l.id, produto: l.combustivel, tipo, gravidade: cad && n >= 2 ? "alta" : "media", motivos });
  }
  return out;
}

/** Categoria do motivo da sugestão de produto, para o filtro da fila. */
export function categoriaMotivo(motivo: string): "tanque" | "preco_fora" | "ambiguo" | "historico" | "ok" {
  if (/acima do tanque/.test(motivo)) return "tanque";
  if (/fora do padrão/.test(motivo)) return "preco_fora";
  if (/serve para/.test(motivo)) return "ambiguo";
  if (/histórico da placa/.test(motivo)) return "historico";
  return "ok";
}
