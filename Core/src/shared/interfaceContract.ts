export type InterfaceContractPart = "输入" | "输出" | "描述" | "输入示例" | "输出示例";
export type ParsedInterfaceContract = {
  input: string;
  output: string;
  description: string;
  inputExample: string;
  outputExample: string;
  issues: string[];
};

const partToKey = { 输入: "input", 输出: "output", 描述: "description", 输入示例: "inputExample", 输出示例: "outputExample" } as const;

/** Parse required Interface sections once for both validation and the details reader. */
export function parseInterfaceContractMarkdown(markdown: string): ParsedInterfaceContract {
  const bodies: Record<InterfaceContractPart, string[][]> = { 输入: [], 输出: [], 描述: [], 输入示例: [], 输出示例: [] };
  let activePart: InterfaceContractPart | null = null;
  let activeBody: string[] | null = null;
  let fence: { marker: "`" | "~"; length: number } | null = null;

  for (const line of markdown.split(/\r?\n/u)) {
    const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})/u);
    if (fence) {
      if (activeBody) activeBody.push(line);
      const close = line.match(/^ {0,3}(`{3,}|~{3,})[\t ]*$/u)?.[1];
      if (close && close[0] === fence.marker && close.length >= fence.length) fence = null;
      continue;
    }
    if (fenceMatch) {
      if (activeBody) activeBody.push(line);
      fence = { marker: fenceMatch[1][0] as "`" | "~", length: fenceMatch[1].length };
      continue;
    }

    const heading = line.match(/^ {0,3}##[\t ]+(.+?)[\t ]*#*[\t ]*$/u);
    if (heading) {
      const name = heading[1].trim() as InterfaceContractPart;
      activePart = Object.hasOwn(partToKey, name) ? name : null;
      activeBody = activePart ? [] : null;
      if (activePart && activeBody) bodies[activePart].push(activeBody);
      continue;
    }
    if (activeBody) activeBody.push(line);
  }

  const values = { input: "", output: "", description: "", inputExample: "", outputExample: "" };
  const issues: string[] = [];
  for (const part of ["输入", "输出", "描述", "输入示例", "输出示例"] as const) {
    const occurrences = bodies[part];
    const key = partToKey[part];
    values[key] = occurrences[0]?.join("\n").trim() || "";
    if (!occurrences.length) issues.push(`缺少「${part}」区块`);
    if (occurrences.length > 1) issues.push(`「${part}」区块重复，必须只定义一次`);
    if (occurrences.some(body => !body.join("\n").trim())) issues.push(`「${part}」区块内容为空`);
  }
  return { ...values, issues };
}
