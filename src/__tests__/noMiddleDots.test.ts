// The owner's rule: no middle-dot separators anywhere in the app's text. Reframe the sentence or use a new line.
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === '__tests__' ? [] : files(p);
    return /\.tsx?$/.test(f) ? [p] : [];
  });

it('has no middle dots in app source', () => {
  const dot = '·';
  expect(files(join(__dirname, '..')).filter(f => readFileSync(f, 'utf8').includes(dot))).toEqual([]);
});
