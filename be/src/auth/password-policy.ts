export const MIN_CHOSEN_PASSWORD_LENGTH = 10;

const COMMON_PASSWORDS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'qwerty',
  'qwerty123',
  '111111',
  '000000',
  '123123',
  'abc123',
  'letmein',
  'admin',
  'admin123',
  'welcome',
  'iloveyou',
  'monkey',
  'dragon',
  'master',
  'login',
  'passw0rd',
  'changeme',
  'secret',
  '654321',
]);

/** Returns a human-readable rejection, or null when the chosen password is acceptable. */
export function passwordPolicyError(newPassword: string, currentPassword?: string): string | null {
  if (typeof newPassword !== 'string' || newPassword.length < MIN_CHOSEN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_CHOSEN_PASSWORD_LENGTH} characters`;
  }
  if (currentPassword !== undefined && newPassword === currentPassword) {
    return 'New password must be different from the current password';
  }
  if (COMMON_PASSWORDS.has(newPassword.toLowerCase())) {
    return 'Password is too common';
  }
  return null;
}
