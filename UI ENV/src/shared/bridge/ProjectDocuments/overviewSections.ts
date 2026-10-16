export function parseEnvironmentIntro(markdown: string): string[] {
  const sections = ["", "", ""];
  const titles = ["基础与依赖", "外部沟通", "Domain 职责"];
  let active = 0;
  let fenced = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const title = !fenced ? line.match(/^###\s+(.+)$/)?.[1]?.trim() : undefined;
    const index = title ? titles.indexOf(title) : -1;
    if (index >= 0) active = index;
    else sections[active] += line + "\n";
  }
  return sections.map(section => section.trim());
}
