import { canMarkMediaPosted } from './assets.service';

describe('media posting eligibility', () => {
  it('blocks an already posted item until Admin allows reposting', () => {
    expect(canMarkMediaPosted(false, 1, false)).toBe(false);
    expect(canMarkMediaPosted(false, 0, false, true)).toBe(false);
  });

  it('allows one repost per sales user after Admin enables reposting', () => {
    expect(canMarkMediaPosted(true, 1, false, true)).toBe(true);
    expect(canMarkMediaPosted(true, 1, true, true)).toBe(false);
  });

  it('allows a media item that has not been posted yet', () => {
    expect(canMarkMediaPosted(false, 0, false)).toBe(true);
  });
});
