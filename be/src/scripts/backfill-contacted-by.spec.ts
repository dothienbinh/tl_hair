import { planContactBackfill } from './backfill-contacted-by';

describe('contact backfill', () => {
  it('prefers the earliest outbound actor/time and marks only missing fields as estimated', () => {
    const lead = {
      status: 'contacted',
      ownerId: 'owner',
      ownerLabel: 'Owner',
      contacted_at: new Date('2026-01-01'),
      updatedAt: new Date('2026-02-01'),
    };
    const plan = planContactBackfill(
      lead,
      [
        {
          direction: 'outbound',
          actorId: 'key-b',
          actorLabel: 'Bot B',
          occurredAt: new Date('2026-02-02'),
        },
        {
          direction: 'outbound',
          actorId: 'key-a',
          actorLabel: 'Bot A',
          occurredAt: new Date('2026-02-01'),
        },
      ],
      new Map([['key-a', 'sales-a']]),
      new Map([['sales-a', 'Sales A']]),
    );
    expect(plan).toEqual({
      contacted_by: 'sales-a',
      contacted_by_label: 'Sales A',
      status_changed_at: lead.updatedAt,
      contacted_estimated: true,
    });
    expect(plan).not.toHaveProperty('contacted_at');
  });

  it('uses last update but leaves the actor unknown if no outbound actor exists', () => {
    const lead = {
      status: 'lost',
      ownerId: 'sales-a',
      ownerLabel: 'Sales A',
      updatedAt: new Date('2026-03-04T12:00:00Z'),
    };
    const first = planContactBackfill(lead, [
      {
        direction: 'inbound',
        actorId: 'key',
        occurredAt: new Date('2026-02-01'),
      },
    ]);
    expect(first).toEqual({
      contacted_at: lead.updatedAt,
      contacted_by_unknown: true,
      status_changed_at: lead.updatedAt,
      contacted_estimated: true,
    });
    expect(planContactBackfill({ ...lead, ...first }, [])).toEqual({});
  });

  it('does not assign an owner as the contacting actor when no messages exist', () => {
    const plan = planContactBackfill(
      {
        status: 'contacted',
        ownerId: 'owner',
        updatedAt: new Date('2026-03-04'),
      },
      [],
    );
    expect(plan).toMatchObject({ contacted_by_unknown: true });
    expect(plan).not.toHaveProperty('contacted_by');
  });

  it('clears a previous estimated owner actor when no outbound actor can be found', () => {
    const plan = planContactBackfill(
      {
        status: 'contacted',
        contacted_at: new Date('2026-03-04'),
        contacted_by: 'owner',
        contacted_by_label: 'Owner',
        contacted_estimated: true,
        updatedAt: new Date('2026-03-04'),
      },
      [],
    );
    expect(plan).toMatchObject({
      contacted_by_unknown: true,
      $unset: { contacted_by: 1, contacted_by_label: 1 },
    });
    expect(plan).not.toHaveProperty('contacted_by');
  });

  it('corrects a previous estimated actor when an outbound actor is available', () => {
    const plan = planContactBackfill(
      {
        status: 'contacted',
        contacted_by: 'owner',
        contacted_by_label: 'Owner',
        contacted_estimated: true,
        updatedAt: new Date('2026-03-04'),
      },
      [
        {
          direction: 'outbound',
          actorId: 'sales-key',
          actorLabel: 'Sales',
          occurredAt: new Date('2026-03-03'),
        },
      ],
    );
    expect(plan).toMatchObject({
      contacted_by: 'sales-key',
      contacted_by_label: 'Sales',
    });
  });

  it('skips new leads and preserves all previously populated values', () => {
    expect(planContactBackfill({ status: 'new' }, [])).toEqual({});
    expect(
      planContactBackfill(
        {
          status: 'contacted',
          contacted_at: new Date(),
          contacted_by: 'sales-b',
          contacted_by_label: 'B',
          status_changed_at: new Date(),
        },
        [],
      ),
    ).toEqual({});
  });
});
