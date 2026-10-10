/** lit / 光点共用：morph → 因果路径 id（stage|顶层入口 event） */
export function litPathKeyFromMorph(morph: string): string {
  const parts = String(morph || "").split("\x1f");
  if (parts[0] === "m" && parts.length >= 3) {
    const rootEvent = String(parts[2]).split(">")[0];
    return `${parts[1]}\x1f${rootEvent}`;
  }
  return "";
}
