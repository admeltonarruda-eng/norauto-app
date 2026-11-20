import { useEffect } from "react";

/** Campos de dinheiro: mostra o valor digitado já formatado em R$ logo abaixo do campo.
 *  Só visual: o campo continua numérico, com o mesmo valor, cálculo e validação. */
const PALAVRAS = /(r\$|valor|pre[cç]o|custo|total|desconto|frete|sal[aá]rio|parcela|montante|saldo|limite|unit[aá]rio|bruto|l[ií]quido|glosa|fatura|pago|medido|reembols|despesa|or[cç]amento|tarifa)/i;
const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dicas = new WeakMap<HTMLInputElement, HTMLElement>();

function rotulo(el: HTMLInputElement): string {
  const porId = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : "";
  const vizinho = el.parentElement?.querySelector("label")?.textContent;
  const avo = el.parentElement?.parentElement?.querySelector(":scope > label")?.textContent;
  // Campo dentro de tabela: usa o título da coluna.
  const celula = el.closest("td");
  const coluna = celula ? celula.closest("table")?.querySelectorAll("thead th")[(celula as HTMLTableCellElement).cellIndex]?.textContent : "";
  return [porId, vizinho, avo, coluna, el.getAttribute("aria-label"), el.placeholder, el.name].filter(Boolean).join(" ");
}

function ehDinheiro(el: EventTarget | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement) || el.type !== "number") return false;
  if (el.dataset["dinheiro"] === "nao") return false;
  if (el.dataset["dinheiro"] === "sim") return true;
  const r = rotulo(el);
  return PALAVRAS.test(r) && !/(%|litro|km|qtd|quantidade|dias|meses|horas)/i.test(r);
}

function atualizar(el: HTMLInputElement) {
  let dica = dicas.get(el);
  const n = el.value === "" ? NaN : Number(el.value);
  if (!Number.isFinite(n)) { dica?.remove(); dicas.delete(el); return; }
  if (!dica || !dica.isConnected) {
    dica = document.createElement("p");
    dica.className = "valor-formatado";
    dica.setAttribute("aria-live", "polite");
    el.insertAdjacentElement("afterend", dica);
    dicas.set(el, dica);
  }
  dica.textContent = fmt.format(n);
}

export function ValorAoVivo() {
  useEffect(() => {
    const aoDigitar = (e: Event) => { if (ehDinheiro(e.target)) atualizar(e.target); };
    const aoSair = (e: Event) => { if (e.target instanceof HTMLInputElement) { const d = dicas.get(e.target); d?.remove(); dicas.delete(e.target); } };
    document.addEventListener("input", aoDigitar, true);
    document.addEventListener("focusin", aoDigitar, true);
    document.addEventListener("focusout", aoSair, true);
    return () => {
      document.removeEventListener("input", aoDigitar, true);
      document.removeEventListener("focusin", aoDigitar, true);
      document.removeEventListener("focusout", aoSair, true);
    };
  }, []);
  return null;
}
