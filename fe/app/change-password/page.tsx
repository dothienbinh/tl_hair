'use client';

import { FormEvent, useState } from 'react';
import { ApiError, changePassword, logout } from '../../lib/api';

function passwordError(cause: unknown) {
  if (!(cause instanceof ApiError)) return 'Không kết nối được.';
  if (cause.message.includes('too common')) return 'Mật khẩu này quá phổ biến. Hãy chọn mật khẩu khác.';
  if (cause.message.includes('at least 10')) return 'Mật khẩu mới cần ít nhất 10 ký tự.';
  if (cause.message.includes('different')) return 'Mật khẩu mới phải khác mật khẩu hiện tại.';
  if (cause.message.includes('incorrect')) return 'Mật khẩu hiện tại không đúng.';
  return 'Không đổi được mật khẩu.';
}

export default function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu mới và phần xác nhận không khớp.');
      return;
    }
    setBusy(true);
    try {
      const session = await changePassword(currentPassword, newPassword);
      window.location.assign(session.user.role === 'reporter' ? '/reports' : '/');
    } catch (cause) {
      setError(passwordError(cause));
      setBusy(false);
    }
  }

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign('/login');
  }

  return (
    <main className="login-screen">
      <form className="card login-card" onSubmit={submit}>
        <img src="/logo-icon.svg" alt="TL Hair" width={48} height={48} style={{ justifySelf: 'center' }} />
        <h1>Đổi mật khẩu</h1>
        <p className="muted text-sm" style={{ textAlign: 'center' }}>Ít nhất 10 ký tự, khác mật khẩu hiện tại, và không phải mật khẩu phổ biến.</p>
        <label className="field">
          <span className="field__label">Mật khẩu hiện tại</span>
          <input className="input" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
        </label>
        <label className="field">
          <span className="field__label">Mật khẩu mới</span>
          <input className="input" type="password" autoComplete="new-password" minLength={10} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
        </label>
        <label className="field">
          <span className="field__label">Nhập lại mật khẩu mới</span>
          <input className="input" type="password" autoComplete="new-password" minLength={10} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
        </label>
        {error && <p className="text-danger text-sm">{error}</p>}
        <button className="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu mật khẩu mới'}</button>
        <button className="btn btn--secondary" type="button" onClick={() => void signOut()}>Đăng xuất</button>
      </form>
    </main>
  );
}
