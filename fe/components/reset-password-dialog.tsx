'use client';

import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError, resetUserPassword } from '../lib/api';
import { generateResetPassword, resetPasswordError } from '../lib/password-reset';

type ResettableUser = { _id: string; email: string };

export function ResetPasswordDialog({ user, onClose, onSuccess }: {
  user: ResettableUser;
  onClose: () => void;
  onSuccess: () => void | Promise<unknown>;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = resetPasswordError(newPassword, confirmPassword);
    if (validationError) { setError(validationError); return; }
    if (!currentPassword) { setError('Vui lòng nhập mật khẩu hiện tại của bạn.'); return; }
    setSaving(true);
    setError('');
    try {
      await resetUserPassword(user._id, { newPassword, currentPassword, mustChangePassword });
      setSuccess(true);
      await onSuccess();
    } catch (cause) {
      const status = cause instanceof ApiError ? cause.status : undefined;
      const message = cause instanceof ApiError ? cause.message : '';
      setError(status === 429 ? 'Bạn đã thử quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.' : status === 403 ? 'Mật khẩu hiện tại không chính xác.' : status === 400 && /tự đặt lại/i.test(message) ? 'Bạn không thể tự đặt lại mật khẩu tại đây. Hãy dùng chức năng đổi mật khẩu.' : status === 400 ? 'Mật khẩu mới chưa đáp ứng chính sách: cần ít nhất 10 ký tự, khác mật khẩu hiện tại và không quá phổ biến.' : status === 404 ? 'Không tìm thấy tài khoản cần đặt lại mật khẩu.' : 'Không kết nối được. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  }

  function generate() {
    const password = generateResetPassword();
    setNewPassword(password);
    setConfirmPassword(password);
    setVisible(true);
    setError('');
  }

  return (
    <div className="overlay reset-password-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="card dialog reset-password-dialog" onSubmit={(event) => void submit(event)}>
        <div className="row"><h2>Đặt lại mật khẩu</h2><span className="spacer" /><button className="btn btn--ghost btn--icon btn--sm" type="button" aria-label="Đóng" onClick={onClose}><X size={16} /></button></div>
        <p className="muted text-sm">Tài khoản: {user.email}</p>
        <label className="field"><span className="field__label">Mật khẩu mới</span><input className="input" type={visible ? 'text' : 'password'} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required /></label>
        <label className="field"><span className="field__label">Xác nhận mật khẩu mới</span><input className="input" type={visible ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /></label>
        <div className="row reset-password-tools"><button className="btn btn--secondary btn--sm" type="button" onClick={generate}>Tạo mật khẩu ngẫu nhiên</button><button className="btn btn--ghost btn--sm" type="button" onClick={() => setVisible((value) => !value)}>{visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}</button></div>
        <p className="muted text-sm">Mật khẩu cần ít nhất 10 ký tự và không được quá phổ biến.</p>
        <label className="reset-password-checkbox"><input type="checkbox" checked={mustChangePassword} onChange={(event) => setMustChangePassword(event.target.checked)} />Bắt đổi mật khẩu khi đăng nhập lần tới</label>
        <label className="field"><span className="field__label">Mật khẩu hiện tại của bạn</span><input className="input" type={visible ? 'text' : 'password'} autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label>
        {error && <p className="reset-password-error" role="alert">{error}</p>}
        {success && <p className="reset-password-success" role="status">Đã đặt lại mật khẩu cho {user.email}. Mật khẩu vẫn hiển thị để bạn sao chép.</p>}
        <div className="row reset-password-actions"><button className="btn btn--secondary" type="button" onClick={onClose}>Đóng</button>{!success && <button className="btn btn--primary" type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Đặt lại mật khẩu'}</button>}</div>
      </form>
    </div>
  );
}
