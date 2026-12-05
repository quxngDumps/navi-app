export function foldVi(input: string): string {
  return input
    .normalize('NFC')
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export function matchesSearch(haystack: string, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;
  const hayNfc = haystack.normalize('NFC').toLocaleLowerCase('vi');
  const hayFolded = foldVi(hayNfc);
  return trimmed
    .split(/\s+/)
    .every(tok => {
      const nfc = tok.normalize('NFC').toLocaleLowerCase('vi');
      return /[^\x00-\x7f]/.test(nfc) ? hayNfc.includes(nfc) : hayFolded.includes(nfc);
    });
}

export function compareVi(a: string, b: string): number {
  return a.localeCompare(b, 'vi', { sensitivity: 'base', numeric: true });
}
