import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Plus, Trash2, X } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import {
  canEditArea,
  formatDate,
  getResidenceStatusBadgeClass,
  getValidityBadgeClass,
  hasPerm,
} from '../utils/format.js';

export default function HouseholdDrawer({
  householdId,
  syncVersion,
  user,
  onClose,
  onEdit,
  onAddMember,
  onOpenResident,
  onMutated,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDetail = useCallback(async () => {
    if (!householdId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/households/${householdId}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [householdId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail, syncVersion]);

  const hh = data?.household;
  const members = data?.members || [];
  const allowArea = hh ? canEditArea(user, hh.area_id) : false;

  const handleDelete = async () => {
    if (
      !window.confirm(
        `Xác nhận xóa "${hh.name}"? Các nhân khẩu thuộc hộ sẽ được giữ lại ở trạng thái chưa gắn hộ.`
      )
    ) {
      return;
    }
    try {
      await apiRequest(`/households/${hh.id}`, { method: 'DELETE' });
      onMutated();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div
      className="overlay-backdrop"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="drawer-panel"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <h3>Chi tiết Hộ / Cơ sở lưu trú (Tầng 3)</h3>
            {hh ? (
              <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>
                [{hh.code}] {hh.name} • {hh.area}
              </div>
            ) : null}
          </div>
          <button type="button" className="close-white-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {loading ? (
            <div style={{ padding: 24, textAlign: 'center', color: '#546858' }}>Đang tải thông tin hộ...</div>
          ) : error ? (
            <div className="alert-box alert-error">{error}</div>
          ) : hh ? (
            <>
              <div className="detail-grid">
                <div>
                  <div className="detail-item-label">Mã hộ / Cơ sở</div>
                  <div className="detail-item-val">{hh.code}</div>
                </div>
                <div>
                  <div className="detail-item-label">Loại hình</div>
                  <div className="detail-item-val">{hh.type}</div>
                </div>
                <div>
                  <div className="detail-item-label">Chủ hộ / Người đại diện</div>
                  <div className="detail-item-val">{hh.head_name}</div>
                </div>
                <div>
                  <div className="detail-item-label">Số điện thoại liên hệ</div>
                  <div className="detail-item-val">{hh.head_phone || '—'}</div>
                </div>
                <div>
                  <div className="detail-item-label">Khu vực địa bàn</div>
                  <div className="detail-item-val">{hh.area}</div>
                </div>
                <div>
                  <div className="detail-item-label">Sức chứa / Hiện tại</div>
                  <div className="detail-item-val">
                    {members.filter((m) => m.residence_status !== 'Đã chuyển đi').length}
                    {hh.capacity ? ` / ${hh.capacity} người` : ' người'}
                  </div>
                </div>
                {hh.management_unit ? (
                  <div>
                    <div className="detail-item-label">Đơn vị quản lý</div>
                    <div className="detail-item-val">{hh.management_unit}</div>
                  </div>
                ) : null}
                <div>
                  <div className="detail-item-label">Trạng thái hoạt động</div>
                  <div className="detail-item-val">
                    <span className={`badge ${hh.status === 'Đã khóa' ? 'badge-danger' : 'badge-valid'}`}>
                      {hh.status || 'Đang hoạt động'}
                    </span>
                    {hh.registered_date ? ` • ĐK: ${formatDate(hh.registered_date)}` : ''}
                    {hh.locked_date ? ` • Khóa: ${formatDate(hh.locked_date)}` : ''}
                  </div>
                </div>
                <div>
                  <div className="detail-item-label">Trẻ em ở cùng</div>
                  <div className="detail-item-val">
                    {hh.has_children ? (
                      <span className="badge badge-warning">Có ({hh.children_count} trẻ em)</span>
                    ) : (
                      <span className="badge badge-neutral">Không có trẻ em ở cùng</span>
                    )}
                  </div>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <div className="detail-item-label">Địa chỉ</div>
                  <div className="detail-item-val">{hh.address}</div>
                </div>
                {hh.notes ? (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="detail-item-label">Ghi chú</div>
                    <div className="detail-item-val" style={{ fontWeight: 500 }}>
                      {hh.notes}
                    </div>
                  </div>
                ) : null}
              </div>

              {hh.has_children ? (
                <div style={{ marginBottom: 18 }}>
                  <h4 style={{ margin: '0 0 8px', color: '#1B5E20', fontSize: 14 }}>
                    Danh sách trẻ em ở cùng ({hh.children?.length || hh.children_count})
                  </h4>
                  <div className="card">
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>STT</th>
                            <th>Họ và tên</th>
                            <th>Ngày sinh</th>
                            <th>Số CCCD / Hộ chiếu</th>
                          </tr>
                        </thead>
                        <tbody>
                          {!hh.children || hh.children.length === 0 ? (
                            <tr>
                              <td colSpan={4} style={{ textAlign: 'center', color: '#647868' }}>
                                Ghi nhận có {hh.children_count} trẻ em (chưa nhập chi tiết từng trẻ).
                              </td>
                            </tr>
                          ) : (
                            hh.children.map((c, idx) => (
                              <tr key={idx}>
                                <td>{idx + 1}</td>
                                <td style={{ fontWeight: 600, color: '#1B5E20' }}>{c.full_name}</td>
                                <td>{c.dob ? formatDate(c.dob) : '—'}</td>
                                <td>{c.id_number || '—'}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : null}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 10,
                }}
              >
                <h4 style={{ margin: 0, color: '#1B5E20', fontSize: 14 }}>
                  Danh sách nhân khẩu thuộc hộ ({members.length})
                </h4>
                {hasPerm(user, 'create') && allowArea ? (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onAddMember(hh)}>
                    <Plus size={14} /> Thêm nhân khẩu vào hộ
                  </button>
                ) : null}
              </div>

              <div className="card">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Họ và tên</th>
                        <th>Đối tượng</th>
                        <th>Loại cư trú</th>
                        <th>Hạn giấy tờ</th>
                        <th>Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {members.length === 0 ? (
                        <tr>
                          <td colSpan={5} style={{ textAlign: 'center', color: '#647868' }}>
                            Chưa có nhân khẩu nào gắn với hộ này.
                          </td>
                        </tr>
                      ) : (
                        members.map((m) => (
                          <tr
                            key={m.id}
                            className="clickable-row"
                            onClick={() => onOpenResident(m.id)}
                          >
                            <td>
                              <div style={{ fontWeight: 600, color: '#1B5E20' }}>{m.full_name}</div>
                              <div style={{ fontSize: 11.5, color: '#647868' }}>{m.id_number}</div>
                            </td>
                            <td>
                              <span
                                className={`badge ${
                                  m.subject_type === 'foreigner' ? 'badge-foreigner' : 'badge-vietnamese'
                                }`}
                              >
                                {m.subject_type === 'foreigner' ? m.nationality || 'Nước ngoài' : 'Việt Nam'}
                              </span>
                            </td>
                            <td>
                              <span className="badge badge-type">{m.residence_type}</span>
                            </td>
                            <td>
                              <div className={getValidityBadgeClass(m.validity_status)}>{m.validity_label}</div>
                              {m.nearest_expiry_date ? (
                                <div style={{ fontSize: 11, color: '#647868', marginTop: 2 }}>
                                  {formatDate(m.nearest_expiry_date)}
                                </div>
                              ) : null}
                            </td>
                            <td>
                              <span className={getResidenceStatusBadgeClass(m.residence_status)}>
                                {m.residence_status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {hh ? (
          <div className="drawer-footer">
            {hasPerm(user, 'delete') && allowArea ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={handleDelete}>
                <Trash2 size={14} /> Xóa hộ
              </button>
            ) : null}
            {hasPerm(user, 'edit') && allowArea ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onEdit(hh)}>
                <Edit3 size={14} /> Chỉnh sửa thông tin hộ
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
