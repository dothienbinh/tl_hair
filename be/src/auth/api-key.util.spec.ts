import { readPresentedApiKey } from './api-key.util';

describe('readPresentedApiKey', () => {
  it('ignores unrelated Authorization schemes so session authentication can continue', () => {
    expect(readPresentedApiKey({ authorization: 'Basic dXNlcjpwYXNz' })).toBeUndefined();
  });

  it('rejects malformed Bearer credentials instead of falling through to a session', () => {
    expect(readPresentedApiKey({ authorization: 'Bearer ' })).toBe('');
  });

  it('reads Bearer and X-Api-Key credentials', () => {
    expect(readPresentedApiKey({ authorization: 'Bearer tlh_example' })).toBe('tlh_example');
    expect(readPresentedApiKey({ 'x-api-key': ' tlh_example ' })).toBe('tlh_example');
  });
});
