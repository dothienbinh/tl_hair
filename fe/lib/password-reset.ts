export const MIN_RESET_PASSWORD_LENGTH = 10;

export function resetPasswordError(password: string, confirmation: string): string | null {
  if (password.length < MIN_RESET_PASSWORD_LENGTH) return 'Mật khẩu cần ít nhất 10 ký tự.';
  if (/^(123456|1234567|12345678|123456789|1234567890|password|password1|password123|qwerty|qwerty123|111111|000000|123123|abc123|letmein|admin|admin123|welcome|iloveyou|monkey|dragon|master|login|passw0rd|changeme|secret|654321)$/i.test(password)) return 'Mật khẩu quá phổ biến. Hãy chọn mật khẩu khác.';
  if (password !== confirmation) return 'Mật khẩu xác nhận không khớp.';
  return null;
}

const RANDOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%*-_';

export function generateResetPassword(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => RANDOM_ALPHABET[byte % RANDOM_ALPHABET.length]).join('');
}
