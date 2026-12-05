import React, { useState } from 'react';
import Modal from './Modal.jsx';
import { apiRequest } from '../api/client.js';
import { HOUSEHOLD_TYPES } from '../utils/constants.js';
import { getEditableAreas } from '../utils/format.js';

export default function HouseholdFormModal({ user, areas = [], household = null, onClose, onSaved }) {
  const isEdit = Boolean(household?.id);
  const editableAreas = getEditableAreas(user, areas);

  const [form, setForm] = useState({
    code: household?.code ?? '',
    name: household?.name ?? '',
    type: household?.type ?? 'Hộ gia đình',
    head_name: household?.head_name ?? '',
    head_phone: household?.head_phone ?? '',
    area_id: household?.area_id ? String(household.area_id) : editableAreas[0]?.id ? String(editableAreas[0].id) : '',
    address: household?.address ?? '',
    capacity: household?.capacity ?? '',
    notes: household?.notes ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        ...form,
        area_id: Number(form.area_id),
        capacity: form.capacity ? Number(form.capacity) : null,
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
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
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
          <label className="form-label">Loại hình *</label>
          <select
            className="select"
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
          >
            {HOUSEHOLD_TYPES.map((t) => (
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
            placeholder="Ví dụ: Nhà trọ Hoa Sen"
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
