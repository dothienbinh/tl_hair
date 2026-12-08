export function formatUsd(amount: number): string;
export function formatVnd(amount: number): string;
export function formatWeight(amount: number): string;
export function quoteLineLabel(line: any, catalog?: any[]): string;
export function canQuote(role?: string): boolean;
export function canReadQuotes(role?: string): boolean;
export function canManagePricing(role?: string): boolean;
export function buildQuotePayload(input: Record<string, unknown>): Record<string, unknown>;
export function buildQuoteCopyText(result: any, options?: Record<string, unknown>): string;
