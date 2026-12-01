import { parseResetArgs, parseStdin, readResetInput } from './reset-admin-password';

describe('reset-admin-password input', () => {
  it('reads flags, env, and stdin, and lets a weak password through the parser', () => {
    expect(parseResetArgs(['--email', 'Admin@Example.com', '--password', '123456'])).toEqual({
      email: 'Admin@Example.com',
      password: '123456',
    });
    expect(parseStdin('admin@example.com\n123456\n')).toEqual({ email: 'admin@example.com', password: '123456' });
    expect(readResetInput([], { RESET_ADMIN_EMAIL: 'Admin@Example.com', RESET_ADMIN_PASSWORD: 'password' }, '')).toEqual({
      email: 'admin@example.com',
      password: 'password',
    });
    expect(readResetInput(['--email', 'a@b.co', '--password', '-'], {}, 'temp\n')).toEqual({
      email: 'a@b.co',
      password: 'temp',
    });
  });

  it('rejects a call that has no email or password', () => {
    expect(() => readResetInput([], {}, '')).toThrow(/required/);
  });
});
