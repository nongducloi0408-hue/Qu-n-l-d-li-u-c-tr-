import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Download,
  Edit3,
  FileSpreadsheet,
  GitMerge,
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
  RESIDENCE_TYPES,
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

export default function ResidentsPage({
  user,
  areas = [],
  households = [],
  syncVersion,
  filters,
  onFiltersChange,
  onOpenResident,
  onEditResident,
  onAddResident,
  onOpenExcelImport,
  onMutated,
}) {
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
    household_id: '',
    residence_type: '',
    residence_status: '',
    expiry_date: '',
    foreigner_category: '',
    work_permit_status: '',
    declaration_status: '',
  });
  const [bulkSaving, setBulkSaving] = useState(false);

  const accessibleAreas = getEditableAreas(user, areas);
  const canEdit = hasPerm(user, 'edit');
  const canRenew = hasPerm(user, 'renew');
  const canDelete = hasPerm(user, 'delete');
  const showSelectCol = canEdit || canRenew || canDelete;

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

  useEffect(() => {
    let active = true;
    if (filters.subject_type === 'vietnamese') {
      setNationalityOptions({ items: [], total: 0 });
      return undefined;
    }
    setNatLoading(true);
    apiRequest('/residents/nationalities', {
      params: {
        subject_type: filters.subject_type === 'ALL' ? 'foreigner' : filters.subject_type,
        area_id: filters.area_id || 'ALL',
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
  }, [filters.subject_type, filters.area_id, syncVersion]);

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
      nationality: 'ALL',
      gender: 'ALL',
      household_id: 'ALL',
      foreigner_category: 'ALL',
      visa_symbol: 'ALL',
      entry_doc_type: 'ALL',
      work_permit_status: 'ALL',
      residence_type: 'ALL',
      residence_status: 'ALL',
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

  const handleExportXlsx = async () => {
    setExportingXlsx(true);
    setError('');
    try {
      const res = await apiRequest('/residents/export', {
        params: { ...filters, format: 'json' },
      });
      exportResidentsToXlsx(res?.items || [], 'danh-sach-nhan-khau-loc.xlsx');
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
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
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
        household_id: '',
        residence_type: '',
        residence_status: '',
        expiry_date: '',
        foreigner_category: '',
        work_permit_status: '',
        declaration_status: '',
      });
      setSelectedIds([]);
      await fetchResidents();
      if (onMutated) onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBulkSaving(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!window.confirm(`Xác nhận xóa vĩnh viễn ${selectedIds.length} hồ sơ nhân khẩu đã chọn?`)) {
      return;
    }
    setError('');
    try {
      await apiRequest('/residents/bulk-delete', {
        method: 'POST',
        body: { ids: selectedIds },
      });
      setSelectedIds([]);
      await fetchResidents();
      if (onMutated) onMutated();
    } catch (err) {
      setError(err.message);
    }
  };

  const currentSubject = filters.subject_type || 'ALL';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Quản lý Nhân khẩu (Tầng 2)</h1>
          <p className="page-subtitle">
            Tách biệt hồ sơ Công dân Việt Nam &amp; Người nước ngoài; hỗ trợ chọn nhiều hồ sơ để chỉnh sửa hoặc xóa hàng loạt.
          </p>
        </div>

        <div className="header-actions">
          {hasPerm(user, 'create') ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => downloadExcelTemplate(areas)}
                title="Tải file Excel mẫu gồm sheet Công dân VN, Người nước ngoài và Danh mục tham chiếu"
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
            title="Quét toàn bộ dữ liệu đã lưu để tìm và gộp/xóa hồ sơ trùng lặp"
          >
            <GitMerge size={16} /> Rà soát trùng lặp
          </button>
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
          <button
            type="button"
            className={`tab-pill ${filters.stay_60_plus ? 'active' : ''}`}
            style={
              filters.stay_60_plus
                ? { background: '#c62828', color: '#fff', borderColor: '#c62828' }
                : { borderColor: '#e5a3a3', color: '#b71c1c' }
            }
            onClick={() =>
              updateFilter({
                subject_type: 'foreigner',
                stay_60_plus: !filters.stay_60_plus,
                min_days: !filters.stay_60_plus ? '60' : '',
              })
            }
            title="Lọc nhanh Người nước ngoài có tổng thời gian cư trú từ 60 ngày trở lên"
          >
            Từ 60 ngày trở lên (≥ 60 ngày)
          </button>
          <button
            type="button"
            className={`tab-pill ${filters.validation_filter && filters.validation_filter !== 'ALL' ? 'active' : ''}`}
            style={
              filters.validation_filter && filters.validation_filter !== 'ALL'
                ? { background: '#b71c1c', color: '#fff', borderColor: '#b71c1c' }
                : { borderColor: '#f5c2c2', color: '#b71c1c', background: '#fff8f8' }
            }
            onClick={() =>
              updateFilter({
                validation_filter:
                  filters.validation_filter && filters.validation_filter !== 'ALL' ? 'ALL' : 'all_issues',
              })
            }
            title="Lọc các hồ sơ có lỗi định dạng, logic thời gian, lệch hạn hoặc thiếu trường bắt buộc"
          >
            <AlertTriangle size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Hồ sơ có lỗi / Cần rà soát ({data.validationCounts?.allIssues ?? 0})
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
              <label className="filter-label">Quốc tịch (NNN)</label>
              <NationalityFilterSelect
                value={filters.nationality || 'ALL'}
                onChange={(val) => updateFilter({ nationality: val })}
                options={nationalityOptions.items}
                totalCount={nationalityOptions.total}
                loading={natLoading}
              />
            </div>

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
              <label className="filter-label">Loại giấy tờ (NNN)</label>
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

            <div className="filter-group">
              <label className="filter-label">Thời hạn cư trú (6 mốc NNN)</label>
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
          </>
        ) : null}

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
          <label className="filter-label">Cơ sở lưu trú / Hộ</label>
          <select
            className="select"
            value={filters.household_id || 'ALL'}
            onChange={(e) => updateFilter({ household_id: e.target.value })}
          >
            <option value="ALL">Tất cả hộ / cơ sở</option>
            {households.map((h) => (
              <option key={h.id} value={String(h.id)}>
                [{h.code}] {h.name}
              </option>
            ))}
          </select>
        </div>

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

        <div className="filter-group">
          <label className="filter-label">Trẻ em ở cùng</label>
          <select
            className="select"
            value={filters.has_children || 'ALL'}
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
            style={{ width: 155 }}
            placeholder="VD: Việt Nam, Hàn..."
            value={filters.child_nationality || ''}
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
          <button type="button" className="btn btn-secondary" onClick={handleReset} title="Xóa bộ lọc">
            <RotateCcw size={15} /> Đặt lại
          </button>
        </div>
      </div>

      {selectedIds.length > 0 ? (
        <div className="bulk-action-bar">
          <div style={{ fontWeight: 700, color: '#1B5E20' }}>
            Đã chọn <strong>{selectedIds.length}</strong> hồ sơ nhân khẩu
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedIds([])}>
              Bỏ chọn
            </button>
            {canEdit || canRenew ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setBulkModalOpen(true)}
              >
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
                      aria-label="Chọn tất cả trên trang"
                    />
                  </th>
                ) : null}
                <th className="sortable" onClick={() => toggleSort('full_name')}>
                  Họ và tên <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th>Đối tượng / Quốc tịch</th>
                <th>CCCD / Hộ chiếu / Giấy tờ NNN</th>
                {currentSubject !== 'vietnamese' ? <th>Ký hiệu thị thực</th> : null}
                <th className="sortable" onClick={() => toggleSort('residence_type')}>
                  Loại cư trú <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th className="sortable" onClick={() => toggleSort('area')}>
                  Địa bàn / Cơ sở <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th>Trẻ em ở cùng</th>
                {currentSubject !== 'vietnamese' ? (
                  <th className="sortable" onClick={() => toggleSort('system_entry_date')}>
                    Ngày nhập máy <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                  </th>
                ) : null}
                {currentSubject !== 'vietnamese' ? (
                  <th className="sortable" onClick={() => toggleSort('stay_duration_days')}>
                    Số ngày cư trú (NNN) <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                  </th>
                ) : null}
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
                  <td
                    colSpan={
                      (showSelectCol ? 1 : 0) + (currentSubject !== 'vietnamese' ? 12 : 9)
                    }
                    style={{ textAlign: 'center', padding: 26, color: '#647868' }}
                  >
                    Đang tải danh sách nhân khẩu...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      (showSelectCol ? 1 : 0) + (currentSubject !== 'vietnamese' ? 12 : 9)
                    }
                    style={{ textAlign: 'center', padding: 26, color: '#647868' }}
                  >
                    Không tìm thấy nhân khẩu phù hợp với điều kiện lọc.
                  </td>
                </tr>
              ) : (
                data.items.map((r) => {
                  const checked = selectedIds.includes(r.id);
                  return (
                    <tr key={r.id} className="clickable-row" onClick={() => onOpenResident(r.id)}>
                      {showSelectCol ? (
                        <td onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectRow(r.id)}
                            aria-label={`Chọn ${r.full_name}`}
                          />
                        </td>
                      ) : null}
                      <td>
                        <div style={{ fontWeight: 600, color: '#1B5E20' }}>{r.full_name}</div>
                        <div style={{ fontSize: 11.5, color: '#647868' }}>
                          {formatDate(r.dob)} ({r.age ?? '—'}t) • {r.gender} • {r.phone || 'Chưa có SĐT'}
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
                          {r.subject_type === 'foreigner' ? (
                            <>
                              <div>
                                {r.entry_doc_type || r.visa_type || 'Hộ chiếu'}
                                {r.visa_number ? ` • ${r.visa_number}` : ''}
                              </div>
                              {r.visa_issue_date || r.visa_expiry_date ? (
                                <div style={{ fontSize: 11, color: '#546858' }}>
                                  {r.visa_issue_date ? `Cấp: ${formatDate(r.visa_issue_date)}` : ''}
                                  {r.visa_issue_date && r.visa_expiry_date ? ' • ' : ''}
                                  {r.visa_expiry_date ? `Hạn: ${formatDate(r.visa_expiry_date)}` : ''}
                                </div>
                              ) : null}
                            </>
                          ) : (
                            r.id_type
                          )}
                        </div>
                      </td>
                      {currentSubject !== 'vietnamese' ? (
                        <td>
                          {r.subject_type === 'foreigner' ? (
                            r.visa_symbol ? (
                              <span className="badge badge-foreigner" style={{ fontWeight: 700 }}>
                                {r.visa_symbol}
                              </span>
                            ) : (
                              <span className="badge badge-neutral">Chưa gắn</span>
                            )
                          ) : (
                            <span style={{ color: '#94a396' }}>—</span>
                          )}
                        </td>
                      ) : null}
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
                      {currentSubject !== 'vietnamese' ? (
                        <td style={{ whiteSpace: 'nowrap', fontSize: 12.5 }}>
                          {r.system_entry_date ? formatDate(r.system_entry_date) : '—'}
                        </td>
                      ) : null}
                      {currentSubject !== 'vietnamese' ? (
                        <td>
                          {r.subject_type === 'foreigner' &&
                          r.stay_duration_days !== null &&
                          r.stay_duration_days !== undefined ? (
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
                              {r.stay_duration_group_short ? (
                                <span
                                  className="badge badge-warning"
                                  style={{ marginTop: 3, fontSize: 10.5 }}
                                >
                                  {r.stay_duration_group_short}
                                </span>
                              ) : null}
                              {r.stay_duration_elapsed_days !== null &&
                              r.stay_duration_elapsed_days !== undefined ? (
                                <div style={{ fontSize: 10.5, color: '#2b4731', marginTop: 2 }}>
                                  Đã ở: {r.stay_duration_elapsed_days} ngày
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <span style={{ color: '#94a396' }}>—</span>
                          )}
                        </td>
                      ) : null}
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
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <div style={{ fontSize: 12.5, color: '#546858' }}>
            Tổng kết quả khớp: <strong style={{ color: '#1B5E20' }}>{data.total}</strong> nhân khẩu (đang hiển thị{' '}
            <strong>{data.items.length}</strong>)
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

      {bulkModalOpen ? (
        <Modal
          title={`Chỉnh sửa hàng loạt (${selectedIds.length} nhân khẩu)`}
          onClose={() => setBulkModalOpen(false)}
          maxWidth={640}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setBulkModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" form="bulk-res-form" className="btn btn-primary" disabled={bulkSaving}>
                {bulkSaving ? 'Đang cập nhật...' : 'Áp dụng cho hồ sơ đã chọn'}
              </button>
            </>
          }
        >
          <div className="alert-box alert-warning" style={{ marginBottom: 14 }}>
            Chỉ các trường bạn chọn mới được áp dụng thay đổi. Trường để trống sẽ giữ nguyên dữ liệu cũ của từng hồ sơ.
          </div>
          <form id="bulk-res-form" onSubmit={handleBulkSave} className="form-grid">
            {canEdit ? (
              <>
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
                  <label className="form-label">Gắn / chuyển Hộ - Cơ sở lưu trú</label>
                  <select
                    className="select"
                    value={bulkForm.household_id}
                    onChange={(e) => setBulkForm({ ...bulkForm, household_id: e.target.value })}
                  >
                    <option value="">-- Giữ nguyên --</option>
                    <option value="__CLEAR__">-- Bỏ gắn hộ --</option>
                    {households.map((h) => (
                      <option key={h.id} value={String(h.id)}>
                        [{h.code}] {h.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label">Loại hình cư trú</label>
                  <select
                    className="select"
                    value={bulkForm.residence_type}
                    onChange={(e) => setBulkForm({ ...bulkForm, residence_type: e.target.value })}
                  >
                    <option value="">-- Giữ nguyên --</option>
                    {RESIDENCE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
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
              <label className="form-label">Gia hạn ngày hết hạn cư trú mới</label>
              <DateInput
                value={bulkForm.expiry_date}
                onChange={(iso) => setBulkForm({ ...bulkForm, expiry_date: iso })}
              />
            </div>

            {canEdit ? (
              <>
                <div className="form-field">
                  <label className="form-label">Phân loại 04 Diện (cho NNN)</label>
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
                  <label className="form-label">Tình trạng GPLĐ (cho NNN)</label>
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
                  <label className="form-label">Trạng thái khai báo (cho NNN)</label>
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
          </form>
        </Modal>
      ) : null}

      {dupScanOpen ? (
        <DuplicateScanModal
          mode="residents"
          user={user}
          areaId={filters.area_id || 'ALL'}
          subjectType={filters.subject_type || 'ALL'}
          onClose={() => setDupScanOpen(false)}
          onResolved={() => {
            fetchResidents();
            if (onMutated) onMutated();
          }}
        />
      ) : null}
    </div>
  );
}
