import React, { useCallback, useEffect, useState } from 'react';
import { Briefcase, Download, Globe, Plus, RotateCcw } from 'lucide-react';
import { apiRequest, downloadCsv } from '../api/client.js';
import { FOREIGNER_CATEGORIES, WORK_PERMIT_STATUSES } from '../utils/constants.js';
import {
  formatDate,
  getEditableAreas,
  getResidenceStatusBadgeClass,
  getValidityBadgeClass,
  hasPerm,
} from '../utils/format.js';

export default function ForeignerCategoriesPage({
  user,
  areas = [],
  syncVersion,
  initialCategory = 'ALL',
  onOpenResident,
  onAddForeigner,
}) {
  const [filters, setFilters] = useState({
    search: '',
    subject_type: 'foreigner',
    foreigner_category: initialCategory || 'ALL',
    work_permit_status: 'ALL',
    area_id: 'ALL',
    validity_status: 'ALL',
    sortBy: 'created_at',
    sortDir: 'desc',
    page: 1,
    limit: 20,
  });
  const [summaryCats, setSummaryCats] = useState([]);
  const [data, setData] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const accessibleAreas = getEditableAreas(user, areas);

  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      foreigner_category: initialCategory || 'ALL',
      page: 1,
    }));
  }, [initialCategory]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [listRes, dashRes] = await Promise.all([
        apiRequest('/residents', { params: filters }),
        apiRequest('/dashboard', { params: { area_id: filters.area_id } }),
      ]);
      setData(listRes);
      setSummaryCats(dashRes.byForeignerCategory || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll, syncVersion]);

  const updateFilter = (patch) => {
    setFilters((prev) => ({
      ...prev,
      ...patch,
      page: patch.page !== undefined ? patch.page : 1,
    }));
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadCsv('/residents/export', filters, 'phan-loai-4-dien-nguoi-nuoc-ngoai.csv');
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
          <h1 className="page-title">Phân loại Người nước ngoài theo 04 Diện (Tầng 4)</h1>
          <p className="page-subtitle">
            Cấu trúc phân loại chuyên sâu theo đối tượng mời/bảo lãnh, thị thực, thời gian cư trú, nghề nghiệp và Giấy phép lao động (GPLĐ).
          </p>
        </div>

        <div className="header-actions">
          {hasPerm(user, 'export') ? (
            <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={exporting}>
              <Download size={16} /> {exporting ? 'Đang xuất...' : 'Xuất CSV'}
            </button>
          ) : null}
          {hasPerm(user, 'create') ? (
            <button
              type="button"
              className="btn btn-accent"
              onClick={() =>
                onAddForeigner(filters.foreigner_category !== 'ALL' ? filters.foreigner_category : 'Diện 1')
              }
            >
              <Plus size={16} /> Thêm Người nước ngoài
            </button>
          ) : null}
        </div>
      </div>

      {/* 4 Thẻ Diện quản lý */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(265px, 1fr))',
          gap: 14,
          marginBottom: 18,
        }}
      >
        {FOREIGNER_CATEGORIES.map((cat) => {
          const stats = summaryCats.find((s) => s.code === cat.code) || {
            total: 0,
            hasWorkPermit: 0,
            exemptWorkPermit: 0,
            expiring: 0,
            expired: 0,
          };
          const selected = filters.foreigner_category === cat.code;
          return (
            <button
              key={cat.code}
              type="button"
              onClick={() =>
                updateFilter({
                  foreigner_category: selected ? 'ALL' : cat.code,
                })
              }
              className={`kpi-card ${stats.expired > 0 ? 'kpi-danger' : stats.expiring > 0 ? 'kpi-warning' : 'kpi-green'}`}
              style={{
                border: selected ? '2px solid #1B5E20' : undefined,
                background: selected ? '#f2faf2' : undefined,
                gap: 6,
              }}
            >
              <div className="kpi-top">
                <span style={{ fontWeight: 800, fontSize: 15, color: '#1B5E20' }}>{cat.code}</span>
                <span className="badge badge-type">{cat.visaHint}</span>
              </div>
              <div style={{ fontWeight: 700, fontSize: 13, color: '#162619' }}>{cat.shortTitle}</div>
              <div style={{ fontSize: 12, color: '#546858', lineHeight: 1.45 }}>{cat.description}</div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 6,
                  paddingTop: 8,
                  borderTop: '1px solid #e2ece2',
                  fontSize: 12,
                }}
              >
                <span>
                  <strong style={{ fontSize: 20, color: '#1B5E20' }}>{stats.total}</strong> người
                </span>
                <span style={{ color: '#415545' }}>
                  Có GPLĐ: <strong>{stats.hasWorkPermit}</strong> • Miễn: <strong>{stats.exemptWorkPermit}</strong>
                </span>
              </div>
              {stats.expired + stats.expiring > 0 ? (
                <div style={{ fontSize: 11.5, color: '#c62828', fontWeight: 600 }}>
                  ⚠ {stats.expired} quá hạn • {stats.expiring} sắp hết hạn
                </div>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="filter-bar">
        <div className="filter-group grow">
          <label className="filter-label">Tìm kiếm người nước ngoài</label>
          <input
            className="input"
            placeholder="Họ tên, hộ chiếu, quốc tịch, nghề nghiệp, nơi làm việc, bảo lãnh..."
            value={filters.search}
            onChange={(e) => updateFilter({ search: e.target.value })}
          />
        </div>

        <div className="filter-group">
          <label className="filter-label">Phân loại Diện</label>
          <select
            className="select"
            value={filters.foreigner_category}
            onChange={(e) => updateFilter({ foreigner_category: e.target.value })}
          >
            <option value="ALL">Tất cả 04 Diện</option>
            {FOREIGNER_CATEGORIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.shortTitle}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label className="filter-label">Giấy phép lao động (GPLĐ)</label>
          <select
            className="select"
            value={filters.work_permit_status}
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
          <label className="filter-label">Tình trạng hạn</label>
          <select
            className="select"
            value={filters.validity_status}
            onChange={(e) => updateFilter({ validity_status: e.target.value })}
          >
            <option value="ALL">Tất cả tình trạng</option>
            <option value="all_alerts">Cần chú ý</option>
            <option value="expiring">Sắp hết hạn (30 ngày)</option>
            <option value="expired">Đã quá hạn</option>
            <option value="valid">Còn hạn</option>
          </select>
        </div>

        <div style={{ alignSelf: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              setFilters({
                search: '',
                subject_type: 'foreigner',
                foreigner_category: 'ALL',
                work_permit_status: 'ALL',
                area_id: 'ALL',
                validity_status: 'ALL',
                sortBy: 'created_at',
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
                <th>Họ tên / Quốc tịch</th>
                <th>Diện quản lý</th>
                <th>Hộ chiếu / Thị thực</th>
                <th>Nghề nghiệp / Nơi làm việc</th>
                <th>GPLĐ</th>
                <th>Địa bàn / Bảo lãnh</th>
                <th>Mốc hạn</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 24, color: '#647868' }}>
                    Đang tải danh sách phân loại 04 diện...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 24, color: '#647868' }}>
                    Chưa có hồ sơ người nước ngoài thuộc diện đang lọc.
                  </td>
                </tr>
              ) : (
                data.items.map((r) => (
                  <tr key={r.id} className="clickable-row" onClick={() => onOpenResident(r.id)}>
                    <td>
                      <div style={{ fontWeight: 700, color: '#1B5E20' }}>{r.full_name}</div>
                      <div style={{ fontSize: 11.5, color: '#546858', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Globe size={12} /> {r.nationality} • {formatDate(r.dob)}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-foreigner">{r.foreigner_category || 'Chưa phân'}</span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.id_number}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>
                        {r.visa_type || '—'} {r.visa_number ? `• ${r.visa_number}` : ''}
                      </div>
                    </td>
                    <td style={{ maxWidth: 230 }}>
                      <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Briefcase size={12} color="#2E7D32" /> {r.occupation || '—'}
                        {r.job_position ? ` (${r.job_position})` : ''}
                      </div>
                      <div style={{ fontSize: 11.5, color: '#546858' }}>{r.workplace || '—'}</div>
                      {r.workplace_address ? (
                        <div style={{ fontSize: 11, color: '#647868' }}>{r.workplace_address}</div>
                      ) : null}
                    </td>
                    <td>
                      {r.work_permit_status ? (
                        <span
                          className={`badge ${
                            r.work_permit_status === 'Có giấy phép lao động'
                              ? 'badge-valid'
                              : r.work_permit_status === 'Miễn giấy phép lao động'
                              ? 'badge-type'
                              : 'badge-neutral'
                          }`}
                        >
                          {r.work_permit_status}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{r.area}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>
                        {r.sponsor_name || r.household_name || r.address}
                      </div>
                    </td>
                    <td>
                      <span className={getValidityBadgeClass(r.validity_status)}>{r.validity_label}</span>
                      {r.nearest_expiry_date ? (
                        <div style={{ fontSize: 11, color: '#647868', marginTop: 2 }}>
                          {formatDate(r.nearest_expiry_date)}
                        </div>
                      ) : null}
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
            Hiển thị <strong>{data.items.length}</strong> / <strong>{data.total}</strong> người nước ngoài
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
