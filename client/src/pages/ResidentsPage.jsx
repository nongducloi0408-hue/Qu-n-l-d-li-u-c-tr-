import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpDown, Download, Plus, RotateCcw } from 'lucide-react';
import { apiRequest, downloadCsv } from '../api/client.js';
import { FOREIGNER_CATEGORIES, RESIDENCE_STATUSES, RESIDENCE_TYPES, WORK_PERMIT_STATUSES } from '../utils/constants.js';
import {
  formatDate,
  getEditableAreas,
  getResidenceStatusBadgeClass,
  getValidityBadgeClass,
  hasPerm,
} from '../utils/format.js';

export default function ResidentsPage({
  user,
  areas = [],
  syncVersion,
  filters,
  onFiltersChange,
  onOpenResident,
  onAddResident,
}) {
  const [data, setData] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const accessibleAreas = getEditableAreas(user, areas);

  const fetchResidents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/residents', { params: filters });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchResidents();
  }, [fetchResidents, syncVersion]);

  const updateFilter = (patch) => {
    onFiltersChange((prev) => ({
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

  const handleReset = () => {
    onFiltersChange({
      search: '',
      subject_type: 'ALL',
      foreigner_category: 'ALL',
      work_permit_status: 'ALL',
      residence_type: 'ALL',
      residence_status: 'ALL',
      area_id: 'ALL',
      validity_status: 'ALL',
      sortBy: 'created_at',
      sortDir: 'desc',
      page: 1,
      limit: 15,
    });
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadCsv('/residents/export', filters, 'danh-sach-nhan-khau.csv');
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const currentSubject = filters.subject_type || 'ALL';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Quản lý Nhân khẩu (Tầng 2)</h1>
          <p className="page-subtitle">
            Tách biệt hồ sơ Công dân Việt Nam &amp; Người nước ngoài; tìm kiếm tức thì và mở hồ sơ Tầng 3 khi bấm vào từng dòng.
          </p>
        </div>

        <div className="header-actions">
          {hasPerm(user, 'export') ? (
            <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={exporting}>
              <Download size={16} /> {exporting ? 'Đang xuất...' : 'Xuất CSV'}
            </button>
          ) : null}
          {hasPerm(user, 'create') ? (
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onAddResident(null, 'vietnamese')}
              >
                <Plus size={16} /> Thêm Công dân VN
              </button>
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => onAddResident(null, 'foreigner')}
              >
                <Plus size={16} /> Thêm Người nước ngoài
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div style={{ marginBottom: 12 }}>
        <div className="tab-pills">
          <button
            type="button"
            className={`tab-pill ${currentSubject === 'ALL' ? 'active' : ''}`}
            onClick={() => updateFilter({ subject_type: 'ALL' })}
          >
            Tất cả đối tượng
          </button>
          <button
            type="button"
            className={`tab-pill ${currentSubject === 'vietnamese' ? 'active' : ''}`}
            onClick={() => updateFilter({ subject_type: 'vietnamese' })}
          >
            Công dân Việt Nam
          </button>
          <button
            type="button"
            className={`tab-pill ${currentSubject === 'foreigner' ? 'active' : ''}`}
            onClick={() => updateFilter({ subject_type: 'foreigner' })}
          >
            Người nước ngoài
          </button>
        </div>
      </div>

      <div className="filter-bar">
        <div className="filter-group grow">
          <label className="filter-label">Tìm kiếm tức thì</label>
          <input
            className="input"
            placeholder="Tên, CCCD, Hộ chiếu, Quốc tịch, Nghề nghiệp, Nơi làm việc, Địa chỉ..."
            value={filters.search || ''}
            onChange={(e) => updateFilter({ search: e.target.value })}
          />
        </div>

        {currentSubject !== 'vietnamese' ? (
          <>
            <div className="filter-group">
              <label className="filter-label">Diện NNN (Tầng 4)</label>
              <select
                className="select"
                value={filters.foreigner_category || 'ALL'}
                onChange={(e) => updateFilter({ foreigner_category: e.target.value })}
              >
                <option value="ALL">Tất cả 04 Diện</option>
                {FOREIGNER_CATEGORIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-group">
              <label className="filter-label">GPLĐ (NNN)</label>
              <select
                className="select"
                value={filters.work_permit_status || 'ALL'}
                onChange={(e) => updateFilter({ work_permit_status: e.target.value })}
              >
                <option value="ALL">Tất cả GPLĐ</option>
                {WORK_PERMIT_STATUSES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : null}

        <div className="filter-group">
          <label className="filter-label">Loại cư trú</label>
          <select
            className="select"
            value={filters.residence_type || 'ALL'}
            onChange={(e) => updateFilter({ residence_type: e.target.value })}
          >
            <option value="ALL">Tất cả loại hình</option>
            {RESIDENCE_TYPES.map((t) => (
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
            value={filters.area_id || 'ALL'}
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
          <label className="filter-label">Tình trạng hạn</label>
          <select
            className="select"
            value={filters.validity_status || 'ALL'}
            onChange={(e) => updateFilter({ validity_status: e.target.value })}
          >
            <option value="ALL">Tất cả tình trạng</option>
            <option value="all_alerts">Cần chú ý (Sắp hết hạn &amp; Quá hạn)</option>
            <option value="expiring">Sắp hết hạn (30 ngày)</option>
            <option value="expired">Đã quá hạn</option>
            <option value="valid">Còn hạn</option>
            <option value="no_expiry">Không thời hạn</option>
          </select>
        </div>

        <div className="filter-group">
          <label className="filter-label">Trạng thái cư trú</label>
          <select
            className="select"
            value={filters.residence_status || 'ALL'}
            onChange={(e) => updateFilter({ residence_status: e.target.value })}
          >
            <option value="ALL">Tất cả trạng thái</option>
            {RESIDENCE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div style={{ alignSelf: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={handleReset} title="Xóa bộ lọc">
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
                <th className="sortable" onClick={() => toggleSort('full_name')}>
                  Họ và tên <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th>Đối tượng / Quốc tịch</th>
                <th>CCCD / Hộ chiếu / Visa</th>
                <th className="sortable" onClick={() => toggleSort('residence_type')}>
                  Loại cư trú <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('area')}>
                  Địa bàn / Cơ sở <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('nearest_expiry_date')}>
                  Mốc hạn gần nhất <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('days_remaining')}>
                  Tình trạng hạn <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 26, color: '#647868' }}>
                    Đang tải danh sách nhân khẩu...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 26, color: '#647868' }}>
                    Không tìm thấy nhân khẩu phù hợp với điều kiện lọc.
                  </td>
                </tr>
              ) : (
                data.items.map((r) => (
                  <tr key={r.id} className="clickable-row" onClick={() => onOpenResident(r.id)}>
                    <td>
                      <div style={{ fontWeight: 600, color: '#1B5E20' }}>{r.full_name}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>
                        {formatDate(r.dob)} ({r.age ?? '—'}t) • {r.gender} • {r.phone || 'Chưa có SĐT'}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          r.subject_type === 'foreigner' ? 'badge-foreigner' : 'badge-vietnamese'
                        }`}
                      >
                        {r.subject_type === 'foreigner' ? r.nationality || 'Nước ngoài' : 'Công dân VN'}
                      </span>
                      {r.subject_type === 'foreigner' && r.foreigner_category ? (
                        <div style={{ fontSize: 11.5, color: '#b45309', fontWeight: 600, marginTop: 3 }}>
                          {r.foreigner_category}
                          {r.work_permit_status ? ` • ${r.work_permit_status}` : ''}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{r.id_number}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>
                        {r.subject_type === 'foreigner'
                          ? `${r.visa_type || 'Hộ chiếu'}${r.visa_number ? ` • ${r.visa_number}` : ''}`
                          : r.id_type}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-type">{r.residence_type}</span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{r.area}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>
                        {r.household_name || r.address}
                      </div>
                    </td>
                    <td>
                      <div>{r.nearest_expiry_date ? formatDate(r.nearest_expiry_date) : 'Không thời hạn'}</div>
                      {r.nearest_expiry_date ? (
                        <div style={{ fontSize: 11.5, color: '#647868' }}>{r.nearest_expiry_kind}</div>
                      ) : null}
                    </td>
                    <td>
                      <span className={getValidityBadgeClass(r.validity_status)}>{r.validity_label}</span>
                    </td>
                    <td>
                      <span className={getResidenceStatusBadgeClass(r.residence_status)}>
                        {r.residence_status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <div style={{ fontSize: 12.5, color: '#546858' }}>
            Hiển thị <strong>{data.items.length}</strong> / <strong>{data.total}</strong> nhân khẩu
          </div>
          <div className="pagination">
            <select
              className="select"
              style={{ width: 95, padding: '5px 8px' }}
              value={filters.limit || 15}
              onChange={(e) => updateFilter({ limit: Number(e.target.value), page: 1 })}
            >
              <option value={10}>10 / trang</option>
              <option value={15}>15 / trang</option>
              <option value={30}>30 / trang</option>
              <option value={50}>50 / trang</option>
            </select>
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
