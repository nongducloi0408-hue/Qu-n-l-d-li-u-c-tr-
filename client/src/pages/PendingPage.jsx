import React, { useState } from 'react';
import { Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import UnitEmblem from '../components/UnitEmblem.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function PendingPage() {
  const { user, logout, refreshMe } = useAuth();
  const [checking, setChecking] = useState(false);

  const isLocked = user?.status === 'locked';

  const handleCheck = async () => {
    setChecking(true);
    await refreshMe();
    setChecking(false);
  };

  return (
    <div className="auth-page">
      <div
        className="card"
        style={{ maxWidth: 540, width: '100%', padding: 30, textAlign: 'center', boxShadow: 'var(--shadow-lg)' }}
      >
        <div
          style={{
            marginBottom: 16,
            borderBottom: '1px solid #d9e4d9',
            paddingBottom: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            textAlign: 'left',
          }}
        >
          <UnitEmblem size={46} />
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#F57F17' }}>CÔNG AN TỈNH THÁI NGUYÊN</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#1B5E20' }}>CÔNG AN PHƯỜNG QUYẾT THẮNG</div>
            <div style={{ fontSize: 12, color: '#647868' }}>Hệ thống Quản lý Cư trú</div>
          </div>
        </div>

        <div
          style={{
            width: 60,
            height: 60,
            margin: '0 auto 16px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: isLocked ? 'var(--red-100)' : 'var(--amber-100)',
            color: isLocked ? 'var(--red-700)' : 'var(--amber-800)',
          }}
        >
          {isLocked ? <ShieldAlert size={30} /> : <Clock size={30} />}
        </div>

        <h2 style={{ margin: '0 0 8px', color: '#1B5E20' }}>
          {isLocked ? 'Tài khoản đã bị tạm khóa' : 'Tài khoản đang chờ Admin phê duyệt'}
        </h2>
        <p style={{ margin: '0 0 18px', color: '#546858', fontSize: 13.5 }}>
          {isLocked
            ? 'Tài khoản của bạn hiện đang bị khóa bởi Quản trị viên. Vui lòng liên hệ bộ phận quản trị để được hỗ trợ mở lại.'
            : 'Bạn đã đăng ký tài khoản thành công. Để đảm bảo an toàn dữ liệu cư trú, Quản trị viên cần phê duyệt và cấp vai trò/địa bàn phụ trách trước khi bạn truy cập hệ thống.'}
        </p>

        <div
          style={{
            background: '#f6f9f6',
            border: '1px solid #d9e4d9',
            borderRadius: 10,
            padding: 14,
            textAlign: 'left',
            fontSize: 13,
            marginBottom: 20,
          }}
        >
          <div>
            <strong>Họ và tên:</strong> {user?.full_name}
          </div>
          <div>
            <strong>Tên đăng nhập:</strong> {user?.username} ({user?.email})
          </div>
          <div>
            <strong>Trạng thái hiện tại:</strong>{' '}
            <span className={`badge ${isLocked ? 'badge-danger' : 'badge-warning'}`}>
              {isLocked ? 'Bị khóa' : 'Chờ Admin duyệt'}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={handleCheck} disabled={checking}>
            <RefreshCw size={15} /> {checking ? 'Đang kiểm tra...' : 'Kiểm tra lại trạng thái'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={logout}>
            <LogOut size={15} /> Đăng xuất
          </button>
        </div>
      </div>
    </div>
  );
}
