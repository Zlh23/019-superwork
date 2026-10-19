export type PaletteSwatch = {
  index: number;
  hex: string;
};

export type NamedPalette = {
  id: string;
  name: string;
  note?: string;
  colors: PaletteSwatch[];
};

function withIndex(hexes: readonly string[]): PaletteSwatch[] {
  return hexes.map((hex, i) => ({ index: i + 1, hex }));
}

/** ColorBrewer Set3 — 12 qualitative colors. */
export const COLORBREWER_SET3: NamedPalette = {
  id: "set3",
  name: "ColorBrewer Set3",
  colors: withIndex([
    "#8dd3c7",
    "#ffffb3",
    "#bebada",
    "#fb8072",
    "#80b1d3",
    "#fdb462",
    "#b3de69",
    "#fccde5",
    "#d9d9d9",
    "#bc80bd",
    "#ccebc5",
    "#ffed6f",
  ]),
};

/**
 * Kelly's 22 colors of maximum contrast (reference list).
 * Not all 22 are reliably distinguishable in every viewing condition.
 */
export const KELLY: NamedPalette = {
  id: "kelly",
  name: "Kelly",
  note: "参考对照用；不声称全部 22 色均可可靠区分。",
  colors: withIndex([
    "#F2F3F4",
    "#222222",
    "#F3C300",
    "#875692",
    "#F38400",
    "#A1CAF1",
    "#BE0032",
    "#C2B280",
    "#848482",
    "#008856",
    "#E68FAC",
    "#0067A5",
    "#F99379",
    "#604E97",
    "#F6A600",
    "#B3446C",
    "#DCD300",
    "#882D17",
    "#8DB600",
    "#654522",
    "#E25822",
    "#2B3D26",
  ]),
};

export const STACKED_PALETTES: NamedPalette[] = [COLORBREWER_SET3, KELLY];
