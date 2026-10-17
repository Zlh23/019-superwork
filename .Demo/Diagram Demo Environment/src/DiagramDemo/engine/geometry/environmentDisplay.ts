/** 图面/面板展示名：去掉尾部 ENV，CF 内部名仍可带 ENV 以免与 Domain 撞名 */
export function displayEnvName(name: string): string {
  return (
    String(name || "")
      .replace(/\s+ENV\s*$/i, "")
      .replace(/\s+Environment\s*$/i, "")
      .trim() || String(name || "")
  );
}
