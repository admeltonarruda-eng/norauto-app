/** Máscaras de digitação (só formato; o mesmo padrão com pontos que já é gravado hoje). */
const dig = (v: string) => v.replace(/\D/g, "");

export function mascaraCpf(v: string): string {
  const d = dig(v).slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

export function mascaraCnpj(v: string): string {
  const d = dig(v).slice(0, 14);
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3/$4").replace(/\/(\d{4})(\d{1,2})$/, "/$1-$2");
}

/** CPF até 11 dígitos, CNPJ acima disso. */
export function mascaraDocumento(v: string): string {
  return dig(v).length <= 11 ? mascaraCpf(v) : mascaraCnpj(v);
}

export function mascaraTelefone(v: string): string {
  const d = dig(v).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
