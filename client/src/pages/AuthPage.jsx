import React, { useState } from 'react';
import { CheckCircle2, Lock, LogIn, Shield, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function AuthPage() {
  const { login, register } = useAuth();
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

  const fillDemo = (user, pass) => {
    setMode('login');
    setIdentifier(user);
    setPassword(pass);
    setError('');
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-hero">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
              <div className="brand-mark">
                <Shield size={24} />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#FBC02D', letterSpacing: '0.04em' }}>
                  CÔNG AN TỈNH THÁI NGUYÊN
                </div>
                <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '0.02em' }}>
                  CÔNG AN PHƯỜNG QUYẾT THẮNG
                </div>
                <div style={{ fontSize: 12.5, opacity: 0.85 }}>
                  Hệ thống Quản lý Cư trú • Đồng bộ đa người dùng
                </div>
              </div>
            </div>

            <h2 style={{ margin: '0 0 12px', fontSize: 21, lineHeight: 1.38 }}>
              Quản lý cư trú Công dân Việt Nam &amp; Người nước ngoài trên một nền tảng thống nhất
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, opacity: 0.9, lineHeight: 1.6 }}>
              Hỗ trợ nhiều cán bộ truy cập và nhập liệu đồng thời qua mạng công khai, quản trị địa bàn
              linh hoạt không giới hạn, phân quyền chi tiết RBAC và lưu nhật ký thao tác.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 18, fontSize: 13 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={16} color="#FBC02D" /> Theo dõi hạn tạm trú, Visa / TRC và Hộ chiếu tự động
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={16} color="#FBC02D" /> Hồ sơ 3 tầng thông suốt, gia hạn &amp; biến động tức thì
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={16} color="#FBC02D" /> Báo cáo đa chiều, In ấn chuẩn đơn vị &amp; Xuất CSV Excel
              </div>
            </div>
          </div>

          <div className="demo-accounts-box">
            <div style={{ fontSize: 12, fontWeight: 700, color: '#FBC02D', textTransform: 'uppercase' }}>
              Tài khoản mẫu kiểm thử nhanh (bấm để điền)
            </div>
            <button type="button" className="demo-btn" onClick={() => fillDemo('admin', 'Admin@123')}>
              <strong>Admin toàn quyền:</strong> admin / Admin@123
            </button>
            <button type="button" className="demo-btn" onClick={() => fillDemo('canbo_diaban1', 'Member@123')}>
              <strong>Cán bộ địa bàn (Tổ 1 &amp; 2, không có quyền xóa):</strong> canbo_diaban1 / Member@123
            </button>
            <button type="button" className="demo-btn" onClick={() => fillDemo('canbo_nnn', 'Member@123')}>
              <strong>Cán bộ hồ sơ người nước ngoài:</strong> canbo_nnn / Member@123
            </button>
            <button type="button" className="demo-btn" onClick={() => fillDemo('canbo_baocao', 'Member@123')}>
              <strong>Cán bộ tổng hợp báo cáo (Chỉ xem &amp; Xuất CSV):</strong> canbo_baocao / Member@123
            </button>
          </div>
        </div>

        <div className="auth-form-panel">
          <div style={{ marginBottom: 22 }}>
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

          {error ? <div className="alert-box alert-error">{error}</div> : null}
          {success ? <div className="alert-box alert-success">{success}</div> : null}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-field">
                <label className="form-label">Tên đăng nhập hoặc Email</label>
                <input
                  className="input"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Ví dụ: admin hoặc admin@quyetthang.ca.vn"
                />
              </div>
              <div className="form-field">
                <label className="form-label">Mật khẩu</label>
                <input
                  type="password"
                  className="input"
                  required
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
                    value={regForm.username}
                    onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                    placeholder="canbo_to3"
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
                  placeholder="Nguyễn Văn A"
                />
              </div>

              <div className="form-field">
                <label className="form-label">Email *</label>
                <input
                  type="email"
                  className="input"
                  required
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  placeholder="email@quyetthang.ca.vn"
                />
              </div>

              <div className="form-field">
                <label className="form-label">Mật khẩu (tối thiểu 6 ký tự) *</label>
                <input
                  type="password"
                  className="input"
                  required
                  minLength={6}
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label className="form-label">Ghi chú đề xuất vai trò / địa bàn phụ trách</label>
                <input
                  className="input"
                  value={regForm.note}
                  onChange={(e) => setRegForm({ ...regForm, note: e.target.value })}
                  placeholder="Ví dụ: Cán bộ địa bàn phụ trách Tổ dân phố 3"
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
