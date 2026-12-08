import express from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { execute, isPostgres, queryAll, queryOne, runTransaction } from '../db/adapter.js';
import { authenticateToken, requireActiveUser } from '../middleware/auth.js';
import { buildAreaFilter, canAccessArea, hasPermission, requireAnyPermission, requirePermission } from '../middleware/rbac.js';
import { logAudit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractForeignerDocsWithGemini } from '../utils/ocr.js';
import {
  buildCsv,
  computeStoredStayFields,
  enrichResident,
  formatDateVi,
  getNowTimestamp,
  getTodayIso,
  inferEntryDocType,
  inferForeignerCategory,
  normalizeDateToIso,
  normalizeResidentChildrenPayload,
  normalizeVisaSymbol,
} from '../utils/status.js';

const toDbBool = (val) => (isPostgres() ? Boolean(val) : val ? 1 : 0);

const router = express.Router();

router.use(authenticateToken, requireActiveUser);

const ALLOWED_OCR_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ocrUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 6 * 1024 * 1024,
    files: 5,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_OCR_MIME.has(String(file.mimetype || '').toLowerCase())) {
      const err = new Error('Chỉ hỗ trợ file ảnh định dạng JPG, PNG hoặc WEBP.');
      err.statusCode = 400;
      return cb(err);
    }
    return cb(null, true);
  },
});

const ocrRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'Bạn đã quét ảnh quá nhiều lần liên tiếp. Vui lòng thử lại sau ít phút.',
  },
});

router.post(
  '/ocr-documents',
  requireAnyPermission(['create', 'edit']),
  ocrRateLimiter,
  (req, res, next) => {
    ocrUpload.array('images', 5)(req, res, (err) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ message: 'Mỗi ảnh tải lên không được vượt quá 6MB.' });
        }
        if (err.code === 'LIMIT_FILE_COUNT') {
          return res.status(400).json({ message: 'Tối đa chỉ tải lên 5 ảnh mỗi lần quét.' });
        }
        return res.status(400).json({ message: 'File ảnh tải lên không hợp lệ.' });
      }
      return res.status(err.statusCode || 400).json({ message: err.message || 'File ảnh không hợp lệ.' });
    });
  },
  asyncHandler(async (req, res) => {
    try {
      const extracted = await extractForeignerDocsWithGemini(req.files || []);
      if (extracted?.offline) {
        return res.json({
          offline: true,
          message: extracted.message || 'Đang ở chế độ ngoại tuyến, vui lòng nhập thông tin thủ công.',
          data: null,
        });
      }
      await logAudit({
        user: req.user,
        action: 'OCR_SCAN',
        entityType: 'resident',
        entityLabel: `Quét ${req.files?.length || 0} ảnh giấy tờ NNN`,
        details: `Trích xuất: ${extracted.full_name || 'Chưa rõ tên'} (${extracted.passport_number || 'Chưa rõ HC'})`,
      });
      return res.json({ data: extracted });
    } catch (err) {
      const statusCode = err?.statusCode || 422;
      return res.status(statusCode).json({
        message:
          err?.message ||
          'Không thể đọc thông tin từ ảnh giấy tờ. Vui lòng chụp lại rõ nét hơn hoặc nhập thủ công.',
      });
    }
  })
);

async function queryFilteredResidents(user, query) {
  const {
    search = '',
    subject_type = '',
    foreigner_category = '',
    visa_symbol = '',
    entry_doc_type = '',
    work_permit_status = '',
    residence_type = '',
    residence_status = '',
    area_id = '',
    validity_status = '',
    stay_duration_group = '',
    min_days = '',
    stay_60_plus = '',
    exclude_departed = '',
    household_id = '',
    has_children = 'ALL',
    child_nationality = '',
    sortBy = 'created_at',
    sortDir = 'desc',
  } = query;

  const areaFilter = buildAreaFilter(user, 'r.area_id');
  const conditions = [areaFilter.clause];
  const params = [...areaFilter.params];

  if (subject_type && subject_type !== 'ALL') {
    conditions.push('r.subject_type = ?');
    params.push(subject_type);
  }
  if (foreigner_category && foreigner_category !== 'ALL') {
    conditions.push('r.foreigner_category = ?');
    params.push(foreigner_category);
  }
  if (work_permit_status && work_permit_status !== 'ALL') {
    conditions.push('r.work_permit_status = ?');
    params.push(work_permit_status);
  }
  if (area_id && area_id !== 'ALL') {
    conditions.push('r.area_id = ?');
    params.push(Number(area_id));
  }
  if (residence_type && residence_type !== 'ALL') {
    conditions.push('r.residence_type = ?');
    params.push(residence_type);
  }
  if (residence_status && residence_status !== 'ALL') {
    conditions.push('r.residence_status = ?');
    params.push(residence_status);
  }
  if (household_id) {
    conditions.push('r.household_id = ?');
    params.push(Number(household_id));
  }
  const wantsStay60Plus =
    stay_60_plus === 'true' ||
    stay_60_plus === '1' ||
    stay_duration_group === 'STAY_60_PLUS';
  const parsedMinDays = Number(min_days);
  const effectiveMinDays = wantsStay60Plus
    ? Math.max(60, Number.isFinite(parsedMinDays) && parsedMinDays > 0 ? Math.floor(parsedMinDays) : 60)
    : Number.isFinite(parsedMinDays) && parsedMinDays > 0
    ? Math.floor(parsedMinDays)
    : null;

  if (wantsStay60Plus) {
    conditions.push("r.subject_type = 'foreigner'");
    conditions.push(
      isPostgres()
        ? '(r.is_stay_60_plus = TRUE OR COALESCE(r.stay_days, 0) >= 60)'
        : '(r.is_stay_60_plus = 1 OR COALESCE(r.stay_days, 0) >= 60)'
    );
  } else if (effectiveMinDays !== null) {
    conditions.push("r.subject_type = 'foreigner'");
  }
  if (has_children === '1' || has_children === 'true') {
    conditions.push('r.has_children = 1');
  } else if (has_children === '0' || has_children === 'false') {
    conditions.push('(r.has_children = 0 OR r.has_children IS NULL)');
  }
  if (String(search).trim()) {
    const q = `%${String(search).trim().toLowerCase()}%`;
    conditions.push(
      `(lower(r.full_name) LIKE ? OR lower(r.id_number) LIKE ? OR lower(r.address) LIKE ? OR lower(r.phone) LIKE ? OR lower(r.hometown) LIKE ? OR lower(r.nationality) LIKE ? OR lower(r.visa_number) LIKE ? OR lower(COALESCE(r.visa_symbol, '')) LIKE ? OR lower(COALESCE(r.entry_doc_type, '')) LIKE ? OR lower(r.sponsor_name) LIKE ? OR lower(r.occupation) LIKE ? OR lower(r.job_position) LIKE ? OR lower(r.workplace) LIKE ? OR lower(r.workplace_address) LIKE ? OR lower(COALESCE(r.room_number, '')) LIKE ? OR lower(COALESCE(r.accommodation_name, '')) LIKE ? OR lower(COALESCE(r.ward, '')) LIKE ? OR lower(COALESCE(r.province, '')) LIKE ? OR lower(COALESCE(r.entry_purpose, '')) LIKE ? OR lower(COALESCE(r.checkout_by, '')) LIKE ? OR lower(COALESCE(h.name, '')) LIKE ? OR lower(COALESCE(r.children_json, '')) LIKE ?)`
    );
    params.push(q, q, q, q, q, q, q, q, q, q, q, q, q, q, q, q, q, q, q, q, q, q);
  }

  const raw = await queryAll(
    `SELECT r.*, h.name AS household_name, h.code AS household_code, a.name AS area_name
     FROM residents r
     LEFT JOIN households h ON r.household_id = h.id
     LEFT JOIN areas a ON r.area_id = a.id
     WHERE ${conditions.join(' AND ')}`,
    params
  );

  let items = raw.map(enrichResident);

  if (validity_status && validity_status !== 'ALL') {
    if (validity_status === 'all_alerts') {
      items = items.filter((r) => r.validity_status === 'expiring' || r.validity_status === 'expired');
    } else {
      items = items.filter((r) => r.validity_status === validity_status);
    }
  }

  if (exclude_departed === '1' || exclude_departed === 'true') {
    items = items.filter((r) => r.residence_status !== 'Đã chuyển đi');
  }

  if (stay_duration_group && stay_duration_group !== 'ALL' && stay_duration_group !== 'STAY_60_PLUS') {
    items = items.filter(
      (r) => r.subject_type === 'foreigner' && r.stay_duration_group === stay_duration_group
    );
  }

  if (effectiveMinDays !== null) {
    items = items.filter(
      (r) =>
        r.subject_type === 'foreigner' &&
        r.stay_duration_days !== null &&
        r.stay_duration_days !== undefined &&
        Number(r.stay_duration_days) >= effectiveMinDays
    );
  }

  if (visa_symbol && visa_symbol !== 'ALL') {
    if (visa_symbol === 'CHUA_GAN') {
      items = items.filter((r) => r.subject_type === 'foreigner' && !r.visa_symbol);
    } else {
      const targetSym = normalizeVisaSymbol(visa_symbol);
      items = items.filter((r) => r.subject_type === 'foreigner' && r.visa_symbol === targetSym);
    }
  }

  if (entry_doc_type && entry_doc_type !== 'ALL') {
    items = items.filter(
      (r) => r.subject_type === 'foreigner' && r.entry_doc_type === entry_doc_type
    );
  }

  const cleanChildNat = String(child_nationality || '').trim();
  if (cleanChildNat && cleanChildNat !== 'ALL') {
    const natLower = cleanChildNat.toLowerCase();
    items = items.filter(
      (r) =>
        r.has_children &&
        Array.isArray(r.children) &&
        r.children.some((c) => String(c.nationality || '').toLowerCase().includes(natLower))
    );
  }

  const dir = String(sortDir).toLowerCase() === 'asc' ? 1 : -1;
  items.sort((a, b) => {
    let va = a[sortBy];
    let vb = b[sortBy];

    if (sortBy === 'expiry_date' || sortBy === 'nearest_expiry_date') {
      va = va || '9999-12-31';
      vb = vb || '9999-12-31';
    } else if (sortBy === 'days_remaining') {
      va = va ?? 999999;
      vb = vb ?? 999999;
    } else if (sortBy === 'stay_duration_days') {
      va = va ?? -1;
      vb = vb ?? -1;
    }

    if (va === null || va === undefined) va = '';
    if (vb === null || vb === undefined) vb = '';

    if (typeof va === 'number' && typeof vb === 'number') {
      return (va - vb) * dir;
    }
    return String(va).localeCompare(String(vb), 'vi') * dir;
  });

  return items;
}

router.get(
  '/',
  requirePermission('view'),
  asyncHandler(async (req, res) => {
    const rows = await queryFilteredResidents(req.user, req.query);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 15)));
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
  '/export',
  requirePermission('export'),
  asyncHandler(async (req, res) => {
    const rows = await queryFilteredResidents(req.user, req.query);
    const csv = buildCsv(
      [
        {
          key: 'subject_type',
          label: 'Phân loại đối tượng',
          accessor: (r) => (r.subject_type === 'foreigner' ? 'Người nước ngoài' : 'Công dân Việt Nam'),
        },
        { key: 'full_name', label: 'Họ và tên' },
        { key: 'dob', label: 'Ngày sinh', accessor: (r) => formatDateVi(r.dob) },
        { key: 'gender', label: 'Giới tính' },
        { key: 'id_type', label: 'Loại giấy tờ' },
        { key: 'id_number', label: 'Số CCCD / Hộ chiếu' },
        { key: 'nationality', label: 'Quốc tịch' },
        { key: 'phone', label: 'Số điện thoại' },
        { key: 'hometown', label: 'Quê quán' },
        { key: 'permanent_address', label: 'Nơi ĐK thường trú gốc' },
        { key: 'occupation', label: 'Nghề nghiệp' },
        { key: 'job_position', label: 'Chức vụ' },
        { key: 'workplace', label: 'Nơi làm việc' },
        { key: 'workplace_address', label: 'Địa chỉ nơi làm việc' },
        { key: 'work_permit_status', label: 'Giấy phép lao động (GPLĐ)' },
        { key: 'foreigner_category', label: 'Phân loại 04 diện (NNN)' },
        { key: 'household_name', label: 'Hộ / Cơ sở lưu trú' },
        { key: 'accommodation_name', label: 'Cơ sở lưu trú (Excel)' },
        { key: 'room_number', label: 'Số phòng' },
        { key: 'relationship', label: 'Quan hệ với chủ hộ' },
        { key: 'sponsor_name', label: 'Người bảo lãnh / Cơ sở tiếp nhận' },
        { key: 'area', label: 'Khu vực địa bàn' },
        { key: 'address', label: 'Địa chỉ cư trú' },
        { key: 'ward', label: 'Phường/xã' },
        { key: 'province', label: 'Tỉnh thành' },
        { key: 'residence_type', label: 'Loại hình cư trú' },
        { key: 'stay_reason', label: 'Lý do tạm trú / Mục đích' },
        { key: 'entry_purpose', label: 'Mục đích nhập cảnh' },
        { key: 'expected_stay_duration', label: 'Thời gian dự kiến tạm trú tại CSLT' },
        { key: 'entry_doc_type', label: 'Loại giấy tờ (Thẻ TT / Thị thực / Miễn TT)' },
        { key: 'visa_symbol', label: 'Ký hiệu thị thực' },
        { key: 'visa_type', label: 'Chi tiết loại Visa / Thẻ tạm trú' },
        { key: 'visa_number', label: 'Số Thẻ tạm trú / Thị thực / Miễn TT' },
        { key: 'visa_issue_date', label: 'Ngày cấp (TRC / Thị thực / Miễn TT)', accessor: (r) => formatDateVi(r.visa_issue_date) },
        { key: 'visa_expiry_date', label: 'Thời hạn (TRC / Thị thực / Miễn TT)', accessor: (r) => formatDateVi(r.visa_expiry_date) },
        { key: 'entry_date', label: 'Ngày nhập cảnh', accessor: (r) => formatDateVi(r.entry_date) },
        { key: 'entry_port', label: 'Cửa khẩu nhập cảnh' },
        { key: 'declaration_status', label: 'Trạng thái khai báo' },
        { key: 'residence_status', label: 'Trạng thái cư trú' },
        { key: 'registration_date', label: 'Ngày đến / Ngày đăng ký', accessor: (r) => formatDateVi(r.registration_date) },
        { key: 'actual_departure_date', label: 'Ngày đi thực tế', accessor: (r) => formatDateVi(r.actual_departure_date) },
        { key: 'checkout_by', label: 'Người checkout' },
        { key: 'expiry_date', label: 'Ngày hết hạn tạm trú tại địa bàn', accessor: (r) => formatDateVi(r.expiry_date) },
        {
          key: 'stay_duration_days',
          label: 'Số ngày cư trú (NNN)',
          accessor: (r) =>
            r.subject_type === 'foreigner' && r.stay_duration_days !== null ? r.stay_duration_days : '',
        },
        {
          key: 'stay_duration_ymd_label',
          label: 'Thời gian cư trú quy đổi (Năm - Tháng - Ngày)',
          accessor: (r) => (r.subject_type === 'foreigner' ? r.stay_duration_ymd_label || '' : ''),
        },
        {
          key: 'stay_duration_group_label',
          label: 'Mốc thời hạn cư trú (6 nhóm)',
          accessor: (r) => (r.subject_type === 'foreigner' ? r.stay_duration_group_label || '' : ''),
        },
        {
          key: 'is_stay_60_plus',
          label: 'Từ 60 ngày trở lên',
          accessor: (r) =>
            r.subject_type === 'foreigner'
              ? r.is_stay_60_plus
                ? 'Từ 60 ngày trở lên (>= 60 ngày)'
                : 'Dưới 60 ngày'
              : '',
        },
        { key: 'validity_label', label: 'Tình trạng hạn' },
        {
          key: 'has_children',
          label: 'Có trẻ em ở cùng',
          accessor: (r) => (r.has_children ? 'Có' : 'Không'),
        },
        { key: 'children_count', label: 'Số trẻ em ở cùng' },
        {
          key: 'children',
          label: 'Danh sách trẻ em ở cùng (Họ tên - NS/Tuổi - Giới tính - Quốc tịch - Quan hệ/Ghi chú)',
          accessor: (r) =>
            (r.children || [])
              .map((c) => {
                const agePart = [c.dob ? formatDateVi(c.dob) : '', c.age ? `${c.age} tuổi` : '']
                  .filter(Boolean)
                  .join(' / ');
                return [
                  c.full_name,
                  agePart ? `(${agePart})` : '',
                  c.gender || '',
                  c.nationality ? `QT: ${c.nationality}` : '',
                  c.relationship_note || '',
                ]
                  .filter(Boolean)
                  .join(' - ');
              })
              .join(' | '),
        },
      ],
      rows
    );

    await logAudit({
      user: req.user,
      action: 'EXPORT',
      entityType: 'resident',
      entityLabel: `Xuất CSV ${rows.length} nhân khẩu`,
      details: `Bộ lọc: ${JSON.stringify(req.query)}`,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="danh-sach-nhan-khau.csv"');
    res.send(csv);
  })
);

router.post(
  '/check-duplicates',
  requirePermission('create'),
  asyncHandler(async (req, res) => {
    const rawIds = Array.isArray(req.body?.idNumbers) ? req.body.idNumbers : [];
    const cleanIds = Array.from(
      new Set(rawIds.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean))
    ).slice(0, 5000);

    if (cleanIds.length === 0) {
      return res.json({ duplicates: {} });
    }

    const duplicates = {};
    const CHUNK = 250;
    for (let i = 0; i < cleanIds.length; i += CHUNK) {
      const slice = cleanIds.slice(i, i + CHUNK);
      const placeholders = slice.map(() => '?').join(', ');
      const found = await queryAll(
        `SELECT r.id, r.id_number, r.full_name, r.subject_type, r.area_id, r.residence_type,
                a.name AS area_name
         FROM residents r
         LEFT JOIN areas a ON r.area_id = a.id
         WHERE upper(r.id_number) IN (${placeholders})`,
        slice
      );
      for (const row of found) {
        const key = String(row.id_number || '').trim().toUpperCase();
        duplicates[key] = {
          id: row.id,
          id_number: row.id_number,
          full_name: row.full_name,
          subject_type: row.subject_type,
          area_id: row.area_id,
          area_name: row.area_name || '',
          residence_type: row.residence_type,
          canOverwrite: canAccessArea(req.user, row.area_id),
        };
      }
    }

    res.json({ duplicates });
  })
);

function normalizeAreaLookupKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasWholePhrase(haystackNorm, needleNorm) {
  if (!haystackNorm || !needleNorm) return false;
  const escaped = needleNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(haystackNorm);
}

function makeAreaCodeFromName(name) {
  const norm = normalizeAreaLookupKey(name).toUpperCase().replace(/\s+/g, '-');
  return (norm || 'KV').slice(0, 24);
}

router.post(
  '/import-excel',
  requirePermission('create'),
  asyncHandler(async (req, res) => {
    const {
      rows = [],
      duplicateMode = 'skip',
      defaultAreaId = null,
      autoCreateAreas = false,
      autoCreateAccommodations = false,
      fileName = '',
      sheetName = '',
    } = req.body || {};

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ message: 'Không có dòng dữ liệu nào để nhập từ file Excel.' });
    }
    if (rows.length > 5000) {
      return res.status(400).json({ message: 'Mỗi đợt nhập Excel tối đa 5.000 dòng để đảm bảo hiệu năng.' });
    }

    const cleanDupMode = duplicateMode === 'overwrite' ? 'overwrite' : 'skip';
    if (cleanDupMode === 'overwrite' && !hasPermission(req.user, 'edit')) {
      return res.status(403).json({
        message: 'Tài khoản không có quyền chỉnh sửa (edit) để cập nhật đè hồ sơ đã tồn tại.',
      });
    }

    const canAutoCreateArea = Boolean(
      autoCreateAreas && (req.user.isAdmin || hasPermission(req.user, 'manage_areas'))
    );
    const canAutoCreateAccommodation = Boolean(
      autoCreateAccommodations && (req.user.isAdmin || hasPermission(req.user, 'create'))
    );

    const allAreas = await queryAll('SELECT id, name, code, sort_order FROM areas ORDER BY sort_order ASC, id ASC');
    const areaById = new Map();
    const areaByKey = new Map();
    let maxSortOrder = 0;
    for (const a of allAreas) {
      areaById.set(Number(a.id), a);
      if (a.name) areaByKey.set(normalizeAreaLookupKey(a.name), a);
      if (a.code) areaByKey.set(normalizeAreaLookupKey(a.code), a);
      if (Number(a.sort_order || 0) > maxSortOrder) maxSortOrder = Number(a.sort_order || 0);
    }

    // Tự động tạo các Khu vực địa bàn mới nếu chưa có (khi cán bộ bật tùy chọn tự tạo)
    const createdAreas = [];
    if (canAutoCreateArea) {
      const nowForArea = getNowTimestamp();
      const missingAreaNames = new Map();
      for (const raw of rows) {
        const rawAreaName = String(raw?.area_name || raw?.area || '').trim();
        if (!rawAreaName) continue;
        const key = normalizeAreaLookupKey(rawAreaName);
        if (!key || areaByKey.has(key)) continue;
        if (!missingAreaNames.has(key)) {
          missingAreaNames.set(key, rawAreaName);
        }
      }

      if (missingAreaNames.size > 0) {
        await runTransaction(async () => {
          for (const [key, displayName] of missingAreaNames.entries()) {
            const existingAgain = await queryOne('SELECT id, name, code FROM areas WHERE lower(name) = lower(?)', [
              displayName,
            ]);
            if (existingAgain) {
              areaById.set(Number(existingAgain.id), existingAgain);
              areaByKey.set(key, existingAgain);
              allAreas.push(existingAgain);
              continue;
            }
            maxSortOrder += 1;
            const areaCode = makeAreaCodeFromName(displayName);
            const insArea = await execute(
              `INSERT INTO areas (name, code, sort_order, is_active, description, created_at, updated_at)
               VALUES (?, ?, ?, 1, ?, ?, ?)`,
              [displayName, areaCode, maxSortOrder, 'Tự động tạo khi nhập Excel', nowForArea, nowForArea]
            );
            const newArea = { id: insArea.lastInsertRowid, name: displayName, code: areaCode };
            areaById.set(Number(newArea.id), newArea);
            areaByKey.set(key, newArea);
            if (areaCode) areaByKey.set(normalizeAreaLookupKey(areaCode), newArea);
            allAreas.push(newArea);
            createdAreas.push(displayName);
          }
        });
      }
    }

    const allHouseholds = await queryAll('SELECT id, code, name, area_id, address FROM households');
    const hhById = new Map();
    const hhByKey = new Map();
    const hhByNameAndArea = new Map();
    const hhByNameAndAddr = new Map();
    const usedHhCodes = new Set();
    for (const h of allHouseholds) {
      hhById.set(Number(h.id), h);
      if (h.code) {
        const cleanCode = String(h.code).trim().toUpperCase();
        usedHhCodes.add(cleanCode);
        hhByKey.set(normalizeAreaLookupKey(h.code), h);
      }
      if (h.name) {
        const nk = normalizeAreaLookupKey(h.name);
        hhByKey.set(nk, h);
        if (h.area_id) hhByNameAndArea.set(`${nk}||${h.area_id}`, h);
        if (h.address) hhByNameAndAddr.set(`${nk}||${normalizeAreaLookupKey(h.address)}`, h);
      }
    }
    let autoHhCodeSeq = allHouseholds.length + 1;
    const nextHhCode = () => {
      while (true) {
        const cand = `CSLT-${String(autoHhCodeSeq).padStart(4, '0')}`;
        autoHhCodeSeq++;
        if (!usedHhCodes.has(cand)) {
          usedHhCodes.add(cand);
          return cand;
        }
      }
    };
    const inferAutoHhType = (name = '') => {
      const s = normalizeAreaLookupKey(name);
      if (s.includes('khach san') || s.includes('hotel')) return 'Khách sạn';
      if (s.includes('nha nghi') || /\bnn\b/.test(s)) return 'Nhà nghỉ';
      if (s.includes('ky tuc xa') || /\bktx\b/.test(s) || s.includes('noi tru')) return 'Ký túc xá';
      if (s.includes('benh vien')) return 'Bệnh viện';
      if (s.includes('nha tro') || s.includes('xom tro') || s.includes('phong tro')) return 'Nhà trọ / Cho thuê';
      if (s.includes('can ho') || s.includes('cho thue')) return 'Căn hộ cho thuê';
      if (s.includes('chung cu') || s.includes('tecco') || s.includes('teco') || s.includes('elite')) return 'Chung cư';
      if (s.includes('ho gia dinh') || s.includes('nha rieng') || /^ho\s+/.test(s)) return 'Hộ gia đình';
      return 'Cơ sở lưu trú khác';
    };
    const pendingNewHouseholds = [];
    const pendingHhByTempKey = new Map();

    const candidateIds = Array.from(
      new Set(
        rows
          .map((r) => String(r?.id_number || '').trim().toUpperCase())
          .filter(Boolean)
      )
    );

    const existingByIdNum = new Map();
    const LOOKUP_CHUNK = 250;
    for (let i = 0; i < candidateIds.length; i += LOOKUP_CHUNK) {
      const slice = candidateIds.slice(i, i + LOOKUP_CHUNK);
      const placeholders = slice.map(() => '?').join(', ');
      const found = await queryAll(
        `SELECT r.*, a.name AS area_name
         FROM residents r
         LEFT JOIN areas a ON r.area_id = a.id
         WHERE upper(r.id_number) IN (${placeholders})`,
        slice
      );
      for (const item of found) {
        existingByIdNum.set(String(item.id_number || '').trim().toUpperCase(), item);
      }
    }

    const now = getNowTimestamp();
    const today = getTodayIso();
    const toInsert = [];
    const toUpdate = [];
    const errors = [];
    let skippedCount = 0;
    const seenInFile = new Map();

    for (let idx = 0; idx < rows.length; idx++) {
      const raw = rows[idx] || {};
      const rowNum = Number(raw.rowNumber || idx + 2);
      const subjectType = raw.subject_type === 'foreigner' ? 'foreigner' : 'vietnamese';
      const fullName = String(raw.full_name || '').trim();
      const idNumber = String(raw.id_number || '').trim().toUpperCase();
      const address = String(raw.address || '').trim();
      const cleanDob = normalizeDateToIso(raw.dob);
      const nationality =
        subjectType === 'foreigner' ? String(raw.nationality || '').trim() : 'Việt Nam';

      if (!fullName || !cleanDob || !idNumber || !address) {
        errors.push({
          rowNumber: rowNum,
          full_name: fullName,
          id_number: idNumber,
          message: 'Thiếu hoặc sai định dạng Họ tên, Ngày sinh, Số CCCD/Hộ chiếu hoặc Địa chỉ.',
        });
        continue;
      }

      if (subjectType === 'foreigner' && !nationality) {
        errors.push({
          rowNumber: rowNum,
          full_name: fullName,
          id_number: idNumber,
          message: 'Thiếu Quốc tịch cho hồ sơ Người nước ngoài.',
        });
        continue;
      }

      let resolvedArea = null;
      if (raw.area_id && areaById.has(Number(raw.area_id))) {
        resolvedArea = areaById.get(Number(raw.area_id));
      } else if (raw.area_name) {
        resolvedArea = areaByKey.get(normalizeAreaLookupKey(raw.area_name)) || null;
      } else if (raw.area) {
        resolvedArea = areaByKey.get(normalizeAreaLookupKey(raw.area)) || null;
      }

      // Khớp gần đúng theo ranh giới từ (tránh "TDP 14" khớp nhầm vào "TDP 1")
      if (!resolvedArea) {
        const searchCandidate = normalizeAreaLookupKey(
          [raw.area_name, raw.area, raw.address].filter(Boolean).join(' ')
        );
        if (searchCandidate) {
          const sortedAreas = [...allAreas].sort((a, b) => (b.name || '').length - (a.name || '').length);
          resolvedArea =
            sortedAreas.find(
              (a) =>
                hasWholePhrase(searchCandidate, normalizeAreaLookupKey(a.name)) ||
                hasWholePhrase(searchCandidate, normalizeAreaLookupKey(a.code))
            ) || null;
        }
      }

      if (!resolvedArea && defaultAreaId && areaById.has(Number(defaultAreaId))) {
        resolvedArea = areaById.get(Number(defaultAreaId));
      }

      if (!resolvedArea) {
        errors.push({
          rowNumber: rowNum,
          full_name: fullName,
          id_number: idNumber,
          message: `Không tìm thấy khu vực địa bàn "${raw.area_name || raw.area || ''}".`,
        });
        continue;
      }

      if (!canAccessArea(req.user, resolvedArea.id)) {
        errors.push({
          rowNumber: rowNum,
          full_name: fullName,
          id_number: idNumber,
          message: `Tài khoản không có quyền nhập dữ liệu tại "${resolvedArea.name}".`,
        });
        continue;
      }

      const accommInputName = String(raw.household_name || raw.accommodation_name || '').trim();
      let resolvedHh = null;
      let hhTempKey = '';
      if (raw.household_id && hhById.has(Number(raw.household_id))) {
        resolvedHh = hhById.get(Number(raw.household_id));
      } else if (accommInputName) {
        const nk = normalizeAreaLookupKey(accommInputName);
        const ak = normalizeAreaLookupKey(address);
        resolvedHh =
          (ak ? hhByNameAndAddr.get(`${nk}||${ak}`) : null) ||
          hhByNameAndArea.get(`${nk}||${resolvedArea.id}`) ||
          hhByKey.get(nk) ||
          null;
      }
      if (resolvedHh && !canAccessArea(req.user, resolvedHh.area_id)) {
        resolvedHh = null;
      }
      if (!resolvedHh && canAutoCreateAccommodation && accommInputName) {
        const nk = normalizeAreaLookupKey(accommInputName);
        hhTempKey = `${nk}||${resolvedArea.id}`;
        if (!pendingHhByTempKey.has(hhTempKey)) {
          const hhPhone =
            subjectType === 'foreigner'
              ? String(raw.sponsor_phone || raw.phone || '').trim()
              : String(raw.phone || '').trim();
          const newHh = {
            tempKey: hhTempKey,
            code: nextHhCode(),
            name: accommInputName,
            type: inferAutoHhType(accommInputName),
            head_name: String(raw.sponsor_name || accommInputName).trim(),
            representative_name: String(raw.sponsor_name || accommInputName).trim(),
            head_phone: hhPhone,
            area_id: resolvedArea.id,
            address,
            registered_date: normalizeDateToIso(raw.registration_date) || today,
            status: 'Đang hoạt động',
            notes: 'Tự động tạo từ file Excel nhập nhân khẩu',
          };
          pendingHhByTempKey.set(hhTempKey, newHh);
          pendingNewHouseholds.push(newHh);
        }
      }

      const cleanRegDate = normalizeDateToIso(raw.registration_date) || today;
      const cleanExpiryInput = raw.expiry_date ? normalizeDateToIso(raw.expiry_date) : null;
      const finalResType =
        String(raw.residence_type || '').trim() ||
        (subjectType === 'foreigner' ? 'Tạm trú' : 'Tạm trú');
      const finalResStatus = String(raw.residence_status || '').trim() || 'Đang cư trú';
      const cleanExpiry =
        finalResType === 'Thường trú' && !cleanExpiryInput ? null : cleanExpiryInput;

      const cleanPassportExp =
        subjectType === 'foreigner' && raw.passport_expiry_date
          ? normalizeDateToIso(raw.passport_expiry_date)
          : null;
      const cleanVisaIssueDate =
        subjectType === 'foreigner' && raw.visa_issue_date
          ? normalizeDateToIso(raw.visa_issue_date)
          : null;
      const cleanVisaExp =
        subjectType === 'foreigner' && raw.visa_expiry_date
          ? normalizeDateToIso(raw.visa_expiry_date)
          : null;
      const cleanEntryDate =
        subjectType === 'foreigner' && raw.entry_date
          ? normalizeDateToIso(raw.entry_date)
          : null;

      const cleanVisaSymbol = subjectType === 'foreigner' ? normalizeVisaSymbol(raw.visa_symbol) : '';
      const cleanVisaNumber =
        subjectType === 'foreigner' ? String(raw.visa_number || '').trim().toUpperCase() : '';
      const cleanEntryDocType =
        subjectType === 'foreigner'
          ? inferEntryDocType({
              entry_doc_type: raw.entry_doc_type,
              visa_type: raw.visa_type,
              visa_symbol: cleanVisaSymbol,
              visa_number: cleanVisaNumber,
            })
          : '';
      const cleanVisaType =
        subjectType === 'foreigner'
          ? String(raw.visa_type || '').trim() ||
            (cleanEntryDocType === 'Thẻ tạm trú'
              ? 'Thẻ tạm trú (TRC)'
              : cleanEntryDocType === 'Miễn thị thực'
              ? 'Miễn thị thực'
              : cleanVisaSymbol
              ? `Thị thực ${cleanVisaSymbol}`
              : cleanEntryDocType)
          : '';
      const finalForeignerCategory =
        subjectType === 'foreigner'
          ? String(raw.foreigner_category || '').trim() ||
            inferForeignerCategory({
              visa_type: cleanVisaType,
              visa_symbol: cleanVisaSymbol,
              entry_doc_type: cleanEntryDocType,
              residence_type: finalResType,
              sponsor_name: raw.sponsor_name,
              stay_reason: raw.stay_reason,
              registration_date: cleanRegDate,
              expiry_date: cleanExpiry,
            })
          : '';

      const childNorm = normalizeResidentChildrenPayload(
        {
          has_children: raw.has_children ?? false,
          children_count: raw.children_count ?? 0,
          children: Array.isArray(raw.children) ? raw.children : [],
        },
        nationality
      );
      if (!childNorm.ok) {
        errors.push({
          rowNumber: rowNum,
          full_name: fullName,
          id_number: idNumber,
          message: childNorm.message,
        });
        continue;
      }

      if (seenInFile.has(idNumber)) {
        skippedCount++;
        continue;
      }
      seenInFile.set(idNumber, true);

      const cleanRoomNumber = String(raw.room_number || '').trim();
      const cleanExpectedStay = String(raw.expected_stay_duration || '').trim();
      const cleanAccommodationName = String(raw.accommodation_name || '').trim();
      const cleanWard = String(raw.ward || '').trim();
      const cleanProvince = String(raw.province || '').trim();
      const cleanEntryPurpose = String(raw.entry_purpose || '').trim();
      const cleanActualDeparture = raw.actual_departure_date
        ? normalizeDateToIso(raw.actual_departure_date)
        : null;
      const cleanCheckoutBy = String(raw.checkout_by || '').trim();
      const cleanSponsorName =
        subjectType === 'foreigner'
          ? String(raw.sponsor_name || cleanAccommodationName || '').trim()
          : '';
      const cleanStayReason = String(raw.stay_reason || cleanEntryPurpose || '').trim();

      const stayComputed = computeStoredStayFields({
        subject_type: subjectType,
        registration_date: cleanRegDate,
        entry_date: cleanEntryDate,
        expiry_date: cleanExpiry,
        residence_status: finalResStatus,
      });

      const prepared = {
        rowNum,
        subjectType,
        household_id: resolvedHh ? resolvedHh.id : null,
        hhTempKey,
        full_name: fullName,
        dob: cleanDob,
        gender: String(raw.gender || 'Nam').trim() || 'Nam',
        id_type: subjectType === 'foreigner' ? 'Hộ chiếu' : String(raw.id_type || 'CCCD').trim() || 'CCCD',
        id_number: idNumber,
        phone: String(raw.phone || '').trim(),
        area_id: resolvedArea.id,
        area_name: resolvedArea.name,
        address,
        residence_type: finalResType,
        residence_status: finalResStatus,
        registration_date: cleanRegDate,
        expiry_date: cleanExpiry,
        notes: String(raw.notes || '').trim(),
        hometown: subjectType === 'vietnamese' ? String(raw.hometown || '').trim() : '',
        permanent_address: subjectType === 'vietnamese' ? String(raw.permanent_address || '').trim() : '',
        occupation: String(raw.occupation || '').trim(),
        relationship:
          subjectType === 'vietnamese'
            ? String(raw.relationship || 'Thành viên').trim() || 'Thành viên'
            : 'Khách lưu trú',
        stay_reason: cleanStayReason,
        nationality,
        passport_expiry_date: cleanPassportExp,
        entry_doc_type: cleanEntryDocType,
        visa_type: cleanVisaType,
        visa_symbol: cleanVisaSymbol,
        visa_number: cleanVisaNumber,
        visa_issue_date: cleanVisaIssueDate,
        visa_expiry_date: cleanVisaExp,
        entry_date: cleanEntryDate,
        entry_port: subjectType === 'foreigner' ? String(raw.entry_port || '').trim() : '',
        sponsor_name: cleanSponsorName,
        sponsor_phone: subjectType === 'foreigner' ? String(raw.sponsor_phone || '').trim() : '',
        declaration_status:
          subjectType === 'foreigner'
            ? String(raw.declaration_status || 'Đã khai báo').trim() || 'Đã khai báo'
            : 'Đã khai báo',
        job_position: subjectType === 'foreigner' ? String(raw.job_position || '').trim() : '',
        workplace: subjectType === 'foreigner' ? String(raw.workplace || '').trim() : '',
        workplace_address: subjectType === 'foreigner' ? String(raw.workplace_address || '').trim() : '',
        work_permit_status: subjectType === 'foreigner' ? String(raw.work_permit_status || '').trim() : '',
        foreigner_category: finalForeignerCategory,
        hasChildren: childNorm.hasChildren,
        childrenCount: childNorm.childrenCount,
        childrenJson: childNorm.childrenJson,
        room_number: cleanRoomNumber,
        expected_stay_duration: cleanExpectedStay,
        accommodation_name: cleanAccommodationName,
        ward: cleanWard,
        province: cleanProvince,
        entry_purpose: cleanEntryPurpose,
        actual_departure_date: cleanActualDeparture,
        checkout_by: cleanCheckoutBy,
        stay_days: stayComputed.stay_days,
        is_stay_60_plus: stayComputed.is_stay_60_plus,
      };

      const existing = existingByIdNum.get(idNumber);
      if (existing) {
        if (cleanDupMode === 'skip') {
          skippedCount++;
          continue;
        }
        if (!canAccessArea(req.user, existing.area_id)) {
          errors.push({
            rowNumber: rowNum,
            full_name: fullName,
            id_number: idNumber,
            message: `Hồ sơ trùng đang thuộc "${existing.area_name}" nằm ngoài phạm vi phụ trách.`,
          });
          continue;
        }
        toUpdate.push({ existing, prepared });
      } else {
        toInsert.push(prepared);
      }
    }

    const pg = isPostgres();
    const BATCH_SIZE = 100;
    let insertedCount = 0;
    let updatedCount = 0;
    const createdAccommodations = [];

    await runTransaction(async () => {
      if (pendingNewHouseholds.length > 0) {
        const createdHhIdByTempKey = new Map();
        if (pg) {
          const HH_BATCH = 250;
          for (let i = 0; i < pendingNewHouseholds.length; i += HH_BATCH) {
            const batch = pendingNewHouseholds.slice(i, i + HH_BATCH);
            const rowTuple = `(${new Array(21).fill('?').join(', ')})`;
            const valuesSql = batch.map(() => rowTuple).join(', ');
            const params = [];
            for (const h of batch) {
              params.push(
                h.code,
                h.name,
                h.type,
                h.head_name,
                h.head_phone,
                h.area_id,
                h.address,
                null,
                0,
                0,
                '[]',
                '',
                h.representative_name,
                h.registered_date,
                null,
                h.status,
                h.notes,
                req.user.id,
                req.user.id,
                now,
                now
              );
            }
            const insertedRows = await queryAll(
              `INSERT INTO households (
                code, name, type, head_name, head_phone, area_id, address, capacity,
                has_children, children_count, children_json,
                management_unit, representative_name, registered_date, locked_date, status,
                notes, created_by, updated_by, created_at, updated_at
              ) VALUES ${valuesSql} RETURNING id`,
              params
            );
            for (let k = 0; k < batch.length; k++) {
              const newId = insertedRows[k]?.id;
              if (newId) {
                createdHhIdByTempKey.set(batch[k].tempKey, newId);
                createdAccommodations.push(batch[k].name);
              }
            }
          }
        } else {
          for (const h of pendingNewHouseholds) {
            const insHh = await execute(
              `INSERT INTO households (
                code, name, type, head_name, head_phone, area_id, address, capacity,
                has_children, children_count, children_json,
                management_unit, representative_name, registered_date, locked_date, status,
                notes, created_by, updated_by, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                h.code,
                h.name,
                h.type,
                h.head_name,
                h.head_phone,
                h.area_id,
                h.address,
                null,
                0,
                0,
                '[]',
                '',
                h.representative_name,
                h.registered_date,
                null,
                h.status,
                h.notes,
                req.user.id,
                req.user.id,
                now,
                now,
              ]
            );
            if (insHh.lastInsertRowid) {
              createdHhIdByTempKey.set(h.tempKey, insHh.lastInsertRowid);
              createdAccommodations.push(h.name);
            }
          }
        }
        for (const p of toInsert) {
          if (!p.household_id && p.hhTempKey) {
            p.household_id = createdHhIdByTempKey.get(p.hhTempKey) || null;
          }
        }
        for (const { prepared: p } of toUpdate) {
          if (!p.household_id && p.hhTempKey) {
            p.household_id = createdHhIdByTempKey.get(p.hhTempKey) || null;
          }
        }
      }

      if (toInsert.length > 0) {
        if (pg) {
          for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
            const batch = toInsert.slice(i, i + BATCH_SIZE);
            const rowTuple = `(${new Array(55).fill('?').join(', ')})`;
            const valuesSql = batch.map(() => rowTuple).join(', ');
            const params = [];
            for (const p of batch) {
              params.push(
                p.subjectType,
                p.household_id,
                p.full_name,
                p.dob,
                p.gender,
                p.id_type,
                p.id_number,
                p.phone,
                p.area_id,
                p.address,
                p.residence_type,
                p.residence_status,
                p.registration_date,
                p.expiry_date,
                p.notes,
                p.hometown,
                p.permanent_address,
                p.occupation,
                p.relationship,
                p.stay_reason,
                p.nationality,
                p.passport_expiry_date,
                p.entry_doc_type,
                p.visa_type,
                p.visa_symbol,
                p.visa_number,
                p.visa_issue_date,
                p.visa_expiry_date,
                p.entry_date,
                p.entry_port,
                p.sponsor_name,
                p.sponsor_phone,
                p.declaration_status,
                p.job_position,
                p.workplace,
                p.workplace_address,
                p.work_permit_status,
                p.foreigner_category,
                p.hasChildren,
                p.childrenCount,
                p.childrenJson,
                p.room_number,
                p.expected_stay_duration,
                p.accommodation_name,
                p.ward,
                p.province,
                p.entry_purpose,
                p.actual_departure_date,
                p.checkout_by,
                p.stay_days,
                toDbBool(p.is_stay_60_plus),
                req.user.id,
                req.user.id,
                now,
                now
              );
            }

            const insertedRows = await queryAll(
              `INSERT INTO residents (
                subject_type, household_id, full_name, dob, gender, id_type, id_number, phone,
                area_id, address, residence_type, residence_status, registration_date, expiry_date, notes,
                hometown, permanent_address, occupation, relationship, stay_reason,
                nationality, passport_expiry_date, entry_doc_type, visa_type, visa_symbol, visa_number, visa_issue_date, visa_expiry_date,
                entry_date, entry_port, sponsor_name, sponsor_phone, declaration_status,
                job_position, workplace, workplace_address, work_permit_status, foreigner_category,
                has_children, children_count, children_json,
                room_number, expected_stay_duration, accommodation_name, ward, province, entry_purpose,
                actual_departure_date, checkout_by, stay_days, is_stay_60_plus,
                created_by, updated_by, created_at, updated_at
              ) VALUES ${valuesSql} RETURNING id`,
              params
            );

            const eventTuple = `(${new Array(11).fill('?').join(', ')})`;
            const eventValuesSql = batch.map(() => eventTuple).join(', ');
            const eventParams = [];
            for (let j = 0; j < batch.length; j++) {
              const p = batch[j];
              const newId = insertedRows[j]?.id;
              eventParams.push(
                newId,
                p.household_id,
                p.area_id,
                'Đăng ký mới',
                p.registration_date,
                null,
                p.expiry_date,
                p.subjectType === 'foreigner'
                  ? `Nhập Excel: Khai báo tạm trú NNN (${p.nationality}) tại ${p.address}`
                  : `Nhập Excel: Đăng ký ${p.residence_type} tại ${p.address}`,
                req.user.id,
                req.user.full_name,
                now
              );
            }
            await queryAll(
              `INSERT INTO residence_events (
                resident_id, household_id, area_id, event_type, event_date, previous_expiry, new_expiry, description, performed_by, performed_by_name, created_at
              ) VALUES ${eventValuesSql} RETURNING id`,
              eventParams
            );
            insertedCount += batch.length;
          }
        } else {
          for (const p of toInsert) {
            const ins = await execute(
              `INSERT INTO residents (
                subject_type, household_id, full_name, dob, gender, id_type, id_number, phone,
                area_id, address, residence_type, residence_status, registration_date, expiry_date, notes,
                hometown, permanent_address, occupation, relationship, stay_reason,
                nationality, passport_expiry_date, entry_doc_type, visa_type, visa_symbol, visa_number, visa_issue_date, visa_expiry_date,
                entry_date, entry_port, sponsor_name, sponsor_phone, declaration_status,
                job_position, workplace, workplace_address, work_permit_status, foreigner_category,
                has_children, children_count, children_json,
                room_number, expected_stay_duration, accommodation_name, ward, province, entry_purpose,
                actual_departure_date, checkout_by, stay_days, is_stay_60_plus,
                created_by, updated_by, created_at, updated_at
              ) VALUES (${new Array(55).fill('?').join(', ')})`,
              [
                p.subjectType,
                p.household_id,
                p.full_name,
                p.dob,
                p.gender,
                p.id_type,
                p.id_number,
                p.phone,
                p.area_id,
                p.address,
                p.residence_type,
                p.residence_status,
                p.registration_date,
                p.expiry_date,
                p.notes,
                p.hometown,
                p.permanent_address,
                p.occupation,
                p.relationship,
                p.stay_reason,
                p.nationality,
                p.passport_expiry_date,
                p.entry_doc_type,
                p.visa_type,
                p.visa_symbol,
                p.visa_number,
                p.visa_issue_date,
                p.visa_expiry_date,
                p.entry_date,
                p.entry_port,
                p.sponsor_name,
                p.sponsor_phone,
                p.declaration_status,
                p.job_position,
                p.workplace,
                p.workplace_address,
                p.work_permit_status,
                p.foreigner_category,
                p.hasChildren,
                p.childrenCount,
                p.childrenJson,
                p.room_number,
                p.expected_stay_duration,
                p.accommodation_name,
                p.ward,
                p.province,
                p.entry_purpose,
                p.actual_departure_date,
                p.checkout_by,
                p.stay_days,
                toDbBool(p.is_stay_60_plus),
                req.user.id,
                req.user.id,
                now,
                now,
              ]
            );
            await execute(
              `INSERT INTO residence_events (
                resident_id, household_id, area_id, event_type, event_date, previous_expiry, new_expiry, description, performed_by, performed_by_name, created_at
              ) VALUES (?, ?, ?, 'Đăng ký mới', ?, NULL, ?, ?, ?, ?, ?)`,
              [
                ins.lastInsertRowid,
                p.household_id,
                p.area_id,
                p.registration_date,
                p.expiry_date,
                p.subjectType === 'foreigner'
                  ? `Nhập Excel: Khai báo tạm trú NNN (${p.nationality}) tại ${p.address}`
                  : `Nhập Excel: Đăng ký ${p.residence_type} tại ${p.address}`,
                req.user.id,
                req.user.full_name,
                now,
              ]
            );
            insertedCount++;
          }
        }
      }

      for (const { existing, prepared: p } of toUpdate) {
        await execute(
          `UPDATE residents
           SET subject_type = ?, household_id = COALESCE(?, household_id), full_name = ?, dob = ?, gender = ?,
               id_type = ?, phone = ?, area_id = ?, address = ?, residence_type = ?, residence_status = ?,
               registration_date = ?, expiry_date = ?, notes = ?,
               hometown = ?, permanent_address = ?, occupation = ?, relationship = ?, stay_reason = ?,
               nationality = ?, passport_expiry_date = ?, entry_doc_type = ?, visa_type = ?, visa_symbol = ?, visa_number = ?,
               visa_issue_date = ?, visa_expiry_date = ?, entry_date = ?, entry_port = ?, sponsor_name = ?, sponsor_phone = ?,
               declaration_status = ?, job_position = ?, workplace = ?, workplace_address = ?, work_permit_status = ?,
               foreigner_category = ?, has_children = ?, children_count = ?, children_json = ?,
               room_number = ?, expected_stay_duration = ?, accommodation_name = ?, ward = ?, province = ?, entry_purpose = ?,
               actual_departure_date = ?, checkout_by = ?, stay_days = ?, is_stay_60_plus = ?,
               updated_by = ?, updated_at = ?
           WHERE id = ?`,
          [
            p.subjectType,
            p.household_id,
            p.full_name,
            p.dob,
            p.gender,
            p.id_type,
            p.phone,
            p.area_id,
            p.address,
            p.residence_type,
            p.residence_status,
            p.registration_date,
            p.expiry_date,
            p.notes,
            p.hometown,
            p.permanent_address,
            p.occupation,
            p.relationship,
            p.stay_reason,
            p.nationality,
            p.passport_expiry_date,
            p.entry_doc_type,
            p.visa_type,
            p.visa_symbol,
            p.visa_number,
            p.visa_issue_date,
            p.visa_expiry_date,
            p.entry_date,
            p.entry_port,
            p.sponsor_name,
            p.sponsor_phone,
            p.declaration_status,
            p.job_position,
            p.workplace,
            p.workplace_address,
            p.work_permit_status,
            p.foreigner_category,
            p.hasChildren,
            p.childrenCount,
            p.childrenJson,
            p.room_number,
            p.expected_stay_duration,
            p.accommodation_name,
            p.ward,
            p.province,
            p.entry_purpose,
            p.actual_departure_date,
            p.checkout_by,
            p.stay_days,
            toDbBool(p.is_stay_60_plus),
            req.user.id,
            now,
            existing.id,
          ]
        );
        await execute(
          `INSERT INTO residence_events (
            resident_id, household_id, area_id, event_type, event_date, previous_expiry, new_expiry, description, performed_by, performed_by_name, created_at
          ) VALUES (?, ?, ?, 'Cập nhật thông tin', ?, ?, ?, ?, ?, ?, ?)`,
          [
            existing.id,
            p.household_id ?? existing.household_id,
            p.area_id,
            today,
            existing.expiry_date,
            p.expiry_date,
            `Cập nhật đè từ file Excel${fileName ? ` (${fileName})` : ''}`,
            req.user.id,
            req.user.full_name,
            now,
          ]
        );
        updatedCount++;
      }
    });

    await logAudit({
      user: req.user,
      action: 'IMPORT_EXCEL',
      entityType: 'resident',
      entityLabel: `Nhập Excel ${insertedCount + updatedCount} nhân khẩu${fileName ? ` (${fileName})` : ''}`,
      details: `Sheet: ${sheetName || 'N/A'} | Thêm mới: ${insertedCount} | Cập nhật đè: ${updatedCount} | Bỏ qua trùng: ${skippedCount} | Lỗi: ${errors.length}${
        createdAreas.length > 0 ? ` | Địa bàn mới tạo: ${createdAreas.join(', ')}` : ''
      }${
        createdAccommodations.length > 0
          ? ` | CSLT mới tạo (${createdAccommodations.length}): ${createdAccommodations.slice(0, 10).join(', ')}${createdAccommodations.length > 10 ? '...' : ''}`
          : ''
      }`,
    });

    res.json({
      insertedCount,
      updatedCount,
      skippedCount,
      errorCount: errors.length,
      createdAreas,
      createdAccommodations,
      errors,
      message: `Hoàn tất nhập Excel: Thêm mới ${insertedCount}, cập nhật ${updatedCount}, bỏ qua ${skippedCount}, lỗi ${errors.length}.`,
    });
  })
);

router.post(
  '/bulk-update',
  requireAnyPermission(['edit', 'renew']),
  asyncHandler(async (req, res) => {
    const { ids, updates = {} } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'Vui lòng chọn ít nhất một hồ sơ để chỉnh sửa.' });
    }

    const numericIds = Array.from(new Set(ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)));
    if (numericIds.length === 0) {
      return res.status(400).json({ message: 'Danh sách ID không hợp lệ.' });
    }

    const hasEditFields =
      Boolean(updates.area_id) ||
      updates.household_id !== undefined ||
      Boolean(updates.residence_type) ||
      Boolean(updates.foreigner_category) ||
      Boolean(updates.work_permit_status) ||
      Boolean(updates.declaration_status);
    if (hasEditFields && !hasPermission(req.user, 'edit')) {
      return res.status(403).json({ message: 'Tài khoản không có quyền chỉnh sửa trường hành chính (edit).' });
    }

    let targetArea = null;
    if (updates.area_id) {
      targetArea = await queryOne('SELECT id, name FROM areas WHERE id = ?', [Number(updates.area_id)]);
      if (!targetArea) {
        return res.status(400).json({ message: 'Địa bàn đích không tồn tại.' });
      }
      if (!canAccessArea(req.user, targetArea.id)) {
        return res.status(403).json({ message: `Bạn không có quyền chuyển hồ sơ sang "${targetArea.name}".` });
      }
    }

    let targetHousehold = null;
    if (updates.household_id !== undefined && updates.household_id !== '' && updates.household_id !== null) {
      targetHousehold = await queryOne(
        `SELECT h.id, h.area_id, a.name AS area_name FROM households h LEFT JOIN areas a ON h.area_id = a.id WHERE h.id = ?`,
        [Number(updates.household_id)]
      );
      if (!targetHousehold) {
        return res.status(400).json({ message: 'Hộ / Cơ sở lưu trú đích không tồn tại.' });
      }
      if (!canAccessArea(req.user, targetHousehold.area_id)) {
        return res.status(403).json({ message: `Hộ thuộc "${targetHousehold.area_name}" nằm ngoài phạm vi phụ trách.` });
      }
    }

    let cleanExpiry = undefined;
    if (updates.expiry_date) {
      cleanExpiry = normalizeDateToIso(updates.expiry_date);
      if (!cleanExpiry) {
        return res.status(400).json({ message: 'Ngày hết hạn mới không hợp lệ (dd/mm/yyyy).' });
      }
    }

    const placeholders = numericIds.map(() => '?').join(', ');
    const existingRows = await queryAll(
      `SELECT r.*, a.name AS area_name FROM residents r LEFT JOIN areas a ON r.area_id = a.id WHERE r.id IN (${placeholders})`,
      numericIds
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ nhân khẩu nào.' });
    }

    for (const row of existingRows) {
      if (!canAccessArea(req.user, row.area_id)) {
        return res.status(403).json({
          message: `Hồ sơ "${row.full_name}" thuộc "${row.area_name}" nằm ngoài phạm vi phụ trách của bạn.`,
        });
      }
    }

    const now = getNowTimestamp();
    const today = getTodayIso();

    await runTransaction(async () => {
      for (const row of existingRows) {
        const nextAreaId = targetArea ? targetArea.id : row.area_id;
        const nextHhId =
          updates.household_id === '__CLEAR__'
            ? null
            : targetHousehold
            ? targetHousehold.id
            : row.household_id;
        const nextResType = updates.residence_type || row.residence_type;
        const nextResStatus = updates.residence_status || row.residence_status;
        const nextExpiry = cleanExpiry !== undefined ? cleanExpiry : row.expiry_date;
        const nextCat =
          row.subject_type === 'foreigner' && updates.foreigner_category
            ? updates.foreigner_category
            : row.foreigner_category;
        const nextWp =
          row.subject_type === 'foreigner' && updates.work_permit_status
            ? updates.work_permit_status
            : row.work_permit_status;
        const nextDecl =
          row.subject_type === 'foreigner' && updates.declaration_status
            ? updates.declaration_status
            : row.declaration_status;

        const bulkStayComputed = computeStoredStayFields({
          subject_type: row.subject_type,
          registration_date: row.registration_date,
          entry_date: row.entry_date,
          expiry_date: nextExpiry,
          residence_status: nextResStatus,
        });

        await execute(
          `UPDATE residents
           SET area_id = ?, household_id = ?, residence_type = ?, residence_status = ?, expiry_date = ?,
               foreigner_category = ?, work_permit_status = ?, declaration_status = ?,
               stay_days = ?, is_stay_60_plus = ?,
               updated_by = ?, updated_at = ?
           WHERE id = ?`,
          [
            nextAreaId,
            nextHhId,
            nextResType,
            nextResStatus,
            nextExpiry,
            nextCat,
            nextWp,
            nextDecl,
            bulkStayComputed.stay_days,
            toDbBool(bulkStayComputed.is_stay_60_plus),
            req.user.id,
            now,
            row.id,
          ]
        );

        const eventType = cleanExpiry !== undefined ? 'Gia hạn' : 'Cập nhật thông tin';
        await execute(
          `INSERT INTO residence_events (
            resident_id, household_id, area_id, event_type, event_date, previous_expiry, new_expiry, description, performed_by, performed_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row.id,
            nextHhId,
            nextAreaId,
            eventType,
            today,
            row.expiry_date,
            nextExpiry,
            'Cập nhật hàng loạt hồ sơ cư trú',
            req.user.id,
            req.user.full_name,
            now,
          ]
        );
      }
    });

    await logAudit({
      user: req.user,
      action: 'UPDATE',
      entityType: 'resident',
      entityLabel: `Cập nhật hàng loạt ${existingRows.length} nhân khẩu`,
      details: `Hồ sơ: ${existingRows.map((r) => r.full_name).slice(0, 8).join(', ')}${
        existingRows.length > 8 ? '...' : ''
      }`,
    });

    res.json({ updatedCount: existingRows.length, message: `Đã cập nhật ${existingRows.length} hồ sơ.` });
  })
);

router.post(
  '/bulk-delete',
  requirePermission('delete'),
  asyncHandler(async (req, res) => {
    const { ids } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'Vui lòng chọn ít nhất một hồ sơ để xóa.' });
    }

    const numericIds = Array.from(new Set(ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)));
    const placeholders = numericIds.map(() => '?').join(', ');
    const existingRows = await queryAll(
      `SELECT r.*, a.name AS area_name FROM residents r LEFT JOIN areas a ON r.area_id = a.id WHERE r.id IN (${placeholders})`,
      numericIds
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ nào để xóa.' });
    }

    for (const row of existingRows) {
      if (!canAccessArea(req.user, row.area_id)) {
        return res.status(403).json({
          message: `Bạn không có quyền xóa hồ sơ "${row.full_name}" tại "${row.area_name}".`,
        });
      }
    }

    await runTransaction(async () => {
      await execute(`DELETE FROM residents WHERE id IN (${placeholders})`, numericIds);
    });

    await logAudit({
      user: req.user,
      action: 'DELETE',
      entityType: 'resident',
      entityLabel: `Xóa hàng loạt ${existingRows.length} nhân khẩu`,
      details: `Đã xóa: ${existingRows.map((r) => `${r.full_name} (${r.id_number})`).slice(0, 8).join(', ')}`,
    });

    res.json({ deletedCount: existingRows.length, message: `Đã xóa ${existingRows.length} hồ sơ nhân khẩu.` });
  })
);

router.get(
  '/:id',
  requirePermission('view'),
  asyncHandler(async (req, res) => {
    const row = await queryOne(
      `SELECT r.*, h.name AS household_name, h.code AS household_code, h.type AS household_type,
              h.head_name AS household_head_name, a.name AS area_name
       FROM residents r
       LEFT JOIN households h ON r.household_id = h.id
       LEFT JOIN areas a ON r.area_id = a.id
       WHERE r.id = ?`,
      [req.params.id]
    );

    if (!row) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ nhân khẩu.' });
    }
    if (!canAccessArea(req.user, row.area_id)) {
      return res.status(403).json({ message: 'Bạn không có quyền xem hồ sơ tại địa bàn này.' });
    }

    const events = await queryAll(
      `SELECT e.*, a.name AS area_name
       FROM residence_events e
       LEFT JOIN areas a ON e.area_id = a.id
       WHERE e.resident_id = ?
       ORDER BY e.event_date DESC, e.id DESC`,
      [row.id]
    );

    res.json({
      resident: enrichResident(row),
      events: events.map((ev) => ({ ...ev, area: ev.area_name || '' })),
    });
  })
);

router.post(
  '/',
  requirePermission('create'),
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const subjectType = body.subject_type === 'foreigner' ? 'foreigner' : 'vietnamese';
    const {
      household_id = null,
      full_name,
      dob,
      gender = 'Nam',
      id_number,
      id_type,
      phone = '',
      area_id,
      address,
      residence_type,
      residence_status = 'Đang cư trú',
      registration_date = getTodayIso(),
      expiry_date = null,
      notes = '',
      // VN
      hometown = '',
      permanent_address = '',
      occupation = '',
      relationship = 'Thành viên',
      stay_reason = '',
      // Foreigner
      nationality = '',
      passport_expiry_date = null,
      entry_doc_type = '',
      visa_type = '',
      visa_symbol = '',
      visa_number = '',
      visa_issue_date = null,
      visa_expiry_date = null,
      entry_date = null,
      entry_port = '',
      sponsor_name = '',
      sponsor_phone = '',
      declaration_status = 'Đã khai báo',
      job_position = '',
      workplace = '',
      workplace_address = '',
      work_permit_status = '',
      foreigner_category = '',
      // Trường mở rộng theo biểu mẫu 15 cột
      room_number = '',
      expected_stay_duration = '',
      accommodation_name = '',
      ward = '',
      province = '',
      entry_purpose = '',
      actual_departure_date = null,
      checkout_by = '',
    } = body;

    if (!full_name || !dob || !id_number || !area_id || !address) {
      return res.status(400).json({
        message: 'Vui lòng nhập đầy đủ họ tên, ngày sinh, số CCCD/Hộ chiếu, địa bàn quản lý và địa chỉ.',
      });
    }

    const cleanDob = normalizeDateToIso(dob);
    if (!cleanDob) {
      return res.status(400).json({
        message: 'Ngày sinh không hợp lệ. Vui lòng nhập theo định dạng ngày/tháng/năm (dd/mm/yyyy).',
      });
    }
    const cleanRegDate = normalizeDateToIso(registration_date) || getTodayIso();
    const cleanExpiryInput = expiry_date ? normalizeDateToIso(expiry_date) : null;
    const cleanPassportExp = passport_expiry_date ? normalizeDateToIso(passport_expiry_date) : null;
    const cleanVisaExp = visa_expiry_date ? normalizeDateToIso(visa_expiry_date) : null;
    const cleanEntryDate = entry_date ? normalizeDateToIso(entry_date) : null;

    const finalIdType = subjectType === 'foreigner' ? 'Hộ chiếu' : id_type || 'CCCD';
    const finalResType =
      residence_type || (subjectType === 'foreigner' ? 'Tạm trú' : 'Tạm trú');

    if (subjectType === 'foreigner' && !String(nationality).trim()) {
      return res.status(400).json({ message: 'Vui lòng nhập quốc tịch cho hồ sơ Người nước ngoài.' });
    }

    const areaObj = await queryOne('SELECT id, name FROM areas WHERE id = ?', [Number(area_id)]);
    if (!areaObj) {
      return res.status(400).json({ message: 'Khu vực địa bàn không tồn tại.' });
    }
    if (!canAccessArea(req.user, areaObj.id)) {
      return res.status(403).json({ message: `Bạn không có quyền thêm nhân khẩu tại "${areaObj.name}".` });
    }

    const cleanIdNum = String(id_number).trim().toUpperCase();
    const dup = await queryOne('SELECT id FROM residents WHERE upper(id_number) = ?', [cleanIdNum]);
    if (dup) {
      return res.status(409).json({ message: `Số CCCD/Hộ chiếu "${cleanIdNum}" đã tồn tại trong hệ thống.` });
    }

    let finalHouseholdId = household_id ? Number(household_id) : null;
    if (finalHouseholdId) {
      const hh = await queryOne(
        `SELECT h.id, h.area_id, a.name AS area_name
         FROM households h LEFT JOIN areas a ON h.area_id = a.id WHERE h.id = ?`,
        [finalHouseholdId]
      );
      if (!hh) {
        return res.status(400).json({ message: 'Hộ / Cơ sở lưu trú được chọn không tồn tại.' });
      }
      if (!canAccessArea(req.user, hh.area_id)) {
        return res.status(403).json({
          message: `Hộ thuộc "${hh.area_name}" nằm ngoài phạm vi phụ trách của bạn.`,
        });
      }
    }

    const cleanExpiry = finalResType === 'Thường trú' && !cleanExpiryInput ? null : cleanExpiryInput;
    const cleanVisaSymbol = subjectType === 'foreigner' ? normalizeVisaSymbol(visa_symbol) : '';
    const cleanVisaNumber = subjectType === 'foreigner' ? String(visa_number || '').trim().toUpperCase() : '';
    const cleanVisaIssueDate =
      subjectType === 'foreigner' && visa_issue_date ? normalizeDateToIso(visa_issue_date) : null;
    const cleanEntryDocType =
      subjectType === 'foreigner'
        ? inferEntryDocType({
            entry_doc_type,
            visa_type,
            visa_symbol: cleanVisaSymbol,
            visa_number: cleanVisaNumber,
          })
        : '';
    const cleanVisaType =
      subjectType === 'foreigner'
        ? String(visa_type || '').trim() ||
          (cleanEntryDocType === 'Thẻ tạm trú'
            ? 'Thẻ tạm trú (TRC)'
            : cleanEntryDocType === 'Miễn thị thực'
            ? 'Miễn thị thực'
            : cleanVisaSymbol
            ? `Thị thực ${cleanVisaSymbol}`
            : cleanEntryDocType)
        : '';
    const finalForeignerCategory =
      subjectType === 'foreigner'
        ? String(foreigner_category || '').trim() ||
          inferForeignerCategory({
            visa_type: cleanVisaType,
            visa_symbol: cleanVisaSymbol,
            entry_doc_type: cleanEntryDocType,
            residence_type: finalResType,
            sponsor_name,
            stay_reason,
            registration_date: cleanRegDate,
            expiry_date: cleanExpiry,
          })
        : '';
    const childNorm = normalizeResidentChildrenPayload(
      {
        has_children: body.has_children ?? false,
        children_count: body.children_count ?? 0,
        children: body.children ?? [],
      },
      subjectType === 'foreigner' ? String(nationality || '').trim() : 'Việt Nam'
    );
    if (!childNorm.ok) {
      return res.status(400).json({ message: childNorm.message });
    }
    const now = getNowTimestamp();
    const createStayComputed = computeStoredStayFields({
      subject_type: subjectType,
      registration_date: cleanRegDate,
      entry_date: subjectType === 'foreigner' ? cleanEntryDate : null,
      expiry_date: cleanExpiry,
      residence_status,
    });

    const createdId = await runTransaction(async () => {
      const result = await execute(
        `INSERT INTO residents (
          subject_type, household_id, full_name, dob, gender, id_type, id_number, phone,
          area_id, address, residence_type, residence_status, registration_date, expiry_date, notes,
          hometown, permanent_address, occupation, relationship, stay_reason,
          nationality, passport_expiry_date, entry_doc_type, visa_type, visa_symbol, visa_number, visa_issue_date, visa_expiry_date,
          entry_date, entry_port, sponsor_name, sponsor_phone, declaration_status,
          job_position, workplace, workplace_address, work_permit_status, foreigner_category,
          has_children, children_count, children_json,
          room_number, expected_stay_duration, accommodation_name, ward, province, entry_purpose,
          actual_departure_date, checkout_by, stay_days, is_stay_60_plus,
          created_by, updated_by, created_at, updated_at
        ) VALUES (${new Array(55).fill('?').join(', ')})`,
        [
          subjectType,
          finalHouseholdId,
          String(full_name).trim(),
          cleanDob,
          gender,
          finalIdType,
          cleanIdNum,
          String(phone || '').trim(),
          areaObj.id,
          String(address).trim(),
          finalResType,
          residence_status,
          cleanRegDate,
          cleanExpiry,
          String(notes || '').trim(),
          subjectType === 'vietnamese' ? String(hometown || '').trim() : '',
          subjectType === 'vietnamese' ? String(permanent_address || '').trim() : '',
          String(occupation || '').trim(),
          subjectType === 'vietnamese' ? String(relationship || 'Thành viên').trim() : 'Khách lưu trú',
          String(stay_reason || entry_purpose || '').trim(),
          subjectType === 'foreigner' ? String(nationality || '').trim() : 'Việt Nam',
          subjectType === 'foreigner' ? cleanPassportExp : null,
          cleanEntryDocType,
          cleanVisaType,
          cleanVisaSymbol,
          cleanVisaNumber,
          cleanVisaIssueDate,
          subjectType === 'foreigner' ? cleanVisaExp : null,
          subjectType === 'foreigner' ? cleanEntryDate : null,
          subjectType === 'foreigner' ? String(entry_port || '').trim() : '',
          subjectType === 'foreigner' ? String(sponsor_name || accommodation_name || '').trim() : '',
          subjectType === 'foreigner' ? String(sponsor_phone || '').trim() : '',
          subjectType === 'foreigner' ? declaration_status || 'Đã khai báo' : 'Đã khai báo',
          subjectType === 'foreigner' ? String(job_position || '').trim() : '',
          subjectType === 'foreigner' ? String(workplace || '').trim() : '',
          subjectType === 'foreigner' ? String(workplace_address || '').trim() : '',
          subjectType === 'foreigner' ? String(work_permit_status || '').trim() : '',
          finalForeignerCategory,
          childNorm.hasChildren,
          childNorm.childrenCount,
          childNorm.childrenJson,
          String(room_number || '').trim(),
          String(expected_stay_duration || '').trim(),
          String(accommodation_name || '').trim(),
          String(ward || '').trim(),
          String(province || '').trim(),
          String(entry_purpose || '').trim(),
          actual_departure_date ? normalizeDateToIso(actual_departure_date) : null,
          String(checkout_by || '').trim(),
          createStayComputed.stay_days,
          toDbBool(createStayComputed.is_stay_60_plus),
          req.user.id,
          req.user.id,
          now,
          now,
        ]
      );

      await execute(
        `INSERT INTO residence_events (
          resident_id, household_id, area_id, event_type, event_date, previous_expiry, new_expiry, description, performed_by, performed_by_name, created_at
        ) VALUES (?, ?, ?, 'Đăng ký mới', ?, NULL, ?, ?, ?, ?, ?)`,
        [
          result.lastInsertRowid,
          finalHouseholdId,
          areaObj.id,
          cleanRegDate,
          cleanExpiry,
          subjectType === 'foreigner'
            ? `Khai báo tạm trú người nước ngoài (${nationality}) tại ${String(address).trim()}`
            : `Đăng ký ${finalResType} tại ${String(address).trim()}`,
          req.user.id,
          req.user.full_name,
          now,
        ]
      );

      return result.lastInsertRowid;
    });

    const created = await queryOne(
      `SELECT r.*, h.name AS household_name, h.code AS household_code, a.name AS area_name
       FROM residents r
       LEFT JOIN households h ON r.household_id = h.id
       LEFT JOIN areas a ON r.area_id = a.id
       WHERE r.id = ?`,
      [createdId]
    );

    await logAudit({
      user: req.user,
      action: 'CREATE',
      entityType: 'resident',
      entityId: createdId,
      entityLabel: `${created.full_name} (${created.id_number})`,
      areaName: created.area_name,
      details:
        subjectType === 'foreigner'
          ? `Thêm mới Người nước ngoài (${created.nationality})`
          : `Thêm mới Công dân Việt Nam (${created.residence_type})`,
    });

    res.status(201).json({ resident: enrichResident(created) });
  })
);

router.put(
  '/:id',
  requirePermission('edit'),
  asyncHandler(async (req, res) => {
    const existing = await queryOne('SELECT * FROM residents WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ nhân khẩu.' });
    }
    if (!canAccessArea(req.user, existing.area_id)) {
      return res.status(403).json({ message: 'Bạn không có quyền sửa hồ sơ tại địa bàn này.' });
    }

    const body = req.body || {};
    const subjectType = body.subject_type ?? existing.subject_type;
    const nextAreaId = body.area_id ? Number(body.area_id) : existing.area_id;
    const areaObj = await queryOne('SELECT id, name FROM areas WHERE id = ?', [nextAreaId]);
    if (!areaObj) {
      return res.status(400).json({ message: 'Khu vực địa bàn không tồn tại.' });
    }
    if (!canAccessArea(req.user, areaObj.id)) {
      return res.status(403).json({ message: `Bạn không có quyền chuyển hồ sơ sang "${areaObj.name}".` });
    }

    const nextIdNumber = String(body.id_number ?? existing.id_number).trim().toUpperCase();
    const dup = await queryOne('SELECT id FROM residents WHERE upper(id_number) = ? AND id != ?', [
      nextIdNumber,
      existing.id,
    ]);
    if (dup) {
      return res.status(409).json({ message: `Số CCCD/Hộ chiếu "${nextIdNumber}" đã tồn tại.` });
    }

    const nextHouseholdId =
      body.household_id === undefined
        ? existing.household_id
        : body.household_id
        ? Number(body.household_id)
        : null;

    if (nextHouseholdId) {
      const hh = await queryOne(
        `SELECT h.id, h.area_id, a.name AS area_name FROM households h LEFT JOIN areas a ON h.area_id = a.id WHERE h.id = ?`,
        [nextHouseholdId]
      );
      if (!hh) {
        return res.status(400).json({ message: 'Hộ / Cơ sở lưu trú không tồn tại.' });
      }
      if (!canAccessArea(req.user, hh.area_id)) {
        return res.status(403).json({ message: `Hộ thuộc "${hh.area_name}" nằm ngoài phạm vi phụ trách.` });
      }
    }

    const nextDob = body.dob !== undefined ? normalizeDateToIso(body.dob) : existing.dob;
    if (body.dob !== undefined && !nextDob) {
      return res.status(400).json({
        message: 'Ngày sinh không hợp lệ. Vui lòng nhập theo định dạng ngày/tháng/năm (dd/mm/yyyy).',
      });
    }
    const nextRegDate =
      body.registration_date !== undefined
        ? normalizeDateToIso(body.registration_date) || existing.registration_date
        : existing.registration_date;

    const nextResidenceType = body.residence_type ?? existing.residence_type;
    const nextExpiry =
      body.expiry_date === undefined
        ? existing.expiry_date
        : body.expiry_date
        ? normalizeDateToIso(body.expiry_date)
        : null;
    const nextPassportExp =
      body.passport_expiry_date === undefined
        ? existing.passport_expiry_date
        : body.passport_expiry_date
        ? normalizeDateToIso(body.passport_expiry_date)
        : null;
    const nextVisaIssueDate =
      subjectType === 'foreigner'
        ? body.visa_issue_date === undefined
          ? existing.visa_issue_date ?? null
          : body.visa_issue_date
          ? normalizeDateToIso(body.visa_issue_date)
          : null
        : null;
    const nextVisaExp =
      body.visa_expiry_date === undefined
        ? existing.visa_expiry_date
        : body.visa_expiry_date
        ? normalizeDateToIso(body.visa_expiry_date)
        : null;
    const nextEntryDate =
      body.entry_date === undefined
        ? existing.entry_date
        : body.entry_date
        ? normalizeDateToIso(body.entry_date)
        : null;
    const nextVisaSymbol =
      subjectType === 'foreigner'
        ? normalizeVisaSymbol(body.visa_symbol !== undefined ? body.visa_symbol : existing.visa_symbol)
        : '';
    const nextVisaNumber =
      subjectType === 'foreigner'
        ? String(body.visa_number ?? existing.visa_number ?? '').trim().toUpperCase()
        : '';
    const nextEntryDocType =
      subjectType === 'foreigner'
        ? inferEntryDocType({
            entry_doc_type: body.entry_doc_type !== undefined ? body.entry_doc_type : existing.entry_doc_type,
            visa_type: body.visa_type !== undefined ? body.visa_type : existing.visa_type,
            visa_symbol: nextVisaSymbol,
            visa_number: nextVisaNumber,
          })
        : '';
    const rawNextVisaType = body.visa_type !== undefined ? String(body.visa_type || '').trim() : existing.visa_type || '';
    const nextVisaType =
      subjectType === 'foreigner'
        ? rawNextVisaType ||
          (nextEntryDocType === 'Thẻ tạm trú'
            ? 'Thẻ tạm trú (TRC)'
            : nextEntryDocType === 'Miễn thị thực'
            ? 'Miễn thị thực'
            : nextVisaSymbol
            ? `Thị thực ${nextVisaSymbol}`
            : nextEntryDocType)
        : '';
    const nextForeignerCategory =
      subjectType === 'foreigner'
        ? String(body.foreigner_category ?? existing.foreigner_category ?? '').trim() ||
          inferForeignerCategory({
            visa_type: nextVisaType,
            visa_symbol: nextVisaSymbol,
            entry_doc_type: nextEntryDocType,
            residence_type: nextResidenceType,
            sponsor_name: body.sponsor_name ?? existing.sponsor_name,
            stay_reason: body.stay_reason ?? existing.stay_reason,
            registration_date: nextRegDate,
            expiry_date: nextExpiry,
          })
        : '';

    const hasChildrenUpdate =
      body.has_children !== undefined ||
      body.children_count !== undefined ||
      body.children !== undefined;
    let nextHasChildren = existing.has_children ?? 0;
    let nextChildrenCount = existing.children_count ?? 0;
    let nextChildrenJson = existing.children_json ?? '[]';
    if (hasChildrenUpdate) {
      const childNorm = normalizeResidentChildrenPayload(
        {
          has_children: body.has_children ?? Boolean(existing.has_children),
          children_count: body.children_count ?? existing.children_count,
          children: body.children ?? [],
        },
        subjectType === 'foreigner'
          ? String(body.nationality ?? existing.nationality ?? '').trim()
          : 'Việt Nam'
      );
      if (!childNorm.ok) {
        return res.status(400).json({ message: childNorm.message });
      }
      nextHasChildren = childNorm.hasChildren;
      nextChildrenCount = childNorm.childrenCount;
      nextChildrenJson = childNorm.childrenJson;
    }
    const now = getNowTimestamp();
    const nextResidenceStatusVal = body.residence_status ?? existing.residence_status;
    const editStayComputed = computeStoredStayFields({
      subject_type: subjectType,
      registration_date: nextRegDate,
      entry_date: nextEntryDate,
      expiry_date: nextExpiry,
      residence_status: nextResidenceStatusVal,
    });

    await runTransaction(async () => {
      await execute(
        `UPDATE residents SET
          subject_type = ?, household_id = ?, full_name = ?, dob = ?, gender = ?, id_type = ?, id_number = ?,
          phone = ?, area_id = ?, address = ?, residence_type = ?, residence_status = ?,
          registration_date = ?, expiry_date = ?, notes = ?,
          hometown = ?, permanent_address = ?, occupation = ?, relationship = ?, stay_reason = ?,
          nationality = ?, passport_expiry_date = ?, entry_doc_type = ?, visa_type = ?, visa_symbol = ?, visa_number = ?, visa_issue_date = ?, visa_expiry_date = ?,
          entry_date = ?, entry_port = ?, sponsor_name = ?, sponsor_phone = ?, declaration_status = ?,
          job_position = ?, workplace = ?, workplace_address = ?, work_permit_status = ?, foreigner_category = ?,
          has_children = ?, children_count = ?, children_json = ?,
          room_number = ?, expected_stay_duration = ?, accommodation_name = ?, ward = ?, province = ?, entry_purpose = ?,
          actual_departure_date = ?, checkout_by = ?, stay_days = ?, is_stay_60_plus = ?,
          updated_by = ?, updated_at = ?
         WHERE id = ?`,
        [
          subjectType,
          nextHouseholdId,
          String(body.full_name ?? existing.full_name).trim(),
          nextDob,
          body.gender ?? existing.gender,
          subjectType === 'foreigner' ? 'Hộ chiếu' : body.id_type ?? existing.id_type,
          nextIdNumber,
          String(body.phone ?? existing.phone).trim(),
          areaObj.id,
          String(body.address ?? existing.address).trim(),
          nextResidenceType,
          nextResidenceStatusVal,
          nextRegDate,
          nextExpiry,
          String(body.notes ?? existing.notes).trim(),
          String(body.hometown ?? existing.hometown).trim(),
          String(body.permanent_address ?? existing.permanent_address).trim(),
          String(body.occupation ?? existing.occupation).trim(),
          String(body.relationship ?? existing.relationship).trim(),
          String(body.stay_reason ?? existing.stay_reason).trim(),
          subjectType === 'foreigner'
            ? String(body.nationality ?? existing.nationality).trim()
            : 'Việt Nam',
          nextPassportExp,
          nextEntryDocType,
          nextVisaType,
          nextVisaSymbol,
          nextVisaNumber,
          nextVisaIssueDate,
          nextVisaExp,
          nextEntryDate,
          String(body.entry_port ?? existing.entry_port).trim(),
          String(body.sponsor_name ?? existing.sponsor_name).trim(),
          String(body.sponsor_phone ?? existing.sponsor_phone).trim(),
          body.declaration_status ?? existing.declaration_status,
          subjectType === 'foreigner' ? String(body.job_position ?? existing.job_position ?? '').trim() : '',
          subjectType === 'foreigner' ? String(body.workplace ?? existing.workplace ?? '').trim() : '',
          subjectType === 'foreigner' ? String(body.workplace_address ?? existing.workplace_address ?? '').trim() : '',
          subjectType === 'foreigner' ? String(body.work_permit_status ?? existing.work_permit_status ?? '').trim() : '',
          nextForeignerCategory,
          nextHasChildren,
          nextChildrenCount,
          nextChildrenJson,
          String(body.room_number ?? existing.room_number ?? '').trim(),
          String(body.expected_stay_duration ?? existing.expected_stay_duration ?? '').trim(),
          String(body.accommodation_name ?? existing.accommodation_name ?? '').trim(),
          String(body.ward ?? existing.ward ?? '').trim(),
          String(body.province ?? existing.province ?? '').trim(),
          String(body.entry_purpose ?? existing.entry_purpose ?? '').trim(),
          body.actual_departure_date === undefined
            ? existing.actual_departure_date ?? null
            : body.actual_departure_date
            ? normalizeDateToIso(body.actual_departure_date)
            : null,
          String(body.checkout_by ?? existing.checkout_by ?? '').trim(),
          editStayComputed.stay_days,
          toDbBool(editStayComputed.is_stay_60_plus),
          req.user.id,
          now,
          existing.id,
        ]
      );

      await execute(
        `INSERT INTO residence_events (
          resident_id, household_id, area_id, event_type, event_date, previous_expiry, new_expiry, description, performed_by, performed_by_name, created_at
        ) VALUES (?, ?, ?, 'Cập nhật thông tin', ?, ?, ?, ?, ?, ?, ?)`,
        [
          existing.id,
          nextHouseholdId,
          areaObj.id,
          getTodayIso(),
          existing.expiry_date,
          nextExpiry,
          body.change_note || 'Cập nhật thông tin hồ sơ nhân khẩu',
          req.user.id,
          req.user.full_name,
          now,
        ]
      );
    });

    const updated = await queryOne(
      `SELECT r.*, h.name AS household_name, h.code AS household_code, a.name AS area_name
       FROM residents r LEFT JOIN households h ON r.household_id = h.id LEFT JOIN areas a ON r.area_id = a.id WHERE r.id = ?`,
      [existing.id]
    );

    await logAudit({
      user: req.user,
      action: 'UPDATE',
      entityType: 'resident',
      entityId: existing.id,
      entityLabel: `${updated.full_name} (${updated.id_number})`,
      areaName: updated.area_name,
      details: 'Chỉnh sửa thông tin nhân khẩu',
    });

    res.json({ resident: enrichResident(updated) });
  })
);

router.post(
  '/:id/renew',
  requirePermission('renew'),
  asyncHandler(async (req, res) => {
    const existing = await queryOne(
      `SELECT r.*, a.name AS area_name FROM residents r LEFT JOIN areas a ON r.area_id = a.id WHERE r.id = ?`,
      [req.params.id]
    );
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ nhân khẩu.' });
    }
    if (!canAccessArea(req.user, existing.area_id)) {
      return res.status(403).json({ message: `Bạn không có quyền gia hạn hồ sơ tại "${existing.area_name}".` });
    }

    const {
      new_expiry_date,
      new_visa_expiry_date,
      new_passport_expiry_date,
      event_date = getTodayIso(),
      description = '',
    } = req.body || {};

    const cleanExp = new_expiry_date ? normalizeDateToIso(new_expiry_date) : null;
    const cleanVisaExp = new_visa_expiry_date ? normalizeDateToIso(new_visa_expiry_date) : null;
    const cleanPassExp = new_passport_expiry_date ? normalizeDateToIso(new_passport_expiry_date) : null;
    const cleanEventDate = normalizeDateToIso(event_date) || getTodayIso();

    if (!cleanExp && !cleanVisaExp && !cleanPassExp) {
      return res.status(400).json({ message: 'Vui lòng chọn ít nhất một ngày hết hạn mới hợp lệ (dd/mm/yyyy).' });
    }

    const nextExpiry = cleanExp || existing.expiry_date;
    const nextVisaExpiry =
      existing.subject_type === 'foreigner'
        ? cleanVisaExp || existing.visa_expiry_date
        : existing.visa_expiry_date;
    const nextPassportExpiry =
      existing.subject_type === 'foreigner'
        ? cleanPassExp || existing.passport_expiry_date
        : existing.passport_expiry_date;

    const now = getNowTimestamp();
    const parts = [];
    if (cleanExp) parts.push(`Hạn cư trú → ${formatDateVi(cleanExp)}`);
    if (cleanVisaExp) parts.push(`Hạn Visa/TRC → ${formatDateVi(cleanVisaExp)}`);
    if (cleanPassExp) parts.push(`Hạn Hộ chiếu → ${formatDateVi(cleanPassExp)}`);
    const autoDesc = `Gia hạn ${parts.join(', ')}`;

    const renewStayComputed = computeStoredStayFields({
      subject_type: existing.subject_type,
      registration_date: existing.registration_date,
      entry_date: existing.entry_date,
      expiry_date: nextExpiry,
      residence_status: 'Đang cư trú',
    });

    await runTransaction(async () => {
      await execute(
        `UPDATE residents
         SET expiry_date = ?, visa_expiry_date = ?, passport_expiry_date = ?,
             stay_days = ?, is_stay_60_plus = ?,
             residence_status = 'Đang cư trú', updated_by = ?, updated_at = ?
         WHERE id = ?`,
        [
          nextExpiry,
          nextVisaExpiry,
          nextPassportExpiry,
          renewStayComputed.stay_days,
          toDbBool(renewStayComputed.is_stay_60_plus),
          req.user.id,
          now,
          existing.id,
        ]
      );

      await execute(
        `INSERT INTO residence_events (
          resident_id, household_id, area_id, event_type, event_date, previous_expiry, new_expiry, description, performed_by, performed_by_name, created_at
        ) VALUES (?, ?, ?, 'Gia hạn', ?, ?, ?, ?, ?, ?, ?)`,
        [
          existing.id,
          existing.household_id,
          existing.area_id,
          cleanEventDate,
          existing.expiry_date,
          nextExpiry,
          String(description || '').trim() || autoDesc,
          req.user.id,
          req.user.full_name,
          now,
        ]
      );
    });

    const updated = await queryOne(
      `SELECT r.*, h.name AS household_name, h.code AS household_code, a.name AS area_name
       FROM residents r LEFT JOIN households h ON r.household_id = h.id LEFT JOIN areas a ON r.area_id = a.id WHERE r.id = ?`,
      [existing.id]
    );

    await logAudit({
      user: req.user,
      action: 'RENEW',
      entityType: 'resident',
      entityId: existing.id,
      entityLabel: `${updated.full_name} (${updated.id_number})`,
      areaName: updated.area_name,
      details: autoDesc,
    });

    res.json({ resident: enrichResident(updated) });
  })
);

router.post(
  '/:id/status',
  requirePermission('renew'),
  asyncHandler(async (req, res) => {
    const existing = await queryOne(
      `SELECT r.*, a.name AS area_name FROM residents r LEFT JOIN areas a ON r.area_id = a.id WHERE r.id = ?`,
      [req.params.id]
    );
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ nhân khẩu.' });
    }
    if (!canAccessArea(req.user, existing.area_id)) {
      return res.status(403).json({ message: `Bạn không có quyền đổi trạng thái hồ sơ tại "${existing.area_name}".` });
    }

    const { residence_status, declaration_status, event_date = getTodayIso(), description = '' } = req.body || {};
    const allowedStatuses = ['Đang cư trú', 'Tạm vắng', 'Đã chuyển đi'];
    if (!allowedStatuses.includes(residence_status)) {
      return res.status(400).json({ message: 'Trạng thái cư trú không hợp lệ.' });
    }

    const eventType =
      residence_status === 'Tạm vắng'
        ? 'Tạm vắng'
        : residence_status === 'Đã chuyển đi'
        ? 'Chuyển đi'
        : 'Trở lại cư trú';

    const nextDeclStatus =
      declaration_status ||
      (existing.subject_type === 'foreigner' && residence_status === 'Đã chuyển đi'
        ? 'Đã trả phòng - Xuất cảnh'
        : existing.declaration_status);

    const now = getNowTimestamp();

    await runTransaction(async () => {
      await execute(
        `UPDATE residents
         SET residence_status = ?, declaration_status = ?, updated_by = ?, updated_at = ?
         WHERE id = ?`,
        [residence_status, nextDeclStatus, req.user.id, now, existing.id]
      );

      await execute(
        `INSERT INTO residence_events (
          resident_id, household_id, area_id, event_type, event_date, previous_expiry, new_expiry, description, performed_by, performed_by_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          existing.id,
          existing.household_id,
          existing.area_id,
          eventType,
          event_date,
          existing.expiry_date,
          existing.expiry_date,
          String(description || '').trim() ||
            `Chuyển trạng thái từ "${existing.residence_status}" sang "${residence_status}"`,
          req.user.id,
          req.user.full_name,
          now,
        ]
      );
    });

    const updated = await queryOne(
      `SELECT r.*, h.name AS household_name, h.code AS household_code, a.name AS area_name
       FROM residents r LEFT JOIN households h ON r.household_id = h.id LEFT JOIN areas a ON r.area_id = a.id WHERE r.id = ?`,
      [existing.id]
    );

    await logAudit({
      user: req.user,
      action: 'STATUS_CHANGE',
      entityType: 'resident',
      entityId: existing.id,
      entityLabel: `${updated.full_name} (${updated.id_number})`,
      areaName: updated.area_name,
      details: `Đổi trạng thái: ${existing.residence_status} → ${residence_status}`,
    });

    res.json({ resident: enrichResident(updated) });
  })
);

router.delete(
  '/:id',
  requirePermission('delete'),
  asyncHandler(async (req, res) => {
    const existing = await queryOne(
      `SELECT r.*, a.name AS area_name FROM residents r LEFT JOIN areas a ON r.area_id = a.id WHERE r.id = ?`,
      [req.params.id]
    );
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ nhân khẩu.' });
    }
    if (!canAccessArea(req.user, existing.area_id)) {
      return res.status(403).json({ message: `Bạn không có quyền xóa hồ sơ tại "${existing.area_name}".` });
    }

    await execute('DELETE FROM residents WHERE id = ?', [existing.id]);

    await logAudit({
      user: req.user,
      action: 'DELETE',
      entityType: 'resident',
      entityId: existing.id,
      entityLabel: `${existing.full_name} (${existing.id_number})`,
      areaName: existing.area_name,
      details: `Xóa hồ sơ nhân khẩu (${existing.subject_type === 'foreigner' ? 'Người nước ngoài' : 'Công dân VN'} - ${existing.residence_type})`,
    });

    res.json({ message: 'Đã xóa hồ sơ nhân khẩu.' });
  })
);

export default router;
