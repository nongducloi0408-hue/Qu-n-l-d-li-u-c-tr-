import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitMerge,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import Modal from './Modal.jsx';
import { apiRequest } from '../api/client.js';
import { formatDate, hasPerm } from '../utils/format.js';

const RESIDENT_FIELD_ROWS = [
  { key: 'full_name', label: 'Họ và tên' },
  { key: 'dob', label: 'Ngày sinh', format: (v) => (v ? formatDate(v) : '—') },
  { key: 'gender', label: 'Giới tính' },
  { key: 'nationality', label: 'Quốc tịch' },
  { key: 'id_number', label: 'Số CCCD / Hộ chiếu' },
  { key: 'phone', label: 'Số điện thoại' },
  { key: 'area', label: 'Địa bàn', fieldKey: 'area_id' },
  { key: 'household_name', label: 'Hộ / Cơ sở lưu trú', fieldKey: 'household_id' },
  { key: 'address', label: 'Địa chỉ' },
  { key: 'room_number', label: 'Số phòng' },
  { key: 'residence_type', label: 'Loại cư trú' },
  { key: 'residence_status', label: 'Trạng thái cư trú' },
  { key: 'registration_date', label: 'Ngày đến / ĐK', format: (v) => (v ? formatDate(v) : '—') },
  { key: 'expiry_date', label: 'Hạn tạm trú', format: (v) => (v ? formatDate(v) : '—') },
  { key: 'entry_doc_type', label: 'Loại giấy tờ NNN' },
  { key: 'visa_symbol', label: 'Ký hiệu thị thực' },
  { key: 'visa_number', label: 'Số thị thực / TRC' },
  { key: 'visa_expiry_date', label: 'Hạn thị thực / TRC', format: (v) => (v ? formatDate(v) : '—') },
  { key: 'workplace', label: 'Nơi làm việc' },
  { key: 'sponsor_name', label: 'Bảo lãnh / Chủ cơ sở' },
  { key: 'notes', label: 'Ghi chú' },
];

const HOUSEHOLD_FIELD_ROWS = [
  { key: 'code', label: 'Mã cơ sở' },
  { key: 'name', label: 'Tên hộ / Cơ sở lưu trú' },
  { key: 'type', label: 'Loại hình' },
  { key: 'head_name', label: 'Chủ hộ / Người đại diện' },
  { key: 'head_phone', label: 'SĐT liên hệ' },
  { key: 'area', label: 'Địa bàn', fieldKey: 'area_id' },
  { key: 'address', label: 'Địa chỉ' },
  { key: 'management_unit', label: 'Đơn vị quản lý' },
  { key: 'capacity', label: 'Sức chứa / Số phòng' },
  { key: 'resident_count', label: 'Số nhân khẩu đang gắn', readonly: true },
  { key: 'status', label: 'Trạng thái' },
  { key: 'registered_date', label: 'Ngày đăng ký', format: (v) => (v ? formatDate(v) : '—') },
  { key: 'notes', label: 'Ghi chú' },
];

export default function DuplicateScanModal({
  mode = 'residents', // 'residents' | 'households'
  user,
  areaId = 'ALL',
  subjectType = 'ALL',
  onClose,
  onResolved,
}) {
  const isRes = mode === 'residents';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [scanData, setScanData] = useState({
    groups: [],
    totalGroups: 0,
    exactGroups: 0,
    suspectedGroups: 0,
  });
  const [levelFilter, setLevelFilter] = useState('ALL'); // ALL | exact | suspected
  const [dismissedIds, setDismissedIds] = useState(() => new Set());
  const [keepMap, setKeepMap] = useState({}); // groupId -> recordId
  const [overrideMap, setOverrideMap] = useState({}); // groupId -> { fieldKey: value }
  const [resolvingId, setResolvingId] = useState('');

  const canDelete = hasPerm(user, 'delete');
  const canEdit = hasPerm(user, 'edit');

  const runScan = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const endpoint = isRes ? '/residents/duplicates-scan' : '/households/duplicates-scan';
      const params = isRes ? { area_id: areaId, subject_type: subjectType } : { area_id: areaId };
      const res = await apiRequest(endpoint, { params });
      setScanData(res);
      const nextKeep = {};
      for (const g of res.groups || []) {
        nextKeep[g.groupId] = g.suggestedKeepId || g.records?.[0]?.id;
      }
      setKeepMap(nextKeep);
      setOverrideMap({});
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isRes, areaId, subjectType]);

  useEffect(() => {
    runScan();
  }, [runScan]);

  const visibleGroups = useMemo(() => {
    return (scanData.groups || []).filter((g) => {
      if (dismissedIds.has(g.groupId)) return false;
      if (levelFilter !== 'ALL' && g.matchLevel !== levelFilter) return false;
      return true;
    });
  }, [scanData.groups, dismissedIds, levelFilter]);

  const fieldDefs = isRes ? RESIDENT_FIELD_ROWS : HOUSEHOLD_FIELD_ROWS;

  const handlePickFieldValue = (groupId, fieldKey, val) => {
    setOverrideMap((prev) => ({
      ...prev,
      [groupId]: {
        ...(prev[groupId] || {}),
        [fieldKey]: val,
      },
    }));
  };

  const handleResolveGroup = async (group, resolveMode) => {
    if (!canDelete) {
      setError('Tài khoản của bạn chưa được cấp quyền Xóa (delete) để loại bỏ bản ghi trùng lặp.');
      return;
    }
    const keepId = keepMap[group.groupId] || group.suggestedKeepId || group.records[0]?.id;
    const deleteIds = group.records.filter((r) => r.id !== keepId).map((r) => r.id);
    const keepRec = group.records.find((r) => r.id === keepId);

    if (!keepId || deleteIds.length === 0) return;

    const actionLabel =
      resolveMode === 'merge_and_delete'
        ? `Gộp thông tin đầy đủ nhất vào hồ sơ #${keepId} ("${keepRec?.name || keepRec?.full_name}") và XÓA ${deleteIds.length} bản dư thừa`
        : `Giữ lại hồ sơ #${keepId} ("${keepRec?.name || keepRec?.full_name}") và XÓA ${deleteIds.length} bản dư thừa`;

    if (
      !window.confirm(
        `Xác nhận xử lý nhóm trùng lặp:\n\n${actionLabel}\n\nToàn bộ lịch sử biến động / nhân khẩu liên kết sẽ được chuyển về bản giữ lại và thao tác sẽ được ghi vào Nhật ký kiểm toán (Audit Log).`
      )
    ) {
      return;
    }

    setResolvingId(group.groupId);
    setError('');
    setSuccessMsg('');
    try {
      const endpoint = isRes ? '/residents/resolve-duplicates' : '/households/resolve-duplicates';
      const customOverrides = overrideMap[group.groupId] || null;
      const res = await apiRequest(endpoint, {
        method: 'POST',
        body: {
          keepId,
          deleteIds,
          mode: resolveMode,
          mergedFields: resolveMode === 'merge_and_delete' ? customOverrides : null,
        },
      });
      setSuccessMsg(res?.message || 'Đã xử lý nhóm trùng lặp thành công.');
      await runScan();
      if (onResolved) onResolved();
    } catch (err) {
      setError(err.message);
    } finally {
      setResolvingId('');
    }
  };

  return (
    <Modal
      title={
        isRes
          ? 'Rà soát trùng lặp dữ liệu Nhân khẩu trên hệ thống'
          : 'Rà soát trùng lặp Cơ sở lưu trú / Hộ gia đình'
      }
      onClose={onClose}
      maxWidth={1120}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={runScan} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Quét lại dữ liệu
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Đóng
          </button>
        </>
      }
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: 14,
        }}
      >
        <div className="tab-pills">
          <button
            type="button"
            className={`tab-pill ${levelFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => setLevelFilter('ALL')}
          >
            Tất cả nhóm ({scanData.totalGroups})
          </button>
          <button
            type="button"
            className={`tab-pill ${levelFilter === 'exact' ? 'active' : ''}`}
            onClick={() => setLevelFilter('exact')}
          >
            Trùng chính xác ({scanData.exactGroups})
          </button>
          <button
            type="button"
            className={`tab-pill ${levelFilter === 'suspected' ? 'active' : ''}`}
            onClick={() => setLevelFilter('suspected')}
          >
            Nghi ngờ trùng ({scanData.suspectedGroups})
          </button>
        </div>

        <div style={{ fontSize: 12.5, color: '#546858' }}>
          So sánh cạnh nhau các trường khác biệt • Chọn 1 bản giữ lại để gộp hoặc xóa bản dư thừa.
        </div>
      </div>

      {error ? <div className="alert-box alert-error">{error}</div> : null}
      {successMsg ? <div className="alert-box alert-success">{successMsg}</div> : null}

      {loading ? (
        <div className="card card-body" style={{ textAlign: 'center', padding: 36, color: '#546858' }}>
          <Loader2 size={24} className="spin" style={{ marginBottom: 8 }} />
          <div>Đang quét &amp; đối chiếu khóa chuẩn hóa toàn bộ dữ liệu trên máy chủ...</div>
        </div>
      ) : visibleGroups.length === 0 ? (
        <div className="alert-box alert-success" style={{ padding: 20, justifyContent: 'center' }}>
          <CheckCircle2 size={18} /> Không phát hiện nhóm hồ sơ trùng lặp nào trong phạm vi đang rà soát.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {visibleGroups.map((group, gIdx) => {
            const keepId = keepMap[group.groupId] || group.suggestedKeepId || group.records[0]?.id;
            const overrides = overrideMap[group.groupId] || {};
            const diffSet = new Set(group.diffFields || []);
            const isBusy = resolvingId === group.groupId;

            return (
              <div
                key={group.groupId}
                className="card"
                style={{
                  borderColor: group.matchLevel === 'exact' ? '#ef9a9a' : '#ffe082',
                  borderWidth: 1.5,
                }}
              >
                <div
                  className="card-header"
                  style={{
                    background: group.matchLevel === 'exact' ? '#fff6f6' : '#fffdf4',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        className={`badge ${group.matchLevel === 'exact' ? 'badge-danger' : 'badge-warning'}`}
                        style={{ fontWeight: 700 }}
                      >
                        {group.matchLevel === 'exact' ? (
                          <>
                            <ShieldAlert size={13} /> Trùng chính xác
                          </>
                        ) : (
                          <>
                            <AlertTriangle size={13} /> Nghi ngờ trùng
                          </>
                        )}
                      </span>
                      <strong style={{ color: '#162619' }}>
                        Nhóm #{gIdx + 1} ({group.records.length} hồ sơ)
                      </strong>
                      <span style={{ fontSize: 12.5, color: '#546858' }}>{group.matchReason}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={isBusy}
                      onClick={() =>
                        setDismissedIds((prev) => new Set([...prev, group.groupId]))
                      }
                    >
                      Bỏ qua nhóm này
                    </button>
                    {canEdit && canDelete ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={isBusy}
                        onClick={() => handleResolveGroup(group, 'merge_and_delete')}
                        title="Tự động điền các trường còn thiếu từ bản trùng sang bản giữ lại (và áp dụng các ô bạn đã chọn), sau đó xóa bản dư thừa"
                      >
                        <GitMerge size={14} />{' '}
                        {isBusy ? 'Đang xử lý...' : 'Gộp đầy đủ nhất & Xóa bản dư'}
                      </button>
                    ) : null}
                    {canDelete ? (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={isBusy}
                        onClick={() => handleResolveGroup(group, 'keep_one_delete_others')}
                      >
                        <Trash2 size={14} /> Chỉ giữ 1 bản &amp; Xóa bản khác
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th style={{ width: 175 }}>Trường thông tin</th>
                        {group.records.map((rec, rIdx) => {
                          const isKeep = rec.id === keepId;
                          return (
                            <th
                              key={rec.id}
                              style={{
                                minWidth: 230,
                                background: isKeep ? '#e8f5e9' : undefined,
                              }}
                            >
                              <label
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 7,
                                  cursor: 'pointer',
                                }}
                              >
                                <input
                                  type="radio"
                                  name={`keep-${group.groupId}`}
                                  checked={isKeep}
                                  onChange={() =>
                                    setKeepMap((prev) => ({ ...prev, [group.groupId]: rec.id }))
                                  }
                                />
                                <span>
                                  Hồ sơ #{rec.id} {rIdx === 0 ? '(Đầy đủ nhất)' : ''}
                                </span>
                                {isKeep ? (
                                  <span className="badge badge-valid">GIỮ LẠI</span>
                                ) : (
                                  <span className="badge badge-neutral">Xóa sau gộp</span>
                                )}
                              </label>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {fieldDefs.map((fDef) => {
                        const diffKey = fDef.fieldKey || fDef.key;
                        const isDiff = diffSet.has(diffKey) || diffSet.has(fDef.key);
                        const hasAnyVal = group.records.some(
                          (rec) =>
                            rec[fDef.key] !== null &&
                            rec[fDef.key] !== undefined &&
                            String(rec[fDef.key]).trim() !== ''
                        );
                        if (!isDiff && !hasAnyVal) return null;

                        return (
                          <tr
                            key={fDef.key}
                            style={isDiff ? { background: '#fffbeb' } : undefined}
                          >
                            <td style={{ fontWeight: 600, color: isDiff ? '#9a5b00' : '#415545' }}>
                              {fDef.label}
                              {isDiff ? (
                                <span
                                  className="badge badge-warning"
                                  style={{ marginLeft: 6, fontSize: 10 }}
                                >
                                  Khác nhau
                                </span>
                              ) : null}
                            </td>
                            {group.records.map((rec) => {
                              const rawVal = rec[fDef.key];
                              const displayVal = fDef.format
                                ? fDef.format(rawVal)
                                : rawVal !== null && rawVal !== undefined && String(rawVal).trim() !== ''
                                ? String(rawVal)
                                : '—';
                              const targetFieldKey = fDef.fieldKey || fDef.key;
                              const targetVal = rec[targetFieldKey];
                              const isPickedOverride =
                                Object.prototype.hasOwnProperty.call(overrides, targetFieldKey) &&
                                overrides[targetFieldKey] === targetVal;
                              const isKeep = rec.id === keepId;

                              return (
                                <td
                                  key={rec.id}
                                  style={{
                                    background: isPickedOverride
                                      ? '#dcfce7'
                                      : isKeep
                                      ? '#f6fbf6'
                                      : undefined,
                                    fontWeight: isDiff ? 600 : 400,
                                  }}
                                >
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: 6,
                                    }}
                                  >
                                    <span>{displayVal}</span>
                                    {isDiff && !fDef.readonly && canEdit && targetVal ? (
                                      <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        style={{ padding: '2px 7px', fontSize: 11 }}
                                        onClick={() =>
                                          handlePickFieldValue(
                                            group.groupId,
                                            targetFieldKey,
                                            targetVal
                                          )
                                        }
                                        title="Chọn giá trị này khi gộp hồ sơ"
                                      >
                                        {isPickedOverride ? '✓ Đã chọn' : 'Lấy giá trị này'}
                                      </button>
                                    ) : null}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
