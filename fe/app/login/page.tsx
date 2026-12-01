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
      window.location.assign(session.user.role === 'reporter' ? '/reports' : '/');
    } catch (cause) {
      setError(cause instanceof ApiError ? 'Email hoặc mật khẩu không đúng.' : 'Không kết nối được.');
      setBusy(false);
    }
  }

  return (
    <main className="login-screen">
      <form className="card login-card" onSubmit={submit}>
        <img src="/logo-icon.svg" alt="" width={48} height={48} style={{ justifySelf: 'center' }} />
        <h1>TL HAIR</h1>
        <label className="field">
          <span className="field__label">Email</span>
          <input className="input" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label className="field">
          <span className="field__label">Mật khẩu</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        {error && <p className="text-danger text-sm">{error}</p>}
        <button className="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      </form>
    </main>
  );
}
