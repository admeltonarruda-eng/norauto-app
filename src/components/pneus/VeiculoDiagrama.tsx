import type { ReactNode } from "react";
import { num } from "@/components/frota/data";
import { POSICAO_LABEL, situacaoPneu, type Layout } from "@/lib/pneus";

export type PneuDiagrama = { numero_fogo: string; sulco_atual: number; status: string; marca?: string | null; medida?: string | null };

const TAM = {
  md: { w: 62, h: 92, gap: 4, corpo: 136, capo: 18, para: 26, teto: 46, carga: 64, traseira: 20, fogo: "text-[12px]", sub: "text-[10px]" },
  sm: { w: 50, h: 74, gap: 3, corpo: 104, capo: 12, para: 18, teto: 32, carga: 40, traseira: 14, fogo: "text-[10px]", sub: "text-[9px]" },
} as const;

const TOM = {
  ok: { borda: "border-success", tinta: "bg-success/15", texto: "text-foreground", ponto: "bg-success" },
  recapar: { borda: "border-warning", tinta: "bg-warning/30", texto: "text-foreground", ponto: "bg-warning" },
  critico: { borda: "border-destructive", tinta: "bg-destructive/15", texto: "text-destructive", ponto: "bg-destructive" },
} as const;

/**
 * Desenho do veículo visto de cima, com cada pneu na sua posição (eixos, lado esquerdo/direito, interno/externo e estepe).
 * Cores: verde = bom, amarelo = recapar, vermelho = crítico, tracejado = posição vazia.
 */
export function VeiculoDiagrama<P extends PneuDiagrama>({ layout, pneuEm, onClick, selecionado, rotulo, tamanho = "md", podeMontar = true }: {
  layout: Layout;
  pneuEm: (pos: string) => P | undefined;
  onClick?: (pos: string, pneu: P | undefined) => void;
  selecionado?: string | null;
  rotulo?: string;
  tamanho?: keyof typeof TAM;
  /** Posições vazias aceitam clique (montar / destino de rodízio). */
  podeMontar?: boolean;
}) {
  const t = TAM[tamanho];
  const lado = Math.max(...layout.eixos.map((e) => Math.max(e.esquerdo.length, e.direito.length)));
  const gW = lado * t.w + (lado - 1) * t.gap;
  const pesado = lado > 1;
  const cols = { gridTemplateColumns: `${gW}px ${t.corpo}px ${gW}px` };
  const [frente, ...traseiros] = layout.eixos;

  const Pneu = ({ pos }: { pos: string }) => {
    const p = pneuEm(pos);
    const tom = p ? TOM[situacaoPneu(p)] : null;
    const sel = selecionado === pos;
    const clicavel = !!onClick && (!!p || podeMontar);
    const titulo = `${POSICAO_LABEL[pos] ?? pos}${p ? ` — ${p.numero_fogo} · ${num(p.sulco_atual, 1)} mm${p.marca ? ` · ${p.marca}` : ""}${p.medida ? ` ${p.medida}` : ""}` : " — vazio"}`;
    return (
      <button type="button" title={titulo} aria-label={titulo} disabled={!clicavel} onClick={() => onClick?.(pos, p)}
        style={{ width: t.w, height: t.h }}
        className={`relative z-10 flex shrink-0 flex-col items-center justify-center gap-0.5 overflow-hidden px-1.5 rounded-[10px] border-2 bg-card leading-tight shadow-sm transition
          ${tom ? tom.borda : "border-dashed border-muted-foreground/40 text-muted-foreground"}
          ${sel ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""}
          ${clicavel ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-md" : "cursor-default"}`}>
        {tom && <span className={`absolute inset-0 ${tom.tinta}`} />}
        {tom && <><span className="pneu-banda absolute bottom-1.5 left-[3px] top-1.5 w-[3px] rounded-full" /><span className="pneu-banda absolute bottom-1.5 right-[3px] top-1.5 w-[3px] rounded-full" /></>}
        <span className={`relative font-medium text-muted-foreground ${t.sub}`}>{pos}</span>
        {p ? (
          <>
            <span className={`relative font-bold ${t.fogo} ${tom?.texto}`}>{p.numero_fogo}</span>
            <span className={`relative flex items-center gap-0.5 whitespace-nowrap ${t.sub}`}><span className={`h-1.5 w-1.5 rounded-full ${tom?.ponto}`} />{num(p.sulco_atual, 1)} mm</span>
          </>
        ) : <span className={`relative ${t.sub}`}>{clicavel ? "+ montar" : "vazio"}</span>}
      </button>
    );
  };

  const Grupo = ({ pos, lado: l }: { pos: string[]; lado: "e" | "d" }) => (
    <div className={`flex ${l === "e" ? "justify-start" : "justify-end"}`} style={{ gap: t.gap }}>{pos.map((x) => <Pneu key={x} pos={x} />)}</div>
  );

  const Eixo = ({ e, tracao }: { e: Layout["eixos"][number]; tracao?: boolean }) => (
    <div className="relative grid items-center" style={cols}>
      <div className="absolute inset-x-3 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-foreground/25" />
      <Grupo pos={e.esquerdo} lado="e" />
      <div className="relative flex flex-col items-center">
        {tracao && <span className="relative z-10 h-4 w-4 rounded-full border-2 border-foreground/30 bg-card" />}
        <span className={`absolute -top-4 whitespace-nowrap font-medium text-muted-foreground ${t.sub}`}>{e.nome.replace(/ \(.*\)/, "")}</span>
      </div>
      <Grupo pos={e.direito} lado="d" />
    </div>
  );

  const Faixa = ({ h, children }: { h: number; children?: ReactNode }) => (
    <div className="grid" style={{ ...cols, height: h }}><div /><div className="relative px-2">{children}</div><div /></div>
  );

  return (
    <div className="mx-auto w-fit select-none">
      <div className="mb-1 grid text-center font-semibold text-muted-foreground" style={cols}>
        <span className={t.sub}>ESQUERDO</span>
        <span className={`text-primary ${t.sub}`}>▲ FRENTE</span>
        <span className={t.sub}>DIREITO</span>
      </div>
      <div className="relative">
        {/* carroceria */}
        <div className="absolute inset-y-0 rounded-[26px] border-2 border-primary/30 bg-muted shadow-md"
          style={{ left: gW - 6, right: gW - 6, borderBottomLeftRadius: pesado ? 10 : 22, borderBottomRightRadius: pesado ? 10 : 22 }} />
        <div className="relative">
          <Faixa h={t.capo + 6}>
            <div className="flex justify-between pt-1.5"><span className="h-1.5 w-5 rounded-full bg-warning shadow-sm" /><span className="h-1.5 w-5 rounded-full bg-warning shadow-sm" /></div>
          </Faixa>
          <Eixo e={frente} />
          <Faixa h={t.para}><div className="mx-1 h-full rounded-b-sm rounded-t-[16px] bg-gradient-to-b from-primary/35 to-primary/15" /></Faixa>
          <Faixa h={t.teto}>
            <div className="flex h-full items-center justify-center rounded-md border border-primary/15 bg-card/70">
              {rotulo && <span className={`rounded border border-primary/30 bg-card px-1 font-bold tracking-wide text-primary ${t.sub}`}>{rotulo}</span>}
            </div>
          </Faixa>
          {pesado ? (
            <Faixa h={t.carga}>
              <div className="flex h-full flex-col justify-center gap-1 rounded-md border-t-2 border-dashed border-primary/20 pt-1">
                <span className="mx-auto h-1 w-4/5 rounded-full bg-warning/80" />
                <span className={`text-center text-muted-foreground ${t.sub}`}>carroceria</span>
              </div>
            </Faixa>
          ) : (
            <Faixa h={Math.round(t.para * 0.6)}><div className="mx-2 h-full rounded-b-[12px] rounded-t-sm bg-gradient-to-t from-primary/35 to-primary/15" /></Faixa>
          )}
          {traseiros.map((e, i) => (
            <div key={e.nome} style={{ marginTop: i ? t.gap * 4 : 0 }}><Eixo e={e} tracao={pesado && i === 0} /></div>
          ))}
          <Faixa h={t.traseira + 4}>
            <div className="flex h-full items-end justify-between pb-1.5"><span className="h-1.5 w-5 rounded-full bg-destructive/70" /><span className="h-1.5 w-5 rounded-full bg-destructive/70" /></div>
          </Faixa>
        </div>
      </div>
      {layout.estepes.length > 0 && (
        <div className="mt-3 flex flex-col items-center gap-1">
          <span className={`font-semibold text-muted-foreground ${t.sub}`}>{layout.estepes.length > 1 ? "ESTEPES" : "ESTEPE"}</span>
          <div className="flex gap-2 rounded-xl border border-dashed border-primary/25 bg-muted/50 p-1.5">{layout.estepes.map((pos) => <Pneu key={pos} pos={pos} />)}</div>
        </div>
      )}
    </div>
  );
}

export function LegendaPneus() {
  const item = (cor: string, txt: string) => <span className="flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-full ${cor}`} />{txt}</span>;
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
      {item("bg-success", "Bom")}{item("bg-warning", "Recapar")}{item("bg-destructive", "Crítico")}
      <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-muted-foreground" />Vazio</span>
    </div>
  );
}
