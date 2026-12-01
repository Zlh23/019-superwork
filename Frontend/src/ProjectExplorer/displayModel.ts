const DOMAIN_PALETTE = Array.from({ length: 15 }, (_, index) => `var(--color-domain-${index + 1})`);
export const DISTRIBUTION_PALETTE = Array.from({ length: 12 }, (_, index) => `var(--color-distribution-${index + 1})`);

const nameCollator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });

export function sortByName<T extends { name: string }>(items: T[]): T[] {
  return [...items].sort((left, right) => nameCollator.compare(left.name, right.name));
}

export function colorsForDomains(names: string[], accents: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries([...new Set(names.filter(Boolean))].map((name, index) => [
    name,
    accents[name] || DOMAIN_PALETTE[index % DOMAIN_PALETTE.length],
  ]));
}

export function displayEnvName(name: string): string {
  return name.replace(/\s+(?:ENV|Environment)\s*$/i, "").trim() || name;
}
