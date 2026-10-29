/** Ordena linhas QQP pelas partes numéricas antes e depois do separador. */
export function compareQqp(a: string, b: string): number {
  const parse = (value: string) => {
    const raw = String(value ?? "").trim();
    const match = /^(-?\d+)(?:[.\-_/](-?\d+))?/.exec(raw);
    if (!match) return { main: Number.POSITIVE_INFINITY, sub: 0, hasSeparator: false, raw };
    return {
      main: Number.parseInt(match[1], 10),
      sub: match[2] == null ? 0 : Number.parseInt(match[2], 10),
      hasSeparator: match[2] != null,
      raw,
    };
  };

  const first = parse(a);
  const second = parse(b);
  if (first.main !== second.main) return first.main - second.main;
  if (first.hasSeparator !== second.hasSeparator) return first.hasSeparator ? 1 : -1;
  if (first.sub !== second.sub) return first.sub - second.sub;
  return first.raw.localeCompare(second.raw);
}