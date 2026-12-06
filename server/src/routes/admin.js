import express from 'express';
import bcrypt from 'bcryptjs';
import { execute, queryAll, queryOne, runTransaction } from '../db/adapter.js';
import { authenticateToken, loadUserWithRole, requireActiveUser } from '../middleware/auth.js';
import { ALL_PERMISSIONS, requireAdmin } from '../middleware/rbac.js';
import { logAudit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePositiveIntId, validateStrongPassword } from '../utils/security.js';
import { getNowTimestamp } from '../utils/status.js';

const router = express.Router();

router.use(authenticateToken, requireActiveUser, requireAdmin);

function parseJsonArray(raw, fallback = []) {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const rows = await queryAll(
      `SELECT u.id, u.username, u.email, u.full_name, u.phone, u.status, u.role_id,
              u.allowed_permissions_json, u.allowed_areas_json, u.note, u.last_login_at, u.created_at,
              r.name AS role_name, r.code AS role_code, r.is_admin AS role_is_admin,
              r.permissions_json AS role_permissions_json,
              r.default_areas_json AS role_default_areas_json
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       ORDER BY CASE u.status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END, u.created_at DESC`
    );

    const areas = await queryAll(
      'SELECT id, name, code, sort_order, is_active FROM areas ORDER BY sort_order ASC, id ASC'
    );

    const items = rows.map((u) => {
      const rolePerms = parseJsonArray(u.role_permissions_json, ['view']);
      const userPerms = u.allowed_permissions_json ? parseJsonArray(u.allowed_permissions_json, null) : null;
      const roleAreas = parseJsonArray(u.role_default_areas_json, ['ALL']);
      const userAreas = u.allowed_areas_json ? parseJsonArray(u.allowed_areas_json, null) : null;

      return {
        ...u,
        is_admin: Boolean(u.role_is_admin),
        allowed_permissions: userPerms,
        role_permissions: rolePerms,
        effective_permissions: Boolean(u.role_is_admin)
          ? ALL_PERMISSIONS.map((p) => p.key)
          : userPerms ?? rolePerms,
        allowed_areas: userAreas,
        role_default_areas: roleAreas,
        effective_areas: Boolean(u.role_is_admin) ? ['ALL'] : userAreas ?? roleAreas,
      };
    });

    res.json({
      items,
      pendingCount: items.filter((u) => u.status === 'pending').length,
      areas: areas.map((a) => ({ ...a, is_active: Boolean(a.is_active) })),
    });
  })
);

router.put(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const targetId = parsePositiveIntId(req.params.id);
    if (!targetId) {
      return res.status(400).json({ message: 'ID tài khoản không hợp lệ.' });
    }

    const existing = await loadUserWithRole(targetId);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy tài khoản.' });
    }

    const {
      full_name,
      phone,
      username,
      email,
      note,
      status,
      role_id,
      allowed_areas,
      allowed_permissions,
      new_password,
    } = req.body || {};

    const nextFullName =
      full_name !== undefined ? String(full_name).trim() : existing.full_name;
    if (!nextFullName) {
      return res.status(400).json({ message: 'Họ và tên không được để trống.' });
    }

    const nextPhone = phone !== undefined ? String(phone || '').trim() : existing.phone || '';
    const nextNote = note !== undefined ? String(note || '').trim() : existing.note || '';

    const nextUsername =
      username !== undefined ? String(username).trim().toLowerCase() : existing.username;
    if (!nextUsername || nextUsername.length < 3) {
      return res.status(400).json({ message: 'Tên đăng nhập phải có ít nhất 3 ký tự.' });
    }
    if (!/^[a-z0-9_.-]+$/.test(nextUsername)) {
      return res.status(400).json({
        message: 'Tên đăng nhập chỉ gồm chữ thường, số và ký tự _ . -',
      });
    }

    const dupUsername = await queryOne(
      'SELECT id FROM users WHERE lower(username) = ? AND id != ?',
      [nextUsername, targetId]
    );
    if (dupUsername) {
      return res.status(409).json({ message: `Tên đăng nhập "${nextUsername}" đã được sử dụng.` });
    }

    const nextEmail = email !== undefined ? String(email).trim().toLowerCase() : existing.email;
    if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      return res.status(400).json({ message: 'Địa chỉ email không hợp lệ.' });
    }

    const dupEmail = await queryOne(
      'SELECT id FROM users WHERE lower(email) = ? AND id != ?',
      [nextEmail, targetId]
    );
    if (dupEmail) {
      return res.status(409).json({ message: `Email "${nextEmail}" đã được đăng ký cho tài khoản khác.` });
    }

    const allowedStatuses = ['pending', 'active', 'locked'];
    const nextStatus = status ?? existing.status;

    if (!allowedStatuses.includes(nextStatus)) {
      return res.status(400).json({ message: 'Trạng thái tài khoản không hợp lệ.' });
    }

    if (targetId === req.user.id && nextStatus !== 'active') {
      return res.status(400).json({
        message: 'Không thể tự khóa hoặc chuyển trạng thái chờ duyệt cho tài khoản đang đăng nhập.',
      });
    }

    const nextRoleId = role_id === undefined ? existing.role_id : role_id ? Number(role_id) : null;
    if (nextStatus === 'active' && !nextRoleId) {
      return res.status(400).json({ message: 'Vui lòng chọn vai trò trước khi kích hoạt tài khoản.' });
    }

    let nextRole = null;
    if (nextRoleId) {
      nextRole = await queryOne('SELECT id, name, is_admin FROM roles WHERE id = ?', [nextRoleId]);
      if (!nextRole) {
        return res.status(400).json({ message: 'Vai trò được chọn không tồn tại.' });
      }
    }

    if (targetId === req.user.id && (!nextRole || !nextRole.is_admin)) {
      return res.status(400).json({
        message: 'Không thể tự gỡ bỏ vai trò Quản trị viên của chính tài khoản đang đăng nhập.',
      });
    }

    if (existing.isAdmin && existing.status === 'active') {
      const losingActiveAdmin = nextStatus !== 'active' || !nextRole?.is_admin;
      if (losingActiveAdmin) {
        const otherAdmins = await queryOne(
          `SELECT COUNT(*) AS count
           FROM users u
           INNER JOIN roles r ON u.role_id = r.id
           WHERE r.is_admin = 1 AND u.status = 'active' AND u.id != ?`,
          [targetId]
        );
        if (Number(otherAdmins?.count || 0) === 0) {
          return res.status(400).json({
            message:
              'Không thể khóa hoặc hạ quyền tài khoản Quản trị viên (Admin) cuối cùng đang hoạt động.',
          });
        }
      }
    }

    let nextPasswordHash = null;
    const hasPasswordReset = new_password !== undefined && String(new_password).trim() !== '';
    if (hasPasswordReset) {
      const pwdCheck = validateStrongPassword(new_password);
      if (!pwdCheck.valid) {
        return res.status(400).json({ message: pwdCheck.message });
      }
      nextPasswordHash = bcrypt.hashSync(String(new_password), 10);
    }

    const rawCurrent = await queryOne(
      'SELECT allowed_areas_json, allowed_permissions_json FROM users WHERE id = ?',
      [targetId]
    );

    let nextAreasJson = rawCurrent?.allowed_areas_json ?? null;
    if (allowed_areas !== undefined) {
      if (allowed_areas === null || allowed_areas.length === 0) {
        nextAreasJson = null;
      } else if (allowed_areas.includes('ALL')) {
        nextAreasJson = JSON.stringify(['ALL']);
      } else {
        nextAreasJson = JSON.stringify(allowed_areas.map((x) => Number(x)).filter((n) => Number.isInteger(n)));
      }
    }

    let nextPermsJson = rawCurrent?.allowed_permissions_json ?? null;
    if (allowed_permissions !== undefined) {
      if (allowed_permissions === null) {
        nextPermsJson = null;
      } else {
        const valid = Array.from(
          new Set(allowed_permissions.filter((p) => ALL_PERMISSIONS.some((m) => m.key === p)))
        );
        if (!valid.includes('view')) valid.unshift('view');
        nextPermsJson = JSON.stringify(valid);
      }
    }

    const now = getNowTimestamp();
    if (nextPasswordHash) {
      await execute(
        `UPDATE users
         SET full_name = ?, phone = ?, username = ?, email = ?, note = ?,
             status = ?, role_id = ?, allowed_areas_json = ?, allowed_permissions_json = ?,
             password_hash = ?, updated_at = ?
         WHERE id = ?`,
        [
          nextFullName,
          nextPhone,
          nextUsername,
          nextEmail,
          nextNote,
          nextStatus,
          nextRoleId,
          nextAreasJson,
          nextPermsJson,
          nextPasswordHash,
          now,
          targetId,
        ]
      );
    } else {
      await execute(
        `UPDATE users
         SET full_name = ?, phone = ?, username = ?, email = ?, note = ?,
             status = ?, role_id = ?, allowed_areas_json = ?, allowed_permissions_json = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          nextFullName,
          nextPhone,
          nextUsername,
          nextEmail,
          nextNote,
          nextStatus,
          nextRoleId,
          nextAreasJson,
          nextPermsJson,
          now,
          targetId,
        ]
      );
    }

    const updated = await loadUserWithRole(targetId);

    let action = 'UPDATE_ROLE';
    if (existing.status === 'pending' && nextStatus === 'active') action = 'APPROVE_USER';
    else if (nextStatus === 'locked' && existing.status !== 'locked') action = 'LOCK_USER';
    else if (
      nextFullName !== existing.full_name ||
      nextUsername !== existing.username ||
      nextEmail !== existing.email ||
      hasPasswordReset
    ) {
      action = 'UPDATE';
    }

    const areaDisplay = updated.allowedAreaNames.includes('ALL')
      ? 'Toàn địa bàn'
      : updated.allowedAreaNames.join(', ') || 'Chưa gán';

    await logAudit({
      user: req.user,
      action,
      entityType: 'user',
      entityId: updated.id,
      entityLabel: `${updated.full_name} (${updated.username})`,
      details: `Trạng thái: ${updated.status}, Vai trò: ${updated.role_name}, Phạm vi: ${areaDisplay}, Quyền: ${updated.permissions.join(', ')}${
        hasPasswordReset ? ', Đã đặt lại mật khẩu mới' : ''
      }`,
    });

    res.json({ user: updated });
  })
);

router.delete(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const targetId = parsePositiveIntId(req.params.id);
    if (!targetId) {
      return res.status(400).json({ message: 'ID tài khoản không hợp lệ.' });
    }

    if (targetId === req.user.id) {
      return res.status(400).json({ message: 'Không thể tự xóa chính tài khoản đang đăng nhập.' });
    }

    const existing = await loadUserWithRole(targetId);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy tài khoản.' });
    }

    if (existing.isAdmin && existing.status === 'active') {
      const otherAdmins = await queryOne(
        `SELECT COUNT(*) AS count
         FROM users u
         INNER JOIN roles r ON u.role_id = r.id
         WHERE r.is_admin = 1 AND u.status = 'active' AND u.id != ?`,
        [targetId]
      );
      if (Number(otherAdmins?.count || 0) === 0) {
        return res.status(400).json({
          message: 'Không thể xóa tài khoản Quản trị viên (Admin) cuối cùng đang hoạt động.',
        });
      }
    }

    await runTransaction(async () => {
      // Giữ lại toàn bộ lịch sử tên/tài khoản trong audit_logs và residence_events trước khi xóa user
      await execute('UPDATE audit_logs SET user_id = NULL WHERE user_id = ?', [targetId]);
      await execute('UPDATE residence_events SET performed_by = NULL WHERE performed_by = ?', [targetId]);
      await execute('UPDATE residents SET created_by = NULL WHERE created_by = ?', [targetId]);
      await execute('UPDATE residents SET updated_by = NULL WHERE updated_by = ?', [targetId]);
      await execute('UPDATE households SET created_by = NULL WHERE created_by = ?', [targetId]);
      await execute('UPDATE households SET updated_by = NULL WHERE updated_by = ?', [targetId]);
      await execute('DELETE FROM users WHERE id = ?', [targetId]);
    });

    await logAudit({
      user: req.user,
      action: 'DELETE',
      entityType: 'user',
      entityId: existing.id,
      entityLabel: `${existing.full_name} (${existing.username})`,
      details: `Xóa tài khoản "${existing.full_name}" (@${existing.username}, vai trò: ${existing.role_name}). Lịch sử nhật ký thao tác được bảo toàn.`,
    });

    res.json({ message: `Đã xóa tài khoản "${existing.full_name}".` });
  })
);

router.get(
  '/roles',
  asyncHandler(async (req, res) => {
    const rows = await queryAll(
      `SELECT r.*, COUNT(u.id) AS user_count
       FROM roles r
       LEFT JOIN users u ON u.role_id = r.id
       GROUP BY r.id
       ORDER BY r.is_admin DESC, r.id ASC`
    );

    const areas = await queryAll(
      'SELECT id, name, code, sort_order, is_active FROM areas ORDER BY sort_order ASC, id ASC'
    );

    const items = rows.map((r) => ({
      ...r,
      is_admin: Boolean(r.is_admin),
      user_count: Number(r.user_count || 0),
      permissions: parseJsonArray(r.permissions_json, ['view']),
      default_areas: parseJsonArray(r.default_areas_json, ['ALL']),
    }));

    res.json({
      items,
      permissionCatalog: ALL_PERMISSIONS,
      areas: areas.map((a) => ({ ...a, is_active: Boolean(a.is_active) })),
    });
  })
);

router.post(
  '/roles',
  asyncHandler(async (req, res) => {
    const { name, description = '', permissions = ['view'], default_areas = ['ALL'] } = req.body || {};
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ message: 'Vui lòng nhập tên vai trò / vị trí.' });
    }

    const code = `role_${Date.now().toString(36)}`;
    const validPerms = Array.from(
      new Set(permissions.filter((p) => ALL_PERMISSIONS.some((m) => m.key === p)))
    );
    if (!validPerms.includes('view')) validPerms.unshift('view');

    const normalizedAreas =
      Array.isArray(default_areas) && default_areas.length
        ? default_areas.includes('ALL')
          ? ['ALL']
          : default_areas.map((x) => Number(x)).filter((n) => Number.isInteger(n))
        : ['ALL'];

    const now = getNowTimestamp();
    const result = await execute(
      `INSERT INTO roles (code, name, description, is_admin, permissions_json, default_areas_json, created_at, updated_at)
       VALUES (?, ?, ?, 0, ?, ?, ?, ?)`,
      [
        code,
        cleanName,
        String(description || '').trim(),
        JSON.stringify(validPerms),
        JSON.stringify(normalizedAreas.length ? normalizedAreas : ['ALL']),
        now,
        now,
      ]
    );

    const created = await queryOne('SELECT * FROM roles WHERE id = ?', [result.lastInsertRowid]);
    await logAudit({
      user: req.user,
      action: 'UPDATE_ROLE',
      entityType: 'role',
      entityId: created.id,
      entityLabel: created.name,
      details: `Tạo vai trò mới với quyền: ${validPerms.join(', ')}`,
    });

    res.status(201).json({
      role: {
        ...created,
        is_admin: Boolean(created.is_admin),
        permissions: validPerms,
        default_areas: parseJsonArray(created.default_areas_json, ['ALL']),
      },
    });
  })
);

router.put(
  '/roles/:id',
  asyncHandler(async (req, res) => {
    const roleId = parsePositiveIntId(req.params.id);
    if (!roleId) {
      return res.status(400).json({ message: 'ID vai trò không hợp lệ.' });
    }
    const existing = await queryOne('SELECT * FROM roles WHERE id = ?', [roleId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy vai trò.' });
    }

    const { name, description, permissions, default_areas } = req.body || {};
    const nextName = String(name ?? existing.name).trim();
    const nextDesc = String(description ?? existing.description).trim();
    const now = getNowTimestamp();

    if (existing.is_admin) {
      await execute('UPDATE roles SET name = ?, description = ?, updated_at = ? WHERE id = ?', [
        nextName,
        nextDesc,
        now,
        existing.id,
      ]);
    } else {
      const validPerms = Array.isArray(permissions)
        ? Array.from(new Set(permissions.filter((p) => ALL_PERMISSIONS.some((m) => m.key === p))))
        : parseJsonArray(existing.permissions_json, ['view']);
      if (!validPerms.includes('view')) validPerms.unshift('view');

      const nextAreas =
        Array.isArray(default_areas) && default_areas.length
          ? default_areas.includes('ALL')
            ? ['ALL']
            : default_areas.map((x) => Number(x)).filter((n) => Number.isInteger(n))
          : parseJsonArray(existing.default_areas_json, ['ALL']);

      await execute(
        `UPDATE roles
         SET name = ?, description = ?, permissions_json = ?, default_areas_json = ?, updated_at = ?
         WHERE id = ?`,
        [
          nextName,
          nextDesc,
          JSON.stringify(validPerms),
          JSON.stringify(nextAreas.length ? nextAreas : ['ALL']),
          now,
          existing.id,
        ]
      );
    }

    const updated = await queryOne('SELECT * FROM roles WHERE id = ?', [existing.id]);
    await logAudit({
      user: req.user,
      action: 'UPDATE_ROLE',
      entityType: 'role',
      entityId: updated.id,
      entityLabel: updated.name,
      details: `Cập nhật cấu hình quyền cho vai trò "${updated.name}"`,
    });

    res.json({
      role: {
        ...updated,
        is_admin: Boolean(updated.is_admin),
        permissions: parseJsonArray(updated.permissions_json, ['view']),
        default_areas: parseJsonArray(updated.default_areas_json, ['ALL']),
      },
    });
  })
);

router.delete(
  '/roles/:id',
  asyncHandler(async (req, res) => {
    const roleId = parsePositiveIntId(req.params.id);
    if (!roleId) {
      return res.status(400).json({ message: 'ID vai trò không hợp lệ.' });
    }
    const existing = await queryOne('SELECT * FROM roles WHERE id = ?', [roleId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy vai trò.' });
    }
    if (existing.is_admin) {
      return res.status(400).json({ message: 'Không thể xóa vai trò Quản trị viên mặc định.' });
    }
    const usage = await queryOne('SELECT COUNT(*) AS count FROM users WHERE role_id = ?', [existing.id]);
    if (Number(usage?.count || 0) > 0) {
      return res.status(400).json({
        message: 'Đang có tài khoản sử dụng vai trò này. Vui lòng chuyển vai trò cho họ trước khi xóa.',
      });
    }

    await execute('DELETE FROM roles WHERE id = ?', [existing.id]);
    await logAudit({
      user: req.user,
      action: 'UPDATE_ROLE',
      entityType: 'role',
      entityId: existing.id,
      entityLabel: existing.name,
      details: `Xóa vai trò "${existing.name}"`,
    });

    res.json({ message: 'Đã xóa vai trò.' });
  })
);

router.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const { search = '', action = 'ALL', page = 1, limit = 25 } = req.query;
    const conditions = ['1=1'];
    const params = [];

    if (action && action !== 'ALL') {
      conditions.push('action = ?');
      params.push(action);
    }
    if (String(search).trim()) {
      const q = `%${String(search).trim().toLowerCase()}%`;
      conditions.push(
        '(lower(username) LIKE ? OR lower(full_name) LIKE ? OR lower(entity_label) LIKE ? OR lower(details) LIKE ? OR lower(area_name) LIKE ?)'
      );
      params.push(q, q, q, q, q);
    }

    const all = await queryAll(
      `SELECT * FROM audit_logs WHERE ${conditions.join(' AND ')} ORDER BY id DESC`,
      params
    );

    const p = Math.max(1, Number(page));
    const l = Math.min(100, Math.max(1, Number(limit)));
    const total = all.length;
    const start = (p - 1) * l;

    res.json({
      items: all.slice(start, start + l),
      total,
      page: p,
      limit: l,
      totalPages: Math.max(1, Math.ceil(total / l)),
    });
  })
);

export default router;
