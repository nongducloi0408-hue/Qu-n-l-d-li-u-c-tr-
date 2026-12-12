import express from 'express';
import { execute, isPostgres, queryAll, queryOne, runTransaction } from '../db/adapter.js';
import { authenticateToken, requireActiveUser } from '../middleware/auth.js';
import { buildAreaFilter, canAccessArea, hasPermission, requirePermission } from '../middleware/rbac.js';
import { logAudit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { cleanSpaces, normalizePhoneRaw, normalizeTextKey } from '../utils/normalization.js';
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
  const repName = row.representative_name || row.head_name || '';
  const status = row.status || (row.locked_date ? 'Đã khóa' : 'Đang hoạt động');
  return {
    ...row,
    representative_name: repName,
    management_unit: row.management_unit || '',
    registered_date: row.registered_date || null,
    locked_date: row.locked_date || null,
    status,
    area: row.area_name || '',
    has_children: Boolean(row.has_children),
    children_count: Number(row.children_count || children.length || 0),
    children,
    resident_count: row.resident_count !== undefined ? Number(row.resident_count || 0) : undefined,
    alert_count: row.alert_count !== undefined ? Number(row.alert_count || 0) : undefined,
  };
}

function normalizeLookupText(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function makeAccommodationDupKey(name, address) {
  return `${normalizeTextKey(name)}||${normalizeTextKey(address)}`;
}

function makeRawAccommodationDupKey(name, address) {
  return `${normalizeLookupText(name)}||${normalizeLookupText(address)}`;
}

function inferAccommodationTypeServer(name = '', explicitType = '') {
  const cleanExplicit = String(explicitType || '').trim();
  if (cleanExplicit) return cleanExplicit;
  const s = normalizeLookupText(name);
  if (s.includes('khách sạn') || s.includes('khach san') || s.includes('hotel')) {
    return 'Khách sạn';
  }
  if (s.includes('nhà nghỉ') || s.includes('nha nghi') || /\bnn\b/.test(s)) {
    return 'Nhà nghỉ';
  }
  if (s.includes('ký túc xá') || s.includes('ky tuc xa') || /\bktx\b/.test(s) || s.includes('nội trú')) {
    return 'Ký túc xá';
  }
  if (s.includes('bệnh viện') || s.includes('benh vien') || s.includes('bênh viên')) {
    return 'Bệnh viện';
  }
  if (s.includes('nhà trọ') || s.includes('nha tro') || s.includes('xóm trọ') || s.includes('nhatro') || s.includes('phòng trọ')) {
    return 'Nhà trọ / Cho thuê';
  }
  if (s.includes('căn hộ') || s.includes('can ho') || s.includes('cho thuê')) {
    return 'Căn hộ cho thuê';
  }
  if (
    s.includes('chung cư') ||
    s.includes('chung cu') ||
    s.includes('tecco') ||
    s.includes('teco') ||
    s.includes('elite') ||
    /^(ch|c|b|d|e)\s*\d{3,4}\b/i.test(String(name || '').trim())
  ) {
    return 'Chung cư';
  }
  if (s.includes('hộ gia đình') || s.includes('ho gia dinh') || s.includes('nhà riêng') || s.includes('nha rieng') || /^hộ\s+/i.test(s)) {
    return 'Hộ gia đình';
  }
  return 'Cơ sở lưu trú khác';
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
      `(lower(h.code) LIKE ? OR lower(h.name) LIKE ? OR lower(h.head_name) LIKE ? OR lower(COALESCE(h.representative_name, '')) LIKE ? OR lower(COALESCE(h.management_unit, '')) LIKE ? OR lower(h.address) LIKE ? OR lower(h.head_phone) LIKE ? OR lower(COALESCE(h.children_json, '')) LIKE ?)`
    );
    params.push(q, q, q, q, q, q, q, q);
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
    const enriched = enrichResident(r, { skipValidation: true });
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
        { key: 'management_unit', label: 'Đơn vị quản lý' },
        { key: 'head_name', label: 'Chủ hộ / Đại diện' },
        { key: 'head_phone', label: 'SĐT liên hệ' },
        { key: 'area', label: 'Khu vực địa bàn' },
        { key: 'address', label: 'Địa chỉ' },
        { key: 'registered_date', label: 'Ngày đăng ký', accessor: (r) => formatDateVi(r.registered_date) },
        { key: 'locked_date', label: 'Ngày khóa', accessor: (r) => formatDateVi(r.locked_date) },
        { key: 'status', label: 'Trạng thái hoạt động' },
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

router.get(
  '/duplicates-scan',
  requirePermission('view'),
  asyncHandler(async (req, res) => {
    const { area_id = 'ALL' } = req.query;
    const areaFilter = buildAreaFilter(req.user, 'h.area_id');
    const conditions = [areaFilter.clause];
    const params = [...areaFilter.params];
    if (area_id && area_id !== 'ALL') {
      conditions.push('h.area_id = ?');
      params.push(Number(area_id));
    }

    const rows = await queryAll(
      `SELECT h.*, a.name AS area_name,
              COUNT(CASE WHEN r.residence_status != 'Đã chuyển đi' THEN 1 END) AS resident_count
       FROM households h
       LEFT JOIN areas a ON h.area_id = a.id
       LEFT JOIN residents r ON r.household_id = h.id
       WHERE ${conditions.join(' AND ')}
       GROUP BY h.id, a.name
       ORDER BY h.id ASC`,
      params
    );

    const enriched = rows.map((h) => ({
      ...enrichHousehold(h),
      name_norm: h.name_norm || normalizeTextKey(h.name),
      address_norm: h.address_norm || normalizeTextKey(h.address),
      phone_norm: normalizePhoneRaw(h.head_phone),
    }));

    const parent = new Map(enriched.map((h) => [h.id, h.id]));
    const find = (x) => {
      let p = parent.get(x);
      while (p !== parent.get(p)) p = parent.get(p);
      let cur = x;
      while (cur !== p) {
        const nxt = parent.get(cur);
        parent.set(cur, p);
        cur = nxt;
      }
      return p;
    };
    const union = (a, b) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(rb, ra);
    };

    const exactKeysMap = new Map();
    const codeKeysMap = new Map();
    const suspectedNameAreaMap = new Map();
    const suspectedAddrPhoneMap = new Map();

    for (const h of enriched) {
      if (h.name_norm && h.address_norm) {
        const k = `${h.name_norm}||${h.address_norm}`;
        if (!exactKeysMap.has(k)) exactKeysMap.set(k, []);
        exactKeysMap.get(k).push(h.id);
      }
      if (h.code) {
        const ck = String(h.code).trim().toUpperCase();
        if (!codeKeysMap.has(ck)) codeKeysMap.set(ck, []);
        codeKeysMap.get(ck).push(h.id);
      }
      if (h.name_norm && h.area_id) {
        const nk = `${h.name_norm}||${h.area_id}`;
        if (!suspectedNameAreaMap.has(nk)) suspectedNameAreaMap.set(nk, []);
        suspectedNameAreaMap.get(nk).push(h.id);
      }
      if (h.address_norm && h.phone_norm) {
        const ap = `${h.address_norm}||${h.phone_norm}`;
        if (!suspectedAddrPhoneMap.has(ap)) suspectedAddrPhoneMap.set(ap, []);
        suspectedAddrPhoneMap.get(ap).push(h.id);
      }
    }

    const exactIdSet = new Set();
    for (const map of [exactKeysMap, codeKeysMap]) {
      for (const ids of map.values()) {
        if (ids.length > 1) {
          ids.forEach((id) => exactIdSet.add(id));
          for (let i = 1; i < ids.length; i++) union(ids[0], ids[i]);
        }
      }
    }
    for (const map of [suspectedNameAreaMap, suspectedAddrPhoneMap]) {
      for (const ids of map.values()) {
        if (ids.length > 1) {
          for (let i = 1; i < ids.length; i++) union(ids[0], ids[i]);
        }
      }
    }

    const clusters = new Map();
    for (const h of enriched) {
      const root = find(h.id);
      if (!clusters.has(root)) clusters.set(root, []);
      clusters.get(root).push(h);
    }

    const COMPARE_FIELDS = [
      'code',
      'name',
      'type',
      'head_name',
      'head_phone',
      'area_id',
      'address',
      'capacity',
      'management_unit',
      'registered_date',
      'locked_date',
      'status',
      'notes',
    ];

    const scoreHh = (h) => {
      let s = Number(h.resident_count || 0) * 10;
      for (const f of COMPARE_FIELDS) {
        if (h[f] !== null && h[f] !== undefined && String(h[f]).trim() !== '') s += 1;
      }
      return s;
    };

    const groups = [];
    for (const list of clusters.values()) {
      if (list.length < 2) continue;
      const hasExact = list.some((h) => exactIdSet.has(h.id));
      const matchLevel = hasExact ? 'exact' : 'suspected';
      const sorted = [...list].sort((a, b) => scoreHh(b) - scoreHh(a) || a.id - b.id);

      const diffFields = [];
      for (const f of COMPARE_FIELDS) {
        const vals = new Set(sorted.map((item) => String(item[f] ?? '').trim()));
        if (vals.size > 1) diffFields.push(f);
      }

      const first = sorted[0];
      const matchReason = hasExact
        ? `Trùng Tên cơ sở + Địa chỉ chuẩn hóa ("${first.name}")`
        : `Nghi ngờ trùng: Cùng tên cơ sở hoặc địa chỉ & SĐT trong "${first.area}"`;

      groups.push({
        groupId: `hh-${matchLevel}-${sorted.map((x) => x.id).join('-')}`,
        matchLevel,
        matchReason,
        suggestedKeepId: sorted[0].id,
        diffFields,
        records: sorted.map((rec) => ({
          ...rec,
          canEdit: canAccessArea(req.user, rec.area_id),
        })),
      });
    }

    groups.sort((a, b) => {
      if (a.matchLevel !== b.matchLevel) return a.matchLevel === 'exact' ? -1 : 1;
      return b.records.length - a.records.length;
    });

    res.json({
      groups,
      totalGroups: groups.length,
      exactGroups: groups.filter((g) => g.matchLevel === 'exact').length,
      suspectedGroups: groups.filter((g) => g.matchLevel === 'suspected').length,
    });
  })
);

router.post(
  '/resolve-duplicates',
  requirePermission('delete'),
  asyncHandler(async (req, res) => {
    const { keepId, deleteIds = [], mergedFields = null, mode = 'merge_and_delete' } = req.body || {};
    const numericKeepId = Number(keepId);
    const numericDeleteIds = Array.from(
      new Set((Array.isArray(deleteIds) ? deleteIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n !== numericKeepId))
    );

    if (!Number.isInteger(numericKeepId) || numericKeepId <= 0 || numericDeleteIds.length === 0) {
      return res.status(400).json({ message: 'Vui lòng chọn 1 cơ sở lưu trú giữ lại và ít nhất 1 bản dư thừa.' });
    }
    if (mergedFields && Object.keys(mergedFields).length > 0 && !hasPermission(req.user, 'edit')) {
      return res.status(403).json({ message: 'Tài khoản không có quyền chỉnh sửa để gộp thông tin cơ sở.' });
    }

    const allIds = [numericKeepId, ...numericDeleteIds];
    const ph = allIds.map(() => '?').join(', ');
    const rows = await queryAll(
      `SELECT h.*, a.name AS area_name FROM households h LEFT JOIN areas a ON h.area_id = a.id WHERE h.id IN (${ph})`,
      allIds
    );
    const rowMap = new Map(rows.map((r) => [Number(r.id), r]));
    const keepRow = rowMap.get(numericKeepId);
    if (!keepRow) {
      return res.status(404).json({ message: 'Không tìm thấy hộ / cơ sở lưu trú được giữ lại.' });
    }
    const delRows = numericDeleteIds.map((id) => rowMap.get(id)).filter(Boolean);
    if (delRows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy bản dư thừa cần xử lý.' });
    }

    for (const h of [keepRow, ...delRows]) {
      if (!canAccessArea(req.user, h.area_id)) {
        return res.status(403).json({
          message: `Cơ sở "${h.name}" thuộc "${h.area_name}" nằm ngoài phạm vi phụ trách của bạn.`,
        });
      }
    }

    const MERGEABLE = [
      'name',
      'type',
      'head_name',
      'head_phone',
      'area_id',
      'address',
      'capacity',
      'management_unit',
      'representative_name',
      'registered_date',
      'locked_date',
      'status',
      'notes',
    ];
    const updatedData = { ...keepRow };
    if (mode === 'merge_and_delete' || (mergedFields && typeof mergedFields === 'object')) {
      for (const f of MERGEABLE) {
        if (mergedFields && Object.prototype.hasOwnProperty.call(mergedFields, f)) {
          updatedData[f] = mergedFields[f];
        } else if (
          mode === 'merge_and_delete' &&
          (updatedData[f] === null || updatedData[f] === undefined || String(updatedData[f]).trim() === '')
        ) {
          const donor = delRows.find((d) => d[f] !== null && d[f] !== undefined && String(d[f]).trim() !== '');
          if (donor) updatedData[f] = donor[f];
        }
      }
    }

    const finalName = cleanSpaces(updatedData.name || keepRow.name);
    const finalAddress = cleanSpaces(updatedData.address || keepRow.address);
    const finalRep = cleanSpaces(updatedData.representative_name || updatedData.head_name || keepRow.head_name);
    const now = getNowTimestamp();

    await runTransaction(async () => {
      const delPh = numericDeleteIds.map(() => '?').join(', ');
      await execute(`UPDATE residents SET household_id = ? WHERE household_id IN (${delPh})`, [
        numericKeepId,
        ...numericDeleteIds,
      ]);
      await execute(`UPDATE residence_events SET household_id = ? WHERE household_id IN (${delPh})`, [
        numericKeepId,
        ...numericDeleteIds,
      ]);
      await execute(`DELETE FROM households WHERE id IN (${delPh})`, numericDeleteIds);

      await execute(
        `UPDATE households
         SET name = ?, type = ?, head_name = ?, head_phone = ?, area_id = ?, address = ?, capacity = ?,
             management_unit = ?, representative_name = ?, registered_date = ?, locked_date = ?, status = ?,
             notes = ?, name_norm = ?, address_norm = ?, updated_by = ?, updated_at = ?
         WHERE id = ?`,
        [
          finalName,
          cleanSpaces(updatedData.type || keepRow.type),
          finalRep,
          cleanSpaces(updatedData.head_phone),
          Number(updatedData.area_id),
          finalAddress,
          updatedData.capacity ? Number(updatedData.capacity) : null,
          cleanSpaces(updatedData.management_unit),
          finalRep,
          updatedData.registered_date || null,
          updatedData.locked_date || null,
          updatedData.status || 'Đang hoạt động',
          cleanSpaces(updatedData.notes),
          normalizeTextKey(finalName),
          normalizeTextKey(finalAddress),
          req.user.id,
          now,
          numericKeepId,
        ]
      );
    });

    await logAudit({
      user: req.user,
      action: 'MERGE_DUPLICATES',
      entityType: 'household',
      entityId: numericKeepId,
      entityLabel: `${keepRow.code} - ${finalName}`,
      areaName: keepRow.area_name || '',
      details: `Giữ cơ sở #${numericKeepId} (${keepRow.code}), chuyển nhân khẩu & xóa ${delRows.length} bản trùng (${delRows.map((d) => `${d.code} - ${d.name}`).join('; ')})`,
    });

    res.json({
      keptId: numericKeepId,
      deletedCount: delRows.length,
      message: `Đã giữ lại "${finalName}", chuyển toàn bộ nhân khẩu liên kết và xóa ${delRows.length} bản trùng lặp.`,
    });
  })
);

router.post(
  '/check-duplicates',
  requirePermission('create'),
  asyncHandler(async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      return res.json({ duplicates: {} });
    }

    const existingRows = await queryAll(
      `SELECT h.id, h.code, h.name, h.address, h.area_id, h.status, a.name AS area_name
       FROM households h
       LEFT JOIN areas a ON h.area_id = a.id`
    );

    const existingMap = new Map();
    const existingRawMap = new Map();
    for (const row of existingRows) {
      existingMap.set(makeAccommodationDupKey(row.name, row.address), row);
      existingRawMap.set(makeRawAccommodationDupKey(row.name, row.address), row);
    }

    const duplicates = {};
    for (const item of items.slice(0, 5000)) {
      const key = makeAccommodationDupKey(item?.name, item?.address);
      const rawKey = makeRawAccommodationDupKey(item?.name, item?.address);
      if ((!key || key === '||') && (!rawKey || rawKey === '||')) continue;
      const found = existingMap.get(key) || existingRawMap.get(rawKey);
      if (found) {
        const info = {
          id: found.id,
          code: found.code,
          name: found.name,
          address: found.address,
          area_id: found.area_id,
          area_name: found.area_name || '',
          status: found.status || 'Đang hoạt động',
          canOverwrite: canAccessArea(req.user, found.area_id),
        };
        if (key && key !== '||') duplicates[key] = info;
        if (rawKey && rawKey !== '||') duplicates[rawKey] = info;
      }
    }

    res.json({ duplicates });
  })
);

router.post(
  '/import-excel',
  requirePermission('create'),
  asyncHandler(async (req, res) => {
    const {
      rows = [],
      duplicateMode = 'skip',
      autoCreateAreas = false,
      defaultAreaId = null,
      fileName = '',
      sheetName = '',
    } = req.body || {};

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ message: 'Không có dòng dữ liệu cơ sở lưu trú nào để nhập.' });
    }
    if (rows.length > 5000) {
      return res.status(400).json({ message: 'Mỗi đợt nhập Excel tối đa 5.000 dòng.' });
    }

    const cleanDupMode = duplicateMode === 'overwrite' ? 'overwrite' : 'skip';
    if (cleanDupMode === 'overwrite' && !hasPermission(req.user, 'edit')) {
      return res.status(403).json({
        message: 'Tài khoản không có quyền chỉnh sửa (edit) để cập nhật đè cơ sở lưu trú đã có.',
      });
    }

    const canManageAreas = Boolean(req.user?.isAdmin || hasPermission(req.user, 'manage_areas'));
    const allAreas = await queryAll('SELECT id, name, code, sort_order FROM areas');
    const areaById = new Map();
    const areaByKey = new Map();
    let maxSortOrder = 0;

    for (const a of allAreas) {
      areaById.set(Number(a.id), a);
      if (a.name) areaByKey.set(normalizeLookupText(a.name), a);
      if (a.code) areaByKey.set(normalizeLookupText(a.code), a);
      if (Number(a.sort_order || 0) > maxSortOrder) maxSortOrder = Number(a.sort_order || 0);
    }

    let fallbackArea = null;
    if (defaultAreaId && areaById.has(Number(defaultAreaId))) {
      fallbackArea = areaById.get(Number(defaultAreaId));
      if (!canAccessArea(req.user, fallbackArea.id)) {
        return res.status(403).json({
          message: `Địa bàn mặc định "${fallbackArea.name}" nằm ngoài phạm vi phụ trách của bạn.`,
        });
      }
    }

    const existingHouseholds = await queryAll(
      `SELECT h.*, a.name AS area_name FROM households h LEFT JOIN areas a ON h.area_id = a.id`
    );
    const existingByDupKey = new Map();
    const usedCodes = new Set();
    for (const h of existingHouseholds) {
      existingByDupKey.set(makeAccommodationDupKey(h.name, h.address), h);
      if (h.code) usedCodes.add(String(h.code).trim().toUpperCase());
    }

    let autoCodeSeq = existingHouseholds.length + 1;
    const nextUniqueCode = (explicitCode) => {
      const clean = String(explicitCode || '').trim().toUpperCase();
      if (clean && !usedCodes.has(clean)) {
        usedCodes.add(clean);
        return clean;
      }
      while (true) {
        const candidate = `CSLT-${String(autoCodeSeq).padStart(4, '0')}`;
        autoCodeSeq++;
        if (!usedCodes.has(candidate)) {
          usedCodes.add(candidate);
          return candidate;
        }
      }
    };

    const now = getNowTimestamp();
    const createdAreas = [];

    const ensureAreaExists = async (suggestedName) => {
      const cleanName = String(suggestedName || '').trim();
      if (!cleanName) return null;
      const existing = areaByKey.get(normalizeLookupText(cleanName));
      if (existing) return existing;
      if (!autoCreateAreas || !canManageAreas) return null;

      maxSortOrder += 1;
      const numMatch = cleanName.match(/(\d+)/);
      const code = numMatch ? `TDP-${numMatch[1].padStart(2, '0')}` : `KV-${maxSortOrder}`;
      const ins = await execute(
        `INSERT INTO areas (name, code, sort_order, is_active, description, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, ?, ?)`,
        [cleanName, code, maxSortOrder, 'Tự động tạo khi nhập danh sách CSLT từ Excel', now, now]
      );
      const created = { id: ins.lastInsertRowid, name: cleanName, code, sort_order: maxSortOrder };
      areaById.set(Number(created.id), created);
      areaByKey.set(normalizeLookupText(created.name), created);
      areaByKey.set(normalizeLookupText(created.code), created);
      createdAreas.push(created);
      return created;
    };

    const toInsert = [];
    const toUpdate = [];
    const errors = [];
    let skippedCount = 0;
    const seenInFile = new Set();

    for (let idx = 0; idx < rows.length; idx++) {
      const raw = rows[idx] || {};
      const rowNum = Number(raw.rowNumber || idx + 2);
      const name = String(raw.name || '').trim();
      const address = String(raw.address || '').trim();
      const repName = String(raw.representative_name || raw.head_name || '').trim() || name;
      const headPhone = String(raw.head_phone || raw.phone || '').trim();
      const managementUnit = String(raw.management_unit || '').trim();
      const regDate = raw.registered_date ? normalizeDateToIso(raw.registered_date) : null;
      const lockDate = raw.locked_date ? normalizeDateToIso(raw.locked_date) : null;
      const status = lockDate ? 'Đã khóa' : String(raw.status || '').trim() || 'Đang hoạt động';
      const type = inferAccommodationTypeServer(name, raw.type);

      if (!name || !address) {
        errors.push({
          rowNumber: rowNum,
          name,
          address,
          message: 'Thiếu Tên cơ sở lưu trú hoặc Địa chỉ.',
        });
        continue;
      }

      let resolvedArea = null;
      if (raw.area_id && areaById.has(Number(raw.area_id))) {
        resolvedArea = areaById.get(Number(raw.area_id));
      } else if (raw.area_name) {
        resolvedArea =
          areaByKey.get(normalizeLookupText(raw.area_name)) ||
          (await ensureAreaExists(raw.area_name));
      }
      if (!resolvedArea && raw.detected_area_name) {
        resolvedArea =
          areaByKey.get(normalizeLookupText(raw.detected_area_name)) ||
          (await ensureAreaExists(raw.detected_area_name));
      }
      if (!resolvedArea) {
        resolvedArea = fallbackArea;
      }

      if (!resolvedArea) {
        errors.push({
          rowNumber: rowNum,
          name,
          address,
          message: `Không xác định được khu vực địa bàn cho "${address}". Vui lòng chọn Địa bàn mặc định.`,
        });
        continue;
      }

      if (!canAccessArea(req.user, resolvedArea.id)) {
        errors.push({
          rowNumber: rowNum,
          name,
          address,
          message: `Tài khoản không có quyền nhập cơ sở lưu trú tại "${resolvedArea.name}".`,
        });
        continue;
      }

      const dupKey = makeAccommodationDupKey(name, address);
      if (seenInFile.has(dupKey)) {
        skippedCount++;
        continue;
      }
      seenInFile.add(dupKey);

      const rawCapNum = Number(raw.capacity);
      const cleanCapacity =
        raw.capacity !== undefined &&
        raw.capacity !== null &&
        String(raw.capacity).trim() !== '' &&
        Number.isFinite(rawCapNum) &&
        rawCapNum > 0
          ? Math.round(rawCapNum)
          : null;

      const prepared = {
        rowNum,
        name,
        type,
        head_name: repName,
        representative_name: repName,
        head_phone: headPhone,
        management_unit: managementUnit,
        registered_date: regDate,
        locked_date: lockDate,
        status,
        area_id: resolvedArea.id,
        area_name: resolvedArea.name,
        address,
        name_norm: normalizeTextKey(name),
        address_norm: normalizeTextKey(address),
        capacity: cleanCapacity,
        notes: String(raw.notes || '').trim(),
      };

      const existing = existingByDupKey.get(dupKey);
      if (existing) {
        if (cleanDupMode === 'skip') {
          skippedCount++;
          continue;
        }
        if (!canAccessArea(req.user, existing.area_id)) {
          errors.push({
            rowNumber: rowNum,
            name,
            address,
            message: `Cơ sở trùng đang thuộc "${existing.area_name}" nằm ngoài phạm vi phụ trách.`,
          });
          continue;
        }
        toUpdate.push({ existing, prepared });
      } else {
        prepared.code = nextUniqueCode(raw.code);
        toInsert.push(prepared);
      }
    }

    const pg = isPostgres();
    const BATCH_SIZE = 250;
    let insertedCount = 0;
    let updatedCount = 0;

    await runTransaction(async () => {
      if (toInsert.length > 0) {
        if (pg) {
          for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
            const batch = toInsert.slice(i, i + BATCH_SIZE);
            const rowTuple = `(${new Array(23).fill('?').join(', ')})`;
            const valuesSql = batch.map(() => rowTuple).join(', ');
            const params = [];
            for (const p of batch) {
              params.push(
                p.code,
                p.name,
                p.type,
                p.head_name,
                p.head_phone,
                p.area_id,
                p.address,
                p.capacity,
                0,
                0,
                '[]',
                p.management_unit,
                p.representative_name,
                p.registered_date,
                p.locked_date,
                p.status,
                p.notes,
                p.name_norm,
                p.address_norm,
                req.user.id,
                req.user.id,
                now,
                now
              );
            }
            await queryAll(
              `INSERT INTO households (
                code, name, type, head_name, head_phone, area_id, address, capacity,
                has_children, children_count, children_json,
                management_unit, representative_name, registered_date, locked_date, status,
                notes, name_norm, address_norm, created_by, updated_by, created_at, updated_at
              ) VALUES ${valuesSql} RETURNING id`,
              params
            );
            insertedCount += batch.length;
          }
        } else {
          for (const p of toInsert) {
            await execute(
              `INSERT INTO households (
                code, name, type, head_name, head_phone, area_id, address, capacity,
                has_children, children_count, children_json,
                management_unit, representative_name, registered_date, locked_date, status,
                notes, name_norm, address_norm, created_by, updated_by, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                p.code,
                p.name,
                p.type,
                p.head_name,
                p.head_phone,
                p.area_id,
                p.address,
                p.capacity,
                0,
                0,
                '[]',
                p.management_unit,
                p.representative_name,
                p.registered_date,
                p.locked_date,
                p.status,
                p.notes,
                p.name_norm,
                p.address_norm,
                req.user.id,
                req.user.id,
                now,
                now,
              ]
            );
            insertedCount++;
          }
        }
      }

      for (const { existing, prepared: p } of toUpdate) {
        await execute(
          `UPDATE households
           SET name = ?, type = ?, head_name = ?, head_phone = ?, area_id = ?, address = ?,
               capacity = COALESCE(?, capacity),
               management_unit = ?, representative_name = ?, registered_date = ?, locked_date = ?, status = ?,
               notes = CASE WHEN ? != '' THEN ? ELSE notes END,
               name_norm = ?, address_norm = ?,
               updated_by = ?, updated_at = ?
           WHERE id = ?`,
          [
            p.name,
            p.type,
            p.head_name,
            p.head_phone,
            p.area_id,
            p.address,
            p.capacity,
            p.management_unit,
            p.representative_name,
            p.registered_date,
            p.locked_date,
            p.status,
            p.notes,
            p.notes,
            p.name_norm,
            p.address_norm,
            req.user.id,
            now,
            existing.id,
          ]
        );
        updatedCount++;
      }
    });

    await logAudit({
      user: req.user,
      action: 'IMPORT_EXCEL',
      entityType: 'household',
      entityLabel: `Nhập Excel ${insertedCount + updatedCount} cơ sở lưu trú${fileName ? ` (${fileName})` : ''}`,
      details: `Sheet: ${sheetName || 'N/A'} | Thêm mới: ${insertedCount} | Cập nhật đè: ${updatedCount} | Bỏ qua trùng: ${skippedCount} | Lỗi: ${errors.length}${
        createdAreas.length > 0 ? ` | Tự tạo ${createdAreas.length} địa bàn mới` : ''
      }`,
    });

    res.json({
      insertedCount,
      updatedCount,
      skippedCount,
      errorCount: errors.length,
      errors,
      createdAreas: createdAreas.map((a) => a.name),
      message: `Hoàn tất nhập CSLT từ Excel: Thêm mới ${insertedCount}, cập nhật ${updatedCount}, bỏ qua ${skippedCount}, lỗi ${errors.length}.`,
    });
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
      representative_name,
      head_phone = '',
      management_unit = '',
      registered_date = null,
      locked_date = null,
      status = '',
      area_id,
      address,
      capacity = null,
      notes = '',
      has_children = false,
      children_count = 0,
      children = [],
    } = req.body || {};

    const finalRepName = String(representative_name || head_name || '').trim();
    if (!name || !type || !finalRepName || !area_id || !address) {
      return res.status(400).json({
        message: 'Vui lòng nhập đầy đủ tên hộ/cơ sở, loại hình, chủ hộ, địa bàn quản lý và địa chỉ.',
      });
    }

    const cleanRegDate = registered_date ? normalizeDateToIso(registered_date) : null;
    const cleanLockDate = locked_date ? normalizeDateToIso(locked_date) : null;
    const finalStatus = cleanLockDate ? 'Đã khóa' : String(status || '').trim() || 'Đang hoạt động';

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
        management_unit, representative_name, registered_date, locked_date, status,
        notes, name_norm, address_norm, created_by, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        finalCode,
        String(name).trim(),
        String(type).trim(),
        finalRepName,
        String(head_phone || '').trim(),
        areaObj.id,
        String(address).trim(),
        capacity ? Number(capacity) : null,
        childNorm.hasChildren,
        childNorm.childrenCount,
        childNorm.childrenJson,
        String(management_unit || '').trim(),
        finalRepName,
        cleanRegDate,
        cleanLockDate,
        finalStatus,
        String(notes || '').trim(),
        normalizeTextKey(name),
        normalizeTextKey(address),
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
      representative_name,
      head_phone = '',
      management_unit,
      registered_date,
      locked_date,
      status,
      area_id,
      address,
      capacity = null,
      notes = '',
      has_children,
      children_count,
      children,
    } = req.body || {};

    const nextRepName = String(representative_name ?? head_name ?? existing.representative_name ?? existing.head_name).trim();
    const nextRegDate =
      registered_date !== undefined
        ? registered_date
          ? normalizeDateToIso(registered_date)
          : null
        : existing.registered_date;
    const nextLockDate =
      locked_date !== undefined
        ? locked_date
          ? normalizeDateToIso(locked_date)
          : null
        : existing.locked_date;
    const nextStatus = nextLockDate
      ? 'Đã khóa'
      : status !== undefined && status !== ''
      ? String(status).trim()
      : existing.status || 'Đang hoạt động';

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

    const finalHhName = String(name ?? existing.name).trim();
    const finalHhAddress = String(address ?? existing.address).trim();
    await execute(
      `UPDATE households
       SET code = ?, name = ?, type = ?, head_name = ?, head_phone = ?, area_id = ?, address = ?, capacity = ?,
           has_children = ?, children_count = ?, children_json = ?,
           management_unit = ?, representative_name = ?, registered_date = ?, locked_date = ?, status = ?,
           notes = ?, name_norm = ?, address_norm = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
      [
        nextCode,
        finalHhName,
        String(type ?? existing.type).trim(),
        nextRepName,
        String(head_phone ?? existing.head_phone).trim(),
        areaObj.id,
        finalHhAddress,
        capacity !== '' && capacity !== null && capacity !== undefined ? Number(capacity) : null,
        childNorm.hasChildren,
        childNorm.childrenCount,
        childNorm.childrenJson,
        String(management_unit ?? existing.management_unit ?? '').trim(),
        nextRepName,
        nextRegDate,
        nextLockDate,
        nextStatus,
        String(notes ?? existing.notes).trim(),
        normalizeTextKey(finalHhName),
        normalizeTextKey(finalHhAddress),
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
