import { buildReport } from './report';

describe('report aggregates', () => {
  it('returns only aggregate fields', () => {
    const report = buildReport({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-02T00:00:00.000Z',
      leadsByDay: [{ date: '2026-12-01', source: 'compass/crawler-google-places', country: 'VN', count: 2 }],
      statusCounts: [{ status: 'new', count: 2 }],
      messagesSent: 4,
      replies: 1,
      contactedLeads: 4,
      repliedLeads: 1,
      overdueFollowUps: 3,
      mediaPosted: 1,
      importsByDay: [{ date: '2026-12-01', runs: 1, added: 2, duplicate: 0, error: 0, cost: 0.4 }],
      revenue: [{ currency: 'USD', total: 120, orders: 1 }],
      averageTimeToCloseHours: 12,
      crawl: { runs: 0, received: 0, added: 0, duplicates: 0, errors: 0 },
      contactQuality: { missing: 0, phoneNeedsReview: 2, scoreBands: [] },
      contactChannels: [],
      lostReasons: [],
      templatePerformance: [],
      doNotContact: 0,
      mediaLibraries: [],
    });
    expect(report.replyRate).toBe(0.25);
    expect(report.leadsByDay[0].count).toBe(2);
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('@');
    expect(serialized).not.toContain('+84');
    expect(report.contactQuality.phoneNeedsReview).toBe(2);
    expect(Object.keys(report).sort()).toEqual([
      'averageTimeToCloseHours',
      'contactChannels',
      'contactQuality',
      'crawl',
      'doNotContact',
      'importsByDay',
      'leadsByDay',
      'lostReasons',
      'mediaLibraries',
      'mediaPosted',
      'messagesSent',
      'overdueFollowUps',
      'range',
      'replies',
      'replyRate',
      'revenue',
      'statusCounts',
      'templatePerformance',
    ]);
  });
});
