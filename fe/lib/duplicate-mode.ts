export type DuplicateMode = 'hide' | 'include' | 'only';

export function duplicatesFromSearchParams(params: URLSearchParams): DuplicateMode {
  if (params.has('duplicates')) {
    const value = params.get('duplicates');
    if (value === 'hide' || value === 'include' || value === 'only') return value;
    return 'hide';
  }
  if (params.get('duplicate') === '1') return 'only';
  if (params.get('includeDuplicates') === 'true') return 'include';
  return 'hide';
}

export function writeDuplicatesParam(params: URLSearchParams, value: DuplicateMode) {
  const next = new URLSearchParams(params);
  next.delete('duplicate');
  next.delete('includeDuplicates');
  if (value === 'hide') next.delete('duplicates');
  else next.set('duplicates', value);
  return next;
}
