import { passwordPolicyError } from './password-policy';

describe('password policy', () => {
  it('rejects short, reused, and very common passwords', () => {
    expect(passwordPolicyError('123456')).toMatch(/at least 10/);
    expect(passwordPolicyError('password')).toMatch(/at least 10/);
    expect(passwordPolicyError('password123')).toMatch(/too common/);
    expect(passwordPolicyError('correct horse', 'correct horse')).toMatch(/different/);
  });

  it('accepts a long password that is not the current one', () => {
    expect(passwordPolicyError('correct horse', 'temporary-pass')).toBeNull();
  });
});
