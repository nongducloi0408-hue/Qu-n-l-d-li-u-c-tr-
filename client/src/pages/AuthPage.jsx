import React, { useState } from 'react';
import { CheckCircle2, Lock, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import UnitEmblem from '../components/UnitEmblem.jsx';
import { useAuth } from '../context/AuthContext.jsx';

function validatePasswordClient(pwd) {
  const s = String(pwd || '');
  if (s.length < 8) return 'Mật khẩu phải có tối thiểu 8 ký tự.';
  if (!/[A-Z]/.test(s)) return 'Mật khẩu phải có ít nhất 1 chữ cái viết hoa (A-Z).';
  if (!/[a-z]/.test(s)) return 'Mật khẩu phải có ít nhất 1 chữ cái viết thường (a-z).';
  if (!/[0-9]/.test(s)) return 'Mật khẩu phải có ít nhất 1 chữ số (0-9).';
  return '';
}

export default function AuthPage() {
  const { login, register, authNotice, clearAuthNotice } = useAuth();
  const [mode, setMode] = useState('login'); // login | register
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [regForm, setRegForm] = useState({
    username: '',
    email: '',
    full_name: '',
    phone: '',
    password: '',
    note: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (clearAuthNotice) clearAuthNotice();
    setSubmitting(true);
    try {
      await login(identifier, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (clearAuthNotice) clearAuthNotice();

    const pwdErr = validatePasswordClient(regForm.password);
    if (pwdErr) {
      setError(pwdErr);
      return;
    }

    setSubmitting(true);
    try {
      const res = await register(regForm);
      setSuccess(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-hero">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 22 }}>
              <UnitEmblem size={68} />
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#FBC02D', letterSpacing: '0.05em' }}>
                  CÔNG AN TỈNH THÁI NGUYÊN
                </div>
                <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: '0.02em', lineHeight: 1.25 }}>
                  CÔNG AN PHƯỜNG QUYẾT THẮNG
                </div>
                <div style={{ fontSize: 12.5, opacity: 0.88, marginTop: 2 }}>
                  Hệ thống Quản lý Cư trú • An toàn &amp; Đồng bộ
                </div>
              </div>
            </div>

            <h2 style={{ margin: '0 0 12px', fontSize: 20.5, lineHeight: 1.38 }}>
              Quản lý cư trú Công dân Việt Nam &amp; Người nước ngoài trên một nền tảng thống nhất
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, opacity: 0.9, lineHeight: 1.6 }}>
              Hỗ trợ cán bộ truy cập và cập nhật dữ liệu đồng bộ, quản trị địa bàn linh hoạt, phân quyền
              chi tiết theo vai trò và lưu vết đầy đủ nhật ký thao tác nghiệp vụ.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 18, fontSize: 13 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={16} color="#FBC02D" /> Theo dõi hạn tạm trú, Visa / TRC và Hộ chiếu tự động
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={16} color="#FBC02D" /> Tính thời gian cư trú NNN &amp; cảnh báo mốc hạn tức thì
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={16} color="#FBC02D" /> Báo cáo đa chiều, In ấn chuẩn đơn vị &amp; Xuất CSV Excel
              </div>
            </div>
          </div>

          <div className="auth-security-note">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontWeight: 700,
                color: '#FBC02D',
                textTransform: 'uppercase',
                fontSize: 11.5,
                marginBottom: 6,
              }}
            >
              <ShieldCheck size={15} /> Quy định bảo mật &amp; truy cập hệ thống
            </div>
            Chỉ cán bộ được Quản trị viên phê duyệt và cấp quyền mới được phép truy cập dữ liệu cư trú.
            Vui lòng bảo mật thông tin đăng nhập cá nhân và đăng xuất sau khi hoàn thành phiên làm việc.
          </div>
        </div>

        <div className="auth-form-panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
            <UnitEmblem size={44} />
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#F57F17', letterSpacing: '0.04em' }}>
                CÔNG AN PHƯỜNG QUYẾT THẮNG
              </div>
              <div style={{ fontSize: 16.5, fontWeight: 800, color: '#1B5E20' }}>
                {mode === 'login' ? 'Đăng nhập hệ thống' : 'Đăng ký tài khoản cán bộ'}
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 20 }}>
            <div className="tab-pills">
              <button
                type="button"
                className={`tab-pill ${mode === 'login' ? 'active' : ''}`}
                onClick={() => {
                  setMode('login');
                  setError('');
                  setSuccess('');
                }}
              >
                <LogIn size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Đăng nhập
              </button>
              <button
                type="button"
                className={`tab-pill ${mode === 'register' ? 'active' : ''}`}
                onClick={() => {
                  setMode('register');
                  setError('');
                  setSuccess('');
                }}
              >
                <UserPlus size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Đăng ký tài khoản
              </button>
            </div>
          </div>

          {authNotice ? <div className="alert-box alert-warning">{authNotice}</div> : null}
          {error ? <div className="alert-box alert-error">{error}</div> : null}
          {success ? <div className="alert-box alert-success">{success}</div> : null}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-field">
                <label className="form-label">Tên đăng nhập hoặc Email</label>
                <input
                  className="input"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Nhập tên đăng nhập hoặc email"
                />
              </div>
              <div className="form-field">
                <label className="form-label">Mật khẩu</label>
                <input
                  type="password"
                  className="input"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                />
              </div>

              <button type="submit" className="btn btn-primary" style={{ marginTop: 6 }} disabled={submitting}>
                <Lock size={15} />
                {submitting ? 'Đang xác thực...' : 'Đăng nhập vào hệ thống'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">Tên đăng nhập *</label>
                  <input
                    className="input"
                    required
                    autoComplete="username"
                    value={regForm.username}
                    onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                    placeholder="Nhập tên đăng nhập (a-z, 0-9, _)"
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Số điện thoại</label>
                  <input
                    className="input"
                    value={regForm.phone}
                    onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                    placeholder="09xxxxxxxx"
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">Họ và tên *</label>
                <input
                  className="input"
                  required
                  value={regForm.full_name}
                  onChange={(e) => setRegForm({ ...regForm, full_name: e.target.value })}
                  placeholder="Nhập đầy đủ họ và tên"
                />
              </div>

              <div className="form-field">
                <label className="form-label">Email *</label>
                <input
                  type="email"
                  className="input"
                  required
                  autoComplete="email"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  placeholder="Nhập địa chỉ email"
                />
              </div>

              <div className="form-field">
                <label className="form-label">
                  Mật khẩu (tối thiểu 8 ký tự gồm chữ hoa, chữ thường, số) *
                </label>
                <input
                  type="password"
                  className="input"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                  placeholder="Ít nhất 8 ký tự, có chữ hoa, thường và số"
                />
              </div>

              <div className="form-field">
                <label className="form-label">Ghi chú đề xuất vai trò / địa bàn phụ trách</label>
                <input
                  className="input"
                  value={regForm.note}
                  onChange={(e) => setRegForm({ ...regForm, note: e.target.value })}
                  placeholder="Ví dụ: Cán bộ địa bàn phụ trách Tổ dân phố..."
                />
              </div>

              <div className="alert-box alert-warning" style={{ marginBottom: 4 }}>
                Tài khoản mới đăng ký mặc định ở trạng thái <strong>Chờ Admin duyệt</strong>. Chỉ sau khi được
                Admin phê duyệt và gán vai trò mới có thể vào thao tác dữ liệu.
              </div>

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                <UserPlus size={15} />
                {submitting ? 'Đang gửi đăng ký...' : 'Đăng ký tài khoản'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
