import express from 'express';
import { execute, queryAll, queryOne, runTransaction } from '../db/adapter.js';
import { authenticateToken, requireActiveUser } from '../middleware/auth.js';
import { buildAreaFilter, canAccessArea, requirePermission } from '../middleware/rbac.js';
import { logAudit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  buildCsv,
  enrichResident,
  formatDateVi,
  getNowTimestamp,
  normalizeDateToIso,
} from '../utils/status.js';

const router = express.Router();

router.use(authenticateToken, requireActiveUser);

function parseChildrenJson(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function enrichHousehold(row) {
  const children = parseChildrenJson(row.children_json);
  return {
    ...row,
    area: row.area_name || '',
    has_children: Boolean(row.has_children),
    children_count: Number(row.children_count || children.length || 0),
    children,
    resident_count: row.resident_count !== undefined ? Number(row.resident_count || 0) : undefined,
    alert_count: row.alert_count !== undefined ? Number(row.alert_count || 0) : undefined,
  };
}

function normalizeChildrenPayload({ has_children, children_count, children }) {
  const hasFlag =
    has_children === true || has_children === 1 || has_children === '1' || has_children === 'true';
  if (!hasFlag) {
    return { ok: true, hasChildren: 0, childrenCount: 0, childrenJson: '[]' };
  }

  const rawList = Array.isArray(children) ? children : [];
  const normalized = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i] || {};
    const fullName = String(item.full_name || '').trim();
    const rawDob = String(item.dob || '').trim();
    const idNumber = String(item.id_number || '').trim().toUpperCase();

    if (!fullName && !rawDob && !idNumber) {
      continue;
    }
    if (!fullName) {
      return { ok: false, message: `Vui lòng nhập họ và tên cho trẻ em thứ ${i + 1}.` };
    }

    let cleanDob = '';
    if (rawDob) {
      cleanDob = normalizeDateToIso(rawDob);
      if (!cleanDob) {
        return {
          ok: false,
          message: `Ngày sinh của trẻ "${fullName}" không hợp lệ (định dạng dd/mm/yyyy).`,
        };
      }
    }

    normalized.push({
      full_name: fullName,
      dob: cleanDob,
      id_number: idNumber,
    });
  }

  const explicitCount = Number(children_count || 0);
  const finalCount = Math.max(normalized.length, Number.isFinite(explicitCount) && explicitCount > 0 ? explicitCount : 0);

  return {
    ok: true,
    hasChildren: 1,
    childrenCount: finalCount,
    childrenJson: JSON.stringify(normalized),
  };
}

async function queryFilteredHouseholds(user, query) {
  const { search = '', area_id = '', type = '', has_children = 'ALL', sortBy = 'code', sortDir = 'asc' } =
    query;
  const areaFilter = buildAreaFilter(user, 'h.area_id');
  const conditions = [areaFilter.clause];
  const params = [...areaFilter.params];

  if (area_id && area_id !== 'ALL') {
    conditions.push('h.area_id = ?');
    params.push(Number(area_id));
  }
  if (type && type !== 'ALL') {
    conditions.push('h.type = ?');
    params.push(type);
  }
  if (has_children === '1' || has_children === 'true') {
    conditions.push('h.has_children = 1');
  } else if (has_children === '0' || has_children === 'false') {
    conditions.push('(h.has_children = 0 OR h.has_children IS NULL)');
  }
  if (String(search).trim()) {
    const q = `%${String(search).trim().toLowerCase()}%`;
    conditions.push(
      `(lower(h.code) LIKE ? OR lower(h.name) LIKE ? OR lower(h.head_name) LIKE ? OR lower(h.address) LIKE ? OR lower(h.head_phone) LIKE ? OR lower(COALESCE(h.children_json, '')) LIKE ?)`
    );
    params.push(q, q, q, q, q, q);
  }

  const allowedSort = {
    code: 'h.code',
    name: 'h.name',
    type: 'h.type',
    head_name: 'h.head_name',
    area: 'area_name',
    resident_count: 'resident_count',
    children_count: 'h.children_count',
    created_at: 'h.created_at',
  };
  const sortCol = allowedSort[sortBy] || 'h.code';
  const dir = String(sortDir).toLowerCase() === 'desc' ? 'DESC' : 'ASC';

  const rows = await queryAll(
    `SELECT
       h.*,
       a.name AS area_name,
       COUNT(CASE WHEN r.residence_status != 'Đã chuyển đi' THEN 1 END) AS resident_count
     FROM households h
     LEFT JOIN areas a ON h.area_id = a.id
     LEFT JOIN residents r ON r.household_id = h.id
     WHERE ${conditions.join(' AND ')}
     GROUP BY h.id, a.name
     ORDER BY ${sortCol} ${dir}, h.id ASC`,
    params
  );

  const alertRows = await queryAll(
    `SELECT r.household_id, r.subject_type, r.expiry_date, r.visa_expiry_date, r.passport_expiry_date, r.residence_status
     FROM residents r
     WHERE r.household_id IS NOT NULL AND r.residence_status != 'Đã chuyển đi'`
  );

  const alertMap = new Map();
  for (const r of alertRows) {
    const enriched = enrichResident(r);
    if (enriched.validity_status === 'expired' || enriched.validity_status === 'expiring') {
      alertMap.set(r.household_id, (alertMap.get(r.household_id) || 0) + 1);
    }
  }

  return rows.map((h) =>
    enrichHousehold({
      ...h,
      alert_count: alertMap.get(h.id) || 0,
    })
  );
}

router.get(
  '/',
  requirePermission('view'),
  asyncHandler(async (req, res) => {
    const rows = await queryFilteredHouseholds(req.user, req.query);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const total = rows.length;
    const start = (page - 1) * limit;
    const items = rows.slice(start, start + limit);

    res.json({
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

router.get(
  '/all-options',
  requirePermission('view'),
  asyncHandler(async (req, res) => {
    const areaFilter = buildAreaFilter(req.user, 'h.area_id');
    const items = await queryAll(
      `SELECT h.id, h.code, h.name, h.type, h.area_id, a.name AS area_name, h.address, h.head_name, h.head_phone
       FROM households h
       LEFT JOIN areas a ON h.area_id = a.id
       WHERE ${areaFilter.clause}
       ORDER BY a.sort_order ASC, h.name ASC`,
      areaFilter.params
    );
    res.json({ items: items.map((i) => ({ ...i, area: i.area_name || '' })) });
  })
);

router.get(
  '/export',
  requirePermission('export'),
  asyncHandler(async (req, res) => {
    const rows = await queryFilteredHouseholds(req.user, req.query);
    const csv = buildCsv(
      [
        { key: 'code', label: 'Mã hộ/cơ sở' },
        { key: 'name', label: 'Tên hộ/cơ sở' },
        { key: 'type', label: 'Loại hình' },
        { key: 'head_name', label: 'Chủ hộ / Đại diện' },
        { key: 'head_phone', label: 'SĐT liên hệ' },
        { key: 'area', label: 'Khu vực địa bàn' },
        { key: 'address', label: 'Địa chỉ' },
        { key: 'resident_count', label: 'Số nhân khẩu hiện tại' },
        {
          key: 'has_children',
          label: 'Trẻ em ở cùng',
          accessor: (r) => (r.has_children ? 'Có trẻ em ở cùng' : 'Không có trẻ em ở cùng'),
        },
        { key: 'children_count', label: 'Số lượng trẻ em' },
        {
          key: 'children',
          label: 'Danh sách trẻ em (Họ tên - Ngày sinh - CCCD/HC)',
          accessor: (r) =>
            (r.children || [])
              .map(
                (c) =>
                  `${c.full_name}${c.dob ? ` (${formatDateVi(c.dob)})` : ''}${c.id_number ? ` - ${c.id_number}` : ''}`
              )
              .join(' | '),
        },
        { key: 'alert_count', label: 'Hồ sơ cần chú ý' },
      ],
      rows
    );

    await logAudit({
      user: req.user,
      action: 'EXPORT',
      entityType: 'household',
      entityLabel: `Xuất CSV ${rows.length} hộ/cơ sở`,
      details: `Bộ lọc: ${JSON.stringify(req.query)}`,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="danh-sach-ho-cu-tru.csv"');
    res.send(csv);
  })
);

router.post(
  '/bulk-update',
  requirePermission('edit'),
  asyncHandler(async (req, res) => {
    const { ids, updates = {} } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'Vui lòng chọn ít nhất một hộ/cơ sở để chỉnh sửa.' });
    }

    const numericIds = Array.from(new Set(ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)));
    if (numericIds.length === 0) {
      return res.status(400).json({ message: 'Danh sách ID không hợp lệ.' });
    }

    let targetArea = null;
    if (updates.area_id !== undefined && updates.area_id !== '' && updates.area_id !== null) {
      targetArea = await queryOne('SELECT id, name FROM areas WHERE id = ?', [Number(updates.area_id)]);
      if (!targetArea) {
        return res.status(400).json({ message: 'Khu vực địa bàn đích không tồn tại.' });
      }
      if (!canAccessArea(req.user, targetArea.id)) {
        return res.status(403).json({ message: `Bạn không có quyền chuyển dữ liệu sang "${targetArea.name}".` });
      }
    }

    const placeholders = numericIds.map(() => '?').join(', ');
    const existingRows = await queryAll(
      `SELECT h.*, a.name AS area_name FROM households h LEFT JOIN areas a ON h.area_id = a.id WHERE h.id IN (${placeholders})`,
      numericIds
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy hộ/cơ sở nào trong danh sách đã chọn.' });
    }

    for (const row of existingRows) {
      if (!canAccessArea(req.user, row.area_id)) {
        return res.status(403).json({
          message: `Hộ "${row.name}" thuộc "${row.area_name}" nằm ngoài phạm vi phụ trách của bạn.`,
        });
      }
    }

    const now = getNowTimestamp();
    await runTransaction(async () => {
      for (const row of existingRows) {
        const nextType = updates.type ? String(updates.type).trim() : row.type;
        const nextAreaId = targetArea ? targetArea.id : row.area_id;
        const nextCap =
          updates.capacity !== undefined && updates.capacity !== '' && updates.capacity !== null
            ? Number(updates.capacity)
            : row.capacity;
        const nextNotes =
          updates.notes !== undefined && updates.notes !== '' ? String(updates.notes).trim() : row.notes;
        const nextHasChildren =
          updates.has_children === '1'
            ? 1
            : updates.has_children === '0'
            ? 0
            : row.has_children;
        const nextChildrenCount = nextHasChildren === 0 ? 0 : row.children_count;
        const nextChildrenJson = nextHasChildren === 0 ? '[]' : row.children_json;

        await execute(
          `UPDATE households
           SET type = ?, area_id = ?, capacity = ?, notes = ?, has_children = ?, children_count = ?, children_json = ?,
               updated_by = ?, updated_at = ?
           WHERE id = ?`,
          [
            nextType,
            nextAreaId,
            nextCap,
            nextNotes,
            nextHasChildren,
            nextChildrenCount,
            nextChildrenJson,
            req.user.id,
            now,
            row.id,
          ]
        );
      }
    });

    await logAudit({
      user: req.user,
      action: 'UPDATE',
      entityType: 'household',
      entityLabel: `Cập nhật hàng loạt ${existingRows.length} hộ/cơ sở`,
      details: `IDs: ${existingRows.map((r) => r.code).join(', ')}`,
    });

    res.json({ updatedCount: existingRows.length, message: `Đã cập nhật ${existingRows.length} hộ/cơ sở.` });
  })
);

router.post(
  '/bulk-delete',
  requirePermission('delete'),
  asyncHandler(async (req, res) => {
    const { ids } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'Vui lòng chọn ít nhất một hộ/cơ sở để xóa.' });
    }

    const numericIds = Array.from(new Set(ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)));
    const placeholders = numericIds.map(() => '?').join(', ');
    const existingRows = await queryAll(
      `SELECT h.*, a.name AS area_name FROM households h LEFT JOIN areas a ON h.area_id = a.id WHERE h.id IN (${placeholders})`,
      numericIds
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy hộ/cơ sở nào để xóa.' });
    }

    for (const row of existingRows) {
      if (!canAccessArea(req.user, row.area_id)) {
        return res.status(403).json({
          message: `Bạn không có quyền xóa hộ "${row.name}" tại "${row.area_name}".`,
        });
      }
    }

    await runTransaction(async () => {
      await execute(`UPDATE residents SET household_id = NULL WHERE household_id IN (${placeholders})`, numericIds);
      await execute(`DELETE FROM households WHERE id IN (${placeholders})`, numericIds);
    });

    await logAudit({
      user: req.user,
      action: 'DELETE',
      entityType: 'household',
      entityLabel: `Xóa hàng loạt ${existingRows.length} hộ/cơ sở`,
      details: `Đã xóa: ${existingRows.map((r) => `${r.code} (${r.name})`).join(', ')}`,
    });

    res.json({ deletedCount: existingRows.length, message: `Đã xóa ${existingRows.length} hộ/cơ sở.` });
  })
);

router.get(
  '/:id',
  requirePermission('view'),
  asyncHandler(async (req, res) => {
    const household = await queryOne(
      `SELECT h.*, a.name AS area_name
       FROM households h
       LEFT JOIN areas a ON h.area_id = a.id
       WHERE h.id = ?`,
      [req.params.id]
    );
    if (!household) {
      return res.status(404).json({ message: 'Không tìm thấy hộ hoặc cơ sở lưu trú.' });
    }
    if (!canAccessArea(req.user, household.area_id)) {
      return res.status(403).json({ message: 'Bạn không có quyền truy cập địa bàn của hộ này.' });
    }

    const memberRows = await queryAll(
      `SELECT r.*, a.name AS area_name
       FROM residents r
       LEFT JOIN areas a ON r.area_id = a.id
       WHERE r.household_id = ?
       ORDER BY CASE WHEN r.relationship = 'Chủ hộ' THEN 0 ELSE 1 END, r.full_name ASC`,
      [household.id]
    );
    const members = memberRows.map(enrichResident);

    res.json({
      household: enrichHousehold(household),
      members,
    });
  })
);

router.post(
  '/',
  requirePermission('create'),
  asyncHandler(async (req, res) => {
    const {
      code,
      name,
      type,
      head_name,
      head_phone = '',
      area_id,
      address,
      capacity = null,
      notes = '',
      has_children = false,
      children_count = 0,
      children = [],
    } = req.body || {};

    if (!name || !type || !head_name || !area_id || !address) {
      return res.status(400).json({
        message: 'Vui lòng nhập đầy đủ tên hộ/cơ sở, loại hình, chủ hộ, địa bàn quản lý và địa chỉ.',
      });
    }

    const childNorm = normalizeChildrenPayload({ has_children, children_count, children });
    if (!childNorm.ok) {
      return res.status(400).json({ message: childNorm.message });
    }

    const areaObj = await queryOne('SELECT id, name FROM areas WHERE id = ?', [Number(area_id)]);
    if (!areaObj) {
      return res.status(400).json({ message: 'Khu vực địa bàn được chọn không tồn tại.' });
    }
    if (!canAccessArea(req.user, areaObj.id)) {
      return res.status(403).json({ message: `Bạn không có quyền thêm dữ liệu tại "${areaObj.name}".` });
    }

    const finalCode =
      String(code || '').trim().toUpperCase() || `HO-${Date.now().toString().slice(-6)}`;

    const dup = await queryOne('SELECT id FROM households WHERE code = ?', [finalCode]);
    if (dup) {
      return res.status(409).json({ message: `Mã hộ/cơ sở "${finalCode}" đã tồn tại.` });
    }

    const now = getNowTimestamp();
    const result = await execute(
      `INSERT INTO households (
        code, name, type, head_name, head_phone, area_id, address, capacity,
        has_children, children_count, children_json,
        notes, created_by, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        finalCode,
        String(name).trim(),
        String(type).trim(),
        String(head_name).trim(),
        String(head_phone || '').trim(),
        areaObj.id,
        String(address).trim(),
        capacity ? Number(capacity) : null,
        childNorm.hasChildren,
        childNorm.childrenCount,
        childNorm.childrenJson,
        String(notes || '').trim(),
        req.user.id,
        req.user.id,
        now,
        now,
      ]
    );

    const created = await queryOne(
      `SELECT h.*, a.name AS area_name FROM households h LEFT JOIN areas a ON h.area_id = a.id WHERE h.id = ?`,
      [result.lastInsertRowid]
    );

    await logAudit({
      user: req.user,
      action: 'CREATE',
      entityType: 'household',
      entityId: created.id,
      entityLabel: `${created.code} - ${created.name}`,
      areaName: created.area_name,
      details: `Tạo mới ${created.type} tại ${created.address}${
        childNorm.hasChildren ? ` (Có ${childNorm.childrenCount} trẻ em ở cùng)` : ''
      }`,
    });

    res.status(201).json({ household: enrichHousehold(created) });
  })
);

router.put(
  '/:id',
  requirePermission('edit'),
  asyncHandler(async (req, res) => {
    const existing = await queryOne('SELECT * FROM households WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy hộ hoặc cơ sở lưu trú.' });
    }
    if (!canAccessArea(req.user, existing.area_id)) {
      return res.status(403).json({ message: 'Bạn không có quyền sửa dữ liệu tại địa bàn này.' });
    }

    const {
      code,
      name,
      type,
      head_name,
      head_phone = '',
      area_id,
      address,
      capacity = null,
      notes = '',
      has_children,
      children_count,
      children,
    } = req.body || {};

    const nextAreaId = area_id ? Number(area_id) : existing.area_id;
    const areaObj = await queryOne('SELECT id, name FROM areas WHERE id = ?', [nextAreaId]);
    if (!areaObj) {
      return res.status(400).json({ message: 'Khu vực địa bàn không tồn tại.' });
    }
    if (!canAccessArea(req.user, areaObj.id)) {
      return res.status(403).json({ message: `Bạn không có quyền chuyển dữ liệu sang "${areaObj.name}".` });
    }

    const nextCode = String(code || existing.code).trim().toUpperCase();
    const dup = await queryOne('SELECT id FROM households WHERE code = ? AND id != ?', [nextCode, existing.id]);
    if (dup) {
      return res.status(409).json({ message: `Mã hộ/cơ sở "${nextCode}" đã tồn tại.` });
    }

    let childNorm;
    if (has_children !== undefined || children !== undefined || children_count !== undefined) {
      childNorm = normalizeChildrenPayload({
        has_children: has_children !== undefined ? has_children : existing.has_children,
        children_count: children_count !== undefined ? children_count : existing.children_count,
        children: children !== undefined ? children : parseChildrenJson(existing.children_json),
      });
      if (!childNorm.ok) {
        return res.status(400).json({ message: childNorm.message });
      }
    } else {
      childNorm = {
        hasChildren: existing.has_children ? 1 : 0,
        childrenCount: Number(existing.children_count || 0),
        childrenJson: existing.children_json || '[]',
      };
    }

    await execute(
      `UPDATE households
       SET code = ?, name = ?, type = ?, head_name = ?, head_phone = ?, area_id = ?, address = ?, capacity = ?,
           has_children = ?, children_count = ?, children_json = ?, notes = ?,
           updated_by = ?, updated_at = ?
       WHERE id = ?`,
      [
        nextCode,
        String(name ?? existing.name).trim(),
        String(type ?? existing.type).trim(),
        String(head_name ?? existing.head_name).trim(),
        String(head_phone ?? existing.head_phone).trim(),
        areaObj.id,
        String(address ?? existing.address).trim(),
        capacity !== '' && capacity !== null && capacity !== undefined ? Number(capacity) : null,
        childNorm.hasChildren,
        childNorm.childrenCount,
        childNorm.childrenJson,
        String(notes ?? existing.notes).trim(),
        req.user.id,
        getNowTimestamp(),
        existing.id,
      ]
    );

    const updated = await queryOne(
      `SELECT h.*, a.name AS area_name FROM households h LEFT JOIN areas a ON h.area_id = a.id WHERE h.id = ?`,
      [existing.id]
    );

    await logAudit({
      user: req.user,
      action: 'UPDATE',
      entityType: 'household',
      entityId: updated.id,
      entityLabel: `${updated.code} - ${updated.name}`,
      areaName: updated.area_name,
      details: 'Cập nhật thông tin hộ/cơ sở lưu trú',
    });

    res.json({ household: enrichHousehold(updated) });
  })
);

router.delete(
  '/:id',
  requirePermission('delete'),
  asyncHandler(async (req, res) => {
    const existing = await queryOne(
      `SELECT h.*, a.name AS area_name FROM households h LEFT JOIN areas a ON h.area_id = a.id WHERE h.id = ?`,
      [req.params.id]
    );
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy hộ hoặc cơ sở lưu trú.' });
    }
    if (!canAccessArea(req.user, existing.area_id)) {
      return res.status(403).json({ message: `Bạn không có quyền xóa dữ liệu tại "${existing.area_name}".` });
    }

    await runTransaction(async () => {
      await execute('UPDATE residents SET household_id = NULL WHERE household_id = ?', [existing.id]);
      await execute('DELETE FROM households WHERE id = ?', [existing.id]);
    });

    await logAudit({
      user: req.user,
      action: 'DELETE',
      entityType: 'household',
      entityId: existing.id,
      entityLabel: `${existing.code} - ${existing.name}`,
      areaName: existing.area_name,
      details: `Xóa hộ/cơ sở lưu trú tại ${existing.address}`,
    });

    res.json({ message: 'Đã xóa hộ/cơ sở lưu trú.' });
  })
);

export default router;
