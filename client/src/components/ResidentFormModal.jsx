import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import Modal from './Modal.jsx';
import DateInput from './DateInput.jsx';
import VisaSymbolSelect from './VisaSymbolSelect.jsx';
import { apiRequest } from '../api/client.js';
import {
  DECLARATION_STATUSES,
  ENTRY_DOC_TYPES,
  FOREIGNER_CATEGORIES,
  FOREIGNER_RESIDENCE_TYPES,
  inferForeignerCategory,
  RELATIONSHIPS,
  RESIDENCE_STATUSES,
  RESIDENCE_TYPES,
  WORK_PERMIT_STATUSES,
} from '../utils/constants.js';
import {
  addDaysToIso,
  calcAgeFromIso,
  computeForeignerStayDurationClient,
  formatDate,
  getEditableAreas,
  getTodayIso,
} from '../utils/format.js';

export default function ResidentFormModal({
  user,
  areas = [],
  resident = null,
  defaultHousehold = null,
  defaultSubjectType = 'vietnamese',
  defaultForeignerCategory = '',
  households = [],
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(resident?.id);
  const editableAreas = getEditableAreas(user, areas);

  const initialSubject = resident?.subject_type ?? defaultSubjectType ?? 'vietnamese';

  const [form, setForm] = useState({
    subject_type: initialSubject,
    household_id: resident?.household_id ? String(resident.household_id) : defaultHousehold?.id ? String(defaultHousehold.id) : '',
    full_name: resident?.full_name ?? '',
    dob: resident?.dob ?? '1995-01-01',
    gender: resident?.gender ?? 'Nam',
    id_type: resident?.id_type ?? (initialSubject === 'foreigner' ? 'Hộ chiếu' : 'CCCD'),
    id_number: resident?.id_number ?? '',
    phone: resident?.phone ?? '',
    area_id: resident?.area_id
      ? String(resident.area_id)
      : defaultHousehold?.area_id
      ? String(defaultHousehold.area_id)
      : editableAreas[0]?.id
      ? String(editableAreas[0].id)
      : '',
    address: resident?.address ?? defaultHousehold?.address ?? '',
    residence_type: resident?.residence_type ?? (initialSubject === 'foreigner' ? 'Tạm trú' : 'Tạm trú'),
    residence_status: resident?.residence_status ?? 'Đang cư trú',
    registration_date: resident?.registration_date ?? getTodayIso(),
    expiry_date:
      resident?.expiry_date ?? (isEdit ? '' : addDaysToIso(getTodayIso(), 180)),
    notes: resident?.notes ?? '',

    // Trường Công dân Việt Nam
    hometown: resident?.hometown ?? '',
    permanent_address: resident?.permanent_address ?? '',
    occupation: resident?.occupation ?? '',
    relationship: resident?.relationship ?? 'Thành viên',
    stay_reason: resident?.stay_reason ?? '',

    // Trường Người nước ngoài
    nationality: resident?.nationality && resident.nationality !== 'Việt Nam' ? resident.nationality : '',
    passport_expiry_date: resident?.passport_expiry_date ?? '',
    entry_doc_type: resident?.entry_doc_type || 'Thị thực',
    visa_type: resident?.visa_type ?? '',
    visa_symbol: resident?.visa_symbol ?? '',
    visa_number: resident?.visa_number ?? '',
    visa_issue_date: resident?.visa_issue_date ?? '',
    visa_expiry_date: resident?.visa_expiry_date ?? '',
    entry_date: resident?.entry_date ?? getTodayIso(),
    entry_port: resident?.entry_port ?? 'Sân bay Nội Bài',
    sponsor_name: resident?.sponsor_name ?? defaultHousehold?.name ?? '',
    sponsor_phone: resident?.sponsor_phone ?? defaultHousehold?.head_phone ?? '',
    declaration_status: resident?.declaration_status ?? 'Đã khai báo',
    job_position: resident?.job_position ?? '',
    workplace: resident?.workplace ?? '',
    workplace_address: resident?.workplace_address ?? '',
    work_permit_status: resident?.work_permit_status ?? '',
    foreigner_category: resident?.foreigner_category || defaultForeignerCategory || 'Diện 4',

    // Trẻ em ở cùng (áp dụng cho cả VN và Người nước ngoài)
    has_children: Boolean(resident?.has_children),
    children_count:
      resident?.children_count ?? (Array.isArray(resident?.children) ? resident.children.length : 0),
    children: (Array.isArray(resident?.children) ? resident.children : []).map((c) => ({
      full_name: c.full_name || '',
      dob: c.dob || '',
      age: c.age ?? '',
      gender: c.gender || 'Nam',
      nationality: c.nationality || '',
      relationship_note: c.relationship_note || '',
    })),
  });
  const [categoryTouched, setCategoryTouched] = useState(Boolean(resident?.foreigner_category || defaultForeignerCategory));

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const initialSnapshotRef = useRef(JSON.stringify(form));

  const handleRequestClose = () => {
    if (saving) return;
    if (JSON.stringify(form) !== initialSnapshotRef.current) {
      if (!window.confirm('Bạn đã nhập dữ liệu nhưng chưa lưu. Bạn có chắc chắn muốn đóng form này?')) {
        return;
      }
    }
    onClose();
  };

  const isForeigner = form.subject_type === 'foreigner';
  const stayDuration = isForeigner ? computeForeignerStayDurationClient(form) : null;

  const makeBlankChild = (subjectType, parentNationality) => ({
    full_name: '',
    dob: '',
    age: '',
    gender: 'Nam',
    nationality: subjectType === 'foreigner' ? parentNationality || '' : 'Việt Nam',
    relationship_note: 'Con',
  });

  const handleToggleChildren = (hasKids) => {
    setForm((prev) => {
      if (!hasKids) {
        return { ...prev, has_children: false, children_count: 0, children: [] };
      }
      const nextList =
        prev.children.length > 0
          ? prev.children
          : [makeBlankChild(prev.subject_type, prev.nationality)];
      return {
        ...prev,
        has_children: true,
        children_count: Math.max(1, Number(prev.children_count || 0), nextList.length),
        children: nextList,
      };
    });
  };

  const handleChildrenCountChange = (val) => {
    const num = Math.max(0, Math.min(30, Number(val || 0)));
    setForm((prev) => {
      const nextList = [...prev.children];
      while (nextList.length < num) {
        nextList.push(makeBlankChild(prev.subject_type, prev.nationality));
      }
      if (nextList.length > num && num > 0) {
        nextList.length = num;
      }
      return {
        ...prev,
        children_count: num,
        children: nextList,
      };
    });
  };

  const updateChildRow = (idx, patch) => {
    setForm((prev) => ({
      ...prev,
      children: prev.children.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }));
  };

  const addChildRow = () => {
    setForm((prev) => {
      const next = [...prev.children, makeBlankChild(prev.subject_type, prev.nationality)];
      return {
        ...prev,
        has_children: true,
        children_count: Math.max(next.length, Number(prev.children_count || 0)),
        children: next,
      };
    });
  };

  const removeChildRow = (idx) => {
    setForm((prev) => {
      const next = prev.children.filter((_, i) => i !== idx);
      return {
        ...prev,
        children: next,
        children_count: next.length,
      };
    });
  };

  useEffect(() => {
    if (!isEdit && form.residence_type === 'Thường trú' && !isForeigner) {
      setForm((prev) => ({ ...prev, expiry_date: '' }));
    } else if (!isEdit && (isForeigner || form.residence_type !== 'Thường trú') && !form.expiry_date) {
      const days = form.residence_type === 'Lưu trú' ? 30 : 180;
      setForm((prev) => ({ ...prev, expiry_date: addDaysToIso(getTodayIso(), days) }));
    }
  }, [form.residence_type, isForeigner, isEdit]);

  const handleSubjectSwitch = (nextType) => {
    setForm((prev) => ({
      ...prev,
      subject_type: nextType,
      id_type: nextType === 'foreigner' ? 'Hộ chiếu' : 'CCCD',
      residence_type:
        nextType === 'foreigner' && prev.residence_type === 'Thường trú' ? 'Tạm trú' : prev.residence_type,
      expiry_date:
        nextType === 'foreigner' && !prev.expiry_date
          ? addDaysToIso(getTodayIso(), 90)
          : prev.expiry_date,
    }));
  };

  const handleHouseholdChange = (hhId) => {
    const found = households.find((h) => String(h.id) === String(hhId));
    setForm((prev) => ({
      ...prev,
      household_id: hhId,
      area_id: found ? String(found.area_id) : prev.area_id,
      address: found ? found.address : prev.address,
      sponsor_name:
        prev.subject_type === 'foreigner' && found && !prev.sponsor_name ? found.name : prev.sponsor_name,
      sponsor_phone:
        prev.subject_type === 'foreigner' && found && !prev.sponsor_phone
          ? found.head_phone || ''
          : prev.sponsor_phone,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        ...form,
        area_id: Number(form.area_id),
        household_id: form.household_id ? Number(form.household_id) : null,
        expiry_date: form.expiry_date || null,
        passport_expiry_date: form.passport_expiry_date || null,
        visa_issue_date: form.visa_issue_date || null,
        visa_expiry_date: form.visa_expiry_date || null,
        entry_date: form.entry_date || null,
        visa_type:
          form.entry_doc_type === 'Thẻ tạm trú'
            ? 'Thẻ tạm trú (TRC)'
            : form.entry_doc_type === 'Miễn thị thực'
            ? 'Miễn thị thực'
            : form.visa_symbol
            ? `Thị thực ${form.visa_symbol}`
            : form.visa_type || 'Thị thực',
        has_children: Boolean(form.has_children),
        children_count: form.has_children
          ? Number(form.children_count || form.children.length || 0)
          : 0,
        children: form.has_children ? form.children : [],
      };
      if (isEdit) {
        await apiRequest(`/residents/${resident.id}`, { method: 'PUT', body: payload });
      } else {
        await apiRequest('/residents', { method: 'POST', body: payload });
      }
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? `Chỉnh sửa hồ sơ: ${resident.full_name}` : 'Thêm mới hồ sơ cư trú'}
      onClose={handleRequestClose}
      closeOnBackdrop={false}
      closeOnEscape={false}
      maxWidth={840}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={handleRequestClose}>
            Hủy bỏ
          </button>
          <button type="submit" form="resident-form" className="btn btn-primary" disabled={saving}>
            {saving ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Lưu hồ sơ cư trú'}
          </button>
        </>
      }
    >
      {error ? <div className="alert-box alert-error">{error}</div> : null}

      <div style={{ marginBottom: 16 }}>
        <div className="form-label" style={{ marginBottom: 6 }}>
          Phân loại đối tượng cư trú *
        </div>
        <div className="tab-pills">
          <button
            type="button"
            className={`tab-pill ${!isForeigner ? 'active' : ''}`}
            onClick={() => handleSubjectSwitch('vietnamese')}
          >
            Công dân Việt Nam
          </button>
          <button
            type="button"
            className={`tab-pill ${isForeigner ? 'active' : ''}`}
            onClick={() => handleSubjectSwitch('foreigner')}
          >
            Người nước ngoài
          </button>
        </div>
      </div>

      <form id="resident-form" onSubmit={handleSubmit} className="form-grid">
        {!isForeigner ? (
          <>
            <div className="form-field">
              <label className="form-label">Họ và tên *</label>
              <input
                className="input"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Ví dụ: Nguyễn Văn Minh"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày sinh (dd/mm/yyyy) *</label>
              <DateInput
                required
                value={form.dob}
                onChange={(iso) => setForm({ ...form, dob: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Giới tính</label>
              <select
                className="select"
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
              >
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
                <option value="Khác">Khác</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Số CCCD (12 số) *</label>
              <input
                className="input"
                required
                value={form.id_number}
                onChange={(e) => setForm({ ...form, id_number: e.target.value })}
                placeholder="Nhập 12 chữ số CCCD"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Quê quán</label>
              <input
                className="input"
                value={form.hometown}
                onChange={(e) => setForm({ ...form, hometown: e.target.value })}
                placeholder="Xã/Phường, Huyện/TP, Tỉnh"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Số điện thoại</label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="09xxxxxxxx"
              />
            </div>

            <div className="form-field full">
              <label className="form-label">Nơi đăng ký thường trú gốc</label>
              <input
                className="input"
                value={form.permanent_address}
                onChange={(e) => setForm({ ...form, permanent_address: e.target.value })}
                placeholder="Địa chỉ thường trú ghi trên CCCD / Cơ sở dữ liệu quốc gia"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Nghề nghiệp</label>
              <input
                className="input"
                value={form.occupation}
                onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                placeholder="Công nhân, Sinh viên, Kinh doanh..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Loại hình cư trú *</label>
              <select
                className="select"
                value={form.residence_type}
                onChange={(e) => setForm({ ...form, residence_type: e.target.value })}
              >
                {RESIDENCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Địa bàn quản lý *</label>
              <select
                className="select"
                required
                value={form.area_id}
                onChange={(e) => setForm({ ...form, area_id: e.target.value })}
              >
                {editableAreas.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Hộ gia đình / Cơ sở lưu trú hiện tại</label>
              <select
                className="select"
                value={form.household_id}
                onChange={(e) => handleHouseholdChange(e.target.value)}
              >
                <option value="">-- Không gắn hộ / Địa chỉ riêng --</option>
                {households.map((h) => (
                  <option key={h.id} value={String(h.id)}>
                    [{h.code}] {h.name} ({h.area})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field full">
              <label className="form-label">Địa chỉ tạm trú / cư trú hiện tại *</label>
              <input
                className="input"
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Số nhà, ngõ, đường, tổ dân phố..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Quan hệ với chủ hộ</label>
              <select
                className="select"
                value={form.relationship}
                onChange={(e) => setForm({ ...form, relationship: e.target.value })}
              >
                {RELATIONSHIPS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Trạng thái cư trú</label>
              <select
                className="select"
                value={form.residence_status}
                onChange={(e) => setForm({ ...form, residence_status: e.target.value })}
              >
                {RESIDENCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field full">
              <label className="form-label">Lý do tạm trú / cư trú</label>
              <input
                className="input"
                value={form.stay_reason}
                onChange={(e) => setForm({ ...form, stay_reason: e.target.value })}
                placeholder="Ví dụ: Học tập, Làm việc tại KCN, Ở cùng người thân..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày đăng ký / bắt đầu *</label>
              <DateInput
                required
                value={form.registration_date}
                onChange={(iso) => setForm({ ...form, registration_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">
                Ngày hết hạn {form.residence_type === 'Thường trú' ? '(Để trống nếu không thời hạn)' : ''}
              </label>
              <DateInput
                value={form.expiry_date || ''}
                onChange={(iso) => setForm({ ...form, expiry_date: iso })}
              />
            </div>
          </>
        ) : (
          <>
            <div className="form-field">
              <label className="form-label">Họ và tên (theo hộ chiếu) *</label>
              <input
                className="input"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Ví dụ: Kenji Takahashi"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Quốc tịch *</label>
              <input
                className="input"
                required
                value={form.nationality}
                onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                placeholder="Ví dụ: Nhật Bản, Hàn Quốc, Trung Quốc..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày sinh (dd/mm/yyyy) *</label>
              <DateInput
                required
                value={form.dob}
                onChange={(iso) => setForm({ ...form, dob: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Giới tính</label>
              <select
                className="select"
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
              >
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
                <option value="Khác">Khác</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Số hộ chiếu (Passport) *</label>
              <input
                className="input"
                required
                value={form.id_number}
                onChange={(e) => setForm({ ...form, id_number: e.target.value })}
                placeholder="Số hộ chiếu"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày hết hạn hộ chiếu</label>
              <DateInput
                value={form.passport_expiry_date || ''}
                onChange={(iso) => setForm({ ...form, passport_expiry_date: iso })}
              />
            </div>

            <div
              className="form-field full"
              style={{
                background: '#f8fbf8',
                border: '1px solid #cfe0cf',
                borderRadius: 10,
                padding: 14,
              }}
            >
              <div style={{ fontWeight: 700, color: '#1B5E20', fontSize: 13.5, marginBottom: 10 }}>
                Giấy tờ nhập cảnh / cư trú (Thẻ tạm trú / Thị thực / Miễn thị thực)
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">Loại giấy tờ nhập cảnh / cư trú *</label>
                  <select
                    className="select"
                    value={form.entry_doc_type}
                    onChange={(e) => {
                      const nextDoc = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        entry_doc_type: nextDoc,
                        foreigner_category: categoryTouched
                          ? prev.foreigner_category
                          : inferForeignerCategory({
                              entry_doc_type: nextDoc,
                              visa_symbol: prev.visa_symbol,
                              visa_type: prev.visa_type,
                              residence_type: prev.residence_type,
                              sponsor_name: prev.sponsor_name,
                              stay_reason: prev.stay_reason,
                            }),
                      }));
                    }}
                  >
                    {ENTRY_DOC_TYPES.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label">
                    Số {form.entry_doc_type || 'Thẻ tạm trú / Thị thực / Miễn thị thực'}
                  </label>
                  <input
                    className="input"
                    value={form.visa_number}
                    onChange={(e) => setForm({ ...form, visa_number: e.target.value })}
                    placeholder="Ví dụ: VN-LD2-90112 hoặc TRC-KR-22841"
                  />
                </div>

                <div className="form-field full">
                  <label className="form-label">Ký hiệu thị thực (26 ký hiệu chuẩn)</label>
                  <VisaSymbolSelect
                    value={form.visa_symbol}
                    onChange={(sym) =>
                      setForm((prev) => ({
                        ...prev,
                        visa_symbol: sym,
                        foreigner_category: categoryTouched
                          ? prev.foreigner_category
                          : inferForeignerCategory({
                              entry_doc_type: prev.entry_doc_type,
                              visa_symbol: sym,
                              visa_type: prev.visa_type,
                              residence_type: prev.residence_type,
                              sponsor_name: prev.sponsor_name,
                              stay_reason: prev.stay_reason,
                            }),
                      }))
                    }
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">
                    Ngày cấp ({form.entry_doc_type || 'Thẻ TT / Thị thực / Miễn TT'})
                  </label>
                  <DateInput
                    value={form.visa_issue_date || ''}
                    onChange={(iso) => setForm({ ...form, visa_issue_date: iso })}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">
                    Thời hạn / Ngày hết hạn ({form.entry_doc_type || 'Thẻ TT / Thị thực / Miễn TT'})
                  </label>
                  <DateInput
                    value={form.visa_expiry_date || ''}
                    onChange={(iso) => setForm({ ...form, visa_expiry_date: iso })}
                  />
                </div>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Ngày nhập cảnh</label>
              <DateInput
                value={form.entry_date || ''}
                onChange={(iso) => setForm({ ...form, entry_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Cửa khẩu nhập cảnh</label>
              <input
                className="input"
                value={form.entry_port}
                onChange={(e) => setForm({ ...form, entry_port: e.target.value })}
                placeholder="Sân bay Nội Bài, Cửa khẩu Hữu Nghị..."
              />
            </div>

            <div className="form-field full">
              <label className="form-label">Phân loại theo 04 Diện quản lý (Tầng 4) *</label>
              <select
                className="select"
                value={form.foreigner_category}
                onChange={(e) => {
                  setCategoryTouched(true);
                  setForm({ ...form, foreigner_category: e.target.value });
                }}
              >
                {FOREIGNER_CATEGORIES.map((cat) => (
                  <option key={cat.code} value={cat.code}>
                    {cat.code}: {cat.shortTitle}
                  </option>
                ))}
              </select>
              <div style={{ fontSize: 11.5, color: '#546858', marginTop: 4 }}>
                {FOREIGNER_CATEGORIES.find((c) => c.code === form.foreigner_category)?.description}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Nghề nghiệp</label>
              <input
                className="input"
                value={form.occupation}
                onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                placeholder="Kỹ sư, Giảng viên, Sinh viên, Lao động..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Chức vụ</label>
              <input
                className="input"
                value={form.job_position}
                onChange={(e) => setForm({ ...form, job_position: e.target.value })}
                placeholder="Chuyên gia, Quản lý, Nhân viên, Thực tập sinh..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Nơi làm việc / Học tập</label>
              <input
                className="input"
                value={form.workplace}
                onChange={(e) => setForm({ ...form, workplace: e.target.value })}
                placeholder="Tên công ty, nhà máy, trường học..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Giấy phép lao động (GPLĐ)</label>
              <select
                className="select"
                value={form.work_permit_status}
                onChange={(e) => setForm({ ...form, work_permit_status: e.target.value })}
              >
                <option value="">-- Chọn tình trạng GPLĐ --</option>
                {WORK_PERMIT_STATUSES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field full">
              <label className="form-label">Địa chỉ nơi làm việc</label>
              <input
                className="input"
                value={form.workplace_address}
                onChange={(e) => setForm({ ...form, workplace_address: e.target.value })}
                placeholder="Số nhà, đường, KCN, phường/xã nơi làm việc..."
              />
            </div>

            <div className="form-field full">
              <label className="form-label">Mục đích nhập cảnh / lưu trú</label>
              <input
                className="input"
                value={form.stay_reason}
                onChange={(e) => setForm({ ...form, stay_reason: e.target.value })}
                placeholder="Ví dụ: Chuyên gia làm việc, Giảng dạy, Du lịch, Học tập..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Cơ sở lưu trú (trong hệ thống)</label>
              <select
                className="select"
                value={form.household_id}
                onChange={(e) => handleHouseholdChange(e.target.value)}
              >
                <option value="">-- Chọn cơ sở lưu trú --</option>
                {households.map((h) => (
                  <option key={h.id} value={String(h.id)}>
                    [{h.code}] {h.name} ({h.area})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Địa bàn quản lý *</label>
              <select
                className="select"
                required
                value={form.area_id}
                onChange={(e) => setForm({ ...form, area_id: e.target.value })}
              >
                {editableAreas.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Cơ sở lưu trú / Người bảo lãnh</label>
              <input
                className="input"
                value={form.sponsor_name}
                onChange={(e) => setForm({ ...form, sponsor_name: e.target.value })}
                placeholder="Tên khách sạn, công ty hoặc người bảo lãnh"
              />
            </div>

            <div className="form-field">
              <label className="form-label">SĐT liên hệ (khách / bảo lãnh)</label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Số điện thoại liên hệ"
              />
            </div>

            <div className="form-field full">
              <label className="form-label">Địa chỉ lưu trú chi tiết *</label>
              <input
                className="input"
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Số phòng, số nhà, tên cơ sở, tổ dân phố..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Loại hình cư trú *</label>
              <select
                className="select"
                value={form.residence_type}
                onChange={(e) => setForm({ ...form, residence_type: e.target.value })}
              >
                {FOREIGNER_RESIDENCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Trạng thái khai báo</label>
              <select
                className="select"
                value={form.declaration_status}
                onChange={(e) => setForm({ ...form, declaration_status: e.target.value })}
              >
                {DECLARATION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Ngày đến *</label>
              <DateInput
                required
                value={form.registration_date}
                onChange={(iso) => setForm({ ...form, registration_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Ngày hết hạn khai báo tạm trú tại địa bàn *</label>
              <DateInput
                required
                value={form.expiry_date || ''}
                onChange={(iso) => setForm({ ...form, expiry_date: iso })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Trạng thái cư trú</label>
              <select
                className="select"
                value={form.residence_status}
                onChange={(e) => setForm({ ...form, residence_status: e.target.value })}
              >
                {RESIDENCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div
              className="form-field full"
              style={{
                background: '#fffdf5',
                border: '1px solid #f7d97e',
                borderRadius: 10,
                padding: '10px 14px',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: '#9a5b00', marginBottom: 4 }}>
                Tự động tính thời gian cư trú (Người nước ngoài)
              </div>
              {stayDuration ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontSize: 13 }}>
                  <span>
                    Tổng số ngày: <strong style={{ color: '#1B5E20', fontSize: 15 }}>{stayDuration.days} ngày</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Quy đổi: <strong>{stayDuration.ymd.fullLabel}</strong>
                  </span>
                  <span>•</span>
                  <span className="badge badge-warning">
                    {stayDuration.group?.label}
                  </span>
                  <div style={{ width: '100%', fontSize: 11.5, color: '#647868' }}>
                    Tính từ {formatDate(stayDuration.startIso)} đến {formatDate(stayDuration.endIso)}
                    {stayDuration.usedToday ? ' (tính đến ngày hiện tại)' : ''}
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: '#647868' }}>
                  Nhập Ngày đến / Ngày nhập cảnh và Ngày hết hạn tạm trú để tự động tính số ngày cư trú.
                </div>
              )}
            </div>
          </>
        )}

        <div
          className="form-field full"
          style={{
            background: '#f8fbf8',
            border: '1px solid #cfe0cf',
            borderRadius: 10,
            padding: 14,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <label className="form-label" style={{ margin: 0, fontSize: 13.5, color: '#1B5E20' }}>
              Trẻ em ở cùng (kèm Quốc tịch)
            </label>
            <div className="tab-pills">
              <button
                type="button"
                className={`tab-pill ${!form.has_children ? 'active' : ''}`}
                onClick={() => handleToggleChildren(false)}
              >
                Không có trẻ em ở cùng
              </button>
              <button
                type="button"
                className={`tab-pill ${form.has_children ? 'active' : ''}`}
                onClick={() => handleToggleChildren(true)}
              >
                Có trẻ em ở cùng
              </button>
            </div>
          </div>

          {form.has_children ? (
            <div style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
                <div style={{ width: 170 }}>
                  <label className="form-label">Số lượng trẻ em</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    className="input"
                    value={form.children_count}
                    onChange={(e) => handleChildrenCountChange(e.target.value)}
                  />
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addChildRow}>
                  <Plus size={14} /> Thêm trẻ em
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {form.children.map((child, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #d9e4d9',
                      borderRadius: 8,
                      padding: 10,
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                      gap: 8,
                      alignItems: 'end',
                    }}
                  >
                    <div>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Họ tên trẻ em #{idx + 1} *
                      </label>
                      <input
                        className="input"
                        value={child.full_name}
                        onChange={(e) => updateChildRow(idx, { full_name: e.target.value })}
                        placeholder="Họ và tên trẻ em..."
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Ngày sinh (dd/mm/yyyy)
                      </label>
                      <DateInput
                        value={child.dob}
                        onChange={(iso) =>
                          updateChildRow(idx, {
                            dob: iso,
                            age: iso ? calcAgeFromIso(iso) : child.age,
                          })
                        }
                      />
                    </div>
                    <div style={{ maxWidth: 95 }}>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Tuổi
                      </label>
                      <input
                        className="input"
                        value={child.age}
                        onChange={(e) => updateChildRow(idx, { age: e.target.value })}
                        placeholder="VD: 6"
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Giới tính
                      </label>
                      <select
                        className="select"
                        value={child.gender}
                        onChange={(e) => updateChildRow(idx, { gender: e.target.value })}
                      >
                        <option value="Nam">Nam</option>
                        <option value="Nữ">Nữ</option>
                        <option value="Khác">Khác</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Quốc tịch trẻ em *
                      </label>
                      <input
                        className="input"
                        value={child.nationality}
                        onChange={(e) => updateChildRow(idx, { nationality: e.target.value })}
                        placeholder="VD: Việt Nam, Hàn Quốc..."
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 11.5 }}>
                        Quan hệ / Ghi chú
                      </label>
                      <input
                        className="input"
                        value={child.relationship_note}
                        onChange={(e) => updateChildRow(idx, { relationship_note: e.target.value })}
                        placeholder="Con ruột, cháu..."
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-danger btn-icon"
                        onClick={() => removeChildRow(idx)}
                        title="Xóa trẻ em này"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="form-field full">
          <label className="form-label">Ghi chú hành chính</label>
          <textarea
            className="textarea"
            rows={2}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Thông tin bổ sung (số phòng, giấy tờ kèm theo...)"
          />
        </div>
      </form>
    </Modal>
  );
}
