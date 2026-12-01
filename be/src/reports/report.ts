export type Report = {
  range: { from: string; to: string };
  leadsByDay: { date: string; source: string; country: string; count: number }[];
  statusCounts: { status: string; count: number }[];
  messagesSent: number;
  replies: number;
  replyRate: number | null;
  overdueFollowUps: number;
  mediaPosted: number;
  importsByDay: { date: string; runs: number; added: number; duplicate: number; error: number; cost: number }[];
  revenue: { currency: string; total: number; orders: number }[];
  averageTimeToCloseHours: number | null;
};

export type ReportFacts = {
  from: string;
  to: string;
  leadsByDay: Report['leadsByDay'];
  statusCounts: Report['statusCounts'];
  messagesSent: number;
  replies: number;
  overdueFollowUps: number;
  mediaPosted: number;
  importsByDay: Report['importsByDay'];
  revenue: Report['revenue'];
  averageTimeToCloseHours: number | null;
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
    replyRate: facts.messagesSent > 0 ? Math.round((facts.replies / facts.messagesSent) * 10000) / 10000 : null,
    overdueFollowUps: facts.overdueFollowUps,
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
  };
}
