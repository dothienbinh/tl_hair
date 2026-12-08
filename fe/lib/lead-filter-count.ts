export function activeLeadFilterCount(filters: {
  status: string;
  country: string;
  market: string;
  channel: string;
  duplicates: string;
  includeDoNotContact: boolean;
  phoneReview: boolean;
}): number {
  return Number(filters.status !== "all")
    + Number(filters.country !== "all")
    + Number(filters.market !== "all")
    + Number(filters.channel !== "all")
    + Number(filters.duplicates !== "hide")
    + Number(filters.includeDoNotContact)
    + Number(filters.phoneReview);
}
