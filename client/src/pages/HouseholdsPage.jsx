import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpDown, Download, Edit3, FileSpreadsheet, GitMerge, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { apiRequest, downloadCsv } from '../api/client.js';
import Modal from '../components/Modal.jsx';
import DuplicateScanModal from '../components/DuplicateScanModal.jsx';
import { HOUSEHOLD_TYPES } from '../utils/constants.js';
import { downloadCsltExcelTemplate } from '../utils/excelImport.js';
import { formatDate, getEditableAreas, hasPerm } from '../utils/format.js';

export default function HouseholdsPage({
  user,
  areas = [],
  syncVersion,
  onOpenHousehold,
  onAddHousehold,
  onOpenExcelImport,
  onMutated,
}) {
  const [filters, setFilters] = useState({
    search: '',
    area_id: 'ALL',
    type: 'ALL',
    has_children: 'ALL',
    sortBy: 'code',
    sortDir: 'asc',
    page: 1,
    limit: 15,
  });
  const [data, setData] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [dupScanOpen, setDupScanOpen] = useState(false);

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    type: '',
    area_id: '',
    capacity: '',
    has_children: '',
    notes: '',
  });
  const [bulkSaving, setBulkSaving] = useState(false);

  const accessibleAreas = getEditableAreas(user, areas);
  const canEdit = hasPerm(user, 'edit');
  const canDelete = hasPerm(user, 'delete');
  const showSelectCol = canEdit || canDelete;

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

  const pageIds = data.items.map((h) => h.id);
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
      await apiRequest('/households/bulk-update', {
        method: 'POST',
        body: { ids: selectedIds, updates: bulkForm },
      });
      setBulkModalOpen(false);
      setBulkForm({ type: '', area_id: '', capacity: '', has_children: '', notes: '' });
      setSelectedIds([]);
      await fetchHouseholds();
      if (onMutated) onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBulkSaving(false);
    }
  };

  const handleBulkDelete = async () => {
    if (
      !window.confirm(
        `Xác nhận xóa ${selectedIds.length} hộ / cơ sở lưu trú đã chọn? Các nhân khẩu thuộc hộ sẽ được giữ lại ở trạng thái chưa gắn hộ.`
      )
    ) {
      return;
    }
    setError('');
    try {
      await apiRequest('/households/bulk-delete', {
        method: 'POST',
        body: { ids: selectedIds },
      });
      setSelectedIds([]);
      await fetchHouseholds();
      if (onMutated) onMutated();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Quản lý Hộ &amp; Cơ sở lưu trú (Tầng 2)</h1>
          <p className="page-subtitle">
            Theo dõi hộ gia đình, chung cư, căn hộ cho thuê, khách sạn, nhà nghỉ, ký túc xá, bệnh viện và trẻ em ở cùng.
          </p>
        </div>

        <div className="header-actions">
          {hasPerm(user, 'create') ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => downloadCsltExcelTemplate(areas)}
                title="Tải file Excel mẫu Hộ & Cơ sở lưu trú (kèm Danh mục địa bàn)"
              >
                <Download size={16} /> Tải mẫu Excel Cơ sở lưu trú
              </button>
              {onOpenExcelImport ? (
                <button type="button" className="btn btn-secondary" onClick={onOpenExcelImport}>
                  <FileSpreadsheet size={16} /> Nhập Excel Hộ/CSLT
                </button>
              ) : null}
            </>
          ) : null}
          {hasPerm(user, 'export') ? (
            <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={exporting}>
              <Download size={16} /> {exporting ? 'Đang xuất...' : 'Xuất CSV'}
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setDupScanOpen(true)}
            title="Quét toàn bộ cơ sở lưu trú đã lưu để tìm và gộp/xóa bản trùng lặp"
          >
            <GitMerge size={16} /> Rà soát trùng lặp
          </button>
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
            placeholder="Mã hộ, tên cơ sở, chủ hộ, SĐT, địa chỉ, tên/CCCD trẻ em..."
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

        <div className="filter-group">
          <label className="filter-label">Trẻ em ở cùng</label>
          <select
            className="select"
            value={filters.has_children}
            onChange={(e) => updateFilter({ has_children: e.target.value })}
          >
            <option value="ALL">Tất cả</option>
            <option value="1">Có trẻ em ở cùng</option>
            <option value="0">Không có trẻ em ở cùng</option>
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
                has_children: 'ALL',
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

      {selectedIds.length > 0 ? (
        <div className="bulk-action-bar">
          <div style={{ fontWeight: 700, color: '#1B5E20' }}>
            Đã chọn <strong>{selectedIds.length}</strong> hộ / cơ sở lưu trú
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedIds([])}>
              Bỏ chọn
            </button>
            {canEdit ? (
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
                <th className="sortable" onClick={() => toggleSort('children_count')}>
                  Trẻ em ở cùng <ArrowUpDown size={13} style={{ verticalAlign: 'middle' }} />
                </th>
                <th>Cảnh báo hạn</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={showSelectCol ? 9 : 8} style={{ textAlign: 'center', padding: 26, color: '#647868' }}>
                    Đang tải danh sách hộ...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={showSelectCol ? 9 : 8} style={{ textAlign: 'center', padding: 26, color: '#647868' }}>
                    Không tìm thấy hộ hoặc cơ sở lưu trú phù hợp.
                  </td>
                </tr>
              ) : (
                data.items.map((h) => {
                  const checked = selectedIds.includes(h.id);
                  return (
                    <tr key={h.id} className="clickable-row" onClick={() => onOpenHousehold(h.id)}>
                      {showSelectCol ? (
                        <td onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectRow(h.id)}
                            aria-label={`Chọn ${h.name}`}
                          />
                        </td>
                      ) : null}
                      <td style={{ fontWeight: 700, color: '#1B5E20' }}>
                        <div>{h.code}</div>
                        {h.status === 'Đã khóa' ? (
                          <span className="badge badge-danger" style={{ marginTop: 3 }}>
                            Đã khóa{h.locked_date ? ` (${formatDate(h.locked_date)})` : ''}
                          </span>
                        ) : null}
                      </td>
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
                        {h.has_children ? (
                          <span className="badge badge-warning">Có {h.children_count} trẻ</span>
                        ) : (
                          <span className="badge badge-neutral">Không</span>
                        )}
                      </td>
                      <td>
                        {h.alert_count > 0 ? (
                          <span className="badge badge-warning">{h.alert_count} hồ sơ cần chú ý</span>
                        ) : (
                          <span className="badge badge-valid">Ổn định</span>
                        )}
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

      {bulkModalOpen ? (
        <Modal
          title={`Chỉnh sửa hàng loạt (${selectedIds.length} hộ / cơ sở)`}
          onClose={() => setBulkModalOpen(false)}
          maxWidth={560}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setBulkModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" form="bulk-hh-form" className="btn btn-primary" disabled={bulkSaving}>
                {bulkSaving ? 'Đang cập nhật...' : 'Áp dụng cho các mục đã chọn'}
              </button>
            </>
          }
        >
          <div className="alert-box alert-warning" style={{ marginBottom: 14 }}>
            Chỉ những trường bạn chọn/nhập bên dưới mới được cập nhật. Các trường để trống sẽ giữ nguyên dữ liệu hiện tại.
          </div>
          <form id="bulk-hh-form" onSubmit={handleBulkSave} className="form-grid">
            <div className="form-field">
              <label className="form-label">Đổi loại hình cơ sở</label>
              <select
                className="select"
                value={bulkForm.type}
                onChange={(e) => setBulkForm({ ...bulkForm, type: e.target.value })}
              >
                <option value="">-- Giữ nguyên --</option>
                {HOUSEHOLD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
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
              <label className="form-label">Cập nhật sức chứa tối đa</label>
              <input
                type="number"
                min="1"
                className="input"
                value={bulkForm.capacity}
                onChange={(e) => setBulkForm({ ...bulkForm, capacity: e.target.value })}
                placeholder="Để trống nếu giữ nguyên"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Trạng thái trẻ em ở cùng</label>
              <select
                className="select"
                value={bulkForm.has_children}
                onChange={(e) => setBulkForm({ ...bulkForm, has_children: e.target.value })}
              >
                <option value="">-- Giữ nguyên --</option>
                <option value="0">Không có trẻ em ở cùng</option>
              </select>
            </div>

            <div className="form-field full">
              <label className="form-label">Ghi chú chung</label>
              <textarea
                className="textarea"
                rows={2}
                value={bulkForm.notes}
                onChange={(e) => setBulkForm({ ...bulkForm, notes: e.target.value })}
                placeholder="Để trống nếu giữ nguyên ghi chú cũ"
              />
            </div>
          </form>
        </Modal>
      ) : null}

      {dupScanOpen ? (
        <DuplicateScanModal
          mode="households"
          user={user}
          areaId={filters.area_id || 'ALL'}
          onClose={() => setDupScanOpen(false)}
          onResolved={() => {
            fetchHouseholds();
            if (onMutated) onMutated();
          }}
        />
      ) : null}
    </div>
  );
}
