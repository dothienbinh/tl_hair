'use client';

import { FormEvent, useState } from 'react';
import { ApiError, login } from '../../lib/api';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const session = await login(email, password);
      if (session.user.mustChangePassword) {
        window.location.assign('/change-password');
        return;
      }
      window.location.assign(session.user.role === 'reporter' ? '/reports' : '/');
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'LOGIN_RATE_LIMITED') {
        setError('Quá nhiều lần đăng nhập sai. Thử lại sau 15 phút.');
      } else {
        setError(cause instanceof ApiError ? 'Email hoặc mật khẩu không đúng.' : 'Không kết nối được API.');
      }
      setBusy(false);
    }
  }

  return (
    <main className="login-screen">
      <form className="panel login-card" onSubmit={submit}>
        <p className="eyebrow">TL HAIR</p>
        <h1>Đăng nhập</h1>
        <p>Hệ thống ghi nhận lead, follow-up và media. Bot ghi dữ liệu qua API.</p>
        <label>
          Email
          <input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label>
          Mật khẩu
          <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        {error && <p className="login-error">{error}</p>}
        <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      </form>
    </main>
  );
}
