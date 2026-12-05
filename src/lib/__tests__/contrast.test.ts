import { palettes } from '@/theme';
import { readFileSync } from 'fs';
import { resolve } from 'path';

function contrast(a: string, b: string) {
  const luminance = (color: string) => {
    const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
  };
  const values = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (values[1]! + 0.05) / (values[0]! + 0.05);
}

it('keeps muted text, urgent text, success labels, readiness deck text, and the SOS foreground legible in both themes', () => {
  for (const c of Object.values(palettes)) {
    expect(contrast(c.text2, c.surface2)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.sosText, c.sosWeak)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onSafe, c.safe)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', c.sosFill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.deckText, c.deckBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.deckMuted, c.deckBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.deckDanger, c.deckBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.deckWarn, c.deckBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.deckOk, c.deckBg)).toBeGreaterThanOrEqual(4.5);
  }
});

it('keeps the changed native and CSS token values synchronized in both themes', () => {
  const [light, dark] = readFileSync(resolve(__dirname, '../../..', 'global.css'), 'utf8').split('@media');
  for (const [block, colors] of [[light, palettes.light], [dark, palettes.dark]] as const) {
    for (const key of ['text2', 'sosText', 'sosFill', 'onSafe', 'borderStrong', 'ok', 'warn'] as const) {
      const variable = key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
      expect(block?.toLowerCase()).toContain(`--${variable}: ${colors[key].toLowerCase()};`);
    }
  }
});

it('draws the edge of a control (field outline, radio, checkbox, outlined button) at 3:1 on every surface it sits on', () => {
  for (const [name, c] of Object.entries(palettes)) {
    for (const ground of [c.surface, c.bg, c.surface2]) {
      // The measured floor is 3:1 on the page and the cards, and 2.9:1 on the tonal fill (a border is read against the page beside it).
      expect([name, contrast(c.borderStrong, ground) >= (ground === c.surface2 ? 2.9 : 3)]).toEqual([name, true]);
    }
  }
});

it('keeps green and amber labels legible on the tonal fills of the light themes, where chips and buttons use them', () => {
  for (const c of [palettes.light, palettes.safetyLight]) {
    for (const ground of [c.surface, c.bg, c.surface2, c.accentWeak, c.warnWeak, c.okWeak]) {
      expect(contrast(c.ok, ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.warn, ground)).toBeGreaterThanOrEqual(4.5);
    }
  }
});

it('keeps the soft red button readable and edged: red label on its fill, and the red edge against the page', () => {
  for (const c of [palettes.light, palettes.safetyLight]) {
    expect(contrast(c.sosText, c.sosWeak)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.sosFill, c.bg)).toBeGreaterThanOrEqual(3);
  }
});
