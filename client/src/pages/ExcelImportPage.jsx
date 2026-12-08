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
  FOREIGNER_FIELD_DEFS,
  VN_FIELD_DEFS,
  autoMapColumns,
  detectSheetSubjectType,
  downloadExcelTemplate,
  exportErrorRowsToExcel,
  readWorkbookInfo,
  validateAndBuildPreviewRows,
} from '../utils/excelImport.js';
import { formatDate, hasPerm } from '../utils/format.js';

const PREVIEW_PAGE_SIZE = 50;

export default function ExcelImportPage({
  user,
  areas = [],
  defaultSubjectType = '',
  onImported,
  onNavigateResidents,
}) {
  const fileInputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [workbookData, setWorkbookData] = useState(null); // { sheetNames, sheets }
  const [selectedSheet, setSelectedSheet] = useState('');
  const [subjectType, setSubjectType] = useState(defaultSubjectType || 'vietnamese');
  const [columnMapping, setColumnMapping] = useState({});
  const [showMapping, setShowMapping] = useState(false);

  const [duplicatesMap, setDuplicatesMap] = useState({});
  const [checkingDups, setCheckingDups] = useState(false);
  const [duplicateMode, setDuplicateMode] = useState('skip'); // 'skip' | 'overwrite'
  const [previewFilter, setPreviewFilter] = useState('ALL'); // ALL | valid | duplicate | error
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

  const fieldDefs = useMemo(
    () => (subjectType === 'foreigner' ? FOREIGNER_FIELD_DEFS : VN_FIELD_DEFS),
    [subjectType]
  );

  const handleSelectSheet = useCallback((sheetName, sheetsObj, forcedSubject = '') => {
    const sheet = sheetsObj?.[sheetName];
    if (!sheet) return;
    const detectedType = forcedSubject || detectSheetSubjectType(sheetName, sheet.headers);
    setSelectedSheet(sheetName);
    setSubjectType(detectedType);
    setColumnMapping(autoMapColumns(sheet.headers, detectedType));
    setPreviewFilter('ALL');
    setPreviewPage(1);
    setImportResult(null);
  }, []);

  const handleSubjectChange = (nextType) => {
    setSubjectType(nextType);
    if (currentSheet) {
      setColumnMapping(autoMapColumns(currentSheet.headers, nextType));
    }
    setPreviewPage(1);
  };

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

      let initialSheet = info.sheetNames[0];
      if (defaultSubjectType) {
        const preferred = info.sheetNames.find(
          (s) => detectSheetSubjectType(s, info.sheets[s]?.headers || []) === defaultSubjectType
        );
        if (preferred) initialSheet = preferred;
      }
      handleSelectSheet(initialSheet, info.sheets);
    } catch (err) {
      setError(`Không thể đọc tệp Excel: ${err?.message || 'Tệp bị hỏng hoặc không đúng định dạng.'}`);
    }
  };

  // Tự động kiểm tra trùng CCCD/Hộ chiếu trên server mỗi khi đổi sheet / đối tượng / cột ID
  useEffect(() => {
    let active = true;
    const idColIdx = columnMapping.id_number;
    if (!currentSheet || idColIdx === undefined || idColIdx < 0) {
      setDuplicatesMap({});
      return undefined;
    }

    const rawIds = currentSheet.rows
      .map((r) => String(r.cells?.[idColIdx] ?? '').trim().replace(/\s+/g, '').toUpperCase())
      .map((id) => (subjectType === 'vietnamese' && /^\d{11}$/.test(id) ? `0${id}` : id))
      .filter(Boolean);

    if (rawIds.length === 0) {
      setDuplicatesMap({});
      return undefined;
    }

    setCheckingDups(true);
    apiRequest('/residents/check-duplicates', {
      method: 'POST',
      body: { idNumbers: rawIds },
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
  }, [currentSheet, columnMapping.id_number, subjectType]);

  const previewRows = useMemo(() => {
    if (!currentSheet) return [];
    return validateAndBuildPreviewRows({
      rawRows: currentSheet.rows,
      columnMapping,
      subjectType,
      areas,
      user,
      duplicatesMap,
    });
  }, [currentSheet, columnMapping, subjectType, areas, user, duplicatesMap]);

  const stats = useMemo(() => {
    let valid = 0;
    let duplicate = 0;
    let duplicateDb = 0;
    let duplicateFile = 0;
    let errorCount = 0;
    for (const r of previewRows) {
      if (r.status === 'valid') valid++;
      else if (r.status === 'duplicate') {
        duplicate++;
        if (r.duplicateInfo?.source === 'db') duplicateDb++;
        else duplicateFile++;
      } else {
        errorCount++;
      }
    }
    return {
      total: previewRows.length,
      valid,
      duplicate,
      duplicateDb,
      duplicateFile,
      error: errorCount,
    };
  }, [previewRows]);

  const filteredPreview = useMemo(() => {
    if (previewFilter === 'ALL') return previewRows;
    return previewRows.filter((r) => r.status === previewFilter);
  }, [previewRows, previewFilter]);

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
          fileName,
          sheetName: selectedSheet,
        },
      });
      setImportResult(res);

      // Cập nhật lại trạng thái trùng sau khi nhập thành công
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
    setPreviewFilter('ALL');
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
          <h1 className="page-title">Nhập danh sách từ Excel (.xlsx / .xls)</h1>
          <p className="page-subtitle">
            Hỗ trợ nhập hàng trăm đến hàng nghìn hồ sơ Công dân Việt Nam và Người nước ngoài trong một lần, có kiểm tra trùng và xem trước.
          </p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => downloadExcelTemplate(areas)}
          >
            <Download size={16} /> Tải file Excel mẫu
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
        <div className="alert-box alert-success" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <strong>{importResult.message}</strong>
            <div style={{ fontSize: 12.5, marginTop: 4 }}>
              Thêm mới: <strong>{importResult.insertedCount}</strong> • Cập nhật đè:{' '}
              <strong>{importResult.updatedCount}</strong> • Bỏ qua trùng:{' '}
              <strong>{importResult.skippedCount}</strong> • Lỗi từ máy chủ:{' '}
              <strong>{importResult.errorCount}</strong>. Dữ liệu đã được đồng bộ lên toàn bộ Dashboard &amp; Nhật ký thao tác.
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
              <div style={{ fontSize: 13, color: '#546858', marginTop: 6, maxWidth: 640 }}>
                Khuyến nghị bấm <strong>Tải file Excel mẫu</strong> ở góc trên để có sẵn 2 sheet chuẩn (
                <code>Cong_Dan_Viet_Nam</code>, <code>Nguoi_Nuoc_Ngoai</code>) và sheet{' '}
                <code>Danh_Muc_Tham_Chieu</code> chứa danh sách địa bàn hiện tại cùng 26 ký hiệu thị thực.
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
                <div className="filter-group" style={{ minWidth: 210 }}>
                  <label className="filter-label">Tệp đã chọn</label>
                  <div style={{ fontWeight: 700, color: '#1b5e20', padding: '7px 0' }}>
                    {fileName} ({currentSheet?.rows?.length || 0} dòng)
                  </div>
                </div>

                <div className="filter-group" style={{ minWidth: 220 }}>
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

                <div className="filter-group" style={{ minWidth: 210 }}>
                  <label className="filter-label">Loại đối tượng của Sheet</label>
                  <select
                    className="select"
                    value={subjectType}
                    onChange={(e) => handleSubjectChange(e.target.value)}
                  >
                    <option value="vietnamese">Công dân Việt Nam</option>
                    <option value="foreigner">Người nước ngoài</option>
                  </select>
                </div>

                <div className="filter-group" style={{ minWidth: 250 }}>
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

                <div style={{ alignSelf: 'flex-end', marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowMapping((v) => !v)}
                  >
                    <Columns size={15} /> {showMapping ? 'Ẩn ghép cột' : 'Ghép cột linh hoạt'}
                  </button>
                  {errorRowsList.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => exportErrorRowsToExcel(errorRowsList, subjectType)}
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
                    Ghép cột linh hoạt (chọn tên cột tương ứng trong file Excel của đơn vị):
                  </div>
                  <div className="excel-mapping-grid">
                    {fieldDefs.map((def) => (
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
              className={`tab-pill ${previewFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => {
                setPreviewFilter('ALL');
                setPreviewPage(1);
              }}
            >
              Tất cả: {stats.total} dòng
            </button>
            <button
              type="button"
              className={`tab-pill excel-pill-valid ${previewFilter === 'valid' ? 'active' : ''}`}
              onClick={() => {
                setPreviewFilter('valid');
                setPreviewPage(1);
              }}
            >
              <CheckCircle2 size={14} /> Hợp lệ (mới): {stats.valid}
            </button>
            <button
              type="button"
              className={`tab-pill excel-pill-dup ${previewFilter === 'duplicate' ? 'active' : ''}`}
              onClick={() => {
                setPreviewFilter('duplicate');
                setPreviewPage(1);
              }}
            >
              <AlertTriangle size={14} /> Trùng CCCD/Hộ chiếu: {stats.duplicate}
              {checkingDups ? ' (đang kiểm tra...)' : ''}
            </button>
            <button
              type="button"
              className={`tab-pill excel-pill-error ${previewFilter === 'error' ? 'active' : ''}`}
              onClick={() => {
                setPreviewFilter('error');
                setPreviewPage(1);
              }}
            >
              <XCircle size={14} /> Lỗi thiếu/sai dữ liệu: {stats.error}
            </button>
          </div>

          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Dòng</th>
                    <th>Trạng thái kiểm tra</th>
                    <th>Họ và tên</th>
                    <th>Ngày sinh</th>
                    <th>Giới tính</th>
                    <th>{subjectType === 'foreigner' ? 'Số hộ chiếu' : 'Số CCCD'}</th>
                    {subjectType === 'foreigner' ? <th>Quốc tịch</th> : <th>Quê quán</th>}
                    <th>Địa bàn</th>
                    <th>Địa chỉ</th>
                    <th>Loại cư trú</th>
                    {subjectType === 'foreigner' ? (
                      <>
                        <th>Giấy tờ / Thị thực</th>
                        <th>Thời hạn cư trú (6 mốc)</th>
                      </>
                    ) : (
                      <th>SĐT</th>
                    )}
                    <th>Ngày đến / Hết hạn</th>
                    <th>Trẻ em ở cùng</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedPreview.length === 0 ? (
                    <tr>
                      <td colSpan={subjectType === 'foreigner' ? 14 : 13} className="empty-state">
                        Không có dòng nào phù hợp với bộ lọc xem trước.
                      </td>
                    </tr>
                  ) : (
                    pagedPreview.map((item) => {
                      const r = item.record;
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
                            {item.status === 'valid' ? (
                              <span className="badge badge-valid">Hợp lệ</span>
                            ) : item.status === 'duplicate' ? (
                              <div>
                                <span className="badge badge-warning">
                                  {item.duplicateInfo?.source === 'file'
                                    ? `Trùng dòng #${item.duplicateInfo.firstRowNumber}`
                                    : duplicateMode === 'overwrite'
                                    ? item.duplicateInfo?.canOverwrite
                                      ? 'Trùng — Sẽ cập nhật đè'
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
                              <div className="table-sub" style={{ color: '#8a4b00', marginTop: 3 }}>
                                {item.warnings.join('; ')}
                              </div>
                            ) : null}
                          </td>

                          {renderCellWithErr(item, 'full_name', <strong>{r.full_name}</strong>)}
                          {renderCellWithErr(item, 'dob', r.dob ? formatDate(r.dob) : '')}
                          <td>{r.gender}</td>
                          {renderCellWithErr(item, 'id_number', <code>{r.id_number}</code>)}

                          {subjectType === 'foreigner'
                            ? renderCellWithErr(item, 'nationality', r.nationality)
                            : <td>{r.hometown || '—'}</td>}

                          {renderCellWithErr(item, 'area_name', r.area_name)}
                          {renderCellWithErr(item, 'address', r.address)}
                          {renderCellWithErr(item, 'residence_type', r.residence_type)}

                          {subjectType === 'foreigner' ? (
                            <>
                              <td
                                className={
                                  item.cellErrors?.entry_doc_type || item.cellErrors?.visa_symbol
                                    ? 'excel-cell-error'
                                    : ''
                                }
                              >
                                <div>
                                  {[r.entry_doc_type, r.visa_symbol].filter(Boolean).join(' • ') || '—'}
                                </div>
                                {r.visa_number ? <div className="table-sub">Số: {r.visa_number}</div> : null}
                                {r.visa_expiry_date ? (
                                  <div className="table-sub">Hạn GT: {formatDate(r.visa_expiry_date)}</div>
                                ) : null}
                                {item.cellErrors?.entry_doc_type ? (
                                  <div className="excel-cell-err-text">{item.cellErrors.entry_doc_type}</div>
                                ) : null}
                                {item.cellErrors?.visa_symbol ? (
                                  <div className="excel-cell-err-text">{item.cellErrors.visa_symbol}</div>
                                ) : null}
                              </td>
                              <td>
                                {item.stayDuration ? (
                                  <div>
                                    <strong>{item.stayDuration.days} ngày</strong>
                                    <div className="table-sub">{item.stayDuration.group?.shortLabel}</div>
                                  </div>
                                ) : (
                                  '—'
                                )}
                              </td>
                            </>
                          ) : (
                            <td>{r.phone || '—'}</td>
                          )}

                          <td
                            className={
                              item.cellErrors?.registration_date || item.cellErrors?.expiry_date
                                ? 'excel-cell-error'
                                : ''
                            }
                          >
                            <div>Đến: {r.registration_date ? formatDate(r.registration_date) : '—'}</div>
                            <div className="table-sub">
                              Hạn: {r.expiry_date ? formatDate(r.expiry_date) : 'Không thời hạn'}
                            </div>
                            {item.cellErrors?.registration_date ? (
                              <div className="excel-cell-err-text">{item.cellErrors.registration_date}</div>
                            ) : null}
                            {item.cellErrors?.expiry_date ? (
                              <div className="excel-cell-err-text">{item.cellErrors.expiry_date}</div>
                            ) : null}
                          </td>

                          <td>
                            {r.has_children ? (
                              <span>
                                Có ({r.children_count || r.children?.length || 0})
                                {r.children?.length > 0 ? (
                                  <div className="table-sub">
                                    {r.children.map((c) => c.full_name).join(', ')}
                                  </div>
                                ) : null}
                              </span>
                            ) : (
                              'Không'
                            )}
                          </td>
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
                  Hiển thị {pagedPreview.length} / {filteredPreview.length} dòng (Trang {previewPage}/{totalPreviewPages})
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
