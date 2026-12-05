export const ALL_PERMISSIONS = [
  { key: 'view', label: 'Xem dữ liệu' },
  { key: 'create', label: 'Thêm mới' },
  { key: 'edit', label: 'Chỉnh sửa' },
  { key: 'renew', label: 'Gia hạn / Đổi trạng thái' },
  { key: 'delete', label: 'Xóa hồ sơ' },
  { key: 'export', label: 'Xuất báo cáo / CSV' },
  { key: 'manage_areas', label: 'Quản trị khu vực địa bàn' },
  { key: 'manage_users', label: 'Quản trị tài khoản & phân quyền' },
];

export function hasPermission(user, perm) {
  if (!user) return false;
  if (user.isAdmin) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
}

export function canAccessArea(user, areaId) {
  if (!user) return false;
  if (user.isAdmin) return true;
  if (!Array.isArray(user.allowedAreas) || user.allowedAreas.length === 0) return false;
  if (user.allowedAreas.includes('ALL')) return true;
  const targetId = Number(areaId);
  return user.allowedAreas.some((id) => Number(id) === targetId);
}

export function buildAreaFilter(user, columnName = 'area_id') {
  if (user.isAdmin || (user.allowedAreas && user.allowedAreas.includes('ALL'))) {
    return { clause: '1=1', params: [] };
  }
  const numericIds = (user.allowedAreas || [])
    .map((x) => Number(x))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (numericIds.length === 0) {
    return { clause: '1=0', params: [] };
  }
  const placeholders = numericIds.map(() => '?').join(', ');
  return {
    clause: `${columnName} IN (${placeholders})`,
    params: numericIds,
  };
}

export function requirePermission(perm) {
  return (req, res, next) => {
    if (!hasPermission(req.user, perm)) {
      return res.status(403).json({
        message: `Tài khoản của bạn không có quyền thực hiện thao tác này (${perm}).`,
      });
    }
    next();
  };
}

export function requireAnyPermission(perms = []) {
  return (req, res, next) => {
    if (req.user?.isAdmin || perms.some((p) => hasPermission(req.user, p))) {
      return next();
    }
    return res.status(403).json({
      message: 'Tài khoản của bạn không có quyền truy cập phân hệ này.',
    });
  };
}

export function requireAdmin(req, res, next) {
  if (!req.user?.isAdmin && !hasPermission(req.user, 'manage_users')) {
    return res.status(403).json({
      message: 'Chỉ Quản trị viên mới có quyền truy cập phân hệ này.',
    });
  }
  next();
}
