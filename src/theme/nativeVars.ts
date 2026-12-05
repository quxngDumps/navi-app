// NativeWind classes (bg-surface, text-title…) read CSS variables, which global.css only defines for NaviCare.
// The Navi Safety palette lives in the JS theme, so mirror it into the same variables at the app root.
import { vars } from 'nativewind';

import type { palettes } from '@/theme';

type Palette = (typeof palettes)['light'];

const cache = new WeakMap<Palette, ReturnType<typeof vars>>();

export function paletteVars(c: Palette) {
  const hit = cache.get(c);
  if (hit) return hit;
  const next = vars({
    '--bg': c.bg, '--surface': c.surface, '--surface2': c.surface2,
    '--border': c.border, '--border-strong': c.borderStrong,
    '--title': c.title, '--text': c.text, '--text2': c.text2,
    '--accent': c.accent, '--accent-weak': c.accentWeak, '--on-accent': c.onAccent, '--link': c.link,
    '--sos': c.sos, '--sos-weak': c.sosWeak, '--sos-text': c.sosText, '--sos-fill': c.sosFill, '--on-safe': c.onSafe,
    '--warm': c.warm, '--warm-weak': c.warmWeak, '--safe': c.safe, '--safe-weak': c.safeWeak,
    '--ok': c.ok, '--warn': c.warn, '--bad': c.bad,
  });
  cache.set(c, next);
  return next;
}
