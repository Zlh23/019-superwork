import { STACKED_PALETTES, type NamedPalette, type PaletteSwatch } from "./palettes";

function swatchInk(hex: string): string {
  const raw = hex.replace("#", "");
  const value = raw.length === 3
    ? raw.split("").map((c) => c + c).join("")
    : raw;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.55 ? "#111111" : "#f5f5f5";
}

function Swatch({ swatch }: { swatch: PaletteSwatch }) {
  const ink = swatchInk(swatch.hex);
  return (
    <li className="palette-swatch" style={{ backgroundColor: swatch.hex, color: ink }}>
      <span className="palette-swatch__index">{swatch.index}</span>
      <span className="palette-swatch__hex">{swatch.hex}</span>
    </li>
  );
}

function PaletteBlock({ palette }: { palette: NamedPalette }) {
  return (
    <section className="palette-block" aria-labelledby={`palette-${palette.id}-title`}>
      <header className="palette-block__header">
        <h2 id={`palette-${palette.id}-title`}>{palette.name}</h2>
        <p className="palette-block__meta">{palette.colors.length} colors</p>
        {palette.note ? <p className="palette-block__note">{palette.note}</p> : null}
      </header>
      <ol className="palette-swatch-row">
        {palette.colors.map((swatch) => (
          <Swatch key={`${palette.id}-${swatch.index}`} swatch={swatch} />
        ))}
      </ol>
    </section>
  );
}

export function ColorPaletteLab() {
  return (
    <main className="color-palette-lab">
      <h1 className="color-palette-lab__title">Color Palette Lab</h1>
      <div className="color-palette-lab__stack">
        {STACKED_PALETTES.map((palette) => (
          <PaletteBlock key={palette.id} palette={palette} />
        ))}
      </div>
    </main>
  );
}
