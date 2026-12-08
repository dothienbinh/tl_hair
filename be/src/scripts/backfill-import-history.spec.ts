import { planBackfill, sheetActor } from './backfill-import-history';

describe('backfill import history', () => {
  it('groups the phone.xlsx note into one sheet record and skips other notes', () => {
    const plan = planBackfill([
      { source: 'sheet:Excel', note: 'Imported from phone.xlsx, Excel row 3; previous outreach before tool', createdAt: new Date('2026-11-02') },
      { source: 'manual', note: 'Imported from phone.xlsx, Excel row 4; previous outreach before tool', createdAt: new Date('2026-11-01') },
      { source: 'manual', note: 'called them' },
      { source: 'sheet:Trang tính1', createdAt: new Date('2026-10-01') },
    ]);
    expect(plan.map((item) => item.actor)).toEqual(['sheet:Trang tính1', 'sheet:phone.xlsx']);
    expect(plan[1]).toMatchObject({ added: 2, runId: 'backfill:sheet:phone.xlsx', createdAt: '2026-11-01T00:00:00.000Z' });
    expect(sheetActor({ note: 'hello' })).toBeNull();
  });
});
