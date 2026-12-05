import express from 'express';
import { execute, queryAll, queryOne, runTransaction } from '../db/adapter.js';
import { authenticateToken, requireActiveUser } from '../middleware/auth.js';
import { hasPermission, requireAnyPermission, requirePermission } from '../middleware/rbac.js';
import { logAudit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getNowTimestamp } from '../utils/status.js';

const router = express.Router();

router.use(authenticateToken, requireActiveUser);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const includeHidden =
      req.query.includeHidden === '1' &&
      (req.user.isAdmin || hasPermission(req.user, 'manage_areas') || hasPermission(req.user, 'manage_users'));

    const allAreas = await queryAll(
      `SELECT a.*,
        (SELECT COUNT(*) FROM households h WHERE h.area_id = a.id) AS household_count,
        (SELECT COUNT(*) FROM residents r WHERE r.area_id = a.id AND r.residence_status != 'Đã chuyển đi') AS resident_count
       FROM areas a
       ${includeHidden ? '' : 'WHERE a.is_active = 1'}
       ORDER BY a.sort_order ASC, a.id ASC`
    );

    const accessible =
      req.user.isAdmin || req.user.allowedAreas.includes('ALL') || includeHidden
        ? allAreas
        : allAreas.filter((a) => req.user.allowedAreas.some((id) => Number(id) === Number(a.id)));

    res.json({
      items: accessible.map((a) => ({
        ...a,
        is_active: Boolean(a.is_active),
        household_count: Number(a.household_count || 0),
        resident_count: Number(a.resident_count || 0),
      })),
    });
  })
);

router.post(
  '/',
  requireAnyPermission(['manage_areas', 'manage_users']),
  asyncHandler(async (req, res) => {
    const { name, code = '', sort_order, is_active = true, description = '' } = req.body || {};
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ message: 'Vui lòng nhập tên khu vực địa bàn.' });
    }

    const dup = await queryOne('SELECT id FROM areas WHERE lower(name) = ?', [cleanName.toLowerCase()]);
    if (dup) {
      return res.status(409).json({ message: `Khu vực "${cleanName}" đã tồn tại.` });
    }

    let nextOrder = Number(sort_order);
    if (!Number.isFinite(nextOrder)) {
      const maxRow = await queryOne('SELECT MAX(sort_order) AS max_order FROM areas');
      nextOrder = Number(maxRow?.max_order || 0) + 1;
    }

    const cleanCode = String(code || '').trim().toUpperCase() || `DB-${Date.now().toString().slice(-4)}`;
    const now = getNowTimestamp();

    const result = await execute(
      `INSERT INTO areas (name, code, sort_order, is_active, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [cleanName, cleanCode, nextOrder, is_active ? 1 : 0, String(description || '').trim(), now, now]
    );

    const created = await queryOne('SELECT * FROM areas WHERE id = ?', [result.lastInsertRowid]);
    await logAudit({
      user: req.user,
      action: 'CREATE',
      entityType: 'area',
      entityId: created.id,
      entityLabel: created.name,
      areaName: created.name,
      details: `Thêm mới khu vực địa bàn "${created.name}" (${created.code})`,
    });

    res.status(201).json({ area: { ...created, is_active: Boolean(created.is_active) } });
  })
);

router.put(
  '/reorder/batch',
  requireAnyPermission(['manage_areas', 'manage_users']),
  asyncHandler(async (req, res) => {
    const { orderedIds } = req.body || {};
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({ message: 'Danh sách sắp xếp không hợp lệ.' });
    }

    const now = getNowTimestamp();
    await runTransaction(async () => {
      for (let i = 0; i < orderedIds.length; i++) {
        await execute('UPDATE areas SET sort_order = ?, updated_at = ? WHERE id = ?', [
          i + 1,
          now,
          Number(orderedIds[i]),
        ]);
      }
    });

    await logAudit({
      user: req.user,
      action: 'UPDATE',
      entityType: 'area',
      entityLabel: 'Sắp xếp thứ tự địa bàn',
      details: `Cập nhật thứ tự ${orderedIds.length} khu vực địa bàn`,
    });

    res.json({ message: 'Đã cập nhật thứ tự khu vực địa bàn.' });
  })
);

router.post(
  '/bulk-update',
  requireAnyPermission(['manage_areas', 'manage_users']),
  asyncHandler(async (req, res) => {
    const { ids, updates = {} } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'Vui lòng chọn ít nhất một địa bàn.' });
    }
    const numericIds = Array.from(new Set(ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)));
    const placeholders = numericIds.map(() => '?').join(', ');
    const rows = await queryAll(`SELECT * FROM areas WHERE id IN (${placeholders})`, numericIds);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy địa bàn nào.' });
    }

    const now = getNowTimestamp();
    await runTransaction(async () => {
      for (const row of rows) {
        const nextActive = updates.is_active !== undefined ? (updates.is_active ? 1 : 0) : row.is_active;
        const nextDesc =
          updates.description !== undefined && updates.description !== ''
            ? String(updates.description).trim()
            : row.description;
        await execute('UPDATE areas SET is_active = ?, description = ?, updated_at = ? WHERE id = ?', [
          nextActive,
          nextDesc,
          now,
          row.id,
        ]);
      }
    });

    await logAudit({
      user: req.user,
      action: 'UPDATE',
      entityType: 'area',
      entityLabel: `Cập nhật hàng loạt ${rows.length} địa bàn`,
      details: rows.map((r) => r.name).join(', '),
    });

    res.json({ updatedCount: rows.length, message: `Đã cập nhật ${rows.length} địa bàn.` });
  })
);

router.post(
  '/bulk-delete',
  requirePermission('manage_areas'),
  asyncHandler(async (req, res) => {
    const { ids } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'Vui lòng chọn ít nhất một địa bàn để xóa.' });
    }
    const numericIds = Array.from(new Set(ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)));
    const placeholders = numericIds.map(() => '?').join(', ');
    const rows = await queryAll(`SELECT * FROM areas WHERE id IN (${placeholders})`, numericIds);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy địa bàn.' });
    }

    for (const row of rows) {
      const hhCount = await queryOne('SELECT COUNT(*) AS count FROM households WHERE area_id = ?', [row.id]);
      const resCount = await queryOne('SELECT COUNT(*) AS count FROM residents WHERE area_id = ?', [row.id]);
      if (Number(hhCount?.count || 0) > 0 || Number(resCount?.count || 0) > 0) {
        return res.status(400).json({
          message: `Địa bàn "${row.name}" đang có hộ hoặc nhân khẩu trực thuộc, không thể xóa.`,
        });
      }
    }

    await runTransaction(async () => {
      await execute(`DELETE FROM areas WHERE id IN (${placeholders})`, numericIds);
    });

    await logAudit({
      user: req.user,
      action: 'DELETE',
      entityType: 'area',
      entityLabel: `Xóa hàng loạt ${rows.length} địa bàn`,
      details: rows.map((r) => r.name).join(', '),
    });

    res.json({ deletedCount: rows.length, message: `Đã xóa ${rows.length} địa bàn.` });
  })
);

router.put(
  '/:id',
  requireAnyPermission(['manage_areas', 'manage_users']),
  asyncHandler(async (req, res) => {
    const existing = await queryOne('SELECT * FROM areas WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy khu vực địa bàn.' });
    }

    const { name, code, sort_order, is_active, description } = req.body || {};
    const nextName = String(name ?? existing.name).trim();
    if (!nextName) {
      return res.status(400).json({ message: 'Tên khu vực địa bàn không được để trống.' });
    }

    const dup = await queryOne('SELECT id FROM areas WHERE lower(name) = ? AND id != ?', [
      nextName.toLowerCase(),
      existing.id,
    ]);
    if (dup) {
      return res.status(409).json({ message: `Tên khu vực "${nextName}" đã tồn tại.` });
    }

    const nextCode = String(code ?? existing.code).trim().toUpperCase();
    const nextOrder = sort_order !== undefined ? Number(sort_order) : existing.sort_order;
    const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active;
    const nextDesc = String(description ?? existing.description).trim();

    await execute(
      `UPDATE areas SET name = ?, code = ?, sort_order = ?, is_active = ?, description = ?, updated_at = ? WHERE id = ?`,
      [nextName, nextCode, nextOrder, nextActive, nextDesc, getNowTimestamp(), existing.id]
    );

    const updated = await queryOne('SELECT * FROM areas WHERE id = ?', [existing.id]);
    await logAudit({
      user: req.user,
      action: 'UPDATE',
      entityType: 'area',
      entityId: updated.id,
      entityLabel: updated.name,
      areaName: updated.name,
      details: `Cập nhật địa bàn "${updated.name}" (${nextActive ? 'Hiển thị' : 'Đang ẩn'})`,
    });

    res.json({ area: { ...updated, is_active: Boolean(updated.is_active) } });
  })
);

router.delete(
  '/:id',
  requirePermission('manage_areas'),
  asyncHandler(async (req, res) => {
    const existing = await queryOne('SELECT * FROM areas WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy khu vực địa bàn.' });
    }

    const hhCount = await queryOne('SELECT COUNT(*) AS count FROM households WHERE area_id = ?', [existing.id]);
    const resCount = await queryOne('SELECT COUNT(*) AS count FROM residents WHERE area_id = ?', [existing.id]);
    if (Number(hhCount?.count || 0) > 0 || Number(resCount?.count || 0) > 0) {
      return res.status(400).json({
        message: 'Địa bàn đang có hộ hoặc nhân khẩu trực thuộc. Vui lòng dùng chức năng "Ẩn địa bàn" thay vì xóa.',
      });
    }

    await execute('DELETE FROM areas WHERE id = ?', [existing.id]);
    await logAudit({
      user: req.user,
      action: 'DELETE',
      entityType: 'area',
      entityId: existing.id,
      entityLabel: existing.name,
      areaName: existing.name,
      details: `Xóa khu vực địa bàn "${existing.name}"`,
    });

    res.json({ message: 'Đã xóa khu vực địa bàn.' });
  })
);

export default router;
