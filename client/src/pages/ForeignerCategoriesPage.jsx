import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Download,
  Edit3,
  FileSpreadsheet,
  GitMerge,
  Globe,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { apiRequest, downloadCsv } from '../api/client.js';
import { downloadExcelTemplate, exportResidentsToXlsx } from '../utils/excelImport.js';
import Modal from '../components/Modal.jsx';
import DateInput from '../components/DateInput.jsx';
import NationalityFilterSelect from '../components/NationalityFilterSelect.jsx';
import DuplicateScanModal from '../components/DuplicateScanModal.jsx';
import {
  DECLARATION_STATUSES,
  ENTRY_DOC_TYPES,
  FOREIGNER_CATEGORIES,
  FOREIGNER_STAY_GROUPS,
  RESIDENCE_STATUSES,
  VISA_SYMBOLS,
  WORK_PERMIT_STATUSES,
} from '../utils/constants.js';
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
  households = [],
  syncVersion,
  initialCategory = 'ALL',
  initialFilter = null,
  onOpenResident,
  onEditResident,
  onAddForeigner,
  onOpenExcelImport,
  onMutated,
}) {
  const [filters, setFilters] = useState({
    search: '',
    subject_type: 'foreigner',
    nationality: 'ALL',
    gender: 'ALL',
    household_id: 'ALL',
    foreigner_category: initialFilter?.category || initialCategory || 'ALL',
    visa_symbol: 'ALL',
    entry_doc_type: 'ALL',
    work_permit_status: 'ALL',
    area_id: initialFilter?.area_id || 'ALL',
    validity_status: 'ALL',
    validation_filter: 'ALL',
    stay_duration_group: 'ALL',
    min_days: initialFilter?.stay_60_plus ? '60' : '',
    stay_60_plus: Boolean(initialFilter?.stay_60_plus),
    has_children: 'ALL',
    child_nationality: '',
    sortBy: 'created_at',
    sortDir: 'desc',
    page: 1,
    limit: 20,
  });
  const [summaryCats, setSummaryCats] = useState([]);
  const [data, setData] = useState({
    items: [],
    total: 0,
    page: 1,
    totalPages: 1,
    validationCounts: { allIssues: 0, errorOnly: 0, warningOnly: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [nationalityOptions, setNationalityOptions] = useState({ items: [], total: 0 });
  const [natLoading, setNatLoading] = useState(false);
  const [dupScanOpen, setDupScanOpen] = useState(false);

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    area_id: '',
    foreigner_category: '',
    work_permit_status: '',
    declaration_status: '',
    residence_status: '',
    expiry_date: '',
  });
  const [bulkSaving, setBulkSaving] = useState(false);

  const accessibleAreas = getEditableAreas(user, areas);
  const canEdit = hasPerm(user, 'edit');
  const canRenew = hasPerm(user, 'renew');
  const canDelete = hasPerm(user, 'delete');
  const showSelectCol = canEdit || canRenew || canDelete;

  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      foreigner_category: initialFilter?.category || initialCategory || 'ALL',
      stay_60_plus: Boolean(initialFilter?.stay_60_plus),
      min_days: initialFilter?.stay_60_plus ? '60' : '',
      area_id: initialFilter?.area_id || prev.area_id || 'ALL',
      page: 1,
    }));
  }, [initialCategory, initialFilter]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const queryParams = {
        ...filters,
        stay_60_plus: filters.stay_60_plus ? 'true' : '',
        min_days: filters.stay_60_plus ? '60' : filters.min_days || '',
      };
      const [listRes, dashRes] = await Promise.all([
        apiRequest('/residents', { params: queryParams }),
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

  useEffect(() => {
    let active = true;
    setNatLoading(true);
    apiRequest('/residents/nationalities', {
      params: {
        subject_type: 'foreigner',
        area_id: filters.area_id || 'ALL',
        foreigner_category: filters.foreigner_category || 'ALL',
      },
    })
      .then((res) => {
        if (active) setNationalityOptions({ items: res?.items || [], total: res?.total || 0 });
      })
      .catch(() => {
        if (active) setNationalityOptions({ items: [], total: 0 });
      })
      .finally(() => {
        if (active) setNatLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters.area_id, filters.foreigner_category, syncVersion]);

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
      await downloadCsv(
        '/residents/export',
        {
          ...filters,
          stay_60_plus: filters.stay_60_plus ? 'true' : '',
          min_days: filters.stay_60_plus ? '60' : filters.min_days || '',
        },
        filters.stay_60_plus ? 'nguoi-nuoc-ngoai-tu-60-ngay.csv' : 'phan-loai-4-dien-nguoi-nuoc-ngoai.csv'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleExportXlsx = async () => {
    setExportingXlsx(true);
    setError('');
    try {
      const res = await apiRequest('/residents/export', {
        params: {
          ...filters,
          stay_60_plus: filters.stay_60_plus ? 'true' : '',
          min_days: filters.stay_60_plus ? '60' : filters.min_days || '',
          format: 'json',
        },
      });
      exportResidentsToXlsx(
        res?.items || [],
        filters.stay_60_plus ? 'nguoi-nuoc-ngoai-tu-60-ngay.xlsx' : 'danh-sach-nguoi-nuoc-ngoai.xlsx'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setExportingXlsx(false);
    }
  };

  const pageIds = data.items.map((r) => r.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));

  const toggleSelectAllPage = () => {
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const toggleSelectRow = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkSave = async (e) => {
    e.preventDefault();
    setBulkSaving(true);
    setError('');
    try {
      await apiRequest('/residents/bulk-update', {
        method: 'POST',
        body: { ids: selectedIds, updates: bulkForm },
      });
      setBulkModalOpen(false);
      setBulkForm({
        area_id: '',
        foreigner_category: '',
        work_permit_status: '',
        declaration_status: '',
        residence_status: '',
        expiry_date: '',
      });
      setSelectedIds([]);
      await fetchAll();
      if (onMutated) onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBulkSaving(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!window.confirm(`Xác nhận xóa vĩnh viễn ${selectedIds.length} hồ sơ người nước ngoài đã chọn?`)) {
      return;
    }
    setError('');
    try {
      await apiRequest('/residents/bulk-delete', {
        method: 'POST',
        body: { ids: selectedIds },
      });
      setSelectedIds([]);
      await fetchAll();
      if (onMutated) onMutated();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Phân loại Người nước ngoài theo 04 Diện (Tầng 4)</h1>
          <p className="page-subtitle">
            Cấu trúc phân loại chuyên sâu theo đối tượng mời/bảo lãnh, thị thực, nghề nghiệp và Giấy phép lao động (GPLĐ).
          </p>
        </div>

        <div className="header-actions">
          {hasPerm(user, 'create') ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => downloadExcelTemplate(areas)}
              >
                <Download size={16} /> Tải file Excel mẫu
              </button>
              {onOpenExcelImport ? (
                <button type="button" className="btn btn-secondary" onClick={onOpenExcelImport}>
                  <FileSpreadsheet size={16} /> Nhập từ Excel
                </button>
              ) : null}
            </>
          ) : null}
          {hasPerm(user, 'export') ? (
            <>
              <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={exporting}>
                <Download size={16} /> {exporting ? 'Đang xuất...' : 'Xuất CSV'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExportXlsx}
                disabled={exportingXlsx}
              >
                <FileSpreadsheet size={16} /> {exportingXlsx ? 'Đang xuất...' : 'Xuất Excel'}
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setDupScanOpen(true)}
            title="Quét dữ liệu Người nước ngoài đã lưu để tìm và gộp/xóa hồ sơ trùng"
          >
            <GitMerge size={16} /> Rà soát trùng lặp
          </button>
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
          <label className="filter-label">Quốc tịch</label>
          <NationalityFilterSelect
            value={filters.nationality || 'ALL'}
            onChange={(val) => updateFilter({ nationality: val })}
            options={nationalityOptions.items}
            totalCount={nationalityOptions.total}
            loading={natLoading}
          />
        </div>

        <div className="filter-group">
          <label className="filter-label">Giới tính</label>
          <select
            className="select"
            value={filters.gender || 'ALL'}
            onChange={(e) => updateFilter({ gender: e.target.value })}
          >
            <option value="ALL">Tất cả</option>
            <option value="Nam">Nam</option>
            <option value="Nữ">Nữ</option>
            <option value="Khác">Khác</option>
          </select>
        </div>

        <div className="filter-group">
          <label className="filter-label">Cơ sở lưu trú</label>
          <select
            className="select"
            value={filters.household_id || 'ALL'}
            onChange={(e) => updateFilter({ household_id: e.target.value })}
          >
            <option value="ALL">Tất cả cơ sở lưu trú</option>
            {households.map((h) => (
              <option key={h.id} value={String(h.id)}>
                [{h.code}] {h.name}
              </option>
            ))}
          </select>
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
          <label className="filter-label">Loại giấy tờ</label>
          <select
            className="select"
            value={filters.entry_doc_type || 'ALL'}
            onChange={(e) => updateFilter({ entry_doc_type: e.target.value })}
          >
            <option value="ALL">Tất cả giấy tờ</option>
            {ENTRY_DOC_TYPES.map((dt) => (
              <option key={dt} value={dt}>
                {dt}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label className="filter-label">Ký hiệu thị thực</label>
          <select
            className="select"
            value={filters.visa_symbol || 'ALL'}
            onChange={(e) => updateFilter({ visa_symbol: e.target.value })}
          >
            <option value="ALL">Tất cả 26 ký hiệu</option>
            <option value="CHUA_GAN">Chưa gắn ký hiệu</option>
            {VISA_SYMBOLS.map((s) => (
              <option key={s.code} value={s.code}>
                {s.code}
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

        <div className="filter-group">
          <label className="filter-label">Thời hạn cư trú (6 mốc)</label>
          <select
            className="select"
            value={
              filters.stay_60_plus && (!filters.stay_duration_group || filters.stay_duration_group === 'ALL')
                ? 'STAY_60_PLUS'
                : filters.stay_duration_group || 'ALL'
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'STAY_60_PLUS') {
                updateFilter({ stay_duration_group: 'ALL', stay_60_plus: true, min_days: '60' });
              } else if (val === 'ALL') {
                updateFilter({ stay_duration_group: 'ALL', stay_60_plus: false, min_days: '' });
              } else {
                updateFilter({ stay_duration_group: val });
              }
            }}
          >
            <option value="ALL">Tất cả 6 mốc thời hạn</option>
            <option value="STAY_60_PLUS">Từ 60 ngày trở lên (≥ 60 ngày)</option>
            {FOREIGNER_STAY_GROUPS.map((g) => (
              <option key={g.key} value={g.key}>
                {g.label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ alignSelf: 'flex-end' }}>
          <button
            type="button"
            className={`btn ${filters.stay_60_plus ? 'btn-danger' : 'btn-secondary'}`}
            onClick={() =>
              updateFilter({
                stay_60_plus: !filters.stay_60_plus,
                min_days: !filters.stay_60_plus ? '60' : '',
              })
            }
            title="Lọc nhanh Người nước ngoài có tổng thời gian cư trú từ 60 ngày trở lên"
          >
            {filters.stay_60_plus ? '✓ Đang lọc ≥ 60 ngày' : 'Từ 60 ngày trở lên (≥ 60 ngày)'}
          </button>
        </div>

        <div className="filter-group">
          <label className="filter-label">Trẻ em ở cùng</label>
          <select
            className="select"
            value={filters.has_children}
            onChange={(e) => updateFilter({ has_children: e.target.value })}
          >
            <option value="ALL">Tất cả hồ sơ</option>
            <option value="1">Có trẻ em ở cùng</option>
            <option value="0">Không có trẻ em ở cùng</option>
          </select>
        </div>

        <div className="filter-group">
          <label className="filter-label">Quốc tịch trẻ em</label>
          <input
            className="input"
            style={{ width: 150 }}
            placeholder="VD: Việt Nam, Hàn..."
            value={filters.child_nationality}
            onChange={(e) => updateFilter({ child_nationality: e.target.value })}
          />
        </div>

        <div className="filter-group">
          <label className="filter-label">Rà soát lỗi dữ liệu</label>
          <select
            className="select"
            value={filters.validation_filter || 'ALL'}
            onChange={(e) => updateFilter({ validation_filter: e.target.value })}
          >
            <option value="ALL">Tất cả hồ sơ</option>
            <option value="all_issues">Có lỗi / Cần rà soát ({data.validationCounts?.allIssues ?? 0})</option>
            <option value="error">Chỉ lỗi nghiêm trọng ({data.validationCounts?.errorOnly ?? 0})</option>
            <option value="warning">Có cảnh báo lệch hạn ({data.validationCounts?.warningOnly ?? 0})</option>
          </select>
        </div>

        <div style={{ alignSelf: 'flex-end' }}>
          <button
            type="button"
            className={`btn ${filters.validation_filter && filters.validation_filter !== 'ALL' ? 'btn-danger' : 'btn-secondary'}`}
            onClick={() =>
              updateFilter({
                validation_filter:
                  filters.validation_filter && filters.validation_filter !== 'ALL' ? 'ALL' : 'all_issues',
              })
            }
          >
            <AlertTriangle size={14} /> Hồ sơ lỗi ({data.validationCounts?.allIssues ?? 0})
          </button>
        </div>

        <div style={{ alignSelf: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              setFilters({
                search: '',
                subject_type: 'foreigner',
                nationality: 'ALL',
                gender: 'ALL',
                household_id: 'ALL',
                foreigner_category: 'ALL',
                visa_symbol: 'ALL',
                entry_doc_type: 'ALL',
                work_permit_status: 'ALL',
                area_id: 'ALL',
                validity_status: 'ALL',
                validation_filter: 'ALL',
                stay_duration_group: 'ALL',
                min_days: '',
                stay_60_plus: false,
                has_children: 'ALL',
                child_nationality: '',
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

      {selectedIds.length > 0 ? (
        <div className="bulk-action-bar">
          <div style={{ fontWeight: 700, color: '#1B5E20' }}>
            Đã chọn <strong>{selectedIds.length}</strong> hồ sơ người nước ngoài
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedIds([])}>
              Bỏ chọn
            </button>
            {canEdit || canRenew ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setBulkModalOpen(true)}>
                <Edit3 size={14} /> Chỉnh sửa hàng loạt
              </button>
            ) : null}
            {canDelete ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={handleBulkDelete}>
                <Trash2 size={14} /> Xóa đã chọn
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {error ? <div className="alert-box alert-error">{error}</div> : null}

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {showSelectCol ? (
                  <th style={{ width: 38 }}>
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      onChange={toggleSelectAllPage}
                      aria-label="Chọn tất cả"
                    />
                  </th>
                ) : null}
                <th>Họ tên / Quốc tịch</th>
                <th>Diện quản lý</th>
                <th>Ký hiệu thị thực</th>
                <th>Hộ chiếu / Giấy tờ NNN &amp; Thời hạn</th>
                <th>Nghề nghiệp / Nơi làm việc</th>
                <th>GPLĐ</th>
                <th>Địa bàn / Bảo lãnh</th>
                <th>Trẻ em ở cùng</th>
                <th>Ngày nhập máy</th>
                <th>Số ngày cư trú</th>
                <th>Mốc hạn</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={showSelectCol ? 13 : 12} style={{ textAlign: 'center', padding: 24, color: '#647868' }}>
                    Đang tải danh sách phân loại 04 diện...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={showSelectCol ? 13 : 12} style={{ textAlign: 'center', padding: 24, color: '#647868' }}>
                    Chưa có hồ sơ người nước ngoài thuộc diện đang lọc.
                  </td>
                </tr>
              ) : (
                data.items.map((r) => (
                  <tr key={r.id} className="clickable-row" onClick={() => onOpenResident(r.id)}>
                    {showSelectCol ? (
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(r.id)}
                          onChange={() => toggleSelectRow(r.id)}
                          aria-label={`Chọn ${r.full_name}`}
                        />
                      </td>
                    ) : null}
                    <td>
                      <div style={{ fontWeight: 700, color: '#1B5E20' }}>{r.full_name}</div>
                      <div style={{ fontSize: 11.5, color: '#546858', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Globe size={12} /> {r.nationality_display || r.nationality} • {r.gender} • {formatDate(r.dob)}
                      </div>
                      {r.has_validation_issues ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                          {(r.validation_issues || []).map((iss, idx) => (
                            <span
                              key={`${iss.code}-${idx}`}
                              className={`badge ${iss.severity === 'error' ? 'badge-danger' : 'badge-warning'}`}
                              style={{ fontSize: 10.5, whiteSpace: 'normal', textAlign: 'left' }}
                            >
                              {iss.severity === 'error' ? '✕' : '⚠'} {iss.message}
                            </span>
                          ))}
                          {canEdit && onEditResident ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ padding: '2px 7px', fontSize: 10.5 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditResident(r);
                              }}
                            >
                              <Edit3 size={11} /> Sửa ngay
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span className="badge badge-foreigner">{r.foreigner_category || 'Chưa phân'}</span>
                    </td>
                    <td>
                      {r.visa_symbol ? (
                        <span className="badge badge-type" style={{ fontWeight: 800 }}>
                          {r.visa_symbol}
                        </span>
                      ) : (
                        <span className="badge badge-neutral">—</span>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.id_number}</div>
                      <div style={{ fontSize: 11.5, color: '#546858' }}>
                        {r.entry_doc_type || r.visa_type || '—'}
                        {r.visa_number ? ` • ${r.visa_number}` : ''}
                      </div>
                      {r.visa_issue_date || r.visa_expiry_date ? (
                        <div style={{ fontSize: 11, color: '#647868' }}>
                          {r.visa_issue_date ? `Cấp: ${formatDate(r.visa_issue_date)}` : ''}
                          {r.visa_issue_date && r.visa_expiry_date ? ' → ' : ''}
                          {r.visa_expiry_date ? `Hạn: ${formatDate(r.visa_expiry_date)}` : ''}
                        </div>
                      ) : null}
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
                      {r.has_children ? (
                        <div>
                          <span className="badge badge-valid">
                            Có ({r.children_count || r.children?.length || 0})
                          </span>
                          {r.children && r.children.length > 0 ? (
                            <div style={{ fontSize: 11, color: '#546858', marginTop: 2 }}>
                              QT:{' '}
                              {Array.from(
                                new Set(r.children.map((c) => c.nationality).filter(Boolean))
                              ).join(', ') || 'Chưa rõ'}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="badge badge-neutral">Không</span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12.5 }}>
                      {r.system_entry_date ? formatDate(r.system_entry_date) : '—'}
                    </td>
                    <td>
                      {r.stay_duration_days !== null && r.stay_duration_days !== undefined ? (
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 700, color: '#1B5E20' }}>
                              {r.stay_duration_days} ngày
                            </span>
                            {(r.is_stay_60_plus || Number(r.stay_duration_days) >= 60) ? (
                              <span
                                className="badge badge-danger"
                                style={{ fontSize: 10.5, fontWeight: 700 }}
                                title="Cư trú từ 60 ngày trở lên"
                              >
                                ≥ 60 ngày
                              </span>
                            ) : null}
                          </div>
                          <div style={{ fontSize: 11, color: '#546858' }}>
                            {r.stay_duration_ymd_short || r.stay_duration_ymd_label}
                          </div>
                          {r.stay_duration_elapsed_days !== null &&
                          r.stay_duration_elapsed_days !== undefined ? (
                            <div style={{ fontSize: 10.5, color: '#2b4731' }}>
                              Đã ở: {r.stay_duration_elapsed_days} ngày
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        '—'
                      )}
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
            Tổng kết quả khớp: <strong style={{ color: '#1B5E20' }}>{data.total}</strong> người nước ngoài (đang hiển thị{' '}
            <strong>{data.items.length}</strong>)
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

      {bulkModalOpen ? (
        <Modal
          title={`Chỉnh sửa hàng loạt (${selectedIds.length} người nước ngoài)`}
          onClose={() => setBulkModalOpen(false)}
          maxWidth={620}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setBulkModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" form="bulk-fn-form" className="btn btn-primary" disabled={bulkSaving}>
                {bulkSaving ? 'Đang cập nhật...' : 'Áp dụng thay đổi'}
              </button>
            </>
          }
        >
          <form id="bulk-fn-form" onSubmit={handleBulkSave} className="form-grid">
            {canEdit ? (
              <>
                <div className="form-field">
                  <label className="form-label">Chuyển Diện quản lý (04 Diện)</label>
                  <select
                    className="select"
                    value={bulkForm.foreigner_category}
                    onChange={(e) => setBulkForm({ ...bulkForm, foreigner_category: e.target.value })}
                  >
                    <option value="">-- Giữ nguyên --</option>
                    {FOREIGNER_CATEGORIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label">Tình trạng GPLĐ</label>
                  <select
                    className="select"
                    value={bulkForm.work_permit_status}
                    onChange={(e) => setBulkForm({ ...bulkForm, work_permit_status: e.target.value })}
                  >
                    <option value="">-- Giữ nguyên --</option>
                    {WORK_PERMIT_STATUSES.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label">Chuyển địa bàn quản lý</label>
                  <select
                    className="select"
                    value={bulkForm.area_id}
                    onChange={(e) => setBulkForm({ ...bulkForm, area_id: e.target.value })}
                  >
                    <option value="">-- Giữ nguyên --</option>
                    {accessibleAreas.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label">Trạng thái khai báo</label>
                  <select
                    className="select"
                    value={bulkForm.declaration_status}
                    onChange={(e) => setBulkForm({ ...bulkForm, declaration_status: e.target.value })}
                  >
                    <option value="">-- Giữ nguyên --</option>
                    {DECLARATION_STATUSES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : null}

            <div className="form-field">
              <label className="form-label">Trạng thái cư trú</label>
              <select
                className="select"
                value={bulkForm.residence_status}
                onChange={(e) => setBulkForm({ ...bulkForm, residence_status: e.target.value })}
              >
                <option value="">-- Giữ nguyên --</option>
                {RESIDENCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Gia hạn ngày hết hạn tạm trú mới</label>
              <DateInput
                value={bulkForm.expiry_date}
                onChange={(iso) => setBulkForm({ ...bulkForm, expiry_date: iso })}
              />
            </div>
          </form>
        </Modal>
      ) : null}

      {dupScanOpen ? (
        <DuplicateScanModal
          mode="residents"
          user={user}
          areaId={filters.area_id || 'ALL'}
          subjectType="foreigner"
          onClose={() => setDupScanOpen(false)}
          onResolved={() => {
            fetchAll();
            if (onMutated) onMutated();
          }}
        />
      ) : null}
    </div>
  );
}
