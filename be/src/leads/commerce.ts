export type CommercialLine = { product: string; quantity: number; unitPrice: number };

export function commercialTotal(lines: CommercialLine[]) {
  const total = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  return Math.round((total + Number.EPSILON) * 100) / 100;
}

export function canonicalDirection(value?: string | null): 'outbound' | 'inbound' | undefined {
  if (value === 'sent' || value === 'outbound') return 'outbound';
  if (value === 'reply' || value === 'inbound') return 'inbound';
  return undefined;
}
