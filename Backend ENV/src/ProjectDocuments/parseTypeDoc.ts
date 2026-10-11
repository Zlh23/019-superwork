/** 从 types.md 切段解析出标题 / 说明 / 字段表（保证三列都画出来） */

export type TypeFieldRow = {
  field: string;
  typeName: string;
  meaning: string;
};

export type ParsedTypeDoc = {
  title: string;
  desc: string;
  rows: TypeFieldRow[];
};

function stripTicks(s: string): string {
  return String(s || "")
    .trim()
    .replace(/^`+|`+$/g, "")
    .trim();
}

/** 解析悬停用的单段 type markdown */
export function parseTypeDocMarkdown(markdown: string): ParsedTypeDoc {
  const text = String(markdown || "").replace(/\r\n/g, "\n").trim();
  const lines = text.split("\n");
  let title = "";
  const descParts: string[] = [];
  const rows: TypeFieldRow[] = [];
  let inTable = false;

  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = line.match(/^##\s+(.+?)\s*$/);
    if (heading) {
      title = heading[1].trim();
      continue;
    }
    if (/^\|\s*字段/.test(line) || /^\|\s*---/.test(line)) {
      inTable = true;
      continue;
    }
    if (inTable && line.startsWith("|")) {
      const protectedPipes = line.replace(/\\\|/g, "\u0000");
      const cells = protectedPipes
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.replace(/\u0000/g, "|").trim());
      if (cells.length >= 3) {
        const field = stripTicks(cells[0]);
        if (!field || field === "字段" || /^-+$/.test(field)) continue;
        rows.push({
          field,
          typeName: stripTicks(cells[1]),
          meaning: cells.slice(2).join("|").trim(),
        });
      }
      continue;
    }
    if (inTable && !line.trim()) {
      inTable = false;
      continue;
    }
    if (!inTable && line.trim() && line.trim() !== "---") {
      descParts.push(line.trim());
    }
  }

  return {
    title,
    desc: descParts.join("\n"),
    rows,
  };
}
