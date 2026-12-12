import express from 'express';
import { queryAll, queryOne } from '../db/adapter.js';
import { authenticateToken, requireActiveUser } from '../middleware/auth.js';
import { buildAreaFilter, requirePermission } from '../middleware/rbac.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  diffDaysFromToday,
  enrichResident,
  ENTRY_DOC_TYPES,
  FOREIGNER_CATEGORIES,
  FOREIGNER_STAY_GROUPS,
  VISA_SYMBOLS,
} from '../utils/status.js';

const router = express.Router();

router.use(authenticateToken, requireActiveUser, requirePermission('view'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const areaParam = req.query.area_id && req.query.area_id !== 'ALL' ? Number(req.query.area_id) : null;
    const areaFilter = buildAreaFilter(req.user, 'r.area_id');
    const hhAreaFilter = buildAreaFilter(req.user, 'area_id');

    const resWhere = areaParam ? `${areaFilter.clause} AND r.area_id = ?` : areaFilter.clause;
    const resParams = areaParam ? [...areaFilter.params, areaParam] : areaFilter.params;

    const hhWhere = areaParam ? `${hhAreaFilter.clause} AND area_id = ?` : hhAreaFilter.clause;
    const hhParams = areaParam ? [...hhAreaFilter.params, areaParam] : hhAreaFilter.params;

    const rawResidents = await queryAll(
      `SELECT r.*, h.name AS household_name, h.code AS household_code, a.name AS area_name
       FROM residents r
       LEFT JOIN households h ON r.household_id = h.id
       LEFT JOIN areas a ON r.area_id = a.id
       WHERE ${resWhere}`,
      resParams
    );

    const enriched = rawResidents.map(enrichResident);
    const activeResidents = enriched.filter((r) => r.residence_status !== 'Đã chuyển đi');
    const departedCount = enriched.length - activeResidents.length;

    const vnResidents = activeResidents.filter((r) => r.subject_type === 'vietnamese');
    const foreignResidents = activeResidents.filter((r) => r.subject_type === 'foreigner');

    const hhRow = await queryOne(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN has_children = 1 THEN 1 ELSE 0 END) AS with_children,
         COALESCE(SUM(children_count), 0) AS total_children
       FROM households WHERE ${hhWhere}`,
      hhParams
    );

    const kpis = {
      totalResidents: activeResidents.length,
      totalHouseholds: Number(hhRow?.total || 0),
      householdsWithChildren: Number(hhRow?.with_children || 0),
      totalChildrenInHouseholds: Number(hhRow?.total_children || 0),
      residentsWithChildren: activeResidents.filter((r) => Boolean(r.has_children)).length,
      totalChildrenWithResidents: activeResidents.reduce(
        (acc, r) => acc + (r.has_children ? Number(r.children_count || r.children?.length || 0) : 0),
        0
      ),
      vietnameseCount: vnResidents.length,
      vnPermanentCount: vnResidents.filter((r) => r.residence_type === 'Thường trú').length,
      vnTemporaryCount: vnResidents.filter((r) => r.residence_type === 'Tạm trú').length,
      vnStayCount: vnResidents.filter((r) => r.residence_type === 'Lưu trú').length,
      foreignerCount: foreignResidents.length,
      foreignerStay60PlusCount: foreignResidents.filter((r) => Boolean(r.is_stay_60_plus)).length,
      foreignerStay60PlusPct: foreignResidents.length
        ? Math.round(
            (foreignResidents.filter((r) => Boolean(r.is_stay_60_plus)).length / foreignResidents.length) * 1000
          ) / 10
        : 0,
      expiringSoonCount: activeResidents.filter((r) => r.validity_status === 'expiring').length,
      expiredCount: activeResidents.filter((r) => r.validity_status === 'expired').length,
      departedCount,
      validationIssuesCount: enriched.filter((r) => r.has_validation_issues).length,
      validationErrorCount: enriched.filter((r) => r.validation_error_count > 0).length,
      validationWarningCount: enriched.filter((r) => r.validation_warning_count > 0 && r.validation_error_count === 0).length,
    };

    const byResidenceType = [
      {
        name: 'Thường trú',
        count: activeResidents.filter((r) => r.residence_type === 'Thường trú').length,
        color: '#1B5E20',
      },
      {
        name: 'Tạm trú',
        count: activeResidents.filter((r) => r.residence_type === 'Tạm trú').length,
        color: '#2E7D32',
      },
      {
        name: 'Lưu trú',
        count: activeResidents.filter((r) => r.residence_type === 'Lưu trú').length,
        color: '#FBC02D',
      },
    ];

    const bySubjectType = [
      { key: 'vietnamese', name: 'Công dân Việt Nam', count: vnResidents.length, color: '#1B5E20' },
      { key: 'foreigner', name: 'Người nước ngoài', count: foreignResidents.length, color: '#F57F17' },
    ];

    const byForeignerCategory = FOREIGNER_CATEGORIES.map((cat) => {
      const list = foreignResidents.filter((r) => r.foreigner_category === cat.code);
      return {
        code: cat.code,
        title: cat.title,
        description: cat.description,
        total: list.length,
        hasWorkPermit: list.filter((r) => r.work_permit_status === 'Có giấy phép lao động').length,
        noWorkPermit: list.filter((r) => r.work_permit_status === 'Không có giấy phép lao động').length,
        exemptWorkPermit: list.filter((r) => r.work_permit_status === 'Miễn giấy phép lao động').length,
        expiring: list.filter((r) => r.validity_status === 'expiring').length,
        expired: list.filter((r) => r.validity_status === 'expired').length,
      };
    });

    const byForeignerStayDuration = FOREIGNER_STAY_GROUPS.map((grp) => {
      const list = foreignResidents.filter((r) => r.stay_duration_group === grp.key);
      return {
        key: grp.key,
        label: grp.label,
        shortLabel: grp.shortLabel,
        rangeLabel: grp.rangeLabel,
        color: grp.color,
        count: list.length,
        percentage: foreignResidents.length
          ? Math.round((list.length / foreignResidents.length) * 1000) / 10
          : 0,
        expiring: list.filter((r) => r.validity_status === 'expiring').length,
        expired: list.filter((r) => r.validity_status === 'expired').length,
      };
    });

    const byVisaSymbol = VISA_SYMBOLS.map((sym) => {
      const list = foreignResidents.filter((r) => r.visa_symbol === sym.code);
      return {
        code: sym.code,
        description: sym.description,
        count: list.length,
        expiring: list.filter((r) => r.validity_status === 'expiring').length,
        expired: list.filter((r) => r.validity_status === 'expired').length,
      };
    });

    const byEntryDocType = [...ENTRY_DOC_TYPES, 'Chưa phân loại'].map((docType) => {
      const list = foreignResidents.filter((r) =>
        docType === 'Chưa phân loại' ? !r.entry_doc_type : r.entry_doc_type === docType
      );
      const docStatuses = list.map((r) => {
        if (!r.visa_expiry_date) return 'no_expiry';
        const d = diffDaysFromToday(r.visa_expiry_date);
        if (d === null) return 'no_expiry';
        if (d < 0) return 'expired';
        if (d <= 30) return 'expiring';
        return 'valid';
      });
      return {
        doc_type: docType,
        count: list.length,
        valid: docStatuses.filter((s) => s === 'valid' || s === 'no_expiry').length,
        expiring: docStatuses.filter((s) => s === 'expiring').length,
        expired: docStatuses.filter((s) => s === 'expired').length,
      };
    });

    // Danh sách địa bàn động từ CSDL
    const dbAreas = await queryAll(
      'SELECT id, name, code, sort_order FROM areas WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
    );
    const visibleAreas = dbAreas.filter((a) => {
      if (areaParam && Number(a.id) !== areaParam) return false;
      if (req.user.isAdmin || req.user.allowedAreas.includes('ALL')) return true;
      return req.user.allowedAreas.some((id) => Number(id) === Number(a.id));
    });

    const byArea = visibleAreas.map((areaObj) => {
      const inArea = activeResidents.filter((r) => Number(r.area_id) === Number(areaObj.id));
      return {
        area_id: areaObj.id,
        area: areaObj.name,
        total: inArea.length,
        vietnamese: inArea.filter((r) => r.subject_type === 'vietnamese').length,
        foreigner: inArea.filter((r) => r.subject_type === 'foreigner').length,
        permanent: inArea.filter((r) => r.residence_type === 'Thường trú').length,
        temporary: inArea.filter((r) => r.residence_type === 'Tạm trú').length,
        stay: inArea.filter((r) => r.residence_type === 'Lưu trú').length,
        expiring: inArea.filter((r) => r.validity_status === 'expiring').length,
        expired: inArea.filter((r) => r.validity_status === 'expired').length,
      };
    });

    // Biến động 6 tháng gần nhất
    const eventAreaFilter = buildAreaFilter(req.user, 'area_id');
    const evWhere = areaParam ? `${eventAreaFilter.clause} AND area_id = ?` : eventAreaFilter.clause;
    const evParams = areaParam ? [...eventAreaFilter.params, areaParam] : eventAreaFilter.params;
    const events = await queryAll(
      `SELECT event_type, substr(event_date, 1, 7) AS month
       FROM residence_events
       WHERE ${evWhere}`,
      evParams
    );

    const monthBuckets = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = `T${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`;
      monthBuckets.push({
        month: key,
        label,
        register: 0,
        renew: 0,
        leave: 0,
      });
    }
    const bucketMap = new Map(monthBuckets.map((b) => [b.month, b]));
    for (const ev of events) {
      const bucket = bucketMap.get(ev.month);
      if (!bucket) continue;
      if (ev.event_type === 'Đăng ký mới' || ev.event_type === 'Trở lại cư trú') bucket.register++;
      else if (ev.event_type === 'Gia hạn') bucket.renew++;
      else if (ev.event_type === 'Tạm vắng' || ev.event_type === 'Chuyển đi') bucket.leave++;
    }

    const alerts = activeResidents
      .filter((r) => r.validity_status === 'expired' || r.validity_status === 'expiring')
      .sort((a, b) => (a.days_remaining ?? 9999) - (b.days_remaining ?? 9999));

    return res.json({
      kpis,
      byResidenceType,
      bySubjectType,
      byForeignerCategory,
      byForeignerStayDuration,
      byVisaSymbol,
      byEntryDocType,
      byArea,
      monthlyTrend: monthBuckets,
      alerts,
      syncedAt: new Date().toISOString(),
    });
  })
);

export default router;
