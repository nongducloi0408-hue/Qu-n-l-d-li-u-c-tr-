import React, { useCallback, useEffect, useState } from 'react';
import { CalendarPlus, Edit3, RefreshCw, Trash2, X } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import DateInput from './DateInput.jsx';
import { DECLARATION_STATUSES, RESIDENCE_STATUSES, VISA_SYMBOLS } from '../utils/constants.js';
import {
  addDaysToIso,
  canEditArea,
  formatDate,
  getResidenceStatusBadgeClass,
  getTodayIso,
  getValidityBadgeClass,
  hasPerm,
} from '../utils/format.js';

export default function ResidentDrawer({
  residentId,
  syncVersion,
  user,
  onClose,
  onEdit,
  onOpenHousehold,
  onMutated,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [mode, setMode] = useState('view'); // view | renew | status
  const [renewDate, setRenewDate] = useState(addDaysToIso(getTodayIso(), 180));
  const [renewVisaDate, setRenewVisaDate] = useState('');
  const [renewNote, setRenewNote] = useState('');
  const [nextStatus, setNextStatus] = useState('Đang cư trú');
  const [nextDeclarationStatus, setNextDeclarationStatus] = useState('Đã khai báo');
  const [statusNote, setStatusNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!residentId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/residents/${residentId}`);
      setData(res);
      setNextStatus(res.resident.residence_status);
      setNextDeclarationStatus(res.resident.declaration_status || 'Đã khai báo');
      const base =
        res.resident.expiry_date && res.resident.expiry_date > getTodayIso()
          ? res.resident.expiry_date
          : getTodayIso();
      setRenewDate(addDaysToIso(base, res.resident.subject_type === 'foreigner' ? 90 : 180));
      setRenewVisaDate(res.resident.visa_expiry_date || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [residentId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail, syncVersion]);

  const resident = data?.resident;
  const events = data?.events || [];
  const isForeigner = resident?.subject_type === 'foreigner';

  const allowArea = resident ? canEditArea(user, resident.area_id) : false;
  const canEdit = hasPerm(user, 'edit') && allowArea;
  const canRenew = hasPerm(user, 'renew') && allowArea;
  const canDelete = hasPerm(user, 'delete') && allowArea;

  const handleRenew = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await apiRequest(`/residents/${resident.id}/renew`, {
        method: 'POST',
        body: {
          new_expiry_date: renewDate || undefined,
          new_visa_expiry_date: isForeigner && renewVisaDate ? renewVisaDate : undefined,
          description: renewNote,
        },
      });
      setMode('view');
      setRenewNote('');
      await loadDetail();
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await apiRequest(`/residents/${resident.id}/status`, {
        method: 'POST',
        body: {
          residence_status: nextStatus,
          declaration_status: isForeigner ? nextDeclarationStatus : undefined,
          description: statusNote,
        },
      });
      setMode('view');
      setStatusNote('');
      await loadDetail();
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Xác nhận xóa hồ sơ nhân khẩu "${resident.full_name}"?`)) return;
    setSubmitting(true);
    try {
      await apiRequest(`/residents/${resident.id}`, { method: 'DELETE' });
      onMutated();
      onClose();
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div
      className="overlay-backdrop"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (mode === 'view' && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="drawer-panel"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <h3>Hồ sơ cư trú chi tiết (Tầng 3)</h3>
            {resident ? (
              <div style={{ fontSize: 12, opacity: 0.88, marginTop: 2 }}>
                {resident.full_name} • {resident.id_type}: {resident.id_number}
                {isForeigner ? ` • ${resident.nationality}` : ''}
              </div>
            ) : null}
          </div>
          <button type="button" className="close-white-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {loading ? (
            <div style={{ padding: 24, textAlign: 'center', color: '#546858' }}>Đang tải hồ sơ...</div>
          ) : error && !resident ? (
            <div className="alert-box alert-error">{error}</div>
          ) : resident ? (
            <>
              {error ? <div className="alert-box alert-error">{error}</div> : null}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                  marginBottom: 14,
                }}
              >
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  <span className={`badge ${isForeigner ? 'badge-foreigner' : 'badge-vietnamese'}`}>
                    {isForeigner ? `Người nước ngoài (${resident.nationality})` : 'Công dân Việt Nam'}
                  </span>
                  {isForeigner && resident.foreigner_category ? (
                    <span className="badge badge-warning">{resident.foreigner_category}</span>
                  ) : null}
                  <span className="badge badge-type">{resident.residence_type}</span>
                  <span className={getResidenceStatusBadgeClass(resident.residence_status)}>
                    {resident.residence_status}
                  </span>
                  <span className={getValidityBadgeClass(resident.validity_status)}>
                    {resident.validity_label}
                  </span>
                </div>

                {resident.household_id ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onOpenHousehold(resident.household_id)}
                  >
                    Xem cơ sở: {resident.household_name}
                  </button>
                ) : null}
              </div>

              {resident.expiry_alerts && resident.expiry_alerts.length > 0 ? (
                <div className="alert-box alert-warning" style={{ marginBottom: 14 }}>
                  <div>
                    <strong>Cảnh báo giấy tờ cần xử lý:</strong>{' '}
                    {resident.expiry_alerts.map((a) => `${a.text} (${formatDate(a.date)})`).join(' • ')}
                  </div>
                </div>
              ) : null}

              {mode === 'renew' ? (
                <form
                  onSubmit={handleRenew}
                  className="card"
                  style={{ padding: 14, marginBottom: 16, borderColor: '#FBC02D', background: '#fffdf5' }}
                >
                  <div style={{ fontWeight: 700, color: '#1B5E20', marginBottom: 10 }}>
                    Gia hạn thời hạn cư trú {isForeigner ? '/ Visa (Thẻ tạm trú)' : ''}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                    {[
                      { label: '+30 ngày', days: 30 },
                      { label: '+90 ngày', days: 90 },
                      { label: '+6 tháng', days: 180 },
                      { label: '+1 năm', days: 365 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setRenewDate(addDaysToIso(getTodayIso(), preset.days))}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="form-grid">
                    <div className="form-field">
                      <label className="form-label">Ngày hết hạn cư trú mới *</label>
                      <DateInput
                        required={!isForeigner}
                        value={renewDate}
                        onChange={(iso) => setRenewDate(iso)}
                      />
                    </div>
                    {isForeigner ? (
                      <div className="form-field">
                        <label className="form-label">
                          Thời hạn mới ({resident.entry_doc_type || 'Thẻ tạm trú / Thị thực / Miễn TT'})
                        </label>
                        <DateInput
                          value={renewVisaDate}
                          onChange={(iso) => setRenewVisaDate(iso)}
                        />
                      </div>
                    ) : null}
                    <div className="form-field full">
                      <label className="form-label">Lý do / Ghi chú gia hạn</label>
                      <input
                        className="input"
                        value={renewNote}
                        onChange={(e) => setRenewNote(e.target.value)}
                        placeholder="Ví dụ: Gia hạn hợp đồng thuê nhà / Gia hạn thị thực"
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMode('view')}>
                      Hủy
                    </button>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                      {submitting ? 'Đang lưu...' : 'Xác nhận gia hạn'}
                    </button>
                  </div>
                </form>
              ) : null}

              {mode === 'status' ? (
                <form
                  onSubmit={handleStatusChange}
                  className="card"
                  style={{ padding: 14, marginBottom: 16, borderColor: '#2E7D32', background: '#f6fbf6' }}
                >
                  <div style={{ fontWeight: 700, color: '#1B5E20', marginBottom: 10 }}>
                    Cập nhật biến động / Trạng thái cư trú
                  </div>
                  <div className="form-grid">
                    <div className="form-field">
                      <label className="form-label">Trạng thái cư trú mới *</label>
                      <select
                        className="select"
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value)}
                      >
                        {RESIDENCE_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    {isForeigner ? (
                      <div className="form-field">
                        <label className="form-label">Trạng thái khai báo</label>
                        <select
                          className="select"
                          value={nextDeclarationStatus}
                          onChange={(e) => setNextDeclarationStatus(e.target.value)}
                        >
                          {DECLARATION_STATUSES.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}
                    <div className="form-field full">
                      <label className="form-label">Nội dung biến động</label>
                      <input
                        className="input"
                        value={statusNote}
                        onChange={(e) => setStatusNote(e.target.value)}
                        placeholder="Ví dụ: Chuyển đi nơi khác / Trả phòng xuất cảnh / Tạm vắng"
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMode('view')}>
                      Hủy
                    </button>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                      {submitting ? 'Đang lưu...' : 'Lưu trạng thái'}
                    </button>
                  </div>
                </form>
              ) : null}

              {!isForeigner ? (
                <div className="detail-grid">
                  <div>
                    <div className="detail-item-label">Họ và tên</div>
                    <div className="detail-item-val">{resident.full_name}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Ngày sinh / Tuổi / Giới tính</div>
                    <div className="detail-item-val">
                      {formatDate(resident.dob)} ({resident.age ?? '—'} tuổi) • {resident.gender}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Số CCCD</div>
                    <div className="detail-item-val">{resident.id_number}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Số điện thoại</div>
                    <div className="detail-item-val">{resident.phone || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Quê quán</div>
                    <div className="detail-item-val">{resident.hometown || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Nghề nghiệp</div>
                    <div className="detail-item-val">{resident.occupation || '—'}</div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="detail-item-label">Nơi đăng ký thường trú gốc</div>
                    <div className="detail-item-val">{resident.permanent_address || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Địa bàn quản lý</div>
                    <div className="detail-item-val">{resident.area}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Quan hệ với chủ hộ</div>
                    <div className="detail-item-val">{resident.relationship || '—'}</div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="detail-item-label">Địa chỉ tạm trú / cư trú hiện tại</div>
                    <div className="detail-item-val">{resident.address}</div>
                  </div>
                  {resident.room_number || resident.accommodation_name ? (
                    <>
                      <div>
                        <div className="detail-item-label">Số phòng</div>
                        <div className="detail-item-val">{resident.room_number || '—'}</div>
                      </div>
                      <div>
                        <div className="detail-item-label">Cơ sở lưu trú</div>
                        <div className="detail-item-val">{resident.accommodation_name || '—'}</div>
                      </div>
                    </>
                  ) : null}
                  {resident.ward || resident.province ? (
                    <>
                      <div>
                        <div className="detail-item-label">Phường / Xã</div>
                        <div className="detail-item-val">{resident.ward || '—'}</div>
                      </div>
                      <div>
                        <div className="detail-item-label">Tỉnh / Thành phố</div>
                        <div className="detail-item-val">{resident.province || '—'}</div>
                      </div>
                    </>
                  ) : null}
                  {resident.expected_stay_duration ? (
                    <div style={{ gridColumn: '1 / -1' }}>
                      <div className="detail-item-label">Thời gian dự kiến tạm trú tại CSLT</div>
                      <div className="detail-item-val">{resident.expected_stay_duration}</div>
                    </div>
                  ) : null}
                  {resident.actual_departure_date || resident.checkout_by ? (
                    <>
                      <div>
                        <div className="detail-item-label">Ngày đi thực tế</div>
                        <div className="detail-item-val">{formatDate(resident.actual_departure_date)}</div>
                      </div>
                      <div>
                        <div className="detail-item-label">Người checkout</div>
                        <div className="detail-item-val">{resident.checkout_by || '—'}</div>
                      </div>
                    </>
                  ) : null}
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="detail-item-label">Lý do tạm trú / cư trú</div>
                    <div className="detail-item-val">{resident.stay_reason || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Ngày đăng ký / bắt đầu</div>
                    <div className="detail-item-val">{formatDate(resident.registration_date)}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Ngày hết hạn</div>
                    <div className="detail-item-val">
                      {resident.expiry_date ? formatDate(resident.expiry_date) : 'Không thời hạn'}
                    </div>
                  </div>
                  {resident.notes ? (
                    <div style={{ gridColumn: '1 / -1' }}>
                      <div className="detail-item-label">Ghi chú</div>
                      <div className="detail-item-val" style={{ fontWeight: 500 }}>
                        {resident.notes}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="detail-grid">
                  <div>
                    <div className="detail-item-label">Họ và tên (theo hộ chiếu)</div>
                    <div className="detail-item-val">{resident.full_name}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Quốc tịch</div>
                    <div className="detail-item-val">{resident.nationality || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Ngày sinh / Tuổi / Giới tính</div>
                    <div className="detail-item-val">
                      {formatDate(resident.dob)} ({resident.age ?? '—'} tuổi) • {resident.gender}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Số điện thoại liên hệ</div>
                    <div className="detail-item-val">{resident.phone || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Số Hộ chiếu (Passport)</div>
                    <div className="detail-item-val">{resident.id_number}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Hạn Hộ chiếu</div>
                    <div className="detail-item-val">{formatDate(resident.passport_expiry_date)}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Loại giấy tờ nhập cảnh / cư trú</div>
                    <div className="detail-item-val">
                      {resident.entry_doc_type || resident.visa_type || '—'}
                      {resident.visa_number ? ` • Số: ${resident.visa_number}` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Ký hiệu thị thực</div>
                    <div className="detail-item-val">
                      {resident.visa_symbol ? (
                        <div>
                          <span className="badge badge-foreigner">{resident.visa_symbol}</span>
                          <div style={{ fontSize: 11.5, color: '#546858', fontWeight: 400, marginTop: 3 }}>
                            {VISA_SYMBOLS.find((s) => s.code === resident.visa_symbol)?.description || ''}
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">
                      Ngày cấp ({resident.entry_doc_type || 'Thẻ TT / Thị thực / Miễn TT'})
                    </div>
                    <div className="detail-item-val">{formatDate(resident.visa_issue_date)}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">
                      Thời hạn ({resident.entry_doc_type || 'Thẻ TT / Thị thực / Miễn TT'})
                    </div>
                    <div className="detail-item-val">{formatDate(resident.visa_expiry_date)}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Phân loại theo 04 Diện</div>
                    <div className="detail-item-val">{resident.foreigner_category || 'Chưa phân loại'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Giấy phép lao động (GPLĐ)</div>
                    <div className="detail-item-val">{resident.work_permit_status || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Nghề nghiệp</div>
                    <div className="detail-item-val">{resident.occupation || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Chức vụ</div>
                    <div className="detail-item-val">{resident.job_position || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Nơi làm việc / Học tập</div>
                    <div className="detail-item-val">{resident.workplace || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Địa chỉ nơi làm việc</div>
                    <div className="detail-item-val">{resident.workplace_address || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Ngày nhập cảnh</div>
                    <div className="detail-item-val">{formatDate(resident.entry_date)}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Cửa khẩu nhập cảnh</div>
                    <div className="detail-item-val">{resident.entry_port || '—'}</div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="detail-item-label">Mục đích nhập cảnh / lưu trú</div>
                    <div className="detail-item-val">
                      {resident.entry_purpose || resident.stay_reason || '—'}
                      {resident.entry_purpose && resident.stay_reason && resident.entry_purpose !== resident.stay_reason
                        ? ` (${resident.stay_reason})`
                        : ''}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Cơ sở lưu trú / Người bảo lãnh</div>
                    <div className="detail-item-val">
                      {resident.accommodation_name || resident.sponsor_name || resident.household_name || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Số phòng</div>
                    <div className="detail-item-val">{resident.room_number || '—'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Địa bàn quản lý</div>
                    <div className="detail-item-val">{resident.area}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Phường/xã • Tỉnh thành</div>
                    <div className="detail-item-val">
                      {[resident.ward, resident.province].filter(Boolean).join(', ') || '—'}
                    </div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="detail-item-label">Địa chỉ lưu trú chi tiết</div>
                    <div className="detail-item-val">{resident.address}</div>
                  </div>
                  {resident.expected_stay_duration ? (
                    <div style={{ gridColumn: '1 / -1' }}>
                      <div className="detail-item-label">Thời gian dự kiến tạm trú tại CSLT</div>
                      <div className="detail-item-val">{resident.expected_stay_duration}</div>
                    </div>
                  ) : null}
                  {resident.actual_departure_date || resident.checkout_by ? (
                    <>
                      <div>
                        <div className="detail-item-label">Ngày đi thực tế</div>
                        <div className="detail-item-val">{formatDate(resident.actual_departure_date)}</div>
                      </div>
                      <div>
                        <div className="detail-item-label">Người checkout</div>
                        <div className="detail-item-val">{resident.checkout_by || '—'}</div>
                      </div>
                    </>
                  ) : null}
                  <div>
                    <div className="detail-item-label">Ngày nhập máy</div>
                    <div className="detail-item-val">
                      {resident.system_entry_date ? formatDate(resident.system_entry_date) : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Ngày đến / Hạn tạm trú tại địa bàn</div>
                    <div className="detail-item-val">
                      {formatDate(resident.registration_date)} →{' '}
                      {resident.expiry_date ? formatDate(resident.expiry_date) : 'Đang cư trú'}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Trạng thái khai báo</div>
                    <div className="detail-item-val">{resident.declaration_status || 'Đã khai báo'}</div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="detail-item-label">Số ngày cư trú &amp; Phân nhóm thời hạn (từ Ngày nhập máy)</div>
                    <div
                      className="detail-item-val"
                      style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 4 }}
                    >
                      {resident.stay_duration_days !== null && resident.stay_duration_days !== undefined ? (
                        <>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                            <span>1) Số ngày cư trú:</span>
                            <span style={{ color: '#1B5E20', fontWeight: 700, fontSize: 14.5 }}>
                              {resident.stay_duration_days} ngày
                            </span>
                            {(resident.is_stay_60_plus || Number(resident.stay_duration_days) >= 60) ? (
                              <span className="badge badge-danger" style={{ fontWeight: 700 }}>
                                ≥ 60 ngày
                              </span>
                            ) : null}
                            <span>({resident.stay_duration_ymd_label})</span>
                            {resident.stay_duration_group_label ? (
                              <span className="badge badge-warning">{resident.stay_duration_group_label}</span>
                            ) : null}
                          </div>
                          <div style={{ fontSize: 12.5, color: '#455a49', fontWeight: 400 }}>
                            Mốc tính: <strong>{formatDate(resident.stay_duration_start)}</strong> →{' '}
                            <strong>{formatDate(resident.stay_duration_end)}</strong>
                            {resident.stay_duration_end_kind === 'actual_departure'
                              ? ' (Ngày đi thực tế)'
                              : resident.stay_duration_end_kind === 'expected_stay'
                              ? ' (Thời gian dự kiến tạm trú tại CSLT)'
                              : resident.stay_duration_used_today
                              ? ' (Hôm nay)'
                              : ' (Hạn tạm trú)'}
                          </div>
                          {resident.stay_duration_elapsed_days !== null &&
                          resident.stay_duration_elapsed_days !== undefined ? (
                            <div style={{ fontSize: 12.5, color: '#2b4731', fontWeight: 500 }}>
                              2) Số ngày đã ở thực tế (từ Ngày nhập máy đến hôm nay):{' '}
                              <strong>{resident.stay_duration_elapsed_days} ngày</strong>
                            </div>
                          ) : null}
                        </>
                      ) : (
                        'Chưa đủ dữ liệu ngày'
                      )}
                    </div>
                  </div>
                  {resident.notes ? (
                    <div style={{ gridColumn: '1 / -1' }}>
                      <div className="detail-item-label">Ghi chú</div>
                      <div className="detail-item-val" style={{ fontWeight: 500 }}>
                        {resident.notes}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}

              <div
                className="card"
                style={{ padding: 14, marginBottom: 16, background: '#f8fbf8', borderColor: '#d9e4d9' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    marginBottom: resident.has_children && resident.children?.length ? 10 : 0,
                  }}
                >
                  <strong style={{ color: '#1B5E20', fontSize: 13.5 }}>Trẻ em ở cùng</strong>
                  {resident.has_children ? (
                    <span className="badge badge-valid">
                      Có {resident.children_count || resident.children?.length || 0} trẻ em ở cùng
                    </span>
                  ) : (
                    <span className="badge badge-neutral">Không có trẻ em ở cùng</span>
                  )}
                </div>

                {resident.has_children && resident.children && resident.children.length > 0 ? (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>STT</th>
                          <th>Họ tên trẻ em</th>
                          <th>Ngày sinh / Tuổi</th>
                          <th>Giới tính</th>
                          <th>Quốc tịch</th>
                          <th>Quan hệ / Ghi chú</th>
                        </tr>
                      </thead>
                      <tbody>
                        {resident.children.map((c, idx) => (
                          <tr key={idx}>
                            <td>{idx + 1}</td>
                            <td style={{ fontWeight: 600, color: '#1B5E20' }}>{c.full_name}</td>
                            <td>
                              {c.dob ? formatDate(c.dob) : '—'}
                              {c.age !== undefined && c.age !== '' ? ` (${c.age} tuổi)` : ''}
                            </td>
                            <td>{c.gender || '—'}</td>
                            <td>
                              <span className="badge badge-type">{c.nationality || 'Chưa rõ'}</span>
                            </td>
                            <td>{c.relationship_note || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>

              <h4 style={{ margin: '0 0 8px', color: '#1B5E20', fontSize: 14 }}>
                Dòng thời gian biến động cư trú ({events.length})
              </h4>
              {events.length === 0 ? (
                <div style={{ color: '#647868', fontSize: 13 }}>Chưa có lịch sử biến động.</div>
              ) : (
                <div className="timeline">
                  {events.map((ev) => (
                    <div key={ev.id} className="timeline-item">
                      <span
                        className={`timeline-dot ${
                          ev.event_type === 'Tạm vắng' || ev.event_type === 'Chuyển đi' ? 'warning' : ''
                        }`}
                      />
                      <div className="timeline-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ color: '#1B5E20', fontSize: 13 }}>{ev.event_type}</strong>
                          <span style={{ fontSize: 12, color: '#647868' }}>{formatDate(ev.event_date)}</span>
                        </div>
                        <div style={{ fontSize: 13, marginTop: 4, color: '#27392a' }}>{ev.description}</div>
                        {ev.new_expiry ? (
                          <div style={{ fontSize: 12, color: '#546858', marginTop: 3 }}>
                            Thời hạn: {ev.previous_expiry ? formatDate(ev.previous_expiry) : '—'} →{' '}
                            <strong>{formatDate(ev.new_expiry)}</strong>
                          </div>
                        ) : null}
                        <div style={{ fontSize: 11.5, color: '#647868', marginTop: 4 }}>
                          Thực hiện bởi: {ev.performed_by_name || 'Hệ thống'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>

        {resident ? (
          <div className="drawer-footer">
            {canDelete ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={handleDelete} disabled={submitting}>
                <Trash2 size={14} /> Xóa hồ sơ
              </button>
            ) : null}

            {canRenew ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setMode(mode === 'status' ? 'view' : 'status')}
                >
                  <RefreshCw size={14} /> Đổi trạng thái
                </button>
                <button
                  type="button"
                  className="btn btn-accent btn-sm"
                  onClick={() => setMode(mode === 'renew' ? 'view' : 'renew')}
                >
                  <CalendarPlus size={14} /> Gia hạn
                </button>
              </>
            ) : null}

            {canEdit ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onEdit(resident)}
              >
                <Edit3 size={14} /> Chỉnh sửa
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
