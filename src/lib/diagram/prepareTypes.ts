/** 编译图里的 {{Type}} → Mermaid 友好的 «Type»（避免 __ 被当成斜体） */
export function prepareMermaidTypes(text: string): string {
  return String(text || "").replace(
    /\{\{\s*([A-Z][A-Za-z0-9_]*)\s*\}\}/g,
    "«$1»",
  );
}
