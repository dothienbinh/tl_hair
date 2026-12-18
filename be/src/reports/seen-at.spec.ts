import { leadSeenAtExpression } from './seen-at';

describe('lead seen-at', () => {
  it('falls back from createdAt to the import date and then the ObjectId time', () => {
    const expression = leadSeenAtExpression();
    const serialized = JSON.stringify(expression);
    expect(serialized.indexOf('$createdAt')).toBeLessThan(serialized.indexOf('$importedAt'));
    expect(serialized.indexOf('$importedAt')).toBeLessThan(serialized.indexOf('$firstSeenAt'));
    expect(serialized).toContain('$_id');
  });
});
