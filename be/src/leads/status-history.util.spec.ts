import { isNoOpStatusChange } from './status-history.util';

describe('isNoOpStatusChange', () => {
  it('treats a missing previous status as new', () => {
    expect(isNoOpStatusChange({ to: 'new' })).toBe(true);
  });

  it('hides equal statuses across supported field names', () => {
    expect(isNoOpStatusChange({ from: 'contacted', to: 'contacted' })).toBe(true);
    expect(isNoOpStatusChange({ fromStatus: 'new', toStatus: 'new' })).toBe(true);
    expect(isNoOpStatusChange({ previous: 'new', status: 'new' })).toBe(true);
  });

  it('keeps real status changes', () => {
    expect(isNoOpStatusChange({ from: 'contacted', to: 'replied' })).toBe(false);
    expect(isNoOpStatusChange({ previous: 'contacted', to: 'replied' })).toBe(false);
  });
});
