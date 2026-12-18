export type NewLeadSortInput = { potentialScore?: number | null; score?: number | null; createdAt?: Date | string; reviewsCount?: number | null; businessName?: string };

export function compareNewLeads(a: NewLeadSortInput, b: NewLeadSortInput) {
  const scoreA = a.potentialScore ?? a.score ?? 0;
  const scoreB = b.potentialScore ?? b.score ?? 0;
  if (scoreA !== scoreB) return scoreB - scoreA;
  const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
  const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (dateA !== dateB) return dateB - dateA;
  const reviewsA = a.reviewsCount ?? -1;
  const reviewsB = b.reviewsCount ?? -1;
  if (reviewsA !== reviewsB) return reviewsB - reviewsA;
  return new Intl.Collator('vi').compare(a.businessName ?? '', b.businessName ?? '');
}

export type DuplicateCandidate = { id: string; businessName: string; hasHistory: boolean; filledContactFields: number; alreadyHidden?: boolean };
export function planDuplicateGroup(group: DuplicateCandidate[]) {
  if (group.length < 2) return { primaryId: undefined as string | undefined, hidden: [] as DuplicateCandidate[], reason: 'not-a-group' };
  const primary = [...group].sort((a, b) => Number(b.hasHistory) - Number(a.hasHistory) || b.filledContactFields - a.filledContactFields || a.id.localeCompare(b.id))[0];
  const reason = group.some((lead) => lead.hasHistory) ? 'message-history' : 'richer-contact';
  return { primaryId: primary.id, hidden: group.filter((lead) => lead.id !== primary.id && !lead.alreadyHidden), reason };
}
