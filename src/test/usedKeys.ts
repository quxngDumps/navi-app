// Finds translation keys used in source as t('key') / t(`prefix_${…}`) so tests can check none are missing.
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) {
      if (f !== '__tests__' && f !== 'test') walk(p, out);
    } else if (/\.tsx?$/.test(f)) out.push(p);
  }
  return out;
}

export function usedKeys(root: string): { exact: Set<string>; prefixes: Set<string> } {
  const exact = new Set<string>();
  const prefixes = new Set<string>();
  for (const file of walk(root)) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z0-9_]+)'/g)) exact.add(m[1]!);
    for (const m of src.matchAll(/\bt\(\s*`([a-zA-Z0-9_]*)\$\{/g)) prefixes.add(m[1]!);
  }
  return { exact, prefixes };
}
