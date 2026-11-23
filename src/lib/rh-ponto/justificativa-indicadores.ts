// Indicadores das justificativas de ponto (browser-safe): volume por situação/tipo, atestados, dias, CID e tempo de cada etapa.
import { dentroDoPrazo, type StatusJustificativa, type TipoJustificativa } from "./justificativa";

export type LinhaInd = { data: string; tipo: TipoJustificativa; status: StatusJustificativa; colab_nome: string; colab_assinado_em: string; gestor_assinado_em: string | null; rh_em: string | null; atestado_dias: number | null; cid_codigo: string | null; anexo_path: string | null };
const horas = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 3_600_000;
const media = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);

export function indicadoresJustificativas(l: LinhaInd[]) {
  const por = <K extends string>(f: (x: LinhaInd) => K) => l.reduce<Record<string, number>>((m, x) => ((m[f(x)] = (m[f(x)] ?? 0) + 1), m), {});
  const at = l.filter((x) => x.tipo === "atestado");
  const decGestor = l.filter((x) => x.gestor_assinado_em), decRh = l.filter((x) => x.rh_em && x.gestor_assinado_em);
  const concl = l.filter((x) => x.status === "validada" || x.status === "recusada");
  const colab = por((x) => x.colab_nome);
  const capitulos = at.filter((x) => x.cid_codigo).reduce<Record<string, number>>((m, x) => { const k = x.cid_codigo!.slice(0, 1); m[k] = (m[k] ?? 0) + 1; return m; }, {});
  return {
    total: l.length, porStatus: por((x) => x.status), porTipo: por((x) => x.tipo),
    pendentes: l.filter((x) => x.status === "aguardando_gestor" || x.status === "aguardando_rh").length,
    atestados: at.length, diasAfastamento: at.reduce((s, x) => s + (x.atestado_dias ?? 0), 0),
    atestadosSemArquivo: at.filter((x) => !x.anexo_path).length,
    pctComCid: at.length ? at.filter((x) => x.cid_codigo).length / at.length : null,
    cidPorLetra: capitulos,
    horasGestor: media(decGestor.map((x) => horas(x.colab_assinado_em, x.gestor_assinado_em!))),
    horasRh: media(decRh.map((x) => horas(x.gestor_assinado_em!, x.rh_em!))),
    taxaValidacao: concl.length ? concl.filter((x) => x.status === "validada").length / concl.length : null,
    enviadasNoPrazo: l.length ? l.filter((x) => dentroDoPrazo(x.data, x.colab_assinado_em.slice(0, 10))).length / l.length : null,
    reincidentes: Object.entries(colab).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).map(([nome, n]) => ({ nome, n })),
  };
}
