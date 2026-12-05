import express from 'express';
import { queryAll } from '../db/adapter.js';
import { authenticateToken, requireActiveUser } from '../middleware/auth.js';
import { buildAreaFilter, requirePermission } from '../middleware/rbac.js';
import { logAudit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildCsv, formatDateVi } from '../utils/status.js';

const router = express.Router();

router.use(authenticateToken, requireActiveUser);

async function queryFilteredEvents(user, query) {
  const {
    search = '',
    event_type = '',
    subject_type = '',
    area_id = '',
    date_from = '',
    date_to = '',
    sortBy = 'event_date',
    sortDir = 'desc',
  } = query;

  const areaFilter = buildAreaFilter(user, 'e.area_id');
  const conditions = [areaFilter.clause];
  const params = [...areaFilter.params];

  if (area_id && area_id !== 'ALL') {
    conditions.push('e.area_id = ?');
    params.push(Number(area_id));
  }
  if (subject_type && subject_type !== 'ALL') {
    conditions.push('r.subject_type = ?');
    params.push(subject_type);
  }
  if (event_type && event_type !== 'ALL') {
    conditions.push('e.event_type = ?');
    params.push(event_type);
  }
  if (date_from) {
    conditions.push('e.event_date >= ?');
    params.push(date_from);
  }
  if (date_to) {
    conditions.push('e.event_date <= ?');
    params.push(date_to);
  }
  if (String(search).trim()) {
    const q = `%${String(search).trim().toLowerCase()}%`;
    conditions.push(
      `(lower(r.full_name) LIKE ? OR lower(r.id_number) LIKE ? OR lower(e.description) LIKE ? OR lower(e.performed_by_name) LIKE ?)`
    );
    params.push(q, q, q, q);
  }

  const allowedSort = {
    event_date: 'e.event_date',
    event_type: 'e.event_type',
    area: 'area_name',
    resident_name: 'r.full_name',
    performed_by_name: 'e.performed_by_name',
  };
  const sortCol = allowedSort[sortBy] || 'e.event_date';
  const dir = String(sortDir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';

  const rows = await queryAll(
    `SELECT
       e.*,
       a.name AS area_name,
       r.full_name AS resident_name,
       r.id_number AS resident_id_number,
       r.subject_type,
       r.nationality,
       r.residence_type,
       h.name AS household_name
     FROM residence_events e
     INNER JOIN residents r ON e.resident_id = r.id
     LEFT JOIN households h ON e.household_id = h.id
     LEFT JOIN areas a ON e.area_id = a.id
     WHERE ${conditions.join(' AND ')}
     ORDER BY ${sortCol} ${dir}, e.id DESC`,
    params
  );

  return rows.map((ev) => ({ ...ev, area: ev.area_name || '' }));
}

router.get(
  '/',
  requirePermission('view'),
  asyncHandler(async (req, res) => {
    const rows = await queryFilteredEvents(req.user, req.query);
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
  '/export',
  requirePermission('export'),
  asyncHandler(async (req, res) => {
    const rows = await queryFilteredEvents(req.user, req.query);
    const csv = buildCsv(
      [
        { key: 'event_date', label: 'Ngày biến động', accessor: (r) => formatDateVi(r.event_date) },
        { key: 'event_type', label: 'Loại biến động' },
        {
          key: 'subject_type',
          label: 'Đối tượng',
          accessor: (r) => (r.subject_type === 'foreigner' ? 'Người nước ngoài' : 'Công dân Việt Nam'),
        },
        { key: 'resident_name', label: 'Họ tên nhân khẩu' },
        { key: 'resident_id_number', label: 'Số CCCD/Hộ chiếu' },
        { key: 'residence_type', label: 'Loại cư trú' },
        { key: 'area', label: 'Khu vực địa bàn' },
        { key: 'household_name', label: 'Hộ / Cơ sở' },
        { key: 'previous_expiry', label: 'Hạn cũ', accessor: (r) => formatDateVi(r.previous_expiry) },
        { key: 'new_expiry', label: 'Hạn mới', accessor: (r) => formatDateVi(r.new_expiry) },
        { key: 'description', label: 'Nội dung chi tiết' },
        { key: 'performed_by_name', label: 'Người thực hiện' },
      ],
      rows
    );

    await logAudit({
      user: req.user,
      action: 'EXPORT',
      entityType: 'report',
      entityLabel: `Xuất CSV ${rows.length} lịch sử biến động`,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lich-su-bien-dong-cu-tru.csv"');
    res.send(csv);
  })
);

export default router;
