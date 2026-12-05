// The Smart layout keeps one component kit: its kit (src/smart) and routes (src/app/(app)/smart) may share NaviCare's
// logic, profile state and theme tokens, but never its components.
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

const roots = [join(__dirname, '../smart'), join(__dirname, '../app/(app)/smart')];
const FORBIDDEN = [/from '@\/components\//, /from '\.\.\/components/];

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap(f => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));

it('imports no components from NaviCare\'s own UI', () => {
  const offences: string[] = [];
  for (const file of roots.flatMap(files)) {
    const src = readFileSync(file, 'utf8');
    for (const rule of FORBIDDEN) if (rule.test(src)) offences.push(`${file.split('/src/')[1]}: ${rule}`);
  }
  expect(offences).toEqual([]);
});

it('has Smart files to check', () => {
  expect(roots.flatMap(files).length).toBeGreaterThan(20);
});
