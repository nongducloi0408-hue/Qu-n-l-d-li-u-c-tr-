import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Upload,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import {
  STANDARD_15_FIELD_DEFS,
  autoMap15Columns,
  downloadExcelTemplate,
  exportErrorRowsToExcel,
  readWorkbookInfo,
  validateAndBuildPreviewRows15,
} from '../utils/excelImport.js';
import { formatDate, getEditableAreas, hasPerm } from '../utils/format.js';

const PREVIEW_PAGE_SIZE = 50;

export default function ExcelImportPage({
  user,
  areas = [],
  onImported,
  onNavigateResidents,
}) {
  const fileInputRef = useRef(null);
  const accessibleAreas = useMemo(() => getEditableAreas(user, areas), [user, areas]);

  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [workbookData, setWorkbookData] = useState(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [columnMapping, setColumnMapping] = useState({});
  const [showMapping, setShowMapping] = useState(false);

  const [defaultAreaId, setDefaultAreaId] = useState('');
  const [duplicatesMap, setDuplicatesMap] = useState({});
  const [checkingDups, setCheckingDups] = useState(false);
  const [duplicateMode, setDuplicateMode] = useState('skip'); // 'skip' | 'overwrite'
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | valid | duplicate | error
  const [subjectFilter, setSubjectFilter] = useState('ALL'); // ALL | vietnamese | foreigner
  const [previewPage, setPreviewPage] = useState(1);

  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [importResult, setImportResult] = useState(null);

  const canCreate = hasPerm(user, 'create');
  const canEdit = hasPerm(user, 'edit');

  const currentSheet = useMemo(() => {
    if (!workbookData || !selectedSheet) return null;
    return workbookData.sheets[selectedSheet] || null;
  }, [workbookData, selectedSheet]);

  const handleSelectSheet = useCallback((sheetName, sheetsObj) => {
    const sheet = sheetsObj?.[sheetName];
    if (!sheet) return;
    setSelectedSheet(sheetName);
    setColumnMapping(autoMap15Columns(sheet.headers));
    setStatusFilter('ALL');
    setSubjectFilter('ALL');
    setPreviewPage(1);
    setImportResult(null);
  }, []);

  const handleFile = async (file) => {
    if (!file) return;
    if (!/\.(xlsx|xls)$/i.test(file.name || '')) {
      setError('Vui lòng chọn tệp Excel định dạng .xlsx hoặc .xls.');
      return;
    }

    setError('');
    setImportResult(null);
    try {
      const buf = await file.arrayBuffer();
      const info = readWorkbookInfo(buf);
      if (!info.sheetNames || info.sheetNames.length === 0) {
        setError('Tệp Excel không có sheet dữ liệu nào.');
        return;
      }

      setFileName(file.name);
      setWorkbookData(info);
      handleSelectSheet(info.sheetNames[0], info.sheets);
    } catch (err) {
      setError(`Không thể đọc tệp Excel: ${err?.message || 'Tệp bị hỏng hoặc không đúng định dạng.'}`);
    }
  };

  // Kiểm tra trùng Số hộ chiếu / Số CCCD trên CSDL
  useEffect(() => {
    let active = true;
    const idColIdx = columnMapping.id_number;
    if (!currentSheet || idColIdx === undefined || idColIdx < 0) {
      setDuplicatesMap({});
      return undefined;
    }

    const rawIds = new Set();
    for (const r of currentSheet.rows) {
      const id = String(r.cells?.[idColIdx] ?? '').trim().replace(/\s+/g, '').toUpperCase();
      if (!id) continue;
      rawIds.add(id);
      if (/^\d{11}$/.test(id)) {
        rawIds.add(`0${id}`);
      }
    }

    if (rawIds.size === 0) {
      setDuplicatesMap({});
      return undefined;
    }

    setCheckingDups(true);
    apiRequest('/residents/check-duplicates', {
      method: 'POST',
      body: { idNumbers: Array.from(rawIds) },
    })
      .then((res) => {
        if (active) setDuplicatesMap(res?.duplicates || {});
      })
      .catch(() => {
        if (active) setDuplicatesMap({});
      })
      .finally(() => {
        if (active) setCheckingDups(false);
      });

    return () => {
      active = false;
    };
  }, [currentSheet, columnMapping.id_number]);

  const previewRows = useMemo(() => {
    if (!currentSheet) return [];
    return validateAndBuildPreviewRows15({
      rawRows: currentSheet.rows,
      columnMapping,
      areas,
      user,
      defaultAreaId,
      duplicatesMap,
    });
  }, [currentSheet, columnMapping, areas, user, defaultAreaId, duplicatesMap]);

  const stats = useMemo(() => {
    let valid = 0;
    let duplicate = 0;
    let errorCount = 0;
    let vietnamese = 0;
    let foreigner = 0;

    for (const r of previewRows) {
      if (r.subjectType === 'foreigner') foreigner++;
      else vietnamese++;

      if (r.status === 'valid') valid++;
      else if (r.status === 'duplicate') duplicate++;
      else errorCount++;
    }
    return {
      total: previewRows.length,
      valid,
      duplicate,
      error: errorCount,
      vietnamese,
      foreigner,
    };
  }, [previewRows]);

  const filteredPreview = useMemo(() => {
    return previewRows.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (subjectFilter !== 'ALL' && r.subjectType !== subjectFilter) return false;
      return true;
    });
  }, [previewRows, statusFilter, subjectFilter]);

  const totalPreviewPages = Math.max(1, Math.ceil(filteredPreview.length / PREVIEW_PAGE_SIZE));
  const pagedPreview = useMemo(() => {
    const safePage = Math.min(previewPage, totalPreviewPages);
    const start = (safePage - 1) * PREVIEW_PAGE_SIZE;
    return filteredPreview.slice(start, start + PREVIEW_PAGE_SIZE);
  }, [filteredPreview, previewPage, totalPreviewPages]);

  const errorRowsList = useMemo(
    () => previewRows.filter((r) => r.status === 'error'),
    [previewRows]
  );

  const readyToImportRows = useMemo(() => {
    return previewRows.filter((r) => {
      if (r.status === 'valid') return true;
      if (r.status === 'duplicate' && duplicateMode === 'overwrite' && r.duplicateInfo?.source === 'db') {
        return Boolean(r.duplicateInfo.canOverwrite);
      }
      return false;
    });
  }, [previewRows, duplicateMode]);

  const handleConfirmImport = async () => {
    if (readyToImportRows.length === 0) {
      setError('Không có dòng hợp lệ nào để nhập vào hệ thống.');
      return;
    }

    setImporting(true);
    setError('');
    setImportResult(null);
    try {
      const payloadRows = readyToImportRows.map((item) => item.record);
      const res = await apiRequest('/residents/import-excel', {
        method: 'POST',
        body: {
          rows: payloadRows,
          duplicateMode,
          defaultAreaId: defaultAreaId ? Number(defaultAreaId) : null,
          fileName,
          sheetName: selectedSheet,
        },
      });
      setImportResult(res);

      const idList = payloadRows.map((r) => r.id_number).filter(Boolean);
      if (idList.length > 0) {
        apiRequest('/residents/check-duplicates', {
          method: 'POST',
          body: { idNumbers: idList },
        })
          .then((dupRes) => setDuplicatesMap(dupRes?.duplicates || {}))
          .catch(() => {});
      }

      if (onImported) onImported();
    } catch (err) {
      setError(err?.message || 'Không thể nhập dữ liệu từ Excel.');
    } finally {
      setImporting(false);
    }
  };

  const handleResetAll = () => {
    setFileName('');
    setWorkbookData(null);
    setSelectedSheet('');
    setColumnMapping({});
    setDuplicatesMap({});
    setStatusFilter('ALL');
    setSubjectFilter('ALL');
    setPreviewPage(1);
    setError('');
    setImportResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const renderCellWithErr = (item, fieldKey, displayValue) => {
    const errMsg = item.cellErrors?.[fieldKey];
    return (
      <td className={errMsg ? 'excel-cell-error' : ''}>
        <div>{displayValue || <span className="muted">—</span>}</div>
        {errMsg ? <div className="excel-cell-err-text">{errMsg}</div> : null}
      </td>
    );
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Nhập danh sách từ Excel (Biểu mẫu 15 cột chuẩn)</h1>
          <p className="page-subtitle">
            Tự động phân loại Công dân Việt Nam &amp; Người nước ngoài theo Quốc tịch / Số giấy tờ, chuẩn hóa ngày tháng và tính 6 mốc thời hạn cư trú.
          </p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => downloadExcelTemplate(areas)}
          >
            <Download size={16} /> Tải file Excel mẫu (15 cột)
          </button>
          {workbookData ? (
            <button type="button" className="btn btn-secondary" onClick={handleResetAll}>
              <RotateCcw size={15} /> Chọn file khác
            </button>
          ) : null}
        </div>
      </div>

      {!canCreate ? (
        <div className="alert-box alert-error">
          Tài khoản hiện tại không có quyền <strong>Thêm mới (create)</strong> nên không thể nhập dữ liệu từ Excel.
        </div>
      ) : null}

      {error ? <div className="alert-box alert-error">{error}</div> : null}

      {importResult ? (
        <div
          className="alert-box alert-success"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <strong>{importResult.message}</strong>
            <div style={{ fontSize: 12.5, marginTop: 4 }}>
              Thêm mới: <strong>{importResult.insertedCount}</strong> • Cập nhật đè:{' '}
              <strong>{importResult.updatedCount}</strong> • Bỏ qua trùng:{' '}
              <strong>{importResult.skippedCount}</strong> • Lỗi từ máy chủ:{' '}
              <strong>{importResult.errorCount}</strong>. Dữ liệu đã được đồng bộ lên Dashboard, Biểu đồ &amp; Nhật ký thao tác.
            </div>
          </div>
          {onNavigateResidents ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onNavigateResidents}>
              Xem danh sách nhân khẩu
            </button>
          ) : null}
        </div>
      ) : null}

      {!workbookData ? (
        <div className="card">
          <div className="card-body">
            <div
              className={`excel-dropzone ${dragging ? 'dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (!canCreate) return;
                const file = e.dataTransfer?.files?.[0];
                if (file) handleFile(file);
              }}
              onClick={() => canCreate && fileInputRef.current?.click()}
            >
              <FileSpreadsheet size={44} color="#2e7d32" />
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1b5e20', marginTop: 10 }}>
                Kéo thả file Excel (.xlsx / .xls) vào đây hoặc bấm để chọn file từ máy
              </div>
              <div style={{ fontSize: 13, color: '#546858', marginTop: 6, maxWidth: 720, lineHeight: 1.55 }}>
                Hỗ trợ biểu mẫu <strong>15 cột chuẩn</strong>: Họ và tên, Ngày sinh, Giới tính, Quốc tịch,
                Số hộ chiếu/Số CCCD, Ngày đến, Thời gian dự kiến tạm trú tại CSLT, Thời hạn được phép tạm trú,
                Số phòng, Cơ sở lưu trú, Khu vực/địa chỉ, Phường/xã, Tỉnh thành, Mục đích nhập cảnh, Ghi chú.
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ marginTop: 14 }}
                disabled={!canCreate}
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                <Upload size={16} /> Chọn file Excel từ máy tính
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              style={{ display: 'none' }}
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </div>
        </div>
      ) : (
        <>
          <div className="card" style={{ marginBottom: 14 }}>
            <div className="card-body">
              <div className="filter-bar" style={{ border: 'none', padding: 0, marginBottom: 0 }}>
                <div className="filter-group" style={{ minWidth: 195 }}>
                  <label className="filter-label">Tệp đã chọn</label>
                  <div style={{ fontWeight: 700, color: '#1b5e20', padding: '7px 0' }}>
                    {fileName} ({currentSheet?.rows?.length || 0} dòng)
                  </div>
                </div>

                <div className="filter-group" style={{ minWidth: 200 }}>
                  <label className="filter-label">Chọn Sheet nhập</label>
                  <select
                    className="select"
                    value={selectedSheet}
                    onChange={(e) => handleSelectSheet(e.target.value, workbookData.sheets)}
                  >
                    {workbookData.sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name} ({workbookData.sheets[name]?.rows?.length || 0} dòng)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="filter-group" style={{ minWidth: 250 }}>
                  <label className="filter-label">Địa bàn mặc định áp dụng cho đợt nhập</label>
                  <select
                    className="select"
                    value={defaultAreaId}
                    onChange={(e) => setDefaultAreaId(e.target.value)}
                  >
                    <option value="">-- Tự khớp theo cột Khu vực/địa chỉ --</option>
                    {accessibleAreas.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.name} {a.code ? `(${a.code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="filter-group" style={{ minWidth: 240 }}>
                  <label className="filter-label">Xử lý khi trùng CCCD / Hộ chiếu</label>
                  <select
                    className="select"
                    value={duplicateMode}
                    onChange={(e) => setDuplicateMode(e.target.value)}
                  >
                    <option value="skip">Bỏ qua các dòng đã có trong CSDL</option>
                    <option value="overwrite" disabled={!canEdit}>
                      Cập nhật đè thông tin mới {!canEdit ? '(cần quyền edit)' : ''}
                    </option>
                  </select>
                </div>

                <div
                  style={{
                    alignSelf: 'flex-end',
                    marginLeft: 'auto',
                    display: 'flex',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowMapping((v) => !v)}
                  >
                    <Columns size={15} /> {showMapping ? 'Ẩn ghép cột' : 'Ghép 15 cột'}
                  </button>
                  {errorRowsList.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => exportErrorRowsToExcel(errorRowsList)}
                    >
                      <Download size={15} /> Xuất {errorRowsList.length} dòng lỗi ra Excel
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!canCreate || importing || checkingDups || readyToImportRows.length === 0}
                    onClick={handleConfirmImport}
                  >
                    {importing ? (
                      <>
                        <Loader2 size={15} className="spin" /> Đang lưu dữ liệu...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={15} /> Xác nhận nhập ({readyToImportRows.length} dòng)
                      </>
                    )}
                  </button>
                </div>
              </div>

              {showMapping && currentSheet ? (
                <div className="excel-mapping-panel">
                  <div style={{ fontWeight: 700, color: '#1b5e20', marginBottom: 8, fontSize: 13 }}>
                    Ghép cột linh hoạt theo biểu mẫu 15 cột (tự động khớp tên, chỉnh lại nếu tiêu đề file khác mẫu):
                  </div>
                  <div className="excel-mapping-grid">
                    {STANDARD_15_FIELD_DEFS.map((def) => (
                      <div key={def.key} className="excel-mapping-item">
                        <label className="form-label" style={{ fontSize: 12 }}>
                          {def.label} {def.required ? <span style={{ color: '#c62828' }}>*</span> : null}
                        </label>
                        <select
                          className="select"
                          value={columnMapping[def.key] ?? -1}
                          onChange={(e) =>
                            setColumnMapping((prev) => ({
                              ...prev,
                              [def.key]: Number(e.target.value),
                            }))
                          }
                        >
                          <option value={-1}>— Không ghép / Bỏ qua —</option>
                          {currentSheet.headers.map((h, idx) => (
                            <option key={`${idx}-${h}`} value={idx}>
                              Cột {idx + 1}: {h || `(Trống ${idx + 1})`}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <div className="excel-summary-bar">
            <button
              type="button"
              className={`tab-pill ${statusFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => {
                setStatusFilter('ALL');
                setPreviewPage(1);
              }}
            >
              Tất cả: {stats.total} dòng
            </button>
            <button
              type="button"
              className={`tab-pill excel-pill-valid ${statusFilter === 'valid' ? 'active' : ''}`}
              onClick={() => {
                setStatusFilter('valid');
                setPreviewPage(1);
              }}
            >
              <CheckCircle2 size={14} /> Hợp lệ: {stats.valid}
            </button>
            <button
              type="button"
              className={`tab-pill excel-pill-dup ${statusFilter === 'duplicate' ? 'active' : ''}`}
              onClick={() => {
                setStatusFilter('duplicate');
                setPreviewPage(1);
              }}
            >
              <AlertTriangle size={14} /> Trùng CCCD/Hộ chiếu: {stats.duplicate}
              {checkingDups ? ' (đang kiểm tra...)' : ''}
            </button>
            <button
              type="button"
              className={`tab-pill excel-pill-error ${statusFilter === 'error' ? 'active' : ''}`}
              onClick={() => {
                setStatusFilter('error');
                setPreviewPage(1);
              }}
            >
              <XCircle size={14} /> Lỗi: {stats.error}
            </button>

            <span style={{ borderLeft: '1px solid #d9e4d9', margin: '0 4px' }} />

            <button
              type="button"
              className={`tab-pill ${subjectFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => {
                setSubjectFilter('ALL');
                setPreviewPage(1);
              }}
            >
              Mọi đối tượng
            </button>
            <button
              type="button"
              className={`tab-pill ${subjectFilter === 'vietnamese' ? 'active' : ''}`}
              onClick={() => {
                setSubjectFilter('vietnamese');
                setPreviewPage(1);
              }}
            >
              Người Việt Nam: {stats.vietnamese}
            </button>
            <button
              type="button"
              className={`tab-pill ${subjectFilter === 'foreigner' ? 'active' : ''}`}
              onClick={() => {
                setSubjectFilter('foreigner');
                setPreviewPage(1);
              }}
            >
              Người nước ngoài: {stats.foreigner}
            </button>
          </div>

          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Dòng</th>
                    <th>Phân loại &amp; Trạng thái</th>
                    <th>1. Họ và tên</th>
                    <th>2. Ngày sinh</th>
                    <th>3. Giới tính</th>
                    <th>4. Quốc tịch</th>
                    <th>5. Số hộ chiếu / CCCD</th>
                    <th>6. Ngày đến</th>
                    <th>7. Dự kiến tạm trú CSLT</th>
                    <th>8. Thời hạn tạm trú &amp; 6 mốc (NNN)</th>
                    <th>9. Số phòng</th>
                    <th>10. Cơ sở lưu trú</th>
                    <th>11. Khu vực/địa chỉ (Địa bàn)</th>
                    <th>12. Phường/xã &amp; 13. Tỉnh</th>
                    <th>14. Mục đích nhập cảnh</th>
                    <th>15. Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedPreview.length === 0 ? (
                    <tr>
                      <td colSpan={16} className="empty-state">
                        Không có dòng nào phù hợp với bộ lọc xem trước.
                      </td>
                    </tr>
                  ) : (
                    pagedPreview.map((item) => {
                      const r = item.record;
                      const isForeigner = item.subjectType === 'foreigner';
                      const rowClass =
                        item.status === 'valid'
                          ? 'excel-row-valid'
                          : item.status === 'duplicate'
                          ? 'excel-row-dup'
                          : 'excel-row-error';

                      return (
                        <tr key={item.rowNumber} className={rowClass}>
                          <td>
                            <strong>#{item.rowNumber}</strong>
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <span
                                className={`badge ${
                                  isForeigner ? 'badge-foreigner' : 'badge-vietnamese'
                                }`}
                              >
                                {isForeigner ? 'Người nước ngoài' : 'Người Việt Nam'}
                              </span>

                              {item.status === 'valid' ? (
                                <span className="badge badge-valid">Hợp lệ</span>
                              ) : item.status === 'duplicate' ? (
                                <div>
                                  <span className="badge badge-warning">
                                    {item.duplicateInfo?.source === 'file'
                                      ? `Trùng dòng #${item.duplicateInfo.firstRowNumber}`
                                      : duplicateMode === 'overwrite'
                                      ? item.duplicateInfo?.canOverwrite
                                        ? 'Trùng — Cập nhật đè'
                                        : 'Trùng — Ngoài địa bàn'
                                      : 'Trùng — Sẽ bỏ qua'}
                                  </span>
                                  {item.duplicateInfo?.full_name ? (
                                    <div className="table-sub">
                                      Đã có: {item.duplicateInfo.full_name} ({item.duplicateInfo.area_name})
                                    </div>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="badge badge-danger">
                                  Lỗi ({Object.keys(item.cellErrors || {}).length})
                                </span>
                              )}

                              {item.warnings?.length > 0 ? (
                                <div className="table-sub" style={{ color: '#8a4b00' }}>
                                  {item.warnings.join('; ')}
                                </div>
                              ) : null}
                            </div>
                          </td>

                          {renderCellWithErr(item, 'full_name', <strong>{r.full_name}</strong>)}
                          {renderCellWithErr(item, 'dob', r.dob ? formatDate(r.dob) : '')}
                          <td>{r.gender}</td>
                          {renderCellWithErr(item, 'nationality', r.nationality)}
                          {renderCellWithErr(item, 'id_number', <code>{r.id_number}</code>)}
                          {renderCellWithErr(
                            item,
                            'registration_date',
                            r.registration_date ? formatDate(r.registration_date) : ''
                          )}
                          <td>{r.expected_stay_duration || '—'}</td>
                          <td className={item.cellErrors?.expiry_date ? 'excel-cell-error' : ''}>
                            <div>{r.expiry_date ? formatDate(r.expiry_date) : '—'}</div>
                            {isForeigner && item.stayDuration ? (
                              <div className="table-sub" style={{ color: '#1b5e20', fontWeight: 600 }}>
                                {item.stayDuration.days} ngày • {item.stayDuration.group?.shortLabel}
                              </div>
                            ) : null}
                            {item.cellErrors?.expiry_date ? (
                              <div className="excel-cell-err-text">{item.cellErrors.expiry_date}</div>
                            ) : null}
                          </td>
                          <td>{r.room_number || '—'}</td>
                          <td>{r.accommodation_name || '—'}</td>
                          <td className={item.cellErrors?.area_address ? 'excel-cell-error' : ''}>
                            <div>{item.rawAreaAddress || r.address || '—'}</div>
                            {r.area_name ? (
                              <div className="table-sub" style={{ color: '#1b5e20', fontWeight: 600 }}>
                                Địa bàn: {r.area_name}
                              </div>
                            ) : null}
                            {item.cellErrors?.area_address ? (
                              <div className="excel-cell-err-text">{item.cellErrors.area_address}</div>
                            ) : null}
                          </td>
                          <td>
                            <div>{r.ward || '—'}</div>
                            {r.province ? <div className="table-sub">{r.province}</div> : null}
                          </td>
                          <td>{r.entry_purpose || '—'}</td>
                          <td>{r.notes || '—'}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {totalPreviewPages > 1 ? (
              <div className="pagination-bar">
                <div className="muted" style={{ fontSize: 12.5 }}>
                  Hiển thị {pagedPreview.length} / {filteredPreview.length} dòng (Trang {previewPage}/
                  {totalPreviewPages})
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={previewPage <= 1}
                    onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} /> Trước
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={previewPage >= totalPreviewPages}
                    onClick={() => setPreviewPage((p) => Math.min(totalPreviewPages, p + 1))}
                  >
                    Sau <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
