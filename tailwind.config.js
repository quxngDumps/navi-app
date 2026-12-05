// Design tokens (app_ui_design.png) live as CSS variables in global.css (light + dark); Tailwind maps names to them.
const v = name => `var(--${name})`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        bg: v('bg'),
        surface: v('surface'),
        surface2: v('surface2'),
        line: v('border'),
        'line-strong': v('border-strong'),
        title: v('title'),
        body: v('text'),
        muted: v('text2'),
        accent: v('accent'),
        'accent-weak': v('accent-weak'),
        'on-accent': v('on-accent'),
        link: v('link'),
        sos: v('sos'),
        'sos-text': v('sos-text'),
        'sos-fill': v('sos-fill'),
        'on-safe': v('on-safe'),
        'sos-weak': v('sos-weak'),
        warm: v('warm'),
        'warm-weak': v('warm-weak'),
        safe: v('safe'),
        'safe-weak': v('safe-weak'),
        ok: v('ok'),
        warn: v('warn'),
        bad: v('bad'),
      },
      fontFamily: {
        regular: ['Inter-Regular'],
        medium: ['Inter-Medium'],
        semibold: ['Inter-SemiBold'],
        bold: ['Inter-Bold'],
      },
      borderRadius: { card: '20px', control: '14px' },
      minHeight: { touch: '48px', button: '52px' },
      // `h-touch w-touch` are used for icon buttons; without these two the button collapses to its icon.
      height: { touch: '48px' },
      width: { touch: '48px' },
    },
  },
};
