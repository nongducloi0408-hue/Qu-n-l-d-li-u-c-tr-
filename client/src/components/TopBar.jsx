import React, { useState } from 'react';
import { Menu, RefreshCw, Search } from 'lucide-react';
import UnitEmblem from './UnitEmblem.jsx';
import { getEditableAreas } from '../utils/format.js';

export default function TopBar({
  user,
  areas = [],
  onOpenMobile,
  onQuickSearch,
  quickArea,
  onQuickAreaChange,
  onRefreshAll,
  refreshing,
}) {
  const [keyword, setKeyword] = useState('');
  const accessibleAreas = getEditableAreas(user, areas);

  const handleSubmit = (e) => {
    e.preventDefault();
    onQuickSearch(keyword.trim(), quickArea);
  };

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Mở menu điều hướng"
          onClick={onOpenMobile}
        >
          <Menu size={20} />
        </button>

        <div className="topbar-unit-banner">
          <UnitEmblem size={36} />
          <div className="topbar-unit-text">
            <span className="topbar-unit-l1">CÔNG AN TỈNH THÁI NGUYÊN</span>
            <span className="topbar-unit-l2">CÔNG AN PHƯỜNG QUYẾT THẮNG</span>
            <span className="topbar-unit-sub">Hệ thống Quản lý Cư trú</span>
          </div>
        </div>

        <form className="topbar-search-form" onSubmit={handleSubmit}>
          <div className="search-input-wrap">
            <Search size={16} />
            <input
              type="text"
              className="search-input"
              placeholder="Tìm tên, CCCD, hộ chiếu, quốc tịch, SĐT..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>

          <select
            className="select"
            style={{ width: 175 }}
            value={quickArea}
            onChange={(e) => onQuickAreaChange(e.target.value)}
            aria-label="Lọc nhanh địa bàn"
          >
            <option value="ALL">Tất cả địa bàn</option>
            {accessibleAreas.map((area) => (
              <option key={area.id} value={String(area.id)}>
                {area.name}
              </option>
            ))}
          </select>

          <button type="submit" className="btn btn-primary btn-sm">
            Tìm nhanh
          </button>
        </form>
      </div>

      <div className="topbar-right">
        <span className="sync-pill" title="Cơ sở dữ liệu đồng bộ đa người dùng">
          <span className="sync-dot" />
          CSDL đồng bộ
        </span>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onRefreshAll}
          disabled={refreshing}
          title="Làm mới dữ liệu từ máy chủ"
        >
          <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
          <span className="hide-sm">Làm mới</span>
        </button>
      </div>
    </header>
  );
}
