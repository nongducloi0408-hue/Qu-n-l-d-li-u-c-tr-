import express from 'express';
import { queryAll } from '../db/adapter.js';
import { authenticateToken, requireActiveUser } from '../middleware/auth.js';
import { buildAreaFilter, requirePermission } from '../middleware/rbac.js';
import { logAudit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  normalizeGenderDisplay,
  normalizeNationalityDisplay,
  normalizeNationalityKey,
} from '../utils/normalization.js';
import {
  buildCsv,
  diffDaysFromToday,
  enrichResident,
  ENTRY_DOC_TYPES,
  FOREIGNER_CATEGORIES,
  FOREIGNER_STAY_GROUPS,
  VISA_SYMBOLS,
} from '../utils/status.js';

const router = express.Router();

router.use(authenticateToken, requireActiveUser);

async function buildReportData(user, query) {
  const { area_id = 'ALL', subject_type = 'ALL', nationality = 'ALL', gender = 'ALL' } = query;
  const areaFilter = buildAreaFilter(user, 'area_id');
  const residentsRaw = await queryAll(
    `SELECT r.*, a.name AS area_name
     FROM residents r
     LEFT JOIN areas a ON r.area_id = a.id
     WHERE ${areaFilter.clause.replace(/\barea_id\b/g, 'r.area_id')}`,
    areaFilter.params
  );
  const householdsRaw = await queryAll(
    `SELECT h.*, a.name AS area_name
     FROM households h
     LEFT JOIN areas a ON h.area_id = a.id
     WHERE ${areaFilter.clause.replace(/\barea_id\b/g, 'h.area_id')}`,
    areaFilter.params
  );
  const eventsRaw = await queryAll(
    `SELECT e.*, r.subject_type
     FROM residence_events e
     INNER JOIN residents r ON e.resident_id = r.id
     WHERE ${areaFilter.clause.replace(/\barea_id\b/g, 'e.area_id')}`,
    areaFilter.params
  );

  let residents = residentsRaw.map(enrichResident);
  let households = householdsRaw;
  let events = eventsRaw;

  const filterAreaId = area_id && area_id !== 'ALL' ? Number(area_id) : null;
  if (filterAreaId) {
    residents = residents.filter((r) => Number(r.area_id) === filterAreaId);
    households = households.filter((h) => Number(h.area_id) === filterAreaId);
    events = events.filter((e) => Number(e.area_id) === filterAreaId);
  }
  if (subject_type && subject_type !== 'ALL') {
    residents = residents.filter((r) => r.subject_type === subject_type);
    events = events.filter((e) => e.subject_type === subject_type);
  }
  if (nationality && nationality !== 'ALL') {
    if (nationality === 'CHUA_RO') {
      residents = residents.filter((r) => !String(r.nationality || '').trim());
    } else {
      const targetNatKey = normalizeNationalityKey(nationality);
      residents = residents.filter(
        (r) => (r.nationality_norm || normalizeNationalityKey(r.nationality)) === targetNatKey
      );
    }
    const matchedIds = new Set(residents.map((r) => r.id));
    events = events.filter((e) => matchedIds.has(e.resident_id));
  }
  if (gender && gender !== 'ALL') {
    const targetGender = normalizeGenderDisplay(gender) || gender;
    residents = residents.filter(
      (r) => (normalizeGenderDisplay(r.gender) || r.gender) === targetGender
    );
    const matchedIds = new Set(residents.map((r) => r.id));
    events = events.filter((e) => matchedIds.has(e.resident_id));
  }

  const activeResidents = residents.filter((r) => r.residence_status !== 'Đã chuyển đi');
  const dbAreas = await queryAll(
    'SELECT id, name, code, sort_order FROM areas WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
  );
  const visibleAreas = dbAreas.filter((a) => {
    if (filterAreaId && Number(a.id) !== filterAreaId) return false;
    if (user.isAdmin || user.allowedAreas.includes('ALL')) return true;
    return user.allowedAreas.some((id) => Number(id) === Number(a.id));
  });

  // 1. Theo khu vực địa bàn động
  const byArea = visibleAreas.map((areaObj) => {
    const rArea = activeResidents.filter((r) => Number(r.area_id) === Number(areaObj.id));
    const hArea = households.filter((h) => Number(h.area_id) === Number(areaObj.id));
    return {
      area_id: areaObj.id,
      area: areaObj.name,
      households: hArea.length,
      total: rArea.length,
      vietnamese: rArea.filter((r) => r.subject_type === 'vietnamese').length,
      foreigner: rArea.filter((r) => r.subject_type === 'foreigner').length,
      permanent: rArea.filter((r) => r.residence_type === 'Thường trú').length,
      temporary: rArea.filter((r) => r.residence_type === 'Tạm trú').length,
      stay: rArea.filter((r) => r.residence_type === 'Lưu trú').length,
      valid: rArea.filter((r) => r.validity_status === 'valid' || r.validity_status === 'no_expiry').length,
      expiring: rArea.filter((r) => r.validity_status === 'expiring').length,
      expired: rArea.filter((r) => r.validity_status === 'expired').length,
    };
  });

  // 2. Theo đối tượng Việt Nam / Người nước ngoài
  const bySubjectType = [
    { key: 'vietnamese', label: 'Công dân Việt Nam' },
    { key: 'foreigner', label: 'Người nước ngoài' },
  ].map((s) => {
    const list = activeResidents.filter((r) => r.subject_type === s.key);
    return {
      subject_type: s.label,
      total: list.length,
      permanent: list.filter((r) => r.residence_type === 'Thường trú').length,
      temporary: list.filter((r) => r.residence_type === 'Tạm trú').length,
      stay: list.filter((r) => r.residence_type === 'Lưu trú').length,
      valid: list.filter((r) => r.validity_status === 'valid' || r.validity_status === 'no_expiry').length,
      expiring: list.filter((r) => r.validity_status === 'expiring').length,
      expired: list.filter((r) => r.validity_status === 'expired').length,
    };
  });

  // 3. Theo loại hình cư trú & tình trạng hạn
  const byTypeAndValidity = ['Thường trú', 'Tạm trú', 'Lưu trú'].map((type) => {
    const list = activeResidents.filter((r) => r.residence_type === type);
    return {
      residence_type: type,
      total: list.length,
      no_expiry: list.filter((r) => r.validity_status === 'no_expiry').length,
      valid: list.filter((r) => r.validity_status === 'valid').length,
      expiring: list.filter((r) => r.validity_status === 'expiring').length,
      expired: list.filter((r) => r.validity_status === 'expired').length,
      absent: list.filter((r) => r.residence_status === 'Tạm vắng').length,
    };
  });

  // 4. Thống kê Người nước ngoài theo 04 Diện & GPLĐ
  const activeForeigners = activeResidents.filter((x) => x.subject_type === 'foreigner');
  const byForeignerCategory = FOREIGNER_CATEGORIES.map((cat) => {
    const list = activeForeigners.filter((x) => x.foreigner_category === cat.code);
    return {
      code: cat.code,
      title: cat.title,
      total: list.length,
      has_wp: list.filter((x) => x.work_permit_status === 'Có giấy phép lao động').length,
      no_wp: list.filter((x) => x.work_permit_status === 'Không có giấy phép lao động').length,
      exempt_wp: list.filter((x) => x.work_permit_status === 'Miễn giấy phép lao động').length,
      expiring: list.filter((x) => x.validity_status === 'expiring').length,
      expired: list.filter((x) => x.validity_status === 'expired').length,
    };
  });

  // 4b. Thống kê Người nước ngoài theo 06 Mốc thời hạn cư trú
  const byForeignerStayDuration = FOREIGNER_STAY_GROUPS.map((grp) => {
    const list = activeForeigners.filter((x) => x.stay_duration_group === grp.key);
    return {
      key: grp.key,
      label: grp.label,
      shortLabel: grp.shortLabel,
      rangeLabel: grp.rangeLabel,
      color: grp.color,
      count: list.length,
      percentage: activeForeigners.length
        ? Math.round((list.length / activeForeigners.length) * 1000) / 10
        : 0,
      valid: list.filter((x) => x.validity_status === 'valid' || x.validity_status === 'no_expiry').length,
      expiring: list.filter((x) => x.validity_status === 'expiring').length,
      expired: list.filter((x) => x.validity_status === 'expired').length,
    };
  });

  // 4c. Thống kê Người nước ngoài theo Ký hiệu thị thực (26 ký hiệu chuẩn)
  const byVisaSymbol = VISA_SYMBOLS.map((sym) => {
    const list = activeForeigners.filter((x) => x.visa_symbol === sym.code);
    return {
      code: sym.code,
      description: sym.description,
      count: list.length,
      percentage: activeForeigners.length
        ? Math.round((list.length / activeForeigners.length) * 1000) / 10
        : 0,
      valid: list.filter((x) => x.validity_status === 'valid' || x.validity_status === 'no_expiry').length,
      expiring: list.filter((x) => x.validity_status === 'expiring').length,
      expired: list.filter((x) => x.validity_status === 'expired').length,
    };
  });
  const unassignedVisaSymList = activeForeigners.filter((x) => !x.visa_symbol);
  if (unassignedVisaSymList.length > 0) {
    byVisaSymbol.push({
      code: 'CHUA_GAN',
      description: 'Chưa gắn ký hiệu thị thực (hoặc Thẻ tạm trú / Miễn thị thực chưa ghi ký hiệu)',
      count: unassignedVisaSymList.length,
      percentage: activeForeigners.length
        ? Math.round((unassignedVisaSymList.length / activeForeigners.length) * 1000) / 10
        : 0,
      valid: unassignedVisaSymList.filter((x) => x.validity_status === 'valid' || x.validity_status === 'no_expiry').length,
      expiring: unassignedVisaSymList.filter((x) => x.validity_status === 'expiring').length,
      expired: unassignedVisaSymList.filter((x) => x.validity_status === 'expired').length,
    });
  }

  // 4b-plus. Phân tích chuyên biệt nhóm Người nước ngoài cư trú từ 60 ngày trở lên (>= 60 ngày)
  const activeForeigners60Plus = activeForeigners.filter((x) => Boolean(x.is_stay_60_plus));
  const calcPct60 = (cnt) =>
    activeForeigners60Plus.length ? Math.round((cnt / activeForeigners60Plus.length) * 1000) / 10 : 0;
  const countStatuses = (list) => ({
    count: list.length,
    percentage: calcPct60(list.length),
    valid: list.filter((x) => x.validity_status === 'valid' || x.validity_status === 'no_expiry').length,
    expiring: list.filter((x) => x.validity_status === 'expiring').length,
    expired: list.filter((x) => x.validity_status === 'expired').length,
  });

  const stay60ByArea = visibleAreas
    .map((areaObj) => {
      const list = activeForeigners60Plus.filter((x) => Number(x.area_id) === Number(areaObj.id));
      return {
        area_id: areaObj.id,
        area: areaObj.name,
        ...countStatuses(list),
      };
    })
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);

  const stay60NatMap = new Map();
  for (const r of activeForeigners60Plus) {
    const natKey = r.nationality_norm || normalizeNationalityKey(r.nationality) || 'CHUA_RO';
    const natDisplay = normalizeNationalityDisplay(r.nationality) || r.nationality || 'Chưa rõ';
    if (!stay60NatMap.has(natKey)) stay60NatMap.set(natKey, { nationality: natDisplay, list: [] });
    stay60NatMap.get(natKey).list.push(r);
  }
  const stay60ByNationality = Array.from(stay60NatMap.values())
    .map((entry) => ({
      nationality: entry.nationality,
      ...countStatuses(entry.list),
    }))
    .sort((a, b) => b.count - a.count);

  const visaDescMap = new Map(VISA_SYMBOLS.map((v) => [v.code, v.description]));
  const stay60VisaMap = new Map();
  for (const r of activeForeigners60Plus) {
    const code = r.visa_symbol || 'CHUA_GAN';
    if (!stay60VisaMap.has(code)) stay60VisaMap.set(code, []);
    stay60VisaMap.get(code).push(r);
  }
  const stay60ByVisaSymbol = Array.from(stay60VisaMap.entries())
    .map(([code, list]) => ({
      code,
      description: code === 'CHUA_GAN' ? 'Chưa gắn ký hiệu thị thực' : visaDescMap.get(code) || code,
      ...countStatuses(list),
    }))
    .sort((a, b) => b.count - a.count);

  const stay60AccomMap = new Map();
  for (const r of activeForeigners60Plus) {
    const accomName =
      String(r.accommodation_name || r.sponsor_name || '').trim() ||
      (r.household_id ? `Cơ sở #${r.household_id}` : r.address || 'Chưa gắn cơ sở lưu trú');
    const areaName = r.area || 'Chưa rõ';
    const key = `${accomName.toLowerCase()}||${areaName.toLowerCase()}`;
    if (!stay60AccomMap.has(key)) {
      stay60AccomMap.set(key, {
        accommodation_name: accomName,
        household_id: r.household_id || null,
        area: areaName,
        list: [],
      });
    }
    stay60AccomMap.get(key).list.push(r);
  }
  const stay60ByAccommodation = Array.from(stay60AccomMap.values())
    .map((entry) => ({
      accommodation_name: entry.accommodation_name,
      household_id: entry.household_id,
      area: entry.area,
      ...countStatuses(entry.list),
    }))
    .sort((a, b) => b.count - a.count);

  const stay60PlusAnalysis = {
    totalCount: activeForeigners60Plus.length,
    totalForeigners: activeForeigners.length,
    percentage: activeForeigners.length
      ? Math.round((activeForeigners60Plus.length / activeForeigners.length) * 1000) / 10
      : 0,
    byArea: stay60ByArea,
    byNationality: stay60ByNationality,
    byVisaSymbol: stay60ByVisaSymbol,
    byAccommodation: stay60ByAccommodation,
  };

  // 4d. Thống kê theo Loại & Thời hạn Thẻ tạm trú / Thị thực / Miễn thị thực
  const byEntryDocType = [...ENTRY_DOC_TYPES, 'Chưa phân loại'].map((docType) => {
    const list = activeForeigners.filter((x) =>
      docType === 'Chưa phân loại' ? !x.entry_doc_type : x.entry_doc_type === docType
    );
    const docStatuses = list.map((x) => {
      if (!x.visa_expiry_date) return 'no_expiry';
      const d = diffDaysFromToday(x.visa_expiry_date);
      if (d === null) return 'no_expiry';
      if (d < 0) return 'expired';
      if (d <= 30) return 'expiring';
      return 'valid';
    });
    return {
      doc_type: docType,
      count: list.length,
      percentage: activeForeigners.length
        ? Math.round((list.length / activeForeigners.length) * 1000) / 10
        : 0,
      valid: docStatuses.filter((s) => s === 'valid' || s === 'no_expiry').length,
      expiring: docStatuses.filter((s) => s === 'expiring').length,
      expired: docStatuses.filter((s) => s === 'expired').length,
    };
  });

  // 5. Thống kê Hộ & Cơ sở lưu trú theo Loại hình và Trẻ em ở cùng
  const hhTypeMap = new Map();
  for (const h of households) {
    const t = h.type || 'Khác';
    const cur = hhTypeMap.get(t) || {
      type: t,
      total: 0,
      with_children: 0,
      total_children: 0,
      residents: 0,
    };
    cur.total += 1;
    if (h.has_children) cur.with_children += 1;
    cur.total_children += Number(h.children_count || 0);
    cur.residents += activeResidents.filter((r) => Number(r.household_id) === Number(h.id)).length;
    hhTypeMap.set(t, cur);
  }
  const byHouseholdType = Array.from(hhTypeMap.values()).sort((a, b) => b.total - a.total);

  // 6. Thống kê Người nước ngoài theo Quốc tịch (chuẩn hóa gộp trùng tên nước)
  const nationalityMap = new Map();
  for (const r of activeResidents.filter((x) => x.subject_type === 'foreigner')) {
    const natKey = r.nationality_norm || normalizeNationalityKey(r.nationality) || 'CHUA_RO';
    const natDisplay = normalizeNationalityDisplay(r.nationality) || r.nationality || 'Chưa rõ';
    const cur = nationalityMap.get(natKey) || {
      key: natKey,
      nationality: natDisplay,
      total: 0,
      valid: 0,
      expiring: 0,
      expired: 0,
    };
    if (/[À-ỹ]/.test(natDisplay) && !/[À-ỹ]/.test(cur.nationality)) {
      cur.nationality = natDisplay;
    }
    cur.total++;
    if (r.validity_status === 'expiring') cur.expiring++;
    else if (r.validity_status === 'expired') cur.expired++;
    else cur.valid++;
    nationalityMap.set(natKey, cur);
  }
  const byNationality = Array.from(nationalityMap.values()).sort((a, b) => b.total - a.total);

  // 6b. Thống kê Trẻ em ở cùng theo Quốc tịch (từ hồ sơ nhân khẩu)
  const childNatMap = new Map();
  let residentsWithChildren = 0;
  let totalChildrenWithResidents = 0;
  for (const r of activeResidents) {
    if (!r.has_children) continue;
    residentsWithChildren += 1;
    const kids = Array.isArray(r.children) ? r.children : [];
    const countForParent = Math.max(Number(r.children_count || 0), kids.length);
    totalChildrenWithResidents += countForParent;
    if (kids.length === 0) {
      const nat = r.subject_type === 'vietnamese' ? 'Việt Nam' : r.nationality || 'Chưa rõ';
      const cur = childNatMap.get(nat) || {
        nationality: nat,
        children_count: 0,
        parent_residents: 0,
        vietnamese_parents: 0,
        foreigner_parents: 0,
      };
      cur.children_count += countForParent;
      cur.parent_residents += 1;
      if (r.subject_type === 'foreigner') cur.foreigner_parents += 1;
      else cur.vietnamese_parents += 1;
      childNatMap.set(nat, cur);
    } else {
      const parentCountedForNat = new Set();
      for (const c of kids) {
        const nat =
          String(c.nationality || '').trim() ||
          (r.subject_type === 'vietnamese' ? 'Việt Nam' : r.nationality || 'Chưa rõ');
        const cur = childNatMap.get(nat) || {
          nationality: nat,
          children_count: 0,
          parent_residents: 0,
          vietnamese_parents: 0,
          foreigner_parents: 0,
        };
        cur.children_count += 1;
        if (!parentCountedForNat.has(nat)) {
          cur.parent_residents += 1;
          if (r.subject_type === 'foreigner') cur.foreigner_parents += 1;
          else cur.vietnamese_parents += 1;
          parentCountedForNat.add(nat);
        }
        childNatMap.set(nat, cur);
      }
    }
  }
  const byChildNationality = Array.from(childNatMap.values()).sort(
    (a, b) => b.children_count - a.children_count
  );

  // 5. Cơ cấu độ tuổi & giới tính
  const ageGroups = [
    { key: '0-14', label: 'Trẻ em (0 - 14 tuổi)', min: 0, max: 14 },
    { key: '15-24', label: 'Thanh niên (15 - 24 tuổi)', min: 15, max: 24 },
    { key: '25-59', label: 'Lao động chính (25 - 59 tuổi)', min: 25, max: 59 },
    { key: '60+', label: 'Cao tuổi (từ 60 tuổi)', min: 60, max: 200 },
  ];

  const byAgeAndGender = ageGroups.map((grp) => {
    const inGrp = activeResidents.filter((r) => r.age !== null && r.age >= grp.min && r.age <= grp.max);
    return {
      label: grp.label,
      total: inGrp.length,
      male: inGrp.filter((r) => r.gender === 'Nam').length,
      female: inGrp.filter((r) => r.gender === 'Nữ').length,
      other: inGrp.filter((r) => r.gender !== 'Nam' && r.gender !== 'Nữ').length,
      percentage: activeResidents.length ? Math.round((inGrp.length / activeResidents.length) * 1000) / 10 : 0,
    };
  });

  // 6. Tổng hợp biến động
  const eventTypes = ['Đăng ký mới', 'Gia hạn', 'Tạm vắng', 'Chuyển đi', 'Trở lại cư trú', 'Cập nhật thông tin'];
  const byEventType = eventTypes.map((et) => ({
    event_type: et,
    count: events.filter((e) => e.event_type === et).length,
  }));

  return {
    summary: {
      totalHouseholds: households.length,
      householdsWithChildren: households.filter((h) => Boolean(h.has_children)).length,
      totalChildrenInHouseholds: households.reduce((acc, h) => acc + Number(h.children_count || 0), 0),
      residentsWithChildren,
      totalChildrenWithResidents,
      totalActiveResidents: activeResidents.length,
      totalVietnamese: activeResidents.filter((r) => r.subject_type === 'vietnamese').length,
      totalForeigners: activeResidents.filter((r) => r.subject_type === 'foreigner').length,
      totalForeignersStay60Plus: stay60PlusAnalysis.totalCount,
      foreignersStay60PlusPct: stay60PlusAnalysis.percentage,
      totalDeparted: residents.length - activeResidents.length,
      totalAlerts: activeResidents.filter(
        (r) => r.validity_status === 'expiring' || r.validity_status === 'expired'
      ).length,
    },
    byArea,
    byHouseholdType,
    bySubjectType,
    byTypeAndValidity,
    byForeignerCategory,
    byForeignerStayDuration,
    stay60PlusAnalysis,
    byVisaSymbol,
    byEntryDocType,
    byNationality,
    byChildNationality,
    byAgeAndGender,
    byEventType,
    generatedAt: new Date().toISOString(),
  };
}

router.get(
  '/',
  requirePermission('view'),
  asyncHandler(async (req, res) => {
    res.json(await buildReportData(req.user, req.query));
  })
);

router.get(
  '/export',
  requirePermission('export'),
  asyncHandler(async (req, res) => {
    const data = await buildReportData(req.user, req.query);
    const exportType = req.query.type || 'area';

    if (exportType === 'stay_60_plus') {
      const flatRows = [];
      for (const a of data.stay60PlusAnalysis?.byArea || []) {
        flatRows.push({
          group: 'Theo Khu vực địa bàn',
          name: a.area,
          detail: 'Địa bàn quản lý',
          ...a,
        });
      }
      for (const n of data.stay60PlusAnalysis?.byNationality || []) {
        flatRows.push({
          group: 'Theo Quốc tịch',
          name: n.nationality,
          detail: 'Quốc tịch',
          ...n,
        });
      }
      for (const v of data.stay60PlusAnalysis?.byVisaSymbol || []) {
        flatRows.push({
          group: 'Theo Ký hiệu thị thực',
          name: v.code === 'CHUA_GAN' ? 'Chưa gắn ký hiệu' : v.code,
          detail: v.description || '',
          ...v,
        });
      }
      for (const h of data.stay60PlusAnalysis?.byAccommodation || []) {
        flatRows.push({
          group: 'Theo Cơ sở lưu trú',
          name: h.accommodation_name,
          detail: h.area || '',
          ...h,
        });
      }

      const csv = buildCsv(
        [
          { key: 'group', label: 'Nhóm phân tích (>= 60 ngày)' },
          { key: 'name', label: 'Tên mục / Đối tượng' },
          { key: 'detail', label: 'Địa bàn / Mô tả' },
          { key: 'count', label: 'Số NNN cư trú >= 60 ngày' },
          { key: 'percentage', label: 'Tỷ lệ (%)', accessor: (r) => `${r.percentage}%` },
          { key: 'valid', label: 'Còn hạn' },
          { key: 'expiring', label: 'Sắp hết hạn (30 ngày)' },
          { key: 'expired', label: 'Đã quá hạn' },
        ],
        flatRows
      );

      await logAudit({
        user: req.user,
        action: 'EXPORT',
        entityType: 'report',
        entityLabel: 'Xuất CSV Phân tích Người nước ngoài cư trú >= 60 ngày',
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="phan-tich-nnn-tu-60-ngay.csv"');
      return res.send(csv);
    }

    if (exportType === 'stay_duration') {
      const csv = buildCsv(
        [
          { key: 'label', label: 'Mốc thời hạn cư trú (NNN)' },
          { key: 'count', label: 'Số lượng Người nước ngoài' },
          { key: 'percentage', label: 'Tỷ lệ (%)', accessor: (r) => `${r.percentage}%` },
          { key: 'valid', label: 'Còn hạn' },
          { key: 'expiring', label: 'Sắp hết hạn (30 ngày)' },
          { key: 'expired', label: 'Đã quá hạn' },
        ],
        data.byForeignerStayDuration
      );

      await logAudit({
        user: req.user,
        action: 'EXPORT',
        entityType: 'report',
        entityLabel: 'Xuất CSV Thống kê Người nước ngoài theo 6 mốc thời hạn cư trú',
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="thong-ke-thoi-han-cu-tru-nnn.csv"');
      return res.send(csv);
    }

    if (exportType === 'visa_symbol') {
      const csv = buildCsv(
        [
          {
            key: 'code',
            label: 'Ký hiệu thị thực',
            accessor: (r) => (r.code === 'CHUA_GAN' ? 'Chưa gắn ký hiệu' : r.code),
          },
          { key: 'description', label: 'Ý nghĩa / Đối tượng cấp' },
          { key: 'count', label: 'Số lượng Người nước ngoài' },
          { key: 'percentage', label: 'Tỷ lệ (%)', accessor: (r) => `${r.percentage}%` },
          { key: 'valid', label: 'Còn hạn' },
          { key: 'expiring', label: 'Sắp hết hạn (30 ngày)' },
          { key: 'expired', label: 'Đã quá hạn' },
        ],
        data.byVisaSymbol
      );

      await logAudit({
        user: req.user,
        action: 'EXPORT',
        entityType: 'report',
        entityLabel: 'Xuất CSV Thống kê Người nước ngoài theo Ký hiệu thị thực',
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="thong-ke-ky-hieu-thi-thuc.csv"');
      return res.send(csv);
    }

    if (exportType === 'entry_doc_type') {
      const csv = buildCsv(
        [
          { key: 'doc_type', label: 'Loại giấy tờ (Thẻ TT / Thị thực / Miễn TT)' },
          { key: 'count', label: 'Số lượng Người nước ngoài' },
          { key: 'percentage', label: 'Tỷ lệ (%)', accessor: (r) => `${r.percentage}%` },
          { key: 'valid', label: 'Còn hạn' },
          { key: 'expiring', label: 'Sắp hết hạn (30 ngày)' },
          { key: 'expired', label: 'Đã quá hạn' },
        ],
        data.byEntryDocType
      );

      await logAudit({
        user: req.user,
        action: 'EXPORT',
        entityType: 'report',
        entityLabel: 'Xuất CSV Thống kê theo Loại giấy tờ nhập cảnh/cư trú NNN',
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="thong-ke-loai-giay-to-nnn.csv"');
      return res.send(csv);
    }

    const csv = buildCsv(
      [
        { key: 'area', label: 'Khu vực địa bàn' },
        { key: 'households', label: 'Tổng hộ / cơ sở' },
        { key: 'total', label: 'Tổng nhân khẩu đang quản lý' },
        { key: 'vietnamese', label: 'Công dân Việt Nam' },
        { key: 'foreigner', label: 'Người nước ngoài' },
        { key: 'permanent', label: 'Thường trú' },
        { key: 'temporary', label: 'Tạm trú' },
        { key: 'stay', label: 'Lưu trú' },
        { key: 'valid', label: 'Còn hạn / Không thời hạn' },
        { key: 'expiring', label: 'Sắp hết hạn (30 ngày)' },
        { key: 'expired', label: 'Đã quá hạn' },
      ],
      data.byArea
    );

    await logAudit({
      user: req.user,
      action: 'EXPORT',
      entityType: 'report',
      entityLabel: 'Xuất CSV Báo cáo tổng hợp theo địa bàn',
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bao-cao-tong-hop-cu-tru.csv"');
    res.send(csv);
  })
);

export default router;
