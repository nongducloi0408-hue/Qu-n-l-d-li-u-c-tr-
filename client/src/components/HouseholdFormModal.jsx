import React, { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import Modal from './Modal.jsx';
import DateInput from './DateInput.jsx';
import { apiRequest } from '../api/client.js';
import { HOUSEHOLD_TYPES } from '../utils/constants.js';
import { getEditableAreas } from '../utils/format.js';
import { validateHouseholdRecord } from '../utils/validation.js';

export default function HouseholdFormModal({ user, areas = [], household = null, onClose, onSaved }) {
  const isEdit = Boolean(household?.id);
  const editableAreas = getEditableAreas(user, areas);

  const typeOptions =
    household?.type && !HOUSEHOLD_TYPES.includes(household.type)
      ? [household.type, ...HOUSEHOLD_TYPES]
      : HOUSEHOLD_TYPES;

  const initialChildren = Array.isArray(household?.children) ? household.children : [];

  const [form, setForm] = useState({
    code: household?.code ?? '',
    name: household?.name ?? '',
    type: household?.type ?? 'Hộ gia đình',
    head_name: household?.head_name ?? '',
    head_phone: household?.head_phone ?? '',
    area_id: household?.area_id
      ? String(household.area_id)
      : editableAreas[0]?.id
      ? String(editableAreas[0].id)
      : '',
    address: household?.address ?? '',
    capacity: household?.capacity ?? '',
    management_unit: household?.management_unit ?? '',
    registered_date: household?.registered_date ?? '',
    locked_date: household?.locked_date ?? '',
    status: household?.status ?? 'Đang hoạt động',
    has_children: Boolean(household?.has_children),
    children_count: household?.children_count ?? initialChildren.length ?? 0,
    children: initialChildren.map((c) => ({
      full_name: c.full_name || '',
      dob: c.dob || '',
      id_number: c.id_number || '',
    })),
    notes: household?.notes ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const initialSnapshotRef = useRef(JSON.stringify(form));

  const handleRequestClose = () => {
    if (saving) return;
    if (JSON.stringify(form) !== initialSnapshotRef.current) {
      if (!window.confirm('Bạn đã nhập thông tin nhưng chưa lưu. Bạn có chắc chắn muốn đóng form này?')) {
        return;
      }
    }
    onClose();
  };

  const handleToggleChildren = (hasKids) => {
    setForm((prev) => {
      if (!hasKids) {
        return { ...prev, has_children: false, children_count: 0, children: [] };
      }
      const nextList =
        prev.children.length > 0
          ? prev.children
          : [{ full_name: '', dob: '', id_number: '' }];
      return {
        ...prev,
        has_children: true,
        children_count: Math.max(1, prev.children_count || nextList.length),
        children: nextList,
      };
    });
  };

  const handleChildrenCountChange = (val) => {
    const num = Math.max(0, Math.min(30, Number(val || 0)));
    setForm((prev) => {
      const nextList = [...prev.children];
      while (nextList.length < num) {
        nextList.push({ full_name: '', dob: '', id_number: '' });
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

  const updateChildRow = (idx, field, value) => {
    setForm((prev) => {
      const next = prev.children.map((c, i) => (i === idx ? { ...c, [field]: value } : c));
      return { ...prev, children: next };
    });
  };

  const addChildRow = () => {
    setForm((prev) => {
      const next = [...prev.children, { full_name: '', dob: '', id_number: '' }];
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const hhVal = validateHouseholdRecord({
      ...form,
      area_id: form.area_id ? Number(form.area_id) : null,
    });
    const hardErrs = hhVal.issues.filter((i) => i.severity === 'error');
    if (hardErrs.length > 0) {
      setError(hardErrs.map((x) => x.message).join(' • '));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        representative_name: form.head_name,
        area_id: Number(form.area_id),
        capacity: form.capacity ? Number(form.capacity) : null,
        registered_date: form.registered_date || null,
        locked_date: form.locked_date || null,
        status: form.locked_date ? 'Đã khóa' : form.status || 'Đang hoạt động',
        children_count: form.has_children ? Number(form.children_count || form.children.length || 0) : 0,
        children: form.has_children ? form.children : [],
      };
      if (isEdit) {
        await apiRequest(`/households/${household.id}`, { method: 'PUT', body: payload });
      } else {
        await apiRequest('/households', { method: 'POST', body: payload });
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
      title={isEdit ? `Chỉnh sửa hộ / cơ sở: ${household.name}` : 'Thêm mới hộ / cơ sở lưu trú'}
      onClose={handleRequestClose}
      closeOnBackdrop={false}
      maxWidth={780}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={handleRequestClose}>
            Hủy bỏ
          </button>
          <button type="submit" form="household-form" className="btn btn-primary" disabled={saving}>
            {saving ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Tạo hộ / cơ sở'}
          </button>
        </>
      }
    >
      {error ? <div className="alert-box alert-error">{error}</div> : null}

      <form id="household-form" onSubmit={handleSubmit} className="form-grid">
        <div className="form-field">
          <label className="form-label">Mã hộ / cơ sở (để trống để tự sinh)</label>
          <input
            className="input"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            placeholder="Ví dụ: NT-105"
          />
        </div>

        <div className="form-field">
          <label className="form-label">Loại hình cơ sở lưu trú *</label>
          <select
            className="select"
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
          >
            {typeOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field full">
          <label className="form-label">Tên hộ gia đình / Cơ sở lưu trú *</label>
          <input
            className="input"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Ví dụ: Chung cư Tân Lập / Nhà nghỉ Hoa Sen"
          />
        </div>

        <div className="form-field">
          <label className="form-label">Chủ hộ / Người đại diện *</label>
          <input
            className="input"
            required
            value={form.head_name}
            onChange={(e) => setForm({ ...form, head_name: e.target.value })}
          />
        </div>

        <div className="form-field">
          <label className="form-label">SĐT chủ hộ / đại diện</label>
          <input
            className="input"
            value={form.head_phone}
            onChange={(e) => setForm({ ...form, head_phone: e.target.value })}
          />
        </div>

        <div className="form-field">
          <label className="form-label">Khu vực địa bàn *</label>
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
          <label className="form-label">Sức chứa tối đa (người)</label>
          <input
            type="number"
            min="1"
            className="input"
            value={form.capacity}
            onChange={(e) => setForm({ ...form, capacity: e.target.value })}
            placeholder="Tùy chọn"
          />
        </div>

        <div className="form-field full">
          <label className="form-label">Địa chỉ chi tiết *</label>
          <input
            className="input"
            required
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </div>

        <div className="form-field">
          <label className="form-label">Đơn vị quản lý</label>
          <input
            className="input"
            value={form.management_unit}
            onChange={(e) => setForm({ ...form, management_unit: e.target.value })}
            placeholder="Ví dụ: CA Phường Quyết Thắng"
          />
        </div>

        <div className="form-field">
          <label className="form-label">Trạng thái hoạt động</label>
          <select
            className="select"
            value={form.locked_date ? 'Đã khóa' : form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
          >
            <option value="Đang hoạt động">Đang hoạt động</option>
            <option value="Đã khóa">Đã khóa</option>
          </select>
        </div>

        <div className="form-field">
          <label className="form-label">Ngày đăng ký (dd/mm/yyyy)</label>
          <DateInput
            value={form.registered_date}
            onChange={(iso) => setForm({ ...form, registered_date: iso })}
          />
        </div>

        <div className="form-field">
          <label className="form-label">Ngày khóa (nếu có)</label>
          <DateInput
            value={form.locked_date}
            onChange={(iso) =>
              setForm({
                ...form,
                locked_date: iso,
                status: iso ? 'Đã khóa' : 'Đang hoạt động',
              })
            }
          />
        </div>

        {/* Trẻ em ở cùng */}
        <div
          className="form-field full"
          style={{
            background: '#f7fbf7',
            border: '1px solid #d9e4d9',
            borderRadius: 10,
            padding: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div className="form-label" style={{ color: '#1B5E20', fontSize: 13 }}>
                Thông tin trẻ em ở cùng hộ dân cư / cơ sở
              </div>
              <div className="tab-pills" style={{ marginTop: 6 }}>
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div>
                  <label className="form-label">Số lượng trẻ em</label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    className="input"
                    style={{ width: 110 }}
                    value={form.children_count}
                    onChange={(e) => handleChildrenCountChange(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: 18 }}
                  onClick={addChildRow}
                >
                  <Plus size={14} /> Thêm trẻ em
                </button>
              </div>
            ) : null}
          </div>

          {form.has_children ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
              {form.children.map((child, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.3fr 1fr 1fr auto',
                    gap: 8,
                    alignItems: 'end',
                    background: '#ffffff',
                    padding: 10,
                    borderRadius: 8,
                    border: '1px solid #d9e4d9',
                  }}
                >
                  <div className="form-field">
                    <label className="form-label">Họ và tên trẻ {idx + 1} *</label>
                    <input
                      className="input"
                      required
                      value={child.full_name}
                      onChange={(e) => updateChildRow(idx, 'full_name', e.target.value)}
                      placeholder="Họ và tên trẻ em"
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label">Ngày sinh (dd/mm/yyyy)</label>
                    <DateInput
                      value={child.dob}
                      onChange={(iso) => updateChildRow(idx, 'dob', iso)}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label">Số CCCD / Hộ chiếu</label>
                    <input
                      className="input"
                      value={child.id_number}
                      onChange={(e) => updateChildRow(idx, 'id_number', e.target.value)}
                      placeholder="Nếu có"
                    />
                  </div>

                  <button
                    type="button"
                    className="btn btn-danger btn-icon"
                    title="Xóa dòng trẻ em này"
                    onClick={() => removeChildRow(idx)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="form-field full">
          <label className="form-label">Ghi chú</label>
          <textarea
            className="textarea"
            rows={2}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </div>
      </form>
    </Modal>
  );
}
