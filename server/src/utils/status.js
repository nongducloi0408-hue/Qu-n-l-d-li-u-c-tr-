export const FOREIGNER_CATEGORIES = [
  {
    code: 'Diện 1',
    title: 'Diện 1 — Cư trú dài hạn theo cơ quan, doanh nghiệp, du học',
    description:
      'Người nước ngoài có cơ quan, tổ chức, doanh nghiệp mời, bảo lãnh, có thời gian cư trú, hoạt động dài trên địa bàn phường Quyết Thắng (lao động, du học, làm việc — thị thực LĐ1, LĐ2, DN1, DN2, DH).',
    visaHints: ['LĐ1', 'LĐ2', 'DN1', 'DN2', 'DH', 'TRC'],
  },
  {
    code: 'Diện 2',
    title: 'Diện 2 — Cư trú dài hạn có yếu tố gia đình',
    description:
      'Người nước ngoài cư trú dài hạn có yếu tố gia đình (thị thực ký hiệu TT, miễn thị thực).',
    visaHints: ['TT', 'Miễn thị thực'],
  },
  {
    code: 'Diện 3',
    title: 'Diện 3 — Ngắn hạn có cơ quan mời, bảo lãnh hoặc tiếp xúc làm việc',
    description:
      'Người nước ngoài vào địa bàn trong thời gian ngắn, có cơ quan mời, bảo lãnh hoặc tiếp xúc làm việc cụ thể.',
    visaHints: ['DN1', 'DN2', 'Công tác'],
  },
  {
    code: 'Diện 4',
    title: 'Diện 4 — Ngắn hạn không có cơ quan bảo lãnh / Mục đích khác (EV, DL)',
    description:
      'Người nước ngoài vào địa bàn không có cơ quan mời, bảo lãnh, với mục đích khác, thời gian cư trú, hoạt động ngắn (thị thực ký hiệu còn lại, đặc biệt là EV, DL).',
    visaHints: ['EV', 'DL'],
  },
];

export function inferForeignerCategory({
  visa_type = '',
  residence_type = '',
  sponsor_name = '',
  stay_reason = '',
  registration_date = '',
  expiry_date = '',
} = {}) {
  const v = String(visa_type || '').toUpperCase();
  const reason = String(stay_reason || '').toLowerCase();
  const hasSponsor = Boolean(String(sponsor_name || '').trim());

  // Diện 2: Thị thực TT hoặc Miễn thị thực (yếu tố gia đình)
  if (v.includes('TT') || v.includes('MIỄN THỊ THỰC') || reason.includes('kết hôn') || reason.includes('thăm thân') || reason.includes('gia đình')) {
    return 'Diện 2';
  }

  // Tính số ngày dự kiến cư trú nếu có đủ mốc ngày
  let durationDays = null;
  if (registration_date && expiry_date) {
    const start = new Date(`${String(registration_date).slice(0, 10)}T00:00:00`);
    const end = new Date(`${String(expiry_date).slice(0, 10)}T00:00:00`);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      durationDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    }
  }

  // Diện 4: EV, DL hoặc ngắn hạn không có cơ quan mời bảo lãnh
  if (v.includes('EV') || v.includes('DL')) {
    return 'Diện 4';
  }

  // Diện 1: LĐ1, LĐ2, DN1, DN2, DH, TRC dài hạn
  if (v.includes('LĐ1') || v.includes('LĐ2') || v.includes('DH') || v.includes('TRC')) {
    return 'Diện 1';
  }

  if (v.includes('DN1') || v.includes('DN2')) {
    if (residence_type === 'Lưu trú' || (durationDays !== null && durationDays <= 35)) {
      return 'Diện 3';
    }
    return 'Diện 1';
  }

  if (hasSponsor && (residence_type === 'Lưu trú' || (durationDays !== null && durationDays <= 35))) {
    return 'Diện 3';
  }

  return hasSponsor ? 'Diện 1' : 'Diện 4';
}

export function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getNowTimestamp() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}

export function normalizeDateToIso(dateStr) {
  if (!dateStr) return null;
  const raw = String(dateStr).trim();
  if (!raw) return null;

  let y;
  let m;
  let d;

  const isoMatch = raw.slice(0, 10).match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (isoMatch) {
    y = Number(isoMatch[1]);
    m = Number(isoMatch[2]);
    d = Number(isoMatch[3]);
  } else {
    const viMatch = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (!viMatch) return null;
    d = Number(viMatch[1]);
    m = Number(viMatch[2]);
    y = Number(viMatch[3]);
  }

  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;

  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function formatDateVi(dateStr) {
  const iso = normalizeDateToIso(dateStr);
  if (!iso) return dateStr ? String(dateStr) : '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function diffDaysFromToday(dateStr) {
  const clean = normalizeDateToIso(dateStr);
  if (!clean) return null;
  const todayStr = getTodayIso();
  const today = new Date(`${todayStr}T00:00:00`);
  const target = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function calculateAge(dobStr) {
  const clean = normalizeDateToIso(dobStr);
  if (!clean) return null;
  const dob = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

/**
 * Tính trạng thái hạn giấy tờ cư trú thống nhất cho cả Công dân Việt Nam và Người nước ngoài.
 * Với Người nước ngoài, kiểm tra đồng thời cả:
 *  - Ngày hết hạn tạm trú (expiry_date)
 *  - Ngày hết hạn Visa / Thẻ tạm trú (visa_expiry_date)
 *  - Ngày hết hạn Hộ chiếu (passport_expiry_date)
 * Lấy mốc sắp đến hạn / quá hạn khẩn cấp nhất làm trạng thái cảnh báo chính.
 */
export function computeValidity(resident) {
  if (resident.residence_status === 'Đã chuyển đi') {
    return {
      validity_status: 'inactive',
      validity_label: 'Đã chuyển đi',
      days_remaining: null,
      nearest_expiry_date: resident.expiry_date || null,
      nearest_expiry_kind: 'Hạn cư trú',
      expiry_alerts: [],
    };
  }

  const checks = [];
  if (resident.expiry_date) {
    checks.push({
      kind: resident.subject_type === 'foreigner' ? 'Hạn tạm trú' : 'Hạn cư trú',
      date: resident.expiry_date,
      days: diffDaysFromToday(resident.expiry_date),
    });
  }
  if (resident.subject_type === 'foreigner') {
    if (resident.visa_expiry_date) {
      checks.push({
        kind: 'Hạn Visa/TRC',
        date: resident.visa_expiry_date,
        days: diffDaysFromToday(resident.visa_expiry_date),
      });
    }
    if (resident.passport_expiry_date) {
      checks.push({
        kind: 'Hạn Hộ chiếu',
        date: resident.passport_expiry_date,
        days: diffDaysFromToday(resident.passport_expiry_date),
      });
    }
  }

  const validChecks = checks.filter((c) => c.days !== null);

  if (validChecks.length === 0) {
    return {
      validity_status: 'no_expiry',
      validity_label: 'Không thời hạn',
      days_remaining: null,
      nearest_expiry_date: null,
      nearest_expiry_kind: 'Không thời hạn',
      expiry_alerts: [],
    };
  }

  validChecks.sort((a, b) => a.days - b.days);
  const urgent = validChecks[0];

  const expiryAlerts = validChecks
    .filter((c) => c.days <= 30)
    .map((c) => ({
      kind: c.kind,
      date: c.date,
      days: c.days,
      status: c.days < 0 ? 'expired' : 'expiring',
      text:
        c.days < 0
          ? `${c.kind} quá hạn ${Math.abs(c.days)} ngày`
          : c.days === 0
          ? `${c.kind} hết hạn hôm nay`
          : `${c.kind} còn ${c.days} ngày`,
    }));

  if (urgent.days < 0) {
    return {
      validity_status: 'expired',
      validity_label: `${urgent.kind}: Quá hạn ${Math.abs(urgent.days)} ngày`,
      days_remaining: urgent.days,
      nearest_expiry_date: urgent.date,
      nearest_expiry_kind: urgent.kind,
      expiry_alerts: expiryAlerts,
    };
  }

  if (urgent.days <= 30) {
    return {
      validity_status: 'expiring',
      validity_label:
        urgent.days === 0
          ? `${urgent.kind}: Hết hạn hôm nay`
          : `${urgent.kind}: Còn ${urgent.days} ngày`,
      days_remaining: urgent.days,
      nearest_expiry_date: urgent.date,
      nearest_expiry_kind: urgent.kind,
      expiry_alerts: expiryAlerts,
    };
  }

  return {
    validity_status: 'valid',
    validity_label: 'Còn hạn',
    days_remaining: urgent.days,
    nearest_expiry_date: urgent.date,
    nearest_expiry_kind: urgent.kind,
    expiry_alerts: [],
  };
}

export function parseChildrenJson(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function normalizeResidentChildrenPayload(
  { has_children, children_count, children } = {},
  defaultNationality = ''
) {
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
    const rawAge = item.age !== undefined && item.age !== null ? String(item.age).trim() : '';
    const gender = String(item.gender || 'Nam').trim() || 'Nam';
    const nationality = String(item.nationality || '').trim();
    const relationshipNote = String(item.relationship_note || '').trim();

    if (!fullName && !rawDob && !rawAge && !nationality && !relationshipNote) {
      continue;
    }
    if (!fullName) {
      return { ok: false, message: `Vui lòng nhập họ tên cho trẻ em ở cùng thứ ${i + 1}.` };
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

    let resolvedAge = rawAge;
    if (!resolvedAge && cleanDob) {
      const calc = calculateAge(cleanDob);
      if (calc !== null) resolvedAge = String(calc);
    }

    normalized.push({
      full_name: fullName,
      dob: cleanDob,
      age: resolvedAge,
      gender,
      nationality: nationality || String(defaultNationality || '').trim(),
      relationship_note: relationshipNote,
    });
  }

  const explicitCount = Number(children_count || 0);
  const finalCount = Math.max(
    normalized.length,
    Number.isFinite(explicitCount) && explicitCount > 0 ? explicitCount : 0
  );

  return {
    ok: true,
    hasChildren: 1,
    childrenCount: finalCount,
    childrenJson: JSON.stringify(normalized),
  };
}

export function enrichResident(row) {
  const validity = computeValidity(row);
  const children = parseChildrenJson(row.children_json);
  return {
    ...row,
    area: row.area_name ?? row.area ?? '',
    has_children: Boolean(row.has_children),
    children_count: Number(row.children_count || children.length || 0),
    children,
    ...validity,
    age: calculateAge(row.dob),
  };
}

export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers, rows) {
  const headerLine = headers.map((h) => escapeCsvCell(h.label)).join(',');
  const dataLines = rows.map((row) =>
    headers
      .map((h) => escapeCsvCell(typeof h.accessor === 'function' ? h.accessor(row) : row[h.key]))
      .join(',')
  );
  // UTF-8 BOM để Microsoft Excel mở tiếng Việt có dấu chính xác
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}
