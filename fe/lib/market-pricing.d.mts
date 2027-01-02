export function marketGroupName(groups: any[], key: string): string;
export function marketTableButtonLabel(group: { table: number; product: string }, product: string, groups: any[]): string;
export function orderMarketPriceGroups<T extends { table: number }>(groups: T[]): T[];
export function reuseQuoteGrade<T extends { table: number; grade?: string }>(item: T, marketKey: string): T & { gradeChangeNotice?: string };
