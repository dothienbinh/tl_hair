import { replyRateForLeads } from './reply-rate';

export type Report = {
  range: { from: string; to: string };
  leadsByDay: { date: string; source: string; country: string; count: number }[];
  statusCounts: { status: string; count: number }[];
  messagesSent: number;
  replies: number;
  replyRate: number;
  replyRateDefinition?: string;
  scoreDistributionInRange?: { range: string; count: number }[];
  scoreDistribution?: { range: string; count: number }[];
  scoreDistributionDefinition?: string;
  mediaPosted: number;
  importsByDay: { date: string; runs: number; added: number; duplicate: number; error: number; cost: number }[];
  revenue: { currency: string; total: number; orders: number }[];
  averageTimeToCloseHours: number | null;
  crawl: { runs: number; received: number; added: number; duplicates: number; errors: number };
  contactQuality: { missing: number; phoneNeedsReview: number; scoreBands: { band: string; count: number }[] };
  contactChannels: { channel: string; count: number }[];
  lostReasons: { reason: string; count: number }[];
  templatePerformance: { id: string; name: string; channel: string; used: number; replies: number; replyRate: number | null }[];
  doNotContact: number;
  mediaLibraries: { library: string; total: number; posted: number; unposted: number }[];
  bySales?: { id: string; name: string; droppedBeforeMessage: number }[];
  droppedBeforeMessage?: number;
};

export type ReportFacts = {
  from: string;
  to: string;
  leadsByDay: Report['leadsByDay'];
  statusCounts: Report['statusCounts'];
  messagesSent: number;
  replies: number;
  contactedLeads: number;
  repliedLeads: number;
  mediaPosted: number;
  importsByDay: Report['importsByDay'];
  revenue: Report['revenue'];
  averageTimeToCloseHours: number | null;
  crawl: Report['crawl'];
  contactQuality: Report['contactQuality'];
  contactChannels: Report['contactChannels'];
  lostReasons: Report['lostReasons'];
  templatePerformance: Report['templatePerformance'];
  doNotContact: number;
  mediaLibraries: Report['mediaLibraries'];
};

/** Copies only aggregate fields. Contact details cannot ride along in the response. */
export function buildReport(facts: ReportFacts): Report {
  return {
    range: { from: facts.from, to: facts.to },
    leadsByDay: facts.leadsByDay.map((row) => ({
      date: row.date,
      source: row.source,
      country: row.country,
      count: row.count,
    })),
    statusCounts: facts.statusCounts.map((row) => ({ status: row.status, count: row.count })),
    messagesSent: facts.messagesSent,
    replies: facts.replies,
    replyRate: Math.round(replyRateForLeads(facts.contactedLeads, facts.repliedLeads) * 10000) / 10000,
    mediaPosted: facts.mediaPosted,
    importsByDay: facts.importsByDay.map((row) => ({
      date: row.date,
      runs: row.runs,
      added: row.added,
      duplicate: row.duplicate,
      error: row.error,
      cost: row.cost,
    })),
    revenue: facts.revenue.map((row) => ({ currency: row.currency, total: row.total, orders: row.orders })),
    averageTimeToCloseHours: facts.averageTimeToCloseHours,
    crawl: { ...facts.crawl },
    contactQuality: {
      missing: facts.contactQuality.missing,
      phoneNeedsReview: facts.contactQuality.phoneNeedsReview,
      scoreBands: facts.contactQuality.scoreBands.map((row) => ({ ...row })),
    },
    contactChannels: facts.contactChannels.map((row) => ({ ...row })),
    lostReasons: facts.lostReasons.map((row) => ({ ...row })),
    templatePerformance: facts.templatePerformance.map((row) => ({ ...row })),
    doNotContact: facts.doNotContact,
    mediaLibraries: facts.mediaLibraries.map((row) => ({ ...row })),
  };
}
