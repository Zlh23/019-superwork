const nameCollator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });

export function sortByName<T extends { name: string }>(items: T[]): T[] {
  return [...items].sort((left, right) => nameCollator.compare(left.name, right.name));
}
