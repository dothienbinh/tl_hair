import { assertStatusTransition, duplicateMatch, firstContactCountInVietnamDay, holdExpired, isSuitableCustomerType, normalizeMatchName, scoreInputFromRecord, scoreLead, shouldAutoLose } from './rules';

describe('system record rules', () => {
  it('normalizes names for duplicate comparison', () => {
    expect(normalizeMatchName('  SÁLON   Tóc  Đẹp ')).toBe('salontocdep');
  });

  it('implements duplicate examples using only fields both records have', () => {
    const exampleA = duplicateMatch(
      { name: 'salon', phone: '090', instagram: 'salon' },
      { name: 'salon', phone: '090', instagram: 'other' },
    );
    expect(exampleA).toMatchObject({ duplicate: true, matchedOn: ['name', 'phone'], comparableCount: 3 });
    expect(duplicateMatch({ name: 'salon', domain: 'salon.vn' }, { name: 'salon', domain: 'salon.vn' }).duplicate).toBe(true);
    expect(duplicateMatch({ name: 'salon' }, { name: 'salon' }).duplicate).toBe(false);
  });

  it('calculates the configured potential score', () => {
    expect(scoreLead({ phone: '090', instagram: 'salon', website: 'salon.vn' })).toBe(70);
    expect(scoreLead({ phone: '090', whatsapp: '090', instagram: 'salon', website: 'salon.vn', email: 'a@b.vn', address: 'VN', facebook: 'fb', suitableCustomerType: true })).toBe(100);
  });

  it('scores suitable customer types without awarding the type weight to unrelated businesses', () => {
    expect(isSuitableCustomerType('hair extension technician')).toBe(true);
    expect(isSuitableCustomerType('salon')).toBe(true);
    expect(isSuitableCustomerType('nail salon')).toBe(false);
    expect(isSuitableCustomerType('other')).toBe(false);
    expect(scoreLead({ suitableCustomerType: isSuitableCustomerType('other') })).toBe(0);
  });

  it('counts first contacts across the Vietnam midnight boundary', () => {
    const now = new Date('2026-12-01T17:00:00.000Z'); // 00:00 on Dec 2 in Vietnam
    expect(firstContactCountInVietnamDay([
      { at: new Date('2026-12-01T16:59:59.999Z'), firstContact: true },
      { at: new Date('2026-12-01T17:00:00.000Z'), firstContact: true },
      { at: new Date('2026-12-01T17:01:00.000Z'), firstContact: false },
    ], now)).toBe(1);
  });

  it('expires an uncontacted hold at the configured instant and applies the reminder limit lazily', () => {
    const now = new Date('2026-12-02T00:00:00.000Z');
    expect(holdExpired(new Date(now.getTime() - 1), now)).toBe(true);
    expect(holdExpired(new Date(now.getTime() + 1), now)).toBe(false);
    expect(shouldAutoLose(3, false, 3)).toBe(true);
    expect(shouldAutoLose(3, true, 3)).toBe(false);
  });

  it('enforces status transitions and a reason for lost leads', () => {
    expect(() => assertStatusTransition('new', 'contacted', 'sales_lead')).not.toThrow();
    expect(() => assertStatusTransition('new', 'lost', 'sales_lead')).toThrow('Bắt buộc nhập lý do');
    expect(() => assertStatusTransition('lost', 'new', 'sales_lead')).toThrow('Chỉ Admin');
    expect(() => assertStatusTransition('lost', 'new', 'admin')).not.toThrow();
  });
  it('does not award the phone weight until a number is normalized to E.164', () => {
    expect(scoreLead(scoreInputFromRecord({ phoneE164: undefined, instagramHandle: 'salon', websiteDomain: 'salon.vn' }))).toBe(40);
    expect(scoreLead(scoreInputFromRecord({ phoneE164: '+84901234567', instagramHandle: 'salon', websiteDomain: 'salon.vn' }))).toBe(70);
  });
});
