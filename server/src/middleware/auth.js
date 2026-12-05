import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { queryAll, queryOne } from '../db/adapter.js';

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export async function loadUserWithRole(userId) {
  const row = await queryOne(
    `SELECT
       u.id, u.username, u.email, u.full_name, u.phone, u.status,
       u.role_id, u.allowed_permissions_json, u.allowed_areas_json, u.note, u.last_login_at, u.created_at,
       r.code AS role_code, r.name AS role_name, r.is_admin AS role_is_admin,
       r.permissions_json AS role_permissions_json,
       r.default_areas_json AS role_default_areas_json
     FROM users u
     LEFT JOIN roles r ON u.role_id = r.id
     WHERE u.id = ?`,
    [userId]
  );

  if (!row) return null;

  const isAdmin = Boolean(row.role_is_admin);
  const rolePermissions = safeJsonParse(row.role_permissions_json, []);
  const userOverridePerms = row.allowed_permissions_json
    ? safeJsonParse(row.allowed_permissions_json, null)
    : null;

  const permissions = isAdmin
    ? ['view', 'create', 'edit', 'renew', 'delete', 'export', 'manage_areas', 'manage_users']
    : userOverridePerms ?? rolePermissions;

  const userOverrideAreas = row.allowed_areas_json
    ? safeJsonParse(row.allowed_areas_json, null)
    : null;
  const roleDefaultAreas = safeJsonParse(row.role_default_areas_json, []);
  const allowedAreas = isAdmin ? ['ALL'] : userOverrideAreas ?? roleDefaultAreas;

  let allowedAreaNames = [];
  if (allowedAreas.includes('ALL')) {
    allowedAreaNames = ['ALL'];
  } else if (allowedAreas.length > 0) {
    const allAreas = await queryAll('SELECT id, name FROM areas ORDER BY sort_order ASC, id ASC');
    const areaMap = new Map(allAreas.map((a) => [Number(a.id), a.name]));
    allowedAreaNames = allowedAreas.map((id) => areaMap.get(Number(id))).filter(Boolean);
  }

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    full_name: row.full_name,
    phone: row.phone,
    status: row.status,
    role_id: row.role_id,
    role_code: row.role_code,
    role_name: row.role_name || 'Chưa phân vai trò',
    isAdmin,
    permissions,
    hasCustomPermissions: Boolean(userOverridePerms),
    allowedAreas,
    allowedAreaNames,
    hasCustomAreas: Boolean(userOverrideAreas),
    note: row.note,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
  };
}

export async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ message: 'Vui lòng đăng nhập để tiếp tục.' });
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const user = await loadUserWithRole(payload.userId);
    if (!user) {
      return res.status(401).json({ message: 'Phiên đăng nhập không hợp lệ hoặc tài khoản không tồn tại.' });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
  }
}

export function requireActiveUser(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Chưa xác thực người dùng.' });
  }
  if (req.user.status === 'pending') {
    return res.status(403).json({
      code: 'ACCOUNT_PENDING',
      message: 'Tài khoản đang chờ Admin phê duyệt và phân quyền.',
    });
  }
  if (req.user.status === 'locked') {
    return res.status(403).json({
      code: 'ACCOUNT_LOCKED',
      message: 'Tài khoản đã bị khóa. Vui lòng liên hệ Quản trị viên.',
    });
  }
  if (req.user.status !== 'active' || !req.user.role_id) {
    return res.status(403).json({
      code: 'NO_ROLE',
      message: 'Tài khoản chưa được kích hoạt hoặc chưa được gán vai trò.',
    });
  }
  next();
}
