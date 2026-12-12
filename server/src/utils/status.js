import {
  normalizeDocNumberKey,
  normalizeNameKey,
  normalizeNationalityDisplay,
  normalizeNationalityKey,
} from './normalization.js';
import { resolveExpectedEndDateIso, validateResidentRecord } from './validation.js';

export const ENTRY_DOC_TYPES = ['Thẻ tạm trú', 'Thị thực', 'Miễn thị thực'];

export const VISA_SYMBOLS = [
  {
    code: 'NG1',
    description:
      'Cấp cho thành viên đoàn khách mời của Tổng Bí thư, Chủ tịch nước, Chủ tịch Quốc hội, Thủ tướng Chính phủ.',
  },
  {
    code: 'NG2',
    description:
      'Cấp cho thành viên đoàn khách mời của Thường trực Ban Bí thư, Phó Chủ tịch nước, Phó Chủ tịch Quốc hội, Phó Thủ tướng, Chủ tịch UBTƯ MTTQ Việt Nam, Chánh án TANDTC, Viện trưởng VKSNDTC, Tổng Kiểm toán nhà nước; khách mời của Bộ trưởng và tương đương, Bí thư tỉnh/thành ủy, Chủ tịch HĐND/UBND cấp tỉnh.',
  },
  {
    code: 'NG3',
    description:
      'Cấp cho thành viên cơ quan đại diện ngoại giao, cơ quan lãnh sự, cơ quan đại diện tổ chức quốc tế thuộc LHQ, tổ chức liên chính phủ và vợ, chồng, con dưới 18 tuổi, người giúp việc cùng đi theo nhiệm kỳ.',
  },
  {
    code: 'NG4',
    description:
      'Cấp cho người vào làm việc với cơ quan đại diện ngoại giao, cơ quan lãnh sự, tổ chức quốc tế thuộc LHQ, tổ chức liên chính phủ và vợ, chồng, con dưới 18 tuổi cùng đi; người vào thăm thành viên các cơ quan này.',
  },
  {
    code: 'LV1',
    description:
      'Cấp cho người vào làm việc với các ban, cơ quan, đơn vị trực thuộc Trung ương Đảng; Quốc hội, Chính phủ, UBTƯ MTTQ Việt Nam, TANDTC, VKSNDTC, Kiểm toán nhà nước, các bộ, cơ quan ngang bộ, cơ quan thuộc Chính phủ; tỉnh ủy, thành ủy, HĐND, UBND cấp tỉnh.',
  },
  {
    code: 'LV2',
    description:
      'Cấp cho người vào làm việc với các tổ chức chính trị - xã hội, tổ chức xã hội, Phòng Thương mại và Công nghiệp Việt Nam (VCCI).',
  },
  {
    code: 'LS',
    description: 'Cấp cho luật sư nước ngoài hành nghề tại Việt Nam.',
  },
  {
    code: 'ĐT1',
    description:
      'Cấp cho nhà đầu tư nước ngoài và người đại diện tổ chức nước ngoài đầu tư tại Việt Nam có vốn góp từ 100 tỷ đồng trở lên hoặc đầu tư vào ngành, nghề, địa bàn ưu đãi đầu tư.',
  },
  {
    code: 'ĐT2',
    description:
      'Cấp cho nhà đầu tư nước ngoài và người đại diện tổ chức nước ngoài đầu tư tại Việt Nam có vốn góp từ 50 tỷ đồng đến dưới 100 tỷ đồng hoặc đầu tư vào ngành, nghề khuyến khích đầu tư phát triển.',
  },
  {
    code: 'ĐT3',
    description:
      'Cấp cho nhà đầu tư nước ngoài và người đại diện tổ chức nước ngoài đầu tư tại Việt Nam có vốn góp từ 03 tỷ đồng đến dưới 50 tỷ đồng.',
  },
  {
    code: 'ĐT4',
    description:
      'Cấp cho nhà đầu tư nước ngoài và người đại diện tổ chức nước ngoài đầu tư tại Việt Nam có vốn góp dưới 03 tỷ đồng.',
  },
  {
    code: 'DN1',
    description:
      'Cấp cho người nước ngoài làm việc với doanh nghiệp, tổ chức khác có tư cách pháp nhân theo quy định của pháp luật Việt Nam.',
  },
  {
    code: 'DN2',
    description:
      'Cấp cho người nước ngoài vào chào bán dịch vụ, thành lập hiện diện thương mại, thực hiện các hoạt động khác theo điều ước quốc tế mà Việt Nam là thành viên.',
  },
  {
    code: 'NN1',
    description:
      'Cấp cho Trưởng văn phòng đại diện, dự án của tổ chức quốc tế, tổ chức phi chính phủ nước ngoài tại Việt Nam.',
  },
  {
    code: 'NN2',
    description:
      'Cấp cho người đứng đầu văn phòng đại diện, chi nhánh của thương nhân nước ngoài, văn phòng đại diện tổ chức kinh tế, văn hóa, tổ chức chuyên môn khác của nước ngoài tại Việt Nam.',
  },
  {
    code: 'NN3',
    description:
      'Cấp cho người vào làm việc với tổ chức phi chính phủ nước ngoài, văn phòng đại diện, chi nhánh của thương nhân nước ngoài, văn phòng đại diện tổ chức kinh tế, văn hóa, chuyên môn khác của nước ngoài tại Việt Nam.',
  },
  {
    code: 'DH',
    description: 'Cấp cho người vào thực tập, học tập.',
  },
  {
    code: 'HN',
    description: 'Cấp cho người vào dự hội nghị, hội thảo.',
  },
  {
    code: 'PV1',
    description: 'Cấp cho phóng viên, báo chí thường trú tại Việt Nam.',
  },
  {
    code: 'PV2',
    description: 'Cấp cho phóng viên, báo chí vào hoạt động ngắn hạn tại Việt Nam.',
  },
  {
    code: 'LĐ1',
    description:
      'Cấp cho người nước ngoài làm việc tại Việt Nam có xác nhận không thuộc diện cấp giấy phép lao động (trừ trường hợp điều ước quốc tế có quy định khác).',
  },
  {
    code: 'LĐ2',
    description:
      'Cấp cho người nước ngoài làm việc tại Việt Nam thuộc diện phải có giấy phép lao động.',
  },
  {
    code: 'DL',
    description: 'Cấp cho người vào du lịch.',
  },
  {
    code: 'TT',
    description:
      'Cấp cho người nước ngoài là vợ, chồng, con dưới 18 tuổi của người được cấp thị thực LV1, LV2, LS, ĐT1, ĐT2, ĐT3, NN1, NN2, DH, PV1, LĐ1, LĐ2 hoặc là cha, mẹ, vợ, chồng, con của công dân Việt Nam.',
  },
  {
    code: 'VR',
    description: 'Cấp cho người vào thăm người thân hoặc với mục đích khác.',
  },
  {
    code: 'SQ',
    description:
      'Cấp ngắn hạn cho các trường hợp khẩn cấp/đặc biệt tại cơ quan đại diện Việt Nam ở nước ngoài theo quy định tại khoản 3 Điều 17 Luật Xuất nhập cảnh.',
  },
];

const VISA_SYMBOL_SET = new Set(VISA_SYMBOLS.map((s) => s.code));

export function normalizeVisaSymbol(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  if (VISA_SYMBOL_SET.has(s)) return s;
  // Hỗ trợ chuẩn hóa không dấu nếu gõ DT1..DT4, LD1..LD2
  const mapped = s.replace(/^DT([1-4])$/, 'ĐT$1').replace(/^LD([12])$/, 'LĐ$1');
  return VISA_SYMBOL_SET.has(mapped) ? mapped : s;
}

export function inferVisaSymbolFromType(visaType = '') {
  const v = String(visaType || '').toUpperCase();
  if (!v) return '';
  for (const sym of VISA_SYMBOLS) {
    const regex = new RegExp(`(^|[^A-ZÀ-Ỹ0-9])${sym.code}([^A-ZÀ-Ỹ0-9]|$)`, 'i');
    if (regex.test(v)) return sym.code;
  }
  return '';
}

export function inferEntryDocType({ entry_doc_type = '', visa_type = '', visa_symbol = '', visa_number = '' } = {}) {
  const explicit = String(entry_doc_type || '').trim();
  if (ENTRY_DOC_TYPES.includes(explicit)) return explicit;
  const v = String(visa_type || '').toUpperCase();
  const num = String(visa_number || '').toUpperCase();
  if (v.includes('THẺ TẠM TRÚ') || v.includes('TRC') || num.startsWith('TRC')) {
    return 'Thẻ tạm trú';
  }
  if (v.includes('MIỄN THỊ THỰC')) {
    return 'Miễn thị thực';
  }
  if (v.includes('THỊ THỰC') || v.includes('VISA') || String(visa_symbol || '').trim() || num) {
    return 'Thị thực';
  }
  return '';
}

export const FOREIGNER_STAY_GROUPS = [
  {
    key: 'under_16',
    label: 'Dưới 16 ngày (< 16 ngày)',
    shortLabel: 'Dưới 16 ngày',
    rangeLabel: '< 16 ngày',
    minDays: 0,
    maxDays: 15,
    color: '#2E7D32',
  },
  {
    key: '16_to_30',
    label: 'Từ 16 ngày đến 01 tháng (16 – 30 ngày)',
    shortLabel: '16 ngày – 01 tháng',
    rangeLabel: '16 – 30 ngày',
    minDays: 16,
    maxDays: 30,
    color: '#388E3C',
  },
  {
    key: '31_to_90',
    label: 'Từ 01 tháng đến 03 tháng (31 – 90 ngày)',
    shortLabel: '01 – 03 tháng',
    rangeLabel: '31 – 90 ngày',
    minDays: 31,
    maxDays: 90,
    color: '#689F38',
  },
  {
    key: '91_to_180',
    label: 'Từ 03 tháng đến 06 tháng (91 – 180 ngày)',
    shortLabel: '03 – 06 tháng',
    rangeLabel: '91 – 180 ngày',
    minDays: 91,
    maxDays: 180,
    color: '#FBC02D',
  },
  {
    key: '181_to_365',
    label: 'Từ 06 tháng đến 01 năm (181 – 365 ngày)',
    shortLabel: '06 tháng – 01 năm',
    rangeLabel: '181 – 365 ngày',
    minDays: 181,
    maxDays: 365,
    color: '#F57F17',
  },
  {
    key: 'over_365',
    label: 'Trên 01 năm (> 365 ngày)',
    shortLabel: 'Trên 01 năm',
    rangeLabel: '> 365 ngày',
    minDays: 366,
    maxDays: Infinity,
    color: '#D84315',
  },
];

function isoToUtcMs(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function calcCalendarYmd(startIso, endIso) {
  if (!startIso || !endIso || endIso < startIso) {
    return { years: 0, months: 0, days: 0, fullLabel: '0 năm 0 tháng 0 ngày', shortLabel: '0 ngày' };
  }
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);

  let years = ey - sy;
  let months = em - sm;
  let days = ed - sd;

  if (days < 0) {
    months -= 1;
    // Số ngày của tháng liền trước tháng kết thúc
    const daysInPrevMonth = new Date(Date.UTC(ey, em - 1, 0)).getUTCDate();
    days += daysInPrevMonth;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const fullLabel = `${years} năm ${months} tháng ${days} ngày`;
  const parts = [];
  if (years > 0) parts.push(`${years} năm`);
  if (months > 0) parts.push(`${months} tháng`);
  if (days > 0 || parts.length === 0) parts.push(`${days} ngày`);

  return { years, months, days, fullLabel, shortLabel: parts.join(' ') };
}

export function classifyForeignerStayGroup(days) {
  if (days === null || days === undefined || !Number.isFinite(days)) return null;
  if (days < 16) return FOREIGNER_STAY_GROUPS[0];
  if (days <= 30) return FOREIGNER_STAY_GROUPS[1];
  if (days <= 90) return FOREIGNER_STAY_GROUPS[2];
  if (days <= 180) return FOREIGNER_STAY_GROUPS[3];
  if (days <= 365) return FOREIGNER_STAY_GROUPS[4];
  return FOREIGNER_STAY_GROUPS[5];
}

export function computeForeignerStayDuration(resident) {
  if (!resident || resident.subject_type !== 'foreigner') {
    return {
      stay_duration_days: null,
      stay_duration_ymd: null,
      stay_duration_ymd_label: '',
      stay_duration_ymd_short: '',
      stay_duration_group: null,
      stay_duration_group_label: '',
      stay_duration_group_short: '',
      stay_duration_start: null,
      stay_duration_end: null,
      stay_duration_end_kind: null,
      stay_duration_used_today: false,
      stay_duration_elapsed_days: null,
    };
  }

  const startIso = resolveSystemEntryDate(resident) || getTodayIso();
  const todayIso = getTodayIso();
  const regOrStartIso = normalizeDateToIso(resident.registration_date) || startIso;
  const actualEndIso = normalizeDateToIso(resident.actual_departure_date);
  const expectedEndIso = resolveExpectedEndDateIso(resident.expected_stay_duration, regOrStartIso);
  const expiryEndIso = normalizeDateToIso(resident.expiry_date);

  let explicitEndIso = null;
  let endKind = null;
  if (actualEndIso) {
    explicitEndIso = actualEndIso;
    endKind = 'actual_departure';
  } else if (expectedEndIso) {
    explicitEndIso = expectedEndIso;
    endKind = 'expected_stay';
  } else if (expiryEndIso) {
    explicitEndIso = expiryEndIso;
    endKind = 'expiry_date';
  }

  const usedToday = !explicitEndIso && resident.residence_status !== 'Đã chuyển đi';
  const endIso = explicitEndIso || (usedToday ? todayIso : null);
  if (usedToday) endKind = 'today';

  const elapsedEndIso =
    resident.residence_status === 'Đã chuyển đi' && actualEndIso && actualEndIso < todayIso
      ? actualEndIso
      : todayIso;
  const elapsedDays = startIso
    ? Math.max(0, Math.round((isoToUtcMs(elapsedEndIso) - isoToUtcMs(startIso)) / 86400000))
    : null;

  if (!startIso || !endIso) {
    return {
      stay_duration_days: null,
      stay_duration_ymd: null,
      stay_duration_ymd_label: '',
      stay_duration_ymd_short: '',
      stay_duration_group: null,
      stay_duration_group_label: '',
      stay_duration_group_short: '',
      stay_duration_start: startIso || null,
      stay_duration_end: endIso || null,
      stay_duration_end_kind: endKind,
      stay_duration_used_today: usedToday,
      stay_duration_elapsed_days: elapsedDays,
    };
  }

  const diffDays = Math.max(0, Math.round((isoToUtcMs(endIso) - isoToUtcMs(startIso)) / 86400000));
  const ymd = calcCalendarYmd(startIso, endIso);
  const group = classifyForeignerStayGroup(diffDays);

  return {
    stay_duration_days: diffDays,
    stay_duration_ymd: ymd,
    stay_duration_ymd_label: ymd.fullLabel,
    stay_duration_ymd_short: ymd.shortLabel,
    stay_duration_group: group?.key || null,
    stay_duration_group_label: group?.label || '',
    stay_duration_group_short: group?.shortLabel || '',
    stay_duration_start: startIso,
    stay_duration_end: endIso,
    stay_duration_end_kind: endKind,
    stay_duration_used_today: usedToday,
    stay_duration_elapsed_days: elapsedDays,
  };
}

export function computeStoredStayFields(resident) {
  if (!resident || resident.subject_type !== 'foreigner') {
    return { stay_days: null, is_stay_60_plus: false };
  }
  const stay = computeForeignerStayDuration(resident);
  const stayDays =
    stay.stay_duration_days !== null && stay.stay_duration_days !== undefined
      ? Number(stay.stay_duration_days)
      : null;
  return {
    stay_days: stayDays,
    is_stay_60_plus: stayDays !== null && stayDays >= 60,
  };
}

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
  visa_symbol = '',
  entry_doc_type = '',
  residence_type = '',
  sponsor_name = '',
  stay_reason = '',
  registration_date = '',
  expiry_date = '',
} = {}) {
  const sym = normalizeVisaSymbol(visa_symbol || inferVisaSymbolFromType(visa_type));
  const v = `${String(visa_type || '').toUpperCase()} ${sym}`.trim();
  const docType = String(entry_doc_type || '').toUpperCase();
  const reason = String(stay_reason || '').toLowerCase();
  const hasSponsor = Boolean(String(sponsor_name || '').trim());

  // Diện 2: Thị thực TT hoặc Miễn thị thực (yếu tố gia đình)
  if (
    sym === 'TT' ||
    docType.includes('MIỄN THỊ THỰC') ||
    v.includes('TT') ||
    v.includes('MIỄN THỊ THỰC') ||
    reason.includes('kết hôn') ||
    reason.includes('thăm thân') ||
    reason.includes('gia đình')
  ) {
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

  // Diện 4: DL, SQ, EV hoặc ngắn hạn không có cơ quan mời bảo lãnh
  if (sym === 'DL' || sym === 'SQ' || v.includes('EV') || v.includes('DL')) {
    return 'Diện 4';
  }

  // Diện 1: LĐ1, LĐ2, DH, ĐT1..4, NG1..4, LV1..2, LS, NN1..3, PV1, TRC dài hạn
  if (
    ['LĐ1', 'LĐ2', 'DH', 'ĐT1', 'ĐT2', 'ĐT3', 'ĐT4', 'NG1', 'NG2', 'NG3', 'NG4', 'LV1', 'LV2', 'LS', 'NN1', 'NN2', 'NN3', 'PV1'].includes(
      sym
    ) ||
    v.includes('LĐ1') ||
    v.includes('LĐ2') ||
    v.includes('DH') ||
    v.includes('TRC') ||
    docType.includes('THẺ TẠM TRÚ')
  ) {
    return 'Diện 1';
  }

  if (['DN1', 'DN2', 'HN', 'PV2', 'VR'].includes(sym) || v.includes('DN1') || v.includes('DN2')) {
    if (residence_type === 'Lưu trú' || (durationDays !== null && durationDays <= 35)) {
      return 'Diện 3';
    }
    return sym === 'VR' && !hasSponsor ? 'Diện 4' : 'Diện 1';
  }

  if (hasSponsor && (residence_type === 'Lưu trú' || (durationDays !== null && durationDays <= 35))) {
    return 'Diện 3';
  }

  return hasSponsor ? 'Diện 1' : 'Diện 4';
}

export function extractDateIsoFromValue(val) {
  if (!val) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return normalizeDateToIso(val);
}

export function resolveSystemEntryDate(resident) {
  if (!resident) return null;
  return (
    extractDateIsoFromValue(resident.system_entry_date) ||
    extractDateIsoFromValue(resident.created_at) ||
    normalizeDateToIso(resident.registration_date) ||
    normalizeDateToIso(resident.entry_date) ||
    null
  );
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
    const viMatch = raw.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/);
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
      kind: resident.subject_type === 'foreigner' ? 'Hạn tạm trú địa bàn' : 'Hạn cư trú',
      date: resident.expiry_date,
      days: diffDaysFromToday(resident.expiry_date),
    });
  }
  if (resident.subject_type === 'foreigner') {
    const docType = inferEntryDocType(resident);
    const docExpiryKind =
      docType === 'Thẻ tạm trú'
        ? 'Hạn Thẻ tạm trú'
        : docType === 'Miễn thị thực'
        ? 'Hạn Miễn thị thực'
        : docType === 'Thị thực'
        ? 'Hạn Thị thực'
        : 'Hạn Thị thực / Thẻ tạm trú';

    if (resident.visa_expiry_date) {
      checks.push({
        kind: docExpiryKind,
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

export function enrichResident(row, { skipValidation = false } = {}) {
  const isForeigner = row.subject_type === 'foreigner';
  const entryDocType = isForeigner ? inferEntryDocType(row) : '';
  const visaSymbol = isForeigner ? normalizeVisaSymbol(row.visa_symbol || inferVisaSymbolFromType(row.visa_type)) : '';
  const resolvedSystemEntryDate = resolveSystemEntryDate(row);
  const enrichedRow = {
    ...row,
    system_entry_date: resolvedSystemEntryDate,
    entry_doc_type: entryDocType,
    visa_symbol: visaSymbol,
    visa_issue_date: row.visa_issue_date || null,
  };
  const validity = computeValidity(enrichedRow);
  const stayDuration = computeForeignerStayDuration(enrichedRow);
  const computedDays =
    stayDuration.stay_duration_days !== null && stayDuration.stay_duration_days !== undefined
      ? Number(stayDuration.stay_duration_days)
      : row.stay_days !== null && row.stay_days !== undefined
      ? Number(row.stay_days)
      : null;
  const isStay60Plus = isForeigner && computedDays !== null && computedDays >= 60;
  const children = parseChildrenJson(row.children_json);
  const validation = skipValidation
    ? { issues: [], errorCount: 0, warningCount: 0, hasIssues: false }
    : validateResidentRecord(enrichedRow);
  return {
    ...enrichedRow,
    area: row.area_name ?? row.area ?? '',
    id_number_norm: row.id_number_norm || normalizeDocNumberKey(row.id_number),
    full_name_norm: row.full_name_norm || normalizeNameKey(row.full_name),
    nationality_norm: row.nationality_norm || normalizeNationalityKey(row.nationality),
    nationality_display: normalizeNationalityDisplay(row.nationality) || row.nationality || '',
    has_children: Boolean(row.has_children),
    children_count: Number(row.children_count || children.length || 0),
    children,
    ...validity,
    ...stayDuration,
    stay_days: isForeigner ? computedDays : null,
    is_stay_60_plus: isStay60Plus,
    age: calculateAge(row.dob),
    validation_issues: validation.issues,
    validation_error_count: validation.errorCount,
    validation_warning_count: validation.warningCount,
    has_validation_issues: validation.hasIssues,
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
