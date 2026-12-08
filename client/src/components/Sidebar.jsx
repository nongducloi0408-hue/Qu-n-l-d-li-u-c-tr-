import React from 'react';
import {
  LayoutDashboard,
  Layers,
  Users,
  Home,
  History,
  FileBarChart2,
  FileSpreadsheet,
  ShieldCheck,
  LogOut,
} from 'lucide-react';
import UnitEmblem from './UnitEmblem.jsx';
import { hasPerm } from '../utils/format.js';

export default function Sidebar({
  activeTab,
  onSelectTab,
  user,
  onLogout,
  pendingUsersCount = 0,
  mobileOpen,
  onCloseMobile,
}) {
  const canAdmin = Boolean(user?.isAdmin || hasPerm(user, 'manage_areas'));

  const navItems = [
    { id: 'dashboard', label: 'Tổng quan (Tầng 1)', icon: LayoutDashboard, section: 'main' },
    { id: 'residents', label: 'Quản lý Nhân khẩu (Tầng 2)', icon: Users, section: 'main' },
    { id: 'households', label: 'Hộ & Cơ sở lưu trú', icon: Home, section: 'main' },
    { id: 'events', label: 'Lịch sử biến động', icon: History, section: 'main' },
    { id: 'foreigner_categories', label: '04 Diện NNN (Tầng 4)', icon: Layers, section: 'main' },
    ...(hasPerm(user, 'create')
      ? [{ id: 'excel_import', label: 'Nhập từ Excel', icon: FileSpreadsheet, section: 'main' }]
      : []),
    { id: 'reports', label: 'Báo cáo & Tổng hợp', icon: FileBarChart2, section: 'report' },
  ];

  if (canAdmin) {
    navItems.push({
      id: 'admin',
      label: 'Quản trị & Địa bàn',
      icon: ShieldCheck,
      section: 'admin',
      badge: pendingUsersCount > 0 ? pendingUsersCount : null,
    });
  }

  const scopeLabel =
    user?.isAdmin || user?.allowedAreas?.includes('ALL')
      ? 'Toàn địa bàn'
      : user?.allowedAreaNames?.join(', ') || 'Chưa gán địa bàn';

  const handleClick = (id) => {
    onSelectTab(id);
    if (onCloseMobile) onCloseMobile();
  };

  return (
    <>
      <div className={`mobile-backdrop ${mobileOpen ? 'open' : ''}`} onClick={onCloseMobile} />
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <UnitEmblem size={44} style={{ marginTop: 2 }} />
          <div>
            <div className="unit-line-1">CÔNG AN TỈNH THÁI NGUYÊN</div>
            <div className="unit-line-2">CÔNG AN PHƯỜNG QUYẾT THẮNG</div>
            <div className="brand-subtitle">Hệ thống Quản lý Cư trú</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Điều hành & Nghiệp vụ</div>
          {navItems
            .filter((i) => i.section === 'main')
            .map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                  onClick={() => handleClick(item.id)}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </button>
              );
            })}

          <div className="nav-section-label">Thống kê & Quản trị</div>
          {navItems
            .filter((i) => i.section !== 'main')
            .map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                  onClick={() => handleClick(item.id)}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                  {item.badge ? <span className="nav-badge">{item.badge}</span> : null}
                </button>
              );
            })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-name">{user?.full_name}</div>
          <div className="sidebar-user-role">{user?.role_name}</div>
          <div className="sidebar-user-scope">Phạm vi: {scopeLabel}</div>
          <button
            type="button"
            className="btn btn-sm"
            style={{
              marginTop: 10,
              width: '100%',
              background: 'rgba(255,255,255,0.12)',
              color: '#fff',
              borderColor: 'rgba(255,255,255,0.2)',
            }}
            onClick={() => onLogout('')}
          >
            <LogOut size={14} /> Đăng xuất
          </button>
        </div>
      </aside>
    </>
  );
}
