import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Lock,
  MapPin,
  Plus,
  Shield,
  Trash2,
  Unlock,
  UserCog,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import Modal from '../components/Modal.jsx';
import { PERMISSION_LABELS } from '../utils/constants.js';
import { downloadAreasExcelTemplate } from '../utils/excelImport.js';
import { formatDateTime, hasPerm } from '../utils/format.js';

export default function AdminPage({ user, syncVersion, onUsersChanged, onAreasChanged, onOpenExcelImport }) {
  const canUsers = Boolean(user?.isAdmin);
  const canAreas = Boolean(user?.isAdmin || hasPerm(user, 'manage_areas'));

  const [subTab, setSubTab] = useState(canUsers ? 'users' : 'areas'); // users | roles | areas | audit
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [areas, setAreas] = useState([]);
  const [auditLogs, setAuditLogs] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [auditFilter, setAuditFilter] = useState({ search: '', action: 'ALL', page: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');

  // Modal edit user
  const [editingUser, setEditingUser] = useState(null);
  const [userForm, setUserForm] = useState({
    full_name: '',
    phone: '',
    username: '',
    email: '',
    note: '',
    status: 'active',
    role_id: '',
    new_password: '',
    useCustomPermissions: false,
    permissions: ['view'],
    useAllAreas: true,
    areas: [],
  });
  const [userSaving, setUserSaving] = useState(false);

  // Modal confirm delete user
  const [deletingUser, setDeletingUser] = useState(null);
  const [deletingSaving, setDeletingSaving] = useState(false);

  // Modal create/edit role
  const [roleModal, setRoleModal] = useState(null);
  const [roleForm, setRoleForm] = useState({
    name: '',
    description: '',
    permissions: ['view'],
    useAllAreas: true,
    default_areas: [],
  });

  // Modal create/edit area
  const [areaModal, setAreaModal] = useState(null); // null | { mode: 'create' | 'edit', area }
  const [areaForm, setAreaForm] = useState({
    name: '',
    code: '',
    sort_order: 1,
    is_active: true,
    description: '',
  });

  // Bulk edit / delete areas
  const [selectedAreaIds, setSelectedAreaIds] = useState([]);
  const [bulkAreaModalOpen, setBulkAreaModalOpen] = useState(false);
  const [bulkAreaForm, setBulkAreaForm] = useState({
    is_active: '__KEEP__',
    description: '',
  });
  const [bulkAreaSaving, setBulkAreaSaving] = useState(false);

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const promises = [];
      if (canUsers) {
        promises.push(apiRequest('/admin/users'));
        promises.push(apiRequest('/admin/roles'));
      } else {
        promises.push(Promise.resolve(null));
        promises.push(Promise.resolve(null));
      }
      if (canAreas) {
        promises.push(apiRequest('/areas', { params: { includeHidden: '1' } }));
      } else {
        promises.push(Promise.resolve(null));
      }

      const [uRes, rRes, aRes] = await Promise.all(promises);
      if (uRes) {
        setUsers(uRes.items);
        if (onUsersChanged) onUsersChanged(uRes.pendingCount);
      }
      if (rRes) setRoles(rRes.items);
      if (aRes) setAreas(aRes.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [canUsers, canAreas, onUsersChanged]);

  const loadAuditLogs = useCallback(async () => {
    if (!canUsers) return;
    try {
      const res = await apiRequest('/admin/audit-logs', { params: { ...auditFilter, limit: 20 } });
      setAuditLogs(res);
    } catch (err) {
      setError(err.message);
    }
  }, [auditFilter, canUsers]);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData, syncVersion]);

  useEffect(() => {
    if (subTab === 'audit') {
      loadAuditLogs();
    }
  }, [subTab, loadAuditLogs, syncVersion]);

  const areaNameMap = new Map(areas.map((a) => [Number(a.id), a.name]));
  const formatAreaList = (areaList) => {
    if (!areaList || areaList.length === 0) return '—';
    if (areaList.includes('ALL')) return 'Toàn địa bàn';
    return areaList.map((id) => areaNameMap.get(Number(id)) || `#${id}`).join(', ');
  };

  // === User handlers ===
  const openEditUser = (target) => {
    const currentAreas = target.allowed_areas || target.role_default_areas || ['ALL'];
    const isAll = currentAreas.includes('ALL');
    const hasCustomPerms = Array.isArray(target.allowed_permissions);
    setModalError('');
    setEditingUser(target);
    setUserForm({
      full_name: target.full_name || '',
      phone: target.phone || '',
      username: target.username || '',
      email: target.email || '',
      note: target.note || '',
      status: target.status === 'pending' ? 'active' : target.status,
      role_id: target.role_id || roles.find((r) => !r.is_admin)?.id || '',
      new_password: '',
      useCustomPermissions: hasCustomPerms,
      permissions: hasCustomPerms ? [...target.allowed_permissions] : [...(target.role_permissions || ['view'])],
      useAllAreas: isAll,
      areas: isAll ? [] : currentAreas.map((id) => Number(id)),
    });
  };

  const toggleUserPermission = (permKey) => {
    setUserForm((prev) => {
      const has = prev.permissions.includes(permKey);
      const next = has ? prev.permissions.filter((p) => p !== permKey) : [...prev.permissions, permKey];
      if (!next.includes('view')) next.unshift('view');
      return { ...prev, permissions: next };
    });
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setModalError('');
    if (userForm.new_password && userForm.new_password.trim() !== '') {
      const pwd = userForm.new_password;
      if (pwd.length < 8 || !/[A-Z]/.test(pwd) || !/[a-z]/.test(pwd) || !/[0-9]/.test(pwd)) {
        setModalError('Mật khẩu mới phải có tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số.');
        return;
      }
    }
    setUserSaving(true);
    try {
      const selectedRole = roles.find((r) => String(r.id) === String(userForm.role_id));
      const isSelectedAdmin = Boolean(selectedRole?.is_admin);
      const allowed_areas = isSelectedAdmin || userForm.useAllAreas
        ? ['ALL']
        : userForm.areas.length > 0
        ? userForm.areas
        : areas[0]
        ? [areas[0].id]
        : ['ALL'];

      const body = {
        full_name: userForm.full_name,
        phone: userForm.phone,
        username: userForm.username,
        email: userForm.email,
        note: userForm.note,
        status: userForm.status,
        role_id: userForm.role_id ? Number(userForm.role_id) : null,
        allowed_areas,
        allowed_permissions: isSelectedAdmin
          ? null
          : userForm.useCustomPermissions
          ? userForm.permissions
          : null,
      };
      if (userForm.new_password && userForm.new_password.trim() !== '') {
        body.new_password = userForm.new_password;
      }

      await apiRequest(`/admin/users/${editingUser.id}`, {
        method: 'PUT',
        body,
      });
      setEditingUser(null);
      await loadAllAdminData();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setUserSaving(false);
    }
  };

  const openDeleteUser = (target) => {
    setModalError('');
    setDeletingUser(target);
  };

  const handleConfirmDeleteUser = async () => {
    if (!deletingUser) return;
    setModalError('');
    setDeletingSaving(true);
    try {
      await apiRequest(`/admin/users/${deletingUser.id}`, {
        method: 'DELETE',
      });
      setDeletingUser(null);
      await loadAllAdminData();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setDeletingSaving(false);
    }
  };

  const quickToggleLock = async (target) => {
    const nextStatus = target.status === 'locked' ? 'active' : 'locked';
    try {
      await apiRequest(`/admin/users/${target.id}`, {
        method: 'PUT',
        body: { status: nextStatus },
      });
      await loadAllAdminData();
    } catch (err) {
      setError(err.message);
    }
  };

  // === Role handlers ===
  const openCreateRole = () => {
    setModalError('');
    setRoleModal({ mode: 'create' });
    setRoleForm({
      name: '',
      description: '',
      permissions: ['view', 'create', 'edit'],
      useAllAreas: true,
      default_areas: [],
    });
  };

  const openEditRole = (role) => {
    const isAll = role.default_areas.includes('ALL');
    setModalError('');
    setRoleModal({ mode: 'edit', role });
    setRoleForm({
      name: role.name,
      description: role.description,
      permissions: [...role.permissions],
      useAllAreas: isAll,
      default_areas: isAll ? [] : role.default_areas.map((id) => Number(id)),
    });
  };

  const toggleRolePermission = (permKey) => {
    setRoleForm((prev) => {
      const has = prev.permissions.includes(permKey);
      const next = has ? prev.permissions.filter((p) => p !== permKey) : [...prev.permissions, permKey];
      if (!next.includes('view')) next.unshift('view');
      return { ...prev, permissions: next };
    });
  };

  const handleSaveRole = async (e) => {
    e.preventDefault();
    setModalError('');
    try {
      const payload = {
        name: roleForm.name,
        description: roleForm.description,
        permissions: roleForm.permissions,
        default_areas: roleForm.useAllAreas
          ? ['ALL']
          : roleForm.default_areas.length > 0
          ? roleForm.default_areas
          : areas[0]
          ? [areas[0].id]
          : ['ALL'],
      };
      if (roleModal.mode === 'create') {
        await apiRequest('/admin/roles', { method: 'POST', body: payload });
      } else {
        await apiRequest(`/admin/roles/${roleModal.role.id}`, { method: 'PUT', body: payload });
      }
      setRoleModal(null);
      await loadAllAdminData();
    } catch (err) {
      setModalError(err.message);
    }
  };

  const handleDeleteRole = async (role) => {
    if (!window.confirm(`Xác nhận xóa vai trò "${role.name}"?`)) return;
    try {
      await apiRequest(`/admin/roles/${role.id}`, { method: 'DELETE' });
      await loadAllAdminData();
    } catch (err) {
      setError(err.message);
    }
  };

  // === Area handlers ===
  const openCreateArea = () => {
    setModalError('');
    setAreaModal({ mode: 'create' });
    setAreaForm({
      name: '',
      code: '',
      sort_order: areas.length + 1,
      is_active: true,
      description: '',
    });
  };

  const openEditArea = (area) => {
    setModalError('');
    setAreaModal({ mode: 'edit', area });
    setAreaForm({
      name: area.name,
      code: area.code || '',
      sort_order: area.sort_order,
      is_active: Boolean(area.is_active),
      description: area.description || '',
    });
  };

  const handleSaveArea = async (e) => {
    e.preventDefault();
    setModalError('');
    try {
      const payload = {
        ...areaForm,
        sort_order: Number(areaForm.sort_order),
      };
      if (areaModal.mode === 'create') {
        await apiRequest('/areas', { method: 'POST', body: payload });
      } else {
        await apiRequest(`/areas/${areaModal.area.id}`, { method: 'PUT', body: payload });
      }
      setAreaModal(null);
      await loadAllAdminData();
      if (onAreasChanged) onAreasChanged();
    } catch (err) {
      setModalError(err.message);
    }
  };

  const toggleAreaActive = async (area) => {
    try {
      await apiRequest(`/areas/${area.id}`, {
        method: 'PUT',
        body: { is_active: !area.is_active },
      });
      await loadAllAdminData();
      if (onAreasChanged) onAreasChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const moveAreaOrder = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= areas.length) return;
    const copy = [...areas];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    setAreas(copy);
    try {
      await apiRequest('/areas/reorder/batch', {
        method: 'PUT',
        body: { orderedIds: copy.map((a) => a.id) },
      });
      await loadAllAdminData();
      if (onAreasChanged) onAreasChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteArea = async (area) => {
    if (!window.confirm(`Xác nhận xóa địa bàn "${area.name}"?`)) return;
    try {
      await apiRequest(`/areas/${area.id}`, { method: 'DELETE' });
      setSelectedAreaIds((prev) => prev.filter((id) => id !== area.id));
      await loadAllAdminData();
      if (onAreasChanged) onAreasChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const allAreasSelected =
    areas.length > 0 && areas.every((a) => selectedAreaIds.includes(a.id));

  const toggleSelectArea = (id) => {
    setSelectedAreaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleSelectAllAreas = () => {
    if (allAreasSelected) {
      setSelectedAreaIds([]);
    } else {
      setSelectedAreaIds(areas.map((a) => a.id));
    }
  };

  const openBulkAreaEdit = () => {
    setModalError('');
    setBulkAreaForm({ is_active: '__KEEP__', description: '' });
    setBulkAreaModalOpen(true);
  };

  const handleBulkAreaSave = async (e) => {
    e.preventDefault();
    const updates = {};
    if (bulkAreaForm.is_active !== '__KEEP__') {
      updates.is_active = bulkAreaForm.is_active === '1';
    }
    if (bulkAreaForm.description.trim() !== '') {
      updates.description = bulkAreaForm.description.trim();
    }
    if (Object.keys(updates).length === 0) {
      setModalError('Vui lòng chọn ít nhất một trường cần cập nhật hàng loạt.');
      return;
    }
    setBulkAreaSaving(true);
    setModalError('');
    try {
      await apiRequest('/areas/bulk-update', {
        method: 'POST',
        body: { ids: selectedAreaIds, updates },
      });
      setBulkAreaModalOpen(false);
      setSelectedAreaIds([]);
      await loadAllAdminData();
      if (onAreasChanged) onAreasChanged();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBulkAreaSaving(false);
    }
  };

  const handleBulkAreaDelete = async () => {
    if (selectedAreaIds.length === 0) return;
    if (
      !window.confirm(
        `Xác nhận xóa ${selectedAreaIds.length} khu vực địa bàn đã chọn? (Chỉ xóa được địa bàn không còn hộ/nhân khẩu)`,
      )
    ) {
      return;
    }
    try {
      const res = await apiRequest('/areas/bulk-delete', {
        method: 'POST',
        body: { ids: selectedAreaIds },
      });
      setSelectedAreaIds([]);
      await loadAllAdminData();
      if (onAreasChanged) onAreasChanged();
      if (res?.skippedCount > 0) {
        setError(
          `Đã xóa ${res.deletedCount} địa bàn. Bỏ qua ${res.skippedCount} địa bàn đang có hộ/nhân khẩu.`,
        );
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const pendingCount = users.filter((u) => u.status === 'pending').length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Quản trị Tài khoản, Phân quyền &amp; Địa bàn</h1>
          <p className="page-subtitle">
            Phê duyệt tài khoản mới, phân quyền chi tiết cho vai trò/cá nhân, quản trị địa bàn không giới hạn và Audit Log.
          </p>
        </div>

        <div className="tab-pills">
          {canUsers ? (
            <>
              <button
                type="button"
                className={`tab-pill ${subTab === 'users' ? 'active' : ''}`}
                onClick={() => setSubTab('users')}
              >
                Tài khoản ({users.length}){pendingCount > 0 ? ` • ${pendingCount} chờ duyệt` : ''}
              </button>
              <button
                type="button"
                className={`tab-pill ${subTab === 'roles' ? 'active' : ''}`}
                onClick={() => setSubTab('roles')}
              >
                Vai trò &amp; Quyền ({roles.length})
              </button>
            </>
          ) : null}

          {canAreas ? (
            <button
              type="button"
              className={`tab-pill ${subTab === 'areas' ? 'active' : ''}`}
              onClick={() => setSubTab('areas')}
            >
              Quản trị Địa bàn ({areas.length})
            </button>
          ) : null}

          {canUsers ? (
            <button
              type="button"
              className={`tab-pill ${subTab === 'audit' ? 'active' : ''}`}
              onClick={() => setSubTab('audit')}
            >
              Nhật ký thao tác
            </button>
          ) : null}
        </div>
      </div>

      {error ? <div className="alert-box alert-error">{error}</div> : null}

      {subTab === 'users' && canUsers ? (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tài khoản</th>
                  <th>Liên hệ</th>
                  <th>Trạng thái</th>
                  <th>Vai trò &amp; Quyền</th>
                  <th>Phạm vi địa bàn</th>
                  <th>Đăng nhập gần nhất</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 24 }}>
                      Đang tải danh sách tài khoản...
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const effectiveAreas = u.effective_areas || [];
                    const effectivePerms = u.effective_permissions || [];
                    return (
                      <tr key={u.id}>
                        <td>
                          <div style={{ fontWeight: 700, color: '#1B5E20' }}>{u.full_name}</div>
                          <div style={{ fontSize: 12, color: '#546858' }}>@{u.username}</div>
                          {u.note ? (
                            <div style={{ fontSize: 11.5, color: '#647868', fontStyle: 'italic' }}>{u.note}</div>
                          ) : null}
                        </td>
                        <td>
                          <div>{u.email}</div>
                          <div style={{ fontSize: 12, color: '#647868' }}>{u.phone || '—'}</div>
                        </td>
                        <td>
                          {u.status === 'active' ? (
                            <span className="badge badge-valid">Đang hoạt động</span>
                          ) : u.status === 'pending' ? (
                            <span className="badge badge-warning">Chờ Admin duyệt</span>
                          ) : (
                            <span className="badge badge-danger">Đã khóa</span>
                          )}
                        </td>
                        <td>
                          <span className="badge badge-type">{u.role_name || 'Chưa gán vai trò'}</span>
                          <div style={{ fontSize: 11, color: '#647868', marginTop: 4 }}>
                            {u.is_admin
                              ? 'Toàn quyền hệ thống'
                              : `${effectivePerms.length} quyền${u.allowed_permissions ? ' (tùy chỉnh riêng)' : ''}`}
                          </div>
                        </td>
                        <td>{u.is_admin ? 'Toàn địa bàn' : formatAreaList(effectiveAreas)}</td>
                        <td>{formatDateTime(u.last_login_at)}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className={`btn btn-sm ${u.status === 'pending' ? 'btn-accent' : 'btn-secondary'}`}
                              onClick={() => openEditUser(u)}
                              title="Chỉnh sửa thông tin, phân quyền và đặt lại mật khẩu"
                            >
                              {u.status === 'pending' ? (
                                <>
                                  <Check size={14} /> Duyệt &amp; Sửa
                                </>
                              ) : (
                                <>
                                  <Edit3 size={14} /> Sửa
                                </>
                              )}
                            </button>
                            {u.id !== user.id && u.status !== 'pending' ? (
                              <button
                                type="button"
                                className={`btn btn-sm ${u.status === 'locked' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => quickToggleLock(u)}
                              >
                                {u.status === 'locked' ? (
                                  <>
                                    <Unlock size={14} /> Mở khóa
                                  </>
                                ) : (
                                  <>
                                    <Lock size={14} /> Khóa
                                  </>
                                )}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              disabled={u.id === user.id}
                              title={
                                u.id === user.id
                                  ? 'Không thể tự xóa tài khoản đang đăng nhập'
                                  : `Xóa tài khoản ${u.full_name}`
                              }
                              onClick={() => openDeleteUser(u)}
                            >
                              <Trash2 size={14} /> Xóa
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {subTab === 'roles' && canUsers ? (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
            <button type="button" className="btn btn-primary" onClick={openCreateRole}>
              <Plus size={16} /> Tạo vai trò mới
            </button>
          </div>
          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tên vai trò / Vị trí</th>
                    <th>Quyền chi tiết</th>
                    <th>Địa bàn mặc định</th>
                    <th>Số tài khoản</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {roles.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#1B5E20' }}>
                          <Shield size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                          {r.name}
                        </div>
                        <div style={{ fontSize: 12, color: '#647868', maxWidth: 280 }}>{r.description}</div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', maxWidth: 380 }}>
                          {r.permissions.map((p) => (
                            <span key={p} className="badge badge-valid">
                              {PERMISSION_LABELS[p] || p}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>{formatAreaList(r.default_areas)}</td>
                      <td style={{ fontWeight: 700 }}>{r.user_count}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openEditRole(r)}
                          >
                            Cấu hình
                          </button>
                          {!r.is_admin ? (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteRole(r)}
                            >
                              <Trash2 size={14} />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {subTab === 'areas' && canAreas ? (
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 12,
            }}
          >
            <div style={{ fontSize: 13, color: '#415545' }}>
              Thêm, sửa tên, ẩn/hiện hoặc sắp xếp số lượng khu vực địa bàn không giới hạn. Mọi bộ lọc và báo cáo sẽ cập nhật tự động.
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => downloadAreasExcelTemplate()}
                title="Tải file Excel mẫu nhập Khu vực Địa bàn"
              >
                <Download size={16} /> Tải mẫu Excel Địa bàn
              </button>
              {onOpenExcelImport ? (
                <button type="button" className="btn btn-secondary" onClick={onOpenExcelImport}>
                  <FileSpreadsheet size={16} /> Nhập Excel Địa bàn
                </button>
              ) : null}
              <button type="button" className="btn btn-primary" onClick={openCreateArea}>
                <Plus size={16} /> Thêm địa bàn mới
              </button>
            </div>
          </div>
          {selectedAreaIds.length > 0 ? (
            <div className="bulk-action-bar">
              <span>
                Đã chọn <strong>{selectedAreaIds.length}</strong> khu vực địa bàn
              </span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={openBulkAreaEdit}>
                  <Edit3 size={14} /> Sửa hàng loạt
                </button>
                <button type="button" className="btn btn-danger btn-sm" onClick={handleBulkAreaDelete}>
                  <Trash2 size={14} /> Xóa hàng loạt
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedAreaIds([])}
                >
                  Bỏ chọn
                </button>
              </div>
            </div>
          ) : null}

          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 38, textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={allAreasSelected}
                        onChange={toggleSelectAllAreas}
                        title="Chọn tất cả địa bàn"
                      />
                    </th>
                    <th>Thứ tự</th>
                    <th>Mã địa bàn</th>
                    <th>Tên khu vực địa bàn</th>
                    <th>Mô tả</th>
                    <th>Hộ / Nhân khẩu</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {areas.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 24, color: '#647868' }}>
                        Chưa có địa bàn nào.
                      </td>
                    </tr>
                  ) : (
                    areas.map((a, idx) => (
                      <tr key={a.id} style={{ opacity: a.is_active ? 1 : 0.6 }}>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={selectedAreaIds.includes(a.id)}
                            onChange={() => toggleSelectArea(a.id)}
                            aria-label={`Chọn ${a.name}`}
                          />
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <strong style={{ minWidth: 20 }}>{a.sort_order}</strong>
                            <button
                              type="button"
                              className="btn btn-secondary btn-icon"
                              disabled={idx === 0}
                              onClick={() => moveAreaOrder(idx, -1)}
                              title="Di chuyển lên"
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-icon"
                              disabled={idx === areas.length - 1}
                              onClick={() => moveAreaOrder(idx, 1)}
                              title="Di chuyển xuống"
                            >
                              <ArrowDown size={13} />
                            </button>
                          </div>
                        </td>
                        <td style={{ fontWeight: 700, color: '#1B5E20' }}>{a.code || '—'}</td>
                        <td>
                          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <MapPin size={14} color="#2E7D32" /> {a.name}
                          </div>
                        </td>
                        <td style={{ maxWidth: 260, fontSize: 12.5, color: '#546858' }}>
                          {a.description || '—'}
                        </td>
                        <td>
                          <strong>{a.household_count}</strong> hộ • <strong>{a.resident_count}</strong> nhân khẩu
                        </td>
                        <td>
                          <span className={`badge ${a.is_active ? 'badge-valid' : 'badge-neutral'}`}>
                            {a.is_active ? 'Đang hiển thị' : 'Đã ẩn'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openEditArea(a)}
                            >
                              <Edit3 size={13} /> Sửa
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => toggleAreaActive(a)}
                            >
                              {a.is_active ? (
                                <>
                                  <EyeOff size={13} /> Ẩn
                                </>
                              ) : (
                                <>
                                  <Eye size={13} /> Hiện
                                </>
                              )}
                            </button>
                            {a.household_count === 0 && a.resident_count === 0 ? (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => handleDeleteArea(a)}
                              >
                                <Trash2 size={13} />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {subTab === 'audit' && canUsers ? (
        <div>
          <div className="filter-bar">
            <div className="filter-group grow">
              <label className="filter-label">Tìm trong nhật ký</label>
              <input
                className="input"
                placeholder="Tên cán bộ, hồ sơ, địa bàn, chi tiết thay đổi..."
                value={auditFilter.search}
                onChange={(e) => setAuditFilter({ ...auditFilter, search: e.target.value, page: 1 })}
              />
            </div>
            <div className="filter-group">
              <label className="filter-label">Hành động</label>
              <select
                className="select"
                value={auditFilter.action}
                onChange={(e) => setAuditFilter({ ...auditFilter, action: e.target.value, page: 1 })}
              >
                <option value="ALL">Tất cả thao tác</option>
                <option value="CREATE">Thêm mới (CREATE)</option>
                <option value="UPDATE">Chỉnh sửa (UPDATE)</option>
                <option value="RENEW">Gia hạn (RENEW)</option>
                <option value="STATUS_CHANGE">Đổi trạng thái</option>
                <option value="DELETE">Xóa (DELETE)</option>
                <option value="APPROVE_USER">Duyệt tài khoản</option>
                <option value="UPDATE_ROLE">Phân quyền</option>
                <option value="EXPORT">Xuất CSV</option>
              </select>
            </div>
          </div>

          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Người thực hiện</th>
                    <th>Hành động</th>
                    <th>Đối tượng / Hồ sơ</th>
                    <th>Địa bàn</th>
                    <th>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: 24, color: '#647868' }}>
                        Chưa có nhật ký phù hợp.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.items.map((log) => (
                      <tr key={log.id}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{formatDateTime(log.created_at)}</td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{log.full_name}</div>
                          <div style={{ fontSize: 11.5, color: '#647868' }}>@{log.username}</div>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              log.action === 'DELETE' || log.action === 'LOCK_USER'
                                ? 'badge-danger'
                                : log.action === 'RENEW' || log.action === 'APPROVE_USER'
                                ? 'badge-warning'
                                : 'badge-valid'
                            }`}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td style={{ fontWeight: 600 }}>{log.entity_label}</td>
                        <td>{log.area_name || '—'}</td>
                        <td style={{ maxWidth: 320, fontSize: 12.5 }}>{log.details}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span style={{ fontSize: 12.5, color: '#546858' }}>Tổng {auditLogs.total} bản ghi</span>
              <div className="pagination">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={auditLogs.page <= 1}
                  onClick={() => setAuditFilter({ ...auditFilter, page: auditLogs.page - 1 })}
                >
                  Trước
                </button>
                <span style={{ fontSize: 12.5, padding: '0 6px' }}>
                  Trang {auditLogs.page} / {auditLogs.totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={auditLogs.page >= auditLogs.totalPages}
                  onClick={() => setAuditFilter({ ...auditFilter, page: auditLogs.page + 1 })}
                >
                  Sau
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {editingUser ? (
        <Modal
          title={`Chỉnh sửa & Phân quyền tài khoản: ${editingUser.full_name}`}
          onClose={() => setEditingUser(null)}
          maxWidth={740}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setEditingUser(null)}>
                Hủy
              </button>
              <button type="submit" form="edit-user-form" className="btn btn-primary" disabled={userSaving}>
                {userSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </>
          }
        >
          <form id="edit-user-form" onSubmit={handleSaveUser} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {modalError ? <div className="alert-box alert-error">{modalError}</div> : null}

            <div className="form-grid">
              <div className="form-field">
                <label className="form-label">Họ và tên *</label>
                <input
                  className="input"
                  required
                  value={userForm.full_name}
                  onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label className="form-label">Số điện thoại</label>
                <input
                  className="input"
                  value={userForm.phone}
                  onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                  placeholder="09xxxxxxxx"
                />
              </div>

              <div className="form-field">
                <label className="form-label">Tên đăng nhập *</label>
                <input
                  className="input"
                  required
                  value={userForm.username}
                  onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label className="form-label">Email *</label>
                <input
                  type="email"
                  className="input"
                  required
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label className="form-label">Trạng thái tài khoản</label>
                <select
                  className="select"
                  value={userForm.status}
                  disabled={editingUser.id === user.id}
                  onChange={(e) => setUserForm({ ...userForm, status: e.target.value })}
                >
                  <option value="active">Đang hoạt động (Kích hoạt)</option>
                  <option value="pending">Chờ duyệt</option>
                  <option value="locked">Khóa tài khoản</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">Vai trò / Vị trí</label>
                <select
                  className="select"
                  required
                  value={userForm.role_id}
                  disabled={editingUser.id === user.id}
                  onChange={(e) => {
                    const nextRoleId = e.target.value;
                    const foundRole = roles.find((r) => String(r.id) === String(nextRoleId));
                    setUserForm((prev) => ({
                      ...prev,
                      role_id: nextRoleId,
                      permissions:
                        prev.useCustomPermissions || !foundRole
                          ? prev.permissions
                          : [...foundRole.permissions],
                    }));
                  }}
                >
                  <option value="">-- Chọn vai trò --</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field full">
                <label className="form-label">
                  Đặt lại mật khẩu mới (để trống nếu giữ nguyên mật khẩu hiện tại)
                </label>
                <input
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  value={userForm.new_password}
                  onChange={(e) => setUserForm({ ...userForm, new_password: e.target.value })}
                  placeholder="Tối thiểu 8 ký tự gồm chữ hoa, chữ thường và số"
                />
              </div>

              <div className="form-field full">
                <label className="form-label">Ghi chú cán bộ</label>
                <input
                  className="input"
                  value={userForm.note}
                  onChange={(e) => setUserForm({ ...userForm, note: e.target.value })}
                  placeholder="Thông tin ghi chú đơn vị / địa bàn phụ trách..."
                />
              </div>
            </div>

            {roles.find((r) => String(r.id) === String(userForm.role_id))?.is_admin ? (
              <div className="alert-box alert-warning" style={{ marginBottom: 0 }}>
                Tài khoản thuộc vai trò <strong>Quản trị viên (Admin)</strong> mặc định có toàn quyền hệ thống và phụ trách toàn bộ địa bàn.
              </div>
            ) : (
              <>
                <div className="form-field">
                  <label className="form-label">Quyền thao tác chi tiết của thành viên</label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={userForm.useCustomPermissions}
                      onChange={(e) => setUserForm({ ...userForm, useCustomPermissions: e.target.checked })}
                    />
                    <span>Tùy chỉnh quyền riêng cho thành viên này (thay vì dùng mặc định của vai trò)</span>
                  </label>

                  {userForm.useCustomPermissions ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      {Object.entries(PERMISSION_LABELS).map(([key, label]) => (
                        <label
                          key={key}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '8px 10px',
                            border: '1px solid #d9e4d9',
                            borderRadius: 8,
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={userForm.permissions.includes(key)}
                            disabled={key === 'view'}
                            onChange={() => toggleUserPermission(key)}
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="form-field">
                  <label className="form-label">Phạm vi khu vực địa bàn được phụ trách</label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={userForm.useAllAreas}
                      onChange={(e) => setUserForm({ ...userForm, useAllAreas: e.target.checked })}
                    />
                    <span>Toàn địa bàn (Tất cả khu vực)</span>
                  </label>

                  {!userForm.useAllAreas ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      {areas.map((area) => {
                        const checked = userForm.areas.includes(area.id);
                        return (
                          <label
                            key={area.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              padding: '8px 10px',
                              border: '1px solid #d9e4d9',
                              borderRadius: 8,
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setUserForm((prev) => ({
                                  ...prev,
                                  areas: checked
                                    ? prev.areas.filter((id) => id !== area.id)
                                    : [...prev.areas, area.id],
                                }))
                              }
                            />
                            <span>
                              {area.name}
                              {!area.is_active ? ' (đang ẩn)' : ''}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </form>
        </Modal>
      ) : null}

      {deletingUser ? (
        <Modal
          title="Xác nhận xóa tài khoản"
          onClose={() => setDeletingUser(null)}
          maxWidth={500}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDeletingUser(null)}>
                Hủy bỏ
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmDeleteUser}
                disabled={deletingSaving}
              >
                <Trash2 size={15} /> {deletingSaving ? 'Đang xóa...' : 'Xác nhận xóa tài khoản'}
              </button>
            </>
          }
        >
          {modalError ? <div className="alert-box alert-error">{modalError}</div> : null}
          <p style={{ marginTop: 0 }}>
            Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản sau khỏi hệ thống?
          </p>
          <div
            style={{
              background: '#f6f9f6',
              border: '1px solid #d9e4d9',
              borderRadius: 8,
              padding: 12,
              fontSize: 13,
              marginBottom: 12,
            }}
          >
            <div>
              <strong>Họ và tên:</strong> {deletingUser.full_name}
            </div>
            <div>
              <strong>Tên đăng nhập:</strong> @{deletingUser.username} ({deletingUser.email})
            </div>
            <div>
              <strong>Vai trò:</strong> {deletingUser.role_name || 'Chưa gán vai trò'}
            </div>
          </div>
          <div className="alert-box alert-warning" style={{ marginBottom: 0 }}>
            Lưu ý: Toàn bộ lịch sử tên người thao tác trong Nhật ký thao tác (Audit Log) và lịch sử biến động vẫn được giữ nguyên để phục vụ tra cứu.
          </div>
        </Modal>
      ) : null}

      {roleModal ? (
        <Modal
          title={roleModal.mode === 'create' ? 'Tạo vai trò mới' : `Cấu hình vai trò: ${roleModal.role.name}`}
          onClose={() => setRoleModal(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setRoleModal(null)}>
                Hủy
              </button>
              <button type="submit" form="role-form" className="btn btn-primary">
                Lưu vai trò
              </button>
            </>
          }
        >
          <form id="role-form" onSubmit={handleSaveRole} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {modalError ? <div className="alert-box alert-error">{modalError}</div> : null}
            <div className="form-field">
              <label className="form-label">Tên vai trò / vị trí *</label>
              <input
                className="input"
                required
                value={roleForm.name}
                onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                placeholder="Ví dụ: Cán bộ tiếp nhận hồ sơ người nước ngoài"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Mô tả nhiệm vụ</label>
              <textarea
                className="textarea"
                rows={2}
                value={roleForm.description}
                onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
              />
            </div>

            {!roleModal.role?.is_admin ? (
              <>
                <div className="form-field">
                  <label className="form-label">Chi tiết quyền thao tác</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {Object.entries(PERMISSION_LABELS).map(([key, label]) => (
                      <label
                        key={key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '8px 10px',
                          border: '1px solid #d9e4d9',
                          borderRadius: 8,
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={roleForm.permissions.includes(key)}
                          disabled={key === 'view'}
                          onChange={() => toggleRolePermission(key)}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label">Phạm vi địa bàn mặc định</label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={roleForm.useAllAreas}
                      onChange={(e) => setRoleForm({ ...roleForm, useAllAreas: e.target.checked })}
                    />
                    <span>Toàn địa bàn</span>
                  </label>

                  {!roleForm.useAllAreas ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      {areas.map((area) => {
                        const checked = roleForm.default_areas.includes(area.id);
                        return (
                          <label
                            key={area.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              padding: '8px 10px',
                              border: '1px solid #d9e4d9',
                              borderRadius: 8,
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setRoleForm((prev) => ({
                                  ...prev,
                                  default_areas: checked
                                    ? prev.default_areas.filter((id) => id !== area.id)
                                    : [...prev.default_areas, area.id],
                                }))
                              }
                            />
                            <span>{area.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="alert-box alert-warning">
                Vai trò Quản trị viên mặc định luôn có toàn bộ quyền và phạm vi toàn địa bàn.
              </div>
            )}
          </form>
        </Modal>
      ) : null}

      {areaModal ? (
        <Modal
          title={areaModal.mode === 'create' ? 'Thêm khu vực địa bàn mới' : `Chỉnh sửa địa bàn: ${areaModal.area.name}`}
          onClose={() => setAreaModal(null)}
          maxWidth={540}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setAreaModal(null)}>
                Hủy
              </button>
              <button type="submit" form="area-form" className="btn btn-primary">
                Lưu địa bàn
              </button>
            </>
          }
        >
          <form id="area-form" onSubmit={handleSaveArea} className="form-grid">
            {modalError ? (
              <div className="alert-box alert-error form-field full">{modalError}</div>
            ) : null}

            <div className="form-field full">
              <label className="form-label">Tên khu vực địa bàn *</label>
              <input
                className="input"
                required
                value={areaForm.name}
                onChange={(e) => setAreaForm({ ...areaForm, name: e.target.value })}
                placeholder="Ví dụ: Tổ dân phố 6 hoặc Cụm dân cư Đồng Bẩm"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Mã địa bàn</label>
              <input
                className="input"
                value={areaForm.code}
                onChange={(e) => setAreaForm({ ...areaForm, code: e.target.value })}
                placeholder="Ví dụ: TDP-06"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Thứ tự hiển thị</label>
              <input
                type="number"
                className="input"
                value={areaForm.sort_order}
                onChange={(e) => setAreaForm({ ...areaForm, sort_order: e.target.value })}
              />
            </div>

            <div className="form-field full">
              <label className="form-label">Mô tả phạm vi</label>
              <textarea
                className="textarea"
                rows={2}
                value={areaForm.description}
                onChange={(e) => setAreaForm({ ...areaForm, description: e.target.value })}
                placeholder="Mô tả tuyến đường, khu dân cư thuộc địa bàn..."
              />
            </div>

            <div className="form-field full">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={areaForm.is_active}
                  onChange={(e) => setAreaForm({ ...areaForm, is_active: e.target.checked })}
                />
                <span>Hiển thị địa bàn này trong các danh sách &amp; bộ lọc</span>
              </label>
            </div>
          </form>
        </Modal>
      ) : null}
      {bulkAreaModalOpen ? (
        <Modal
          title={`Chỉnh sửa hàng loạt (${selectedAreaIds.length} khu vực địa bàn)`}
          onClose={() => setBulkAreaModalOpen(false)}
          maxWidth={480}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setBulkAreaModalOpen(false)}
              >
                Hủy
              </button>
              <button
                type="submit"
                form="bulk-area-form"
                className="btn btn-primary"
                disabled={bulkAreaSaving}
              >
                {bulkAreaSaving ? 'Đang lưu...' : 'Áp dụng thay đổi'}
              </button>
            </>
          }
        >
          <form id="bulk-area-form" onSubmit={handleBulkAreaSave} className="form-grid">
            {modalError ? (
              <div className="alert-box alert-error form-field full">{modalError}</div>
            ) : null}

            <div className="form-field full">
              <label className="form-label">Trạng thái hiển thị</label>
              <select
                className="select"
                value={bulkAreaForm.is_active}
                onChange={(e) => setBulkAreaForm({ ...bulkAreaForm, is_active: e.target.value })}
              >
                <option value="__KEEP__">-- Giữ nguyên trạng thái hiện tại --</option>
                <option value="1">Đang hiển thị (Kích hoạt)</option>
                <option value="0">Ẩn khỏi danh sách chọn</option>
              </select>
            </div>

            <div className="form-field full">
              <label className="form-label">Cập nhật mô tả chung (bỏ trống nếu giữ nguyên)</label>
              <textarea
                className="textarea"
                rows={2}
                value={bulkAreaForm.description}
                onChange={(e) => setBulkAreaForm({ ...bulkAreaForm, description: e.target.value })}
                placeholder="Nhập mô tả mới để áp dụng cho tất cả địa bàn đã chọn..."
              />
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
