export type Point = { x: number; y: number };

export function safeGraphId(id: string) {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_");
}

export function graphDomainNodeId(id: string) {
  return `domain:${id}`;
}

export function graphInterfaceNodeId(id: string) {
  return `interface:${id}`;
}

export const GRAPH_LABEL_MAX_WIDTH = 96;
// Matches the shared --font-compact typography token used by SVG labels.
export const GRAPH_LABEL_FONT_SIZE = 10;
export const GRAPH_LABEL_LINE_HEIGHT = 13;

export function measureTextWidth(text: string, fontSize: number) {
  return [...text].reduce((width, character) => {
    if (/\s/.test(character)) return width + fontSize * .34;
    if (character.charCodeAt(0) > 255) return width + fontSize;
    if (/[ilI.,'`:;|!]/.test(character)) return width + fontSize * .34;
    if (/[MW@#%&]/.test(character)) return width + fontSize * .82;
    return width + fontSize * .57;
  }, 0);
}

export function wrapGraphLabel(text: string, maxWidth: number, fontSize = GRAPH_LABEL_FONT_SIZE) {
  const lines: string[] = [];
  let line = "";
  for (const character of [...text.trim()]) {
    if (line && measureTextWidth(line + character, fontSize) > maxWidth) {
      lines.push(line.trimEnd());
      line = character.trimStart();
    } else if (!line && /\s/.test(character)) {
      continue;
    } else {
      line += character;
    }
  }
  if (line || !lines.length) lines.push(line.trimEnd());
  return lines;
}
