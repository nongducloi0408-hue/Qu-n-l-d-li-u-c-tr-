import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpDown, Download, RotateCcw } from 'lucide-react';
import { apiRequest, downloadCsv } from '../api/client.js';
import DateInput from '../components/DateInput.jsx';
import { EVENT_TYPES, SUBJECT_TYPES } from '../utils/constants.js';
import { formatDate, getEditableAreas, hasPerm } from '../utils/format.js';

export default function EventsPage({ user, areas = [], syncVersion, onOpenResident }) {
  const [filters, setFilters] = useState({
    search: '',
    subject_type: 'ALL',
    event_type: 'ALL',
    area_id: 'ALL',
    date_from: '',
    date_to: '',
    sortBy: 'event_date',
    sortDir: 'desc',
    page: 1,
    limit: 20,
  });
  const [data, setData] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const accessibleAreas = getEditableAreas(user, areas);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/events', { params: filters });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents, syncVersion]);

  const updateFilter = (patch) => {
    setFilters((prev) => ({
      ...prev,
      ...patch,
      page: patch.page !== undefined ? patch.page : 1,
    }));
  };

  const toggleSort = (col) => {
    const isSame = filters.sortBy === col;
    const nextDir = isSame && filters.sortDir === 'asc' ? 'desc' : 'asc';
    updateFilter({ sortBy: col, sortDir: nextDir, page: filters.page });
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadCsv('/events/export', filters, 'lich-su-bien-dong-cu-tru.csv');
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const getEventBadge = (type) => {
    if (type === 'Đăng ký mới' || type === 'Trở lại cư trú') return 'badge badge-valid';
    if (type === 'Gia hạn') return 'badge badge-type';
    if (type === 'Tạm vắng' || type === 'Chuyển đi') return 'badge badge-warning';
    return 'badge badge-neutral';
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Lịch sử biến động cư trú (Tầng 2)</h1>
          <p className="page-subtitle">
            Theo dõi toàn bộ nghiệp vụ Đăng ký mới, Gia hạn, Tạm vắng, Chuyển đi; bấm vào nhân khẩu để xem hồ sơ chi tiết.
          </p>
        </div>

        <div className="header-actions">
          {hasPerm(user, 'export') ? (
            <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={exporting}>
              <Download size={16} /> {exporting ? 'Đang xuất...' : 'Xuất CSV'}
            </button>
          ) : null}
        </div>
      </div>

      <div className="filter-bar">
        <div className="filter-group grow">
          <label className="filter-label">Tìm kiếm</label>
          <input
            className="input"
            placeholder="Tên nhân khẩu, CCCD/Hộ chiếu, nội dung, cán bộ thực hiện..."
            value={filters.search}
            onChange={(e) => updateFilter({ search: e.target.value })}
          />
        </div>

        <div className="filter-group">
          <label className="filter-label">Đối tượng</label>
          <select
            className="select"
            value={filters.subject_type}
            onChange={(e) => updateFilter({ subject_type: e.target.value })}
          >
            <option value="ALL">Tất cả đối tượng</option>
            {SUBJECT_TYPES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label className="filter-label">Loại biến động</label>
          <select
            className="select"
            value={filters.event_type}
            onChange={(e) => updateFilter({ event_type: e.target.value })}
          >
            <option value="ALL">Tất cả biến động</option>
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label className="filter-label">Địa bàn quản lý</label>
          <select
            className="select"
            value={filters.area_id}
            onChange={(e) => updateFilter({ area_id: e.target.value })}
          >
            <option value="ALL">Tất cả địa bàn</option>
            {accessibleAreas.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label className="filter-label">Từ ngày</label>
          <DateInput
            value={filters.date_from}
            onChange={(iso) => updateFilter({ date_from: iso })}
          />
        </div>

        <div className="filter-group">
          <label className="filter-label">Đến ngày</label>
          <DateInput
            value={filters.date_to}
            onChange={(iso) => updateFilter({ date_to: iso })}
          />
        </div>

        <div style={{ alignSelf: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              setFilters({
                search: '',
                subject_type: 'ALL',
                event_type: 'ALL',
                area_id: 'ALL',
                date_from: '',
                date_to: '',
                sortBy: 'event_date',
                sortDir: 'desc',
                page: 1,
                limit: 20,
              })
            }
          >
            <RotateCcw size={15} /> Đặt lại
          </button>
        </div>
      </div>

      {error ? <div className="alert-box alert-error">{error}</div> : null}

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th className="sortable" onClick={() => toggleSort('event_date')}>
                  Ngày biến động <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('event_type')}>
                  Loại biến động <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('resident_name')}>
                  Nhân khẩu <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('area')}>
                  Địa bàn / Hộ <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th>Thay đổi thời hạn</th>
                <th>Nội dung chi tiết</th>
                <th className="sortable" onClick={() => toggleSort('performed_by_name')}>
                  Người thực hiện <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 26, color: '#647868' }}>
                    Đang tải lịch sử biến động...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 26, color: '#647868' }}>
                    Không có dữ liệu biến động phù hợp.
                  </td>
                </tr>
              ) : (
                data.items.map((ev) => (
                  <tr
                    key={ev.id}
                    className="clickable-row"
                    onClick={() => onOpenResident(ev.resident_id)}
                  >
                    <td style={{ fontWeight: 600 }}>{formatDate(ev.event_date)}</td>
                    <td>
                      <span className={getEventBadge(ev.event_type)}>{ev.event_type}</span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, color: '#1B5E20' }}>{ev.resident_name}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>
                        {ev.resident_id_number}
                        {ev.subject_type === 'foreigner' ? ` • ${ev.nationality}` : ''}
                      </div>
                    </td>
                    <td>
                      <div>{ev.area}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>{ev.household_name || '—'}</div>
                    </td>
                    <td>
                      {ev.new_expiry ? (
                        <span>
                          {ev.previous_expiry ? formatDate(ev.previous_expiry) : '—'} →{' '}
                          <strong>{formatDate(ev.new_expiry)}</strong>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={{ maxWidth: 280 }}>{ev.description}</td>
                    <td>{ev.performed_by_name || 'Hệ thống'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <div style={{ fontSize: 12.5, color: '#546858' }}>
            Hiển thị <strong>{data.items.length}</strong> / <strong>{data.total}</strong> sự kiện
          </div>
          <div className="pagination">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={data.page <= 1}
              onClick={() => updateFilter({ page: data.page - 1 })}
            >
              Trước
            </button>
            <span style={{ fontSize: 12.5, padding: '0 6px' }}>
              Trang {data.page} / {data.totalPages}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={data.page >= data.totalPages}
              onClick={() => updateFilter({ page: data.page + 1 })}
            >
              Sau
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
