import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpDown, Download, Plus, RotateCcw } from 'lucide-react';
import { apiRequest, downloadCsv } from '../api/client.js';
import { HOUSEHOLD_TYPES } from '../utils/constants.js';
import { getEditableAreas, hasPerm } from '../utils/format.js';

export default function HouseholdsPage({
  user,
  areas = [],
  syncVersion,
  onOpenHousehold,
  onAddHousehold,
}) {
  const [filters, setFilters] = useState({
    search: '',
    area_id: 'ALL',
    type: 'ALL',
    sortBy: 'code',
    sortDir: 'asc',
    page: 1,
    limit: 15,
  });
  const [data, setData] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const accessibleAreas = getEditableAreas(user, areas);

  const fetchHouseholds = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/households', { params: filters });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchHouseholds();
  }, [fetchHouseholds, syncVersion]);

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
      await downloadCsv('/households/export', filters, 'danh-sach-ho-cu-tru.csv');
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Quản lý Hộ &amp; Cơ sở lưu trú (Tầng 2)</h1>
          <p className="page-subtitle">
            Theo dõi các hộ gia đình, nhà trọ, khách sạn, ký túc xá và bấm vào từng dòng để xem thành viên.
          </p>
        </div>

        <div className="header-actions">
          {hasPerm(user, 'export') ? (
            <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={exporting}>
              <Download size={16} /> {exporting ? 'Đang xuất...' : 'Xuất CSV'}
            </button>
          ) : null}
          {hasPerm(user, 'create') ? (
            <button type="button" className="btn btn-primary" onClick={() => onAddHousehold()}>
              <Plus size={16} /> Thêm hộ / cơ sở
            </button>
          ) : null}
        </div>
      </div>

      <div className="filter-bar">
        <div className="filter-group grow">
          <label className="filter-label">Tìm kiếm</label>
          <input
            className="input"
            placeholder="Mã hộ, tên hộ/cơ sở, chủ hộ, SĐT, địa chỉ..."
            value={filters.search}
            onChange={(e) => updateFilter({ search: e.target.value })}
          />
        </div>

        <div className="filter-group">
          <label className="filter-label">Loại hình</label>
          <select
            className="select"
            value={filters.type}
            onChange={(e) => updateFilter({ type: e.target.value })}
          >
            <option value="ALL">Tất cả loại hình</option>
            {HOUSEHOLD_TYPES.map((t) => (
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

        <div style={{ alignSelf: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              setFilters({
                search: '',
                area_id: 'ALL',
                type: 'ALL',
                sortBy: 'code',
                sortDir: 'asc',
                page: 1,
                limit: 15,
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
                <th className="sortable" onClick={() => toggleSort('code')}>
                  Mã hộ <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('name')}>
                  Tên hộ / Cơ sở lưu trú <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('type')}>
                  Loại hình <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('head_name')}>
                  Chủ hộ / Đại diện <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('area')}>
                  Địa bàn / Địa chỉ <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('resident_count')}>
                  Nhân khẩu <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th>Cảnh báo hạn</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 26, color: '#647868' }}>
                    Đang tải danh sách hộ...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 26, color: '#647868' }}>
                    Không tìm thấy hộ hoặc cơ sở lưu trú phù hợp.
                  </td>
                </tr>
              ) : (
                data.items.map((h) => (
                  <tr key={h.id} className="clickable-row" onClick={() => onOpenHousehold(h.id)}>
                    <td style={{ fontWeight: 700, color: '#1B5E20' }}>{h.code}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{h.name}</div>
                    </td>
                    <td>
                      <span className="badge badge-type">{h.type}</span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{h.head_name}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>{h.head_phone || '—'}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{h.area}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>{h.address}</div>
                    </td>
                    <td style={{ fontWeight: 700 }}>
                      {h.resident_count}
                      {h.capacity ? <span style={{ color: '#647868', fontWeight: 400 }}> / {h.capacity}</span> : ''}
                    </td>
                    <td>
                      {h.alert_count > 0 ? (
                        <span className="badge badge-warning">{h.alert_count} hồ sơ cần chú ý</span>
                      ) : (
                        <span className="badge badge-valid">Ổn định</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <div style={{ fontSize: 12.5, color: '#546858' }}>
            Hiển thị <strong>{data.items.length}</strong> / <strong>{data.total}</strong> hộ &amp; cơ sở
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
