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
  cleanSpaces,
  detectSheetKind,
  downloadAreasExcelTemplate,
  downloadCsltExcelTemplate,
  downloadExcelTemplate,
  exportAreasErrorRowsToExcel,
  exportCsltErrorRowsToExcel,
  exportErrorRowsToExcel,
  MAPPABLE_AREA_FIELD_DEFS,
  MAPPABLE_CSLT_FIELD_DEFS,
  MAPPABLE_FIELD_DEFS,
  autoMapColumns,
  normalizeExcelDate,
  readWorkbookInfo,
  stripVietnameseAccents,
  validateAndBuildAccommodationPreviewRows,
  validateAndBuildAreaPreviewRows,
  validateAndBuildPreviewRows,
} from '../utils/excelImport.js';
import { normalizeDocNumberKey, normalizeNationalityDisplay } from '../utils/normalization.js';
import { formatDate, getEditableAreas, hasPerm } from '../utils/format.js';

const PREVIEW_PAGE_SIZE = 50;
const UPLOAD_BATCH_SIZE = 250;

export default function ExcelImportPage({
  user,
  areas = [],
  defaultImportKind = '',
  onImported,
  onNavigateResidents,
  onNavigateHouseholds,
  onNavigateAdminAreas,
}) {
  const fileInputRef = useRef(null);
  const accessibleAreas = useMemo(() => getEditableAreas(user, areas), [user, areas]);
  const canCreate = hasPerm(user, 'create');
  const canEdit = hasPerm(user, 'edit');
  const canManageAreas = Boolean(user?.isAdmin || hasPerm(user, 'manage_areas'));

  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [workbookData, setWorkbookData] = useState(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [importKind, setImportKind] = useState(
    defaultImportKind === 'accommodations' || defaultImportKind === 'areas' ? defaultImportKind : 'residents'
  );
  const [columnMapping, setColumnMapping] = useState({});
  const [showMapping, setShowMapping] = useState(false);

  const [defaultAreaId, setDefaultAreaId] = useState('');
  const [autoCreateAreas, setAutoCreateAreas] = useState(canManageAreas);
  const [autoCreateAccommodations, setAutoCreateAccommodations] = useState(canCreate);
  const [duplicatesMap, setDuplicatesMap] = useState({});
  const [checkingDups, setCheckingDups] = useState(false);
  const [duplicateMode, setDuplicateMode] = useState('skip'); // 'skip' | 'overwrite'
  const [allowSuspectedDuplicates, setAllowSuspectedDuplicates] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | valid | duplicate | suspected_duplicate | error
  const [subjectFilter, setSubjectFilter] = useState('ALL'); // ALL | vietnamese | foreigner
  const [previewPage, setPreviewPage] = useState(1);

  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');
  const [error, setError] = useState('');
  const [importResult, setImportResult] = useState(null);

  useEffect(() => {
    setAutoCreateAreas(canManageAreas);
  }, [canManageAreas]);

  useEffect(() => {
    setAutoCreateAccommodations(canCreate);
  }, [canCreate]);

  useEffect(() => {
    if (defaultImportKind === 'accommodations' || defaultImportKind === 'areas') {
      setImportKind(defaultImportKind);
    }
  }, [defaultImportKind]);

  const currentSheet = useMemo(() => {
    if (!workbookData || !selectedSheet) return null;
    return workbookData.sheets[selectedSheet] || null;
  }, [workbookData, selectedSheet]);

  const handleSelectSheet = useCallback((sheetName, sheetsObj, forcedKind = '') => {
    const sheet = sheetsObj?.[sheetName];
    if (!sheet) return;
    const detectedKind = forcedKind || detectSheetKind(sheetName, sheet.headers);
    setSelectedSheet(sheetName);
    setImportKind(detectedKind);
    setColumnMapping(autoMapColumns(sheet.headers, detectedKind));
    setStatusFilter('ALL');
    setSubjectFilter('ALL');
    setPreviewPage(1);
    setImportResult(null);
  }, []);

  const handleKindChange = (nextKind) => {
    setImportKind(nextKind);
    if (currentSheet) {
      setColumnMapping(autoMapColumns(currentSheet.headers, nextKind));
    }
    setDuplicatesMap({});
    setStatusFilter('ALL');
    setSubjectFilter('ALL');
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
    setImportProgress('');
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
      if (defaultImportKind) {
        const preferred = info.sheetNames.find(
          (s) => detectSheetKind(s, info.sheets[s]?.headers || []) === defaultImportKind
        );
        if (preferred) initialSheet = preferred;
      }
      handleSelectSheet(initialSheet, info.sheets);
    } catch (err) {
      setError(`Không thể đọc tệp Excel: ${err?.message || 'Tệp bị hỏng hoặc không đúng định dạng.'}`);
    }
  };

  useEffect(() => {
    let active = true;
    if (!currentSheet) {
      setDuplicatesMap({});
      return undefined;
    }

    if (importKind === 'areas') {
      const nameIdx = columnMapping.name;
      if (nameIdx === undefined || nameIdx < 0) {
        setDuplicatesMap({});
        return undefined;
      }

      const names = Array.from(
        new Set(
          currentSheet.rows
            .map((r) => cleanSpaces(r.cells?.[nameIdx]))
            .filter(Boolean)
        )
      );

      if (names.length === 0) {
        setDuplicatesMap({});
        return undefined;
      }

      setCheckingDups(true);
      apiRequest('/areas/check-duplicates', {
        method: 'POST',
        body: { names },
      })
        .then((res) => {
          if (!active) return;
          const map = {};
          for (const d of res?.duplicates || []) {
            const key = d.key || stripVietnameseAccents(d.name);
            if (key) map[key] = { ...d, canOverwrite: canManageAreas };
          }
          setDuplicatesMap(map);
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
    }

    if (importKind === 'accommodations') {
      const nameIdx = columnMapping.name;
      const addrIdx = columnMapping.address;
      if (nameIdx === undefined || nameIdx < 0 || addrIdx === undefined || addrIdx < 0) {
        setDuplicatesMap({});
        return undefined;
      }

      const items = currentSheet.rows
        .map((r) => ({
          name: cleanSpaces(r.cells?.[nameIdx]),
          address: cleanSpaces(r.cells?.[addrIdx]),
        }))
        .filter((it) => it.name && it.address);

      if (items.length === 0) {
        setDuplicatesMap({});
        return undefined;
      }

      setCheckingDups(true);
      apiRequest('/accommodations/check-duplicates', {
        method: 'POST',
        body: { items },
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
    }

    const idColIdx = columnMapping.id_number;
    const nameColIdx = columnMapping.full_name;
    const dobColIdx = columnMapping.dob;
    const natColIdx = columnMapping.nationality;
    if (
      (idColIdx === undefined || idColIdx < 0) &&
      (nameColIdx === undefined || nameColIdx < 0)
    ) {
      setDuplicatesMap({});
      return undefined;
    }

    const rawIds = new Set();
    const items = [];
    for (const r of currentSheet.rows) {
      const id =
        idColIdx >= 0
          ? normalizeDocNumberKey(r.cells?.[idColIdx] ?? '')
          : '';
      if (id) {
        rawIds.add(id);
        if (/^\d{11}$/.test(id)) {
          rawIds.add(`0${id}`);
        }
      }
      const fullName = nameColIdx >= 0 ? cleanSpaces(r.cells?.[nameColIdx]) : '';
      const dobRaw = dobColIdx >= 0 ? r.cells?.[dobColIdx] : '';
      const dobIso = normalizeExcelDate(dobRaw)?.iso || '';
      const natRaw = natColIdx >= 0 ? cleanSpaces(r.cells?.[natColIdx]) : '';
      const nat = natRaw ? normalizeNationalityDisplay(natRaw) : /^\d{11,12}$/.test(id) ? 'Việt Nam' : '';
      if (fullName && dobIso && nat) {
        items.push({ id_number: id, full_name: fullName, dob: dobIso, nationality: nat });
      }
    }

    if (rawIds.size === 0 && items.length === 0) {
      setDuplicatesMap({});
      return undefined;
    }

    setCheckingDups(true);
    apiRequest('/residents/check-duplicates', {
      method: 'POST',
      body: { idNumbers: Array.from(rawIds), items },
    })
      .then((res) => {
        if (active) {
          setDuplicatesMap({
            exactByDocKey: res?.exactByDocKey || res?.duplicates || {},
            suspectedByPersonKey: res?.suspectedByPersonKey || {},
          });
        }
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
  }, [
    currentSheet,
    columnMapping.id_number,
    columnMapping.full_name,
    columnMapping.dob,
    columnMapping.nationality,
    columnMapping.name,
    columnMapping.address,
    importKind,
    canManageAreas,
  ]);

  const previewRows = useMemo(() => {
    if (!currentSheet) return [];
    if (importKind === 'areas') {
      return validateAndBuildAreaPreviewRows({
        dataRows: currentSheet.rows,
        columnMapping,
        duplicatesMap,
      });
    }
    if (importKind === 'accommodations') {
      return validateAndBuildAccommodationPreviewRows({
        rawRows: currentSheet.rows,
        columnMapping,
        areas,
        user,
        defaultAreaId,
        autoCreateAreas,
        duplicatesMap,
      });
    }
    return validateAndBuildPreviewRows({
      rawRows: currentSheet.rows,
      columnMapping,
      areas,
      user,
      defaultAreaId,
      autoCreateAreas,
      duplicatesMap,
    });
  }, [currentSheet, columnMapping, importKind, areas, user, defaultAreaId, autoCreateAreas, duplicatesMap]);

  const stats = useMemo(() => {
    let valid = 0;
    let duplicate = 0;
    let suspectedDuplicate = 0;
    let errorCount = 0;
    let vietnamese = 0;
    let foreigner = 0;
    const newAreaNames = new Set();

    for (const r of previewRows) {
      if (importKind === 'residents') {
        if (r.subjectType === 'foreigner') foreigner++;
        else vietnamese++;
      }

      if (
        importKind !== 'areas' &&
        (r.areaMatchedBy === 'will_create' || r.record?.areaSource === 'auto_create') &&
        r.record?.area_name
      ) {
        newAreaNames.add(r.record.area_name);
      }

      if (r.status === 'valid') valid++;
      else if (r.status === 'duplicate') duplicate++;
      else if (r.status === 'suspected_duplicate') suspectedDuplicate++;
      else errorCount++;
    }
    return {
      total: previewRows.length,
      valid,
      duplicate,
      suspectedDuplicate,
      error: errorCount,
      vietnamese,
      foreigner,
      newAreasList: Array.from(newAreaNames),
    };
  }, [previewRows, importKind]);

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
      if (r.status === 'suspected_duplicate' && allowSuspectedDuplicates && r.duplicateInfo?.source === 'db') {
        return true;
      }
      if (r.status === 'suspected_duplicate' && allowSuspectedDuplicates && r.duplicateInfo?.source === 'file') {
        return true;
      }
      if (r.status === 'duplicate' && duplicateMode === 'overwrite' && r.duplicateInfo?.source === 'db') {
        return Boolean(r.duplicateInfo.canOverwrite);
      }
      return false;
    });
  }, [previewRows, duplicateMode, allowSuspectedDuplicates]);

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
      const totalBatches = Math.ceil(payloadRows.length / UPLOAD_BATCH_SIZE);
      let insertedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let errorCount = 0;
      const allErrors = [];
      const createdAreasSet = new Set();
      const createdAccommodationsSet = new Set();

      const endpoint =
        importKind === 'areas'
          ? '/areas/import-excel'
          : importKind === 'accommodations'
          ? '/accommodations/import-excel'
          : '/residents/import-excel';

      for (let b = 0; b < totalBatches; b++) {
        const start = b * UPLOAD_BATCH_SIZE;
        const slice = payloadRows.slice(start, start + UPLOAD_BATCH_SIZE);
        const processed = Math.min(payloadRows.length, start + slice.length);
        setImportProgress(
          totalBatches > 1
            ? `Đang lưu lô ${b + 1}/${totalBatches} (${processed}/${payloadRows.length} dòng)...`
            : `Đang lưu ${payloadRows.length} dòng...`
        );

        const res = await apiRequest(endpoint, {
          method: 'POST',
          body: {
            rows: slice,
            duplicateMode,
            allowSuspectedDuplicates: importKind === 'residents' ? allowSuspectedDuplicates : undefined,
            defaultAreaId: defaultAreaId ? Number(defaultAreaId) : null,
            autoCreateAreas,
            autoCreateAccommodations: importKind === 'residents' ? autoCreateAccommodations : undefined,
            fileName,
            sheetName: selectedSheet,
          },
        });

        insertedCount += Number(res?.insertedCount || 0);
        updatedCount += Number(res?.updatedCount || 0);
        skippedCount += Number(res?.skippedCount || 0);
        errorCount += Number(res?.errorCount || 0);
        if (Array.isArray(res?.errors)) allErrors.push(...res.errors);
        if (Array.isArray(res?.createdAreas)) {
          res.createdAreas.forEach((a) => createdAreasSet.add(typeof a === 'string' ? a : a?.name));
        }
        if (Array.isArray(res?.createdAccommodations)) {
          res.createdAccommodations.forEach((h) => createdAccommodationsSet.add(typeof h === 'string' ? h : h?.name));
        }
      }

      const createdAreas = Array.from(createdAreasSet).filter(Boolean);
      const createdAccommodations = Array.from(createdAccommodationsSet).filter(Boolean);
      setImportResult({
        importKind,
        insertedCount,
        updatedCount,
        skippedCount,
        errorCount,
        createdAreas,
        createdAccommodations,
        errors: allErrors,
        message: `Hoàn tất nhập Excel: Thêm mới ${insertedCount}, cập nhật ${updatedCount}, bỏ qua ${skippedCount}, lỗi ${errorCount}.`,
      });

      if (importKind === 'areas') {
        apiRequest('/areas/check-duplicates', {
          method: 'POST',
          body: { names: payloadRows.map((r) => r.name).filter(Boolean) },
        })
          .then((dupRes) => {
            const map = {};
            for (const d of dupRes?.duplicates || []) {
              const key = d.key || stripVietnameseAccents(d.name);
              if (key) map[key] = { ...d, canOverwrite: canManageAreas };
            }
            setDuplicatesMap(map);
          })
          .catch(() => {});
      } else if (importKind === 'accommodations') {
        apiRequest('/accommodations/check-duplicates', {
          method: 'POST',
          body: { items: payloadRows.map((r) => ({ name: r.name, address: r.address })) },
        })
          .then((dupRes) => setDuplicatesMap(dupRes?.duplicates || {}))
          .catch(() => {});
      } else {
        const idList = payloadRows.map((r) => r.id_number).filter(Boolean);
        const itemList = payloadRows.map((r) => ({
          id_number: r.id_number,
          full_name: r.full_name,
          dob: r.dob,
          nationality: r.nationality,
        }));
        if (idList.length > 0 || itemList.length > 0) {
          apiRequest('/residents/check-duplicates', {
            method: 'POST',
            body: { idNumbers: idList, items: itemList },
          })
            .then((dupRes) =>
              setDuplicatesMap({
                exactByDocKey: dupRes?.exactByDocKey || dupRes?.duplicates || {},
                suspectedByPersonKey: dupRes?.suspectedByPersonKey || {},
              })
            )
            .catch(() => {});
        }
      }

      if (onImported) onImported();
    } catch (err) {
      setError(err?.message || 'Không thể nhập dữ liệu từ Excel.');
    } finally {
      setImporting(false);
      setImportProgress('');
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
    setImportProgress('');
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
            Tự động dò dòng tiêu đề trong 30 dòng đầu, bỏ qua dòng rác, chuẩn hóa 18 cột thực tế và nhập hàng loạt theo lô 250 dòng.
          </p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => downloadAreasExcelTemplate()}
          >
            <Download size={16} /> Tải mẫu Địa bàn
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => downloadCsltExcelTemplate(areas)}
          >
            <Download size={16} /> Tải mẫu Cơ sở lưu trú
          </button>
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => downloadExcelTemplate(areas)}
          >
            <Download size={16} /> Tải mẫu Nhân khẩu (18 cột)
          </button>
          {workbookData ? (
            <button type="button" className="btn btn-secondary" onClick={handleResetAll}>
              <RotateCcw size={15} /> Chọn file khác
            </button>
          ) : null}
        </div>
      </div>

      {importKind === 'areas' && !canManageAreas ? (
        <div className="alert-box alert-error">
          Tài khoản hiện tại không có quyền <strong>Quản lý địa bàn (manage_areas)</strong> để nhập danh sách Địa bàn.
        </div>
      ) : null}

      {importKind !== 'areas' && !canCreate ? (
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
              <strong>{importResult.errorCount}</strong>
              {importResult.createdAreas?.length > 0 ? (
                <>
                  {' '}
                  • Đã tự tạo {importResult.createdAreas.length} địa bàn mới:{' '}
                  <strong>{importResult.createdAreas.join(', ')}</strong>
                </>
              ) : null}
              {importResult.createdAccommodations?.length > 0 ? (
                <>
                  {' '}
                  • Đã tự tạo &amp; liên kết {importResult.createdAccommodations.length} Cơ sở lưu trú mới
                </>
              ) : null}
              . Dữ liệu đã được đồng bộ lên Dashboard, Biểu đồ &amp; Nhật ký thao tác.
            </div>
          </div>
          {importResult.importKind === 'areas' && onNavigateAdminAreas ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onNavigateAdminAreas}>
              Xem danh sách Địa bàn
            </button>
          ) : importResult.importKind === 'accommodations' && onNavigateHouseholds ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onNavigateHouseholds}>
              Xem danh sách Hộ &amp; CSLT
            </button>
          ) : onNavigateResidents ? (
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
              <div style={{ fontSize: 13, color: '#546858', marginTop: 6, maxWidth: 760, lineHeight: 1.55 }}>
                Hỗ trợ trực tiếp cả file xuất thực tế <code>1. XNCCC.xlsx</code> (18 cột Người nước ngoài/Nhân khẩu) và{' '}
                <code>2. CSLT.xlsx</code> (8 cột Cơ sở lưu trú có tiêu đề hành chính phía trên, tự nhận diện tiêu đề ở dòng 9) lẫn biểu mẫu chuẩn.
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
                  <label className="filter-label">Tệp &amp; Dòng tiêu đề</label>
                  <div style={{ fontWeight: 700, color: '#1b5e20', padding: '5px 0' }}>
                    {fileName}
                    <div style={{ fontSize: 11.5, fontWeight: 500, color: '#546858' }}>
                      Tiêu đề ở dòng {currentSheet?.headerRowNumber || 1} • {stats.total} dòng hợp lệ đọc được
                    </div>
                  </div>
                </div>

                <div className="filter-group" style={{ minWidth: 190 }}>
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
                  <label className="filter-label">Phân hệ dữ liệu của Sheet</label>
                  <select
                    className="select"
                    value={importKind}
                    onChange={(e) => handleKindChange(e.target.value)}
                  >
                    <option value="residents">Nhân khẩu (VN &amp; NNN - 1. XNCCC)</option>
                    <option value="accommodations">Hộ &amp; Cơ sở lưu trú (2. CSLT)</option>
                    <option value="areas">Khu vực Địa bàn (Quản trị)</option>
                  </select>
                </div>

                {importKind !== 'areas' ? (
                  <div className="filter-group" style={{ minWidth: 240 }}>
                    <label className="filter-label">Địa bàn mặc định (nếu thiếu Khu vực)</label>
                    <select
                      className="select"
                      value={defaultAreaId}
                      onChange={(e) => setDefaultAreaId(e.target.value)}
                    >
                      <option value="">-- Tự khớp theo cột Khu vực / Địa chỉ --</option>
                      {accessibleAreas.map((a) => (
                        <option key={a.id} value={String(a.id)}>
                          {a.name} {a.code ? `(${a.code})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                <div className="filter-group" style={{ minWidth: 230 }}>
                  <label className="filter-label">
                    {importKind === 'areas'
                      ? 'Xử lý khi trùng Tên địa bàn'
                      : importKind === 'accommodations'
                      ? 'Xử lý khi trùng Tên cơ sở + Địa chỉ'
                      : 'Xử lý khi trùng CCCD / Hộ chiếu'}
                  </label>
                  <select
                    className="select"
                    value={duplicateMode}
                    onChange={(e) => setDuplicateMode(e.target.value)}
                  >
                    <option value="skip">Bỏ qua các dòng đã có trong CSDL</option>
                    <option
                      value="overwrite"
                      disabled={importKind === 'areas' ? !canManageAreas : !canEdit}
                    >
                      Cập nhật đè thông tin mới{' '}
                      {importKind === 'areas'
                        ? !canManageAreas
                          ? '(cần quyền quản lý địa bàn)'
                          : ''
                        : !canEdit
                        ? '(cần quyền edit)'
                        : ''}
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
                    <Columns size={15} /> {showMapping ? 'Ẩn ghép cột' : 'Ghép cột'}
                  </button>
                  {errorRowsList.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() =>
                        importKind === 'areas'
                          ? exportAreasErrorRowsToExcel(errorRowsList)
                          : importKind === 'accommodations'
                          ? exportCsltErrorRowsToExcel(errorRowsList)
                          : exportErrorRowsToExcel(errorRowsList)
                      }
                    >
                      <Download size={15} /> Xuất {errorRowsList.length} dòng lỗi
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={
                      (importKind === 'areas' ? !canManageAreas : !canCreate) ||
                      importing ||
                      checkingDups ||
                      readyToImportRows.length === 0
                    }
                    onClick={handleConfirmImport}
                  >
                    {importing ? (
                      <>
                        <Loader2 size={15} className="spin" /> {importProgress || 'Đang lưu...'}
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={15} /> Xác nhận nhập ({readyToImportRows.length} dòng)
                      </>
                    )}
                  </button>
                </div>
              </div>

              {importKind !== 'areas' ? (
                <div
                  style={{
                    marginTop: 12,
                    paddingTop: 10,
                    borderTop: '1px solid #e3ece3',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center' }}>
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                        fontWeight: 600,
                        color: canManageAreas ? '#1b5e20' : '#647868',
                        cursor: canManageAreas ? 'pointer' : 'not-allowed',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={autoCreateAreas}
                        disabled={!canManageAreas}
                        onChange={(e) => setAutoCreateAreas(e.target.checked)}
                      />
                      Tự động tạo Khu vực địa bàn mới nếu chưa có trong hệ thống
                      {!canManageAreas ? ' (chỉ dành cho Admin / quản lý địa bàn)' : ''}
                    </label>

                    {importKind === 'residents' ? (
                      <>
                        <label
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: 13,
                            fontWeight: 600,
                            color: canCreate ? '#1b5e20' : '#647868',
                            cursor: canCreate ? 'pointer' : 'not-allowed',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={autoCreateAccommodations}
                            disabled={!canCreate}
                            onChange={(e) => setAutoCreateAccommodations(e.target.checked)}
                          />
                          Tự động tạo &amp; liên kết Hộ / Cơ sở lưu trú mới nếu chưa có
                        </label>
                        {stats.suspectedDuplicate > 0 ? (
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 8,
                              fontSize: 13,
                              fontWeight: 600,
                              color: '#9a5b00',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={allowSuspectedDuplicates}
                              onChange={(e) => setAllowSuspectedDuplicates(e.target.checked)}
                            />
                            Cho phép nhập các dòng &quot;Nghi ngờ trùng&quot; ({stats.suspectedDuplicate} dòng — trường hợp đổi hộ chiếu)
                          </label>
                        ) : null}
                      </>
                    ) : null}
                  </div>

                  {stats.newAreasList.length > 0 ? (
                    <div style={{ fontSize: 12.5, color: '#8a4b00' }}>
                      Sẽ tự tạo <strong>{stats.newAreasList.length}</strong> địa bàn mới:{' '}
                      <strong>{stats.newAreasList.join(', ')}</strong>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {showMapping && currentSheet ? (
                <div className="excel-mapping-panel">
                  <div style={{ fontWeight: 700, color: '#1b5e20', marginBottom: 8, fontSize: 13 }}>
                    Ghép cột linh hoạt (dòng tiêu đề #{currentSheet.headerRowNumber}):
                  </div>
                  <div className="excel-mapping-grid">
                    {(importKind === 'areas'
                      ? MAPPABLE_AREA_FIELD_DEFS
                      : importKind === 'accommodations'
                      ? MAPPABLE_CSLT_FIELD_DEFS
                      : MAPPABLE_FIELD_DEFS
                    ).map((def) => (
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
              <AlertTriangle size={14} />{' '}
              {importKind === 'areas'
                ? 'Trùng Tên địa bàn'
                : importKind === 'accommodations'
                ? 'Trùng Cơ sở + Địa chỉ'
                : 'Trùng chính xác (CCCD/HC)'}
              : {stats.duplicate}
              {checkingDups ? ' (đang kiểm tra...)' : ''}
            </button>
            {importKind === 'residents' ? (
              <button
                type="button"
                className={`tab-pill excel-pill-dup ${statusFilter === 'suspected_duplicate' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('suspected_duplicate');
                  setPreviewPage(1);
                }}
              >
                <AlertTriangle size={14} /> Nghi ngờ trùng (Tên+NS+QT): {stats.suspectedDuplicate}
              </button>
            ) : null}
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

            {importKind === 'residents' ? (
              <>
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
              </>
            ) : null}
          </div>

          <div className="card">
            <div className="table-wrap">
              {importKind === 'areas' ? (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Dòng</th>
                      <th>Trạng thái kiểm tra</th>
                      <th>Tên khu vực / địa bàn</th>
                      <th>Mã địa bàn</th>
                      <th>Mô tả / Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedPreview.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="empty-state">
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
                                      ? 'Trùng — Cập nhật đè'
                                      : 'Trùng — Sẽ bỏ qua'}
                                  </span>
                                  {item.duplicateInfo?.code ? (
                                    <div className="table-sub">Đã có: [{item.duplicateInfo.code}]</div>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="badge badge-danger">
                                  Lỗi ({Object.keys(item.cellErrors || {}).length})
                                </span>
                              )}
                              {item.warnings?.length > 0 ? (
                                <div className="table-sub" style={{ color: '#647868', marginTop: 3 }}>
                                  {item.warnings.join('; ')}
                                </div>
                              ) : null}
                            </td>
                            {renderCellWithErr(item, 'name', <strong>{r.name}</strong>)}
                            <td>{r.code || <span className="muted">(Tự sinh)</span>}</td>
                            <td>{r.description || '—'}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              ) : importKind === 'accommodations' ? (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Dòng</th>
                      <th>Trạng thái kiểm tra</th>
                      <th>Cơ sở lưu trú</th>
                      <th>Loại hình (gợi ý)</th>
                      <th>Đơn vị quản lý</th>
                      <th>Người đại diện</th>
                      <th>Điện thoại</th>
                      <th>Ngày đăng ký</th>
                      <th>Địa bàn nhận diện</th>
                      <th>Địa chỉ</th>
                      <th>Ngày khóa</th>
                      <th>Trạng thái HĐ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedPreview.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="empty-state">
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
                                        ? 'Trùng — Cập nhật đè'
                                        : 'Trùng — Ngoài địa bàn'
                                      : 'Trùng — Sẽ bỏ qua'}
                                  </span>
                                  {item.duplicateInfo?.code ? (
                                    <div className="table-sub">
                                      Đã có: [{item.duplicateInfo.code}] ({item.duplicateInfo.area_name})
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
                            {renderCellWithErr(item, 'name', <strong>{r.name}</strong>)}
                            <td>
                              <span className="badge badge-type">{r.type}</span>
                            </td>
                            <td>{r.management_unit || '—'}</td>
                            <td>{r.representative_name || '—'}</td>
                            <td>{r.head_phone || '—'}</td>
                            {renderCellWithErr(
                              item,
                              'registered_date',
                              r.registered_date ? formatDate(r.registered_date) : ''
                            )}
                            {renderCellWithErr(
                              item,
                              'area_name',
                              <div>
                                <strong>{r.area_name || '—'}</strong>
                                {r.areaSource === 'default' ? (
                                  <div className="table-sub">(Mặc định)</div>
                                ) : r.areaSource === 'auto_create' ? (
                                  <div className="table-sub" style={{ color: '#8a4b00' }}>
                                    (Tạo mới)
                                  </div>
                                ) : null}
                              </div>
                            )}
                            {renderCellWithErr(item, 'address', r.address)}
                            {renderCellWithErr(
                              item,
                              'locked_date',
                              r.locked_date ? formatDate(r.locked_date) : ''
                            )}
                            <td>
                              <span
                                className={`badge ${
                                  r.status === 'Đã khóa' ? 'badge-danger' : 'badge-valid'
                                }`}
                              >
                                {r.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="data-table">
                <thead>
                  <tr>
                    <th>Dòng</th>
                    <th>Phân loại &amp; Trạng thái</th>
                    <th>Họ và tên</th>
                    <th>Ngày sinh</th>
                    <th>GT</th>
                    <th>QT</th>
                    <th>Số hộ chiếu / CCCD</th>
                    <th>Ngày nhập máy</th>
                    <th>Ngày đến</th>
                    <th>Dự kiến CSLT</th>
                    <th>Ngày đi thực tế</th>
                    <th>Thời hạn tạm trú &amp; 6 mốc</th>
                    <th>Phòng</th>
                    <th>Cơ sở lưu trú</th>
                    <th>Địa chỉ</th>
                    <th>Phường/xã • Tỉnh</th>
                    <th>Trẻ em</th>
                    <th>Người checkout</th>
                    <th>Khu vực</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedPreview.length === 0 ? (
                    <tr>
                      <td colSpan={19} className="empty-state">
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
                          : item.status === 'duplicate' || item.status === 'suspected_duplicate'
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
                              ) : item.status === 'suspected_duplicate' ? (
                                <div>
                                  <span className="badge badge-warning">
                                    {item.duplicateInfo?.source === 'file'
                                      ? `Nghi ngờ trùng dòng #${item.duplicateInfo.firstRowNumber}`
                                      : allowSuspectedDuplicates
                                      ? 'Nghi ngờ trùng CSDL — Sẽ nhập mới'
                                      : 'Nghi ngờ trùng CSDL — Tạm bỏ qua'}
                                  </span>
                                  <div className="table-sub" style={{ color: '#8a4b00', marginTop: 2 }}>
                                    {item.duplicateInfo?.reason}
                                    {item.duplicateInfo?.area_name ? ` (${item.duplicateInfo.area_name})` : ''}
                                  </div>
                                </div>
                              ) : item.status === 'duplicate' ? (
                                <div>
                                  <span className="badge badge-danger">
                                    {item.duplicateInfo?.source === 'file'
                                      ? `Trùng chính xác dòng #${item.duplicateInfo.firstRowNumber}`
                                      : duplicateMode === 'overwrite'
                                      ? item.duplicateInfo?.canOverwrite
                                        ? 'Trùng chính xác — Cập nhật đè'
                                        : 'Trùng chính xác — Ngoài địa bàn'
                                      : 'Trùng chính xác — Sẽ bỏ qua'}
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
                            'system_entry_date',
                            r.system_entry_date ? formatDate(r.system_entry_date) : ''
                          )}
                          {renderCellWithErr(
                            item,
                            'registration_date',
                            r.registration_date ? formatDate(r.registration_date) : ''
                          )}
                          <td>{r.expected_stay_duration || '—'}</td>
                          {renderCellWithErr(
                            item,
                            'actual_departure_date',
                            r.actual_departure_date ? formatDate(r.actual_departure_date) : ''
                          )}
                          <td className={item.cellErrors?.expiry_date ? 'excel-cell-error' : ''}>
                            <div>{r.expiry_date ? formatDate(r.expiry_date) : '—'}</div>
                            {isForeigner && item.stayDuration ? (
                              <div className="table-sub" style={{ color: '#1b5e20', fontWeight: 600 }}>
                                {item.stayDuration.days} ngày • {item.stayDuration.group?.shortLabel}
                                {item.stayDuration.days >= 60 ? ' (≥ 60 ngày)' : ''}
                              </div>
                            ) : null}
                            {item.cellErrors?.expiry_date ? (
                              <div className="excel-cell-err-text">{item.cellErrors.expiry_date}</div>
                            ) : null}
                          </td>
                          <td>{r.room_number || '—'}</td>
                          <td>{r.accommodation_name || '—'}</td>
                          {renderCellWithErr(item, 'address', r.address)}
                          <td>
                            <div>{r.ward || '—'}</div>
                            {r.province ? <div className="table-sub">{r.province}</div> : null}
                          </td>
                          <td>{r.has_children ? `${r.children_count} trẻ em` : '0'}</td>
                          <td>{r.checkout_by || '—'}</td>
                          {renderCellWithErr(
                            item,
                            'area_name',
                            <div>
                              <strong>{r.area_name || '—'}</strong>
                              {item.areaMatchedBy === 'will_create' ? (
                                <div className="table-sub" style={{ color: '#8a4b00' }}>
                                  Tạo mới
                                </div>
                              ) : null}
                            </div>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              )}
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
