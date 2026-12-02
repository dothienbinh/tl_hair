export const statusLabels: Readonly<Record<string, string>>;
export function statusLabel(status: string): string;
export function holdHoursRemaining(until: string | Date, now?: number): number;
export function kpiCounterText(used: number, limit: number): string;
