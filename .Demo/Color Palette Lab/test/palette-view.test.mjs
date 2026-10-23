import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { ColorPaletteLab } from '../src/Palette View/ColorPaletteLab.tsx';
import {
  COLORBREWER_SET3,
  KELLY,
  STACKED_PALETTES,
} from '../src/Palette View/palettes.ts';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const EXPECTED_SET3 = [
  '#8dd3c7',
  '#ffffb3',
  '#bebada',
  '#fb8072',
  '#80b1d3',
  '#fdb462',
  '#b3de69',
  '#fccde5',
  '#d9d9d9',
  '#bc80bd',
  '#ccebc5',
  '#ffed6f',
];

const EXPECTED_KELLY = [
  '#F2F3F4',
  '#222222',
  '#F3C300',
  '#875692',
  '#F38400',
  '#A1CAF1',
  '#BE0032',
  '#C2B280',
  '#848482',
  '#008856',
  '#E68FAC',
  '#0067A5',
  '#F99379',
  '#604E97',
  '#F6A600',
  '#B3446C',
  '#DCD300',
  '#882D17',
  '#8DB600',
  '#654522',
  '#E25822',
  '#2B3D26',
];

test('stacked palettes expose Set3 then Kelly with exact indexed hex values', () => {
  assert.deepEqual(
    STACKED_PALETTES.map((palette) => palette.id),
    ['set3', 'kelly'],
  );
  assert.equal(COLORBREWER_SET3.colors.length, 12);
  assert.equal(KELLY.colors.length, 22);
  assert.deepEqual(
    COLORBREWER_SET3.colors.map((swatch) => swatch.hex),
    EXPECTED_SET3,
  );
  assert.deepEqual(
    KELLY.colors.map((swatch) => swatch.hex),
    EXPECTED_KELLY,
  );
  assert.deepEqual(
    COLORBREWER_SET3.colors.map((swatch) => swatch.index),
    EXPECTED_SET3.map((_, index) => index + 1),
  );
  assert.deepEqual(
    KELLY.colors.map((swatch) => swatch.index),
    EXPECTED_KELLY.map((_, index) => index + 1),
  );
});

test('ColorPaletteLab stacks Set3 and Kelly on one page with index and hex labels', () => {
  const html = renderToStaticMarkup(React.createElement(ColorPaletteLab));

  assert.match(html, /<main class="color-palette-lab">/);
  assert.match(html, /class="color-palette-lab__stack"/);
  assert.match(html, /ColorBrewer Set3/);
  assert.match(html, />Kelly</);
  assert.match(html, /12 colors/);
  assert.match(html, /22 colors/);
  assert.match(html, /不声称全部 22 色均可可靠区分/);

  const set3Index = html.indexOf('ColorBrewer Set3');
  const kellyIndex = html.indexOf('>Kelly<');
  assert.ok(set3Index >= 0 && kellyIndex > set3Index);

  for (const [index, hex] of EXPECTED_SET3.entries()) {
    assert.match(html, new RegExp(`background-color:${hex}`));
    assert.match(html, new RegExp(`palette-swatch__index">${index + 1}<`));
    assert.match(html, new RegExp(`palette-swatch__hex">${hex}<`));
  }
  for (const [index, hex] of EXPECTED_KELLY.entries()) {
    assert.match(html, new RegExp(`background-color:${hex}`));
    assert.match(html, new RegExp(`palette-swatch__hex">${hex}<`));
    assert.ok(html.includes(`>${index + 1}<`));
  }

  assert.doesNotMatch(html, /<button\b/);
});

test('HTTP GET / returns the Color Palette Lab HTML entry', async (t) => {
  const server = await createServer({
    root: labRoot,
    configFile: path.join(labRoot, 'vite.config.ts'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  });
  await server.listen();
  t.after(async () => {
    await server.close();
  });

  const address = server.httpServer?.address();
  assert.ok(address && typeof address === 'object');
  const response = await fetch(`http://127.0.0.1:${address.port}/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /text\/html/i);
  const body = await response.text();
  assert.match(body, /id="root"/);
  assert.match(body, /Palette View\/main\.tsx/);
});
