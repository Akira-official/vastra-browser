import test from 'node:test';
import assert from 'node:assert/strict';
import {
  paletteFromBase, SOLID_THEMES, PHOTO_THEMES, findTheme, photoThemeForMode, hexToRgb, luminance, isDarkColor,
} from '../src/features/theme/themes.js';

const rgb = (v) => v.split(' ').map(Number);
const contrast = (a, b) => {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

test('every solid theme keeps text readable (WCAG AA)', () => {
  for (const t of SOLID_THEMES) {
    const { vars } = paletteFromBase(t.base, t.accentHex);
    for (const surface of ['--bg', '--card', '--frame', '--surface']) {
      const c = contrast(rgb(vars['--ink']), rgb(vars[surface]));
      assert.ok(c >= 4.5, `${t.name}: ink on ${surface} is ${c.toFixed(2)}`);
    }
    const soft = contrast(rgb(vars['--ink-soft']), rgb(vars['--bg']));
    assert.ok(soft >= 3, `${t.name}: secondary text is ${soft.toFixed(2)}`);
    const onAccent = contrast(rgb(vars['--accent-fg']), rgb(vars['--accent']));
    assert.ok(onAccent >= 3, `${t.name}: button text on accent is ${onAccent.toFixed(2)}`);
  }
});

test('custom colors stay readable even at the extremes', () => {
  for (const base of ['#000000', '#ffffff', '#808080', '#ff0000', '#ffff00', '#0000ff', '#00ff88']) {
    for (const accent of ['#000000', '#ffffff', '#f97316', '#ffff00']) {
      const { vars } = paletteFromBase(base, accent);
      assert.ok(contrast(rgb(vars['--ink']), rgb(vars['--bg'])) >= 4.5, `${base}: ink on bg`);
      assert.ok(contrast(rgb(vars['--accent-fg']), rgb(vars['--accent'])) >= 3, `${base}/${accent}: on accent`);
    }
  }
});

test('dark bases give dark themes, light bases give light themes', () => {
  assert.equal(paletteFromBase('#4a1622').dark, true);
  assert.equal(paletteFromBase('#f1d3d8').dark, false);
  assert.equal(isDarkColor(hexToRgb('#10162a')), true);
});

test('theme lookup and mode mapping', () => {
  assert.equal(findTheme('solid-maroon').name, 'Maroon');
  assert.equal(findTheme('custom-x', [{ id: 'custom-x', name: 'Mine', kind: 'custom', base: '#123456' }]).name, 'Mine');
  assert.equal(findTheme('nope'), null);
  assert.equal(photoThemeForMode('light'), 'vastra-dawn');
  assert.equal(photoThemeForMode('slate'), 'vastra-night');
  const ids = [...PHOTO_THEMES, ...SOLID_THEMES].map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('hex parsing', () => {
  assert.deepEqual(hexToRgb('#fff'), [255, 255, 255]);
  assert.deepEqual(hexToRgb('4a1622'), [74, 22, 34]);
  assert.equal(hexToRgb('blue'), null);
});
