export function normalizeSearch(value: unknown) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const insignificantWords = new Set(['des', 'les', 'une', 'the', 'and', 'for', 'del', 'dans', 'est']);

// Purely numeric labels and short, insignificant single words add noise to the index.
export function isNoiseLabel(label: string) {
  const value = label.trim();
  if (/^\d+$/.test(value)) return true;
  if (/\s/.test(value)) return false;
  return Array.from(value).length < 3 || insignificantWords.has(normalizeSearch(value));
}
