import * as XLSXNamespace from 'xlsx';
import {
  HOUSEHOLD_TYPES,
  VISA_SYMBOLS,
  inferForeignerCategory,
} from './constants.js';
import {
  classifyForeignerStayGroupClient,
  computeForeignerStayDurationClient,
  formatDate,
  getTodayIso,
} from './format.js';

import {
  cleanSpaces as cleanNormSpaces,
  makePersonCompositeKey,
  normalizeDocNumberKey,
  normalizeGenderDisplay,
  normalizeNationalityDisplay,
  normalizeTextKey,
} from './normalization.js';
import { validateHouseholdRecord, validateResidentRecord } from './validation.js';

const fallbackKey = 'default';
const XLSX = XLSXNamespace?.read ? XLSXNamespace : XLSXNamespace[fallbackKey] || XLSXNamespace;

/**
 * Danh sách đầy đủ các cột hỗ trợ (gồm toàn bộ 18 cột trong file xuất thực tế 1. XNCCC.xlsx
 * và các cột mở rộng từ biểu mẫu 15 cột chuẩn).
 */
export const STANDARD_FIELD_DEFS = [
  {
    key: '_stt',
    label: 'STT (bỏ qua khi nhập)',
    ignore: true,
    aliases: ['stt', 'so thu tu', 'no'],
  },
  {
    key: 'full_name',
    label: 'Họ và tên',
    required: true,
    aliases: ['ho ten', 'ho va ten', 'ten khach', 'ten cong dan', 'full name', 'name'],
  },
  {
    key: 'dob',
    label: 'Ngày sinh',
    required: true,
    aliases: ['ngay sinh', 'sinh ngay', 'dob', 'date of birth'],
  },
  {
    key: 'gender',
    label: 'Giới tính (GT)',
    aliases: ['gt', 'gioi tinh', 'gender', 'sex'],
  },
  {
    key: 'nationality',
    label: 'Quốc tịch (QT)',
    aliases: ['qt', 'quoc tich', 'nationality', 'country'],
  },
  {
    key: 'id_number',
    label: 'Số hộ chiếu / Số CCCD',
    required: true,
    textFormat: true,
    aliases: [
      'so ho chieu so cccd',
      'so ho chieu cccd',
      'so cccd so ho chieu',
      'so ho chieu',
      'ho chieu',
      'so cccd',
      'cccd',
      'cmnd',
      'passport',
      'passport no',
      'so giay to',
    ],
  },
  {
    key: 'system_entry_date',
    label: 'Ngày nhập máy',
    aliases: ['ngay nhap may', 'ngay nhap he thong', 'system entry date'],
  },
  {
    key: 'registration_date',
    label: 'Ngày đến',
    aliases: ['ngay den', 'ngay dang ky', 'ngay khai bao', 'registration date', 'arrival date'],
  },
  {
    key: 'expected_stay_duration',
    label: 'Thời gian dự kiến tạm trú tại CSLT',
    aliases: [
      'thoi gian du kien tam tru tai cslt',
      'thoi gian du kien tam tru',
      'du kien tam tru',
      'expected stay',
    ],
  },
  {
    key: 'actual_departure_date',
    label: 'Ngày đi thực tế',
    aliases: ['ngay di thuc te', 'ngay di', 'actual departure'],
  },
  {
    key: 'expiry_date',
    label: 'Thời hạn được phép tạm trú',
    aliases: [
      'thoi han duoc phep tam tru tai viet nam',
      'thoi han duoc phep tam tru',
      'thoi han tam tru',
      'ngay het han tam tru',
      'ngay het han',
      'han tam tru',
      'han cu tru',
      'expiry date',
    ],
  },
  {
    key: 'room_number',
    label: 'Số phòng',
    aliases: ['so phong', 'phong', 'room', 'room number'],
  },
  {
    key: 'accommodation_name',
    label: 'Cơ sở lưu trú',
    aliases: ['co so luu tru', 'ten co so luu tru', 'cslt', 'nha tro', 'khach san'],
  },
  {
    key: 'address',
    label: 'Địa chỉ',
    aliases: ['dia chi', 'khu vuc dia chi', 'dia chi hien tai', 'dia chi luu tru', 'address'],
  },
  {
    key: 'ward',
    label: 'Phường/xã',
    aliases: ['phuong xa', 'phuong', 'xa', 'thi tran', 'ward'],
  },
  {
    key: 'province',
    label: 'Tỉnh thành',
    aliases: ['tinh thanh', 'tinh thanh pho', 'tinh', 'thanh pho', 'province', 'city'],
  },
  {
    key: 'children_count',
    label: 'Số lượng trẻ em đi kèm',
    aliases: ['so luong tre em di kem', 'tre em di kem', 'tre em o cung', 'so tre em', 'co tre em o cung'],
  },
  {
    key: 'checkout_by',
    label: 'Người checkout',
    aliases: ['nguoi checkout', 'nguoi check out', 'checkout', 'nguoi tra phong'],
  },
  {
    key: 'area_name',
    label: 'Khu vực (Địa bàn)',
    aliases: ['khu vuc', 'khu vuc dia ban', 'dia ban', 'to dan pho', 'area'],
  },
  {
    key: 'entry_purpose',
    label: 'Mục đích nhập cảnh',
    aliases: ['muc dich nhap canh', 'muc dich', 'ly do tam tru', 'stay reason', 'purpose'],
  },
  {
    key: 'notes',
    label: 'Ghi chú',
    aliases: ['ghi chu', 'note', 'notes'],
  },
  {
    key: 'phone',
    label: 'Số điện thoại (tùy chọn)',
    textFormat: true,
    optionalExtra: true,
    aliases: ['so dien thoai', 'sdt', 'dien thoai', 'phone'],
  },
  {
    key: 'visa_symbol',
    label: 'Ký hiệu thị thực (tùy chọn)',
    optionalExtra: true,
    aliases: ['ky hieu thi thuc', 'ky hieu visa', 'ky hieu', 'visa symbol'],
  },
];

export const MAPPABLE_FIELD_DEFS = STANDARD_FIELD_DEFS.filter((f) => !f.ignore);

export const CSLT_FIELD_DEFS = [
  { key: '_stt', label: 'STT (bỏ qua khi nhập)', ignore: true, aliases: ['stt', 'so thu tu', 'no'] },
  {
    key: 'name',
    label: 'Cơ sở lưu trú',
    required: true,
    aliases: [
      'co so luu tru',
      'ten ho co so luu tru',
      'ten ho / co so luu tru',
      'ten co so luu tru',
      'ten co so',
      'ten ho co so',
      'ten ho',
      'ho gia dinh',
    ],
  },
  {
    key: 'management_unit',
    label: 'Đơn vị quản lý',
    aliases: ['don vi quan ly', 'don vi', 'co quan quan ly'],
  },
  {
    key: 'representative_name',
    label: 'Người đại diện',
    aliases: ['nguoi dai dien', 'ho ten chu ho nguoi dai dien', 'chu ho', 'dai dien', 'chu co so', 'ho ten chu ho'],
  },
  {
    key: 'head_phone',
    label: 'Điện thoại',
    textFormat: true,
    aliases: ['dien thoai', 'so dien thoai', 'sdt', 'phone'],
  },
  {
    key: 'registered_date',
    label: 'Ngày đăng ký',
    aliases: ['ngay dang ky', 'ngay dk', 'ngay tao'],
  },
  {
    key: 'address',
    label: 'Địa chỉ',
    required: true,
    aliases: ['dia chi chi tiet', 'dia chi', 'cho o', 'dia diem'],
  },
  {
    key: 'locked_date',
    label: 'Ngày khóa',
    aliases: ['ngay khoa', 'ngay dong', 'ngay ngung'],
  },
  {
    key: 'area_name',
    label: 'Khu vực địa bàn (tùy chọn)',
    aliases: ['khu vuc dia ban', 'khu vuc', 'dia ban', 'to dan pho'],
  },
  {
    key: 'type',
    label: 'Loại hình (tùy chọn)',
    aliases: ['loai hinh', 'loai co so', 'loai'],
  },
  {
    key: 'capacity',
    label: 'Tổng số phòng (tùy chọn)',
    aliases: ['tong so phong', 'so phong', 'suc chua', 'quy mo', 'capacity'],
  },
  {
    key: 'code',
    label: 'Mã cơ sở (tùy chọn)',
    textFormat: true,
    aliases: ['ma co so', 'ma ho', 'code'],
  },
  {
    key: 'notes',
    label: 'Ghi chú (tùy chọn)',
    aliases: ['ghi chu', 'note', 'notes'],
  },
];

export const MAPPABLE_CSLT_FIELD_DEFS = CSLT_FIELD_DEFS.filter((f) => !f.ignore);
export const TEMPLATE_CSLT_COLUMNS = CSLT_FIELD_DEFS.slice(1, 8);

export const AREA_FIELD_DEFS = [
  { key: '_stt', label: 'STT (bỏ qua khi nhập)', ignore: true, aliases: ['stt', 'so thu tu', 'no'] },
  {
    key: 'name',
    label: 'Tên khu vực / địa bàn',
    required: true,
    aliases: [
      'ten khu vuc dia ban',
      'ten khu vuc',
      'ten dia ban',
      'khu vuc dia ban',
      'khu vuc',
      'dia ban',
      'ten to dan pho',
      'to dan pho',
    ],
  },
  {
    key: 'code',
    label: 'Mã địa bàn',
    textFormat: true,
    aliases: ['ma dia ban', 'ma khu vuc', 'ma', 'code'],
  },
  {
    key: 'description',
    label: 'Mô tả / Ghi chú',
    aliases: ['mo ta ghi chu', 'mo ta', 'ghi chu', 'note', 'notes', 'description'],
  },
  {
    key: 'sort_order',
    label: 'Thứ tự (tùy chọn)',
    aliases: ['thu tu', 'sap xep', 'sort order'],
  },
];

export const MAPPABLE_AREA_FIELD_DEFS = AREA_FIELD_DEFS.filter((f) => !f.ignore);
export const TEMPLATE_AREA_COLUMNS = AREA_FIELD_DEFS.slice(1, 4);

export const TEMPLATE_18_COLUMNS = [
  { key: '_stt', label: 'STT' },
  { key: 'full_name', label: 'Họ và tên' },
  { key: 'dob', label: 'Ngày sinh' },
  { key: 'gender', label: 'Giới tính' },
  { key: 'nationality', label: 'Quốc tịch' },
  { key: 'id_number', label: 'Số hộ chiếu/Số CCCD', textFormat: true },
  { key: 'registration_date', label: 'Ngày đến' },
  { key: 'expected_stay_duration', label: 'Thời gian dự kiến tạm trú tại CSLT' },
  { key: 'actual_departure_date', label: 'Ngày đi thực tế' },
  { key: 'expiry_date', label: 'Thời hạn được phép tạm trú' },
  { key: 'room_number', label: 'Số phòng' },
  { key: 'accommodation_name', label: 'Cơ sở lưu trú' },
  { key: 'address', label: 'Địa chỉ' },
  { key: 'ward', label: 'Phường/xã' },
  { key: 'province', label: 'Tỉnh thành' },
  { key: 'children_count', label: 'Số lượng trẻ em đi kèm' },
  { key: 'checkout_by', label: 'Người checkout' },
  { key: 'area_name', label: 'Khu vực' },
];

const HEADER_DETECT_EXACT = new Set([
  'stt',
  'gt',
  'qt',
  'ho ten',
  'ho va ten',
  'ngay sinh',
  'gioi tinh',
  'quoc tich',
  'so ho chieu',
  'so cccd',
  'ngay den',
  'so phong',
  'co so luu tru',
  'dia chi',
  'phuong xa',
  'tinh thanh',
  'khu vuc',
  'nguoi checkout',
  'don vi quan ly',
  'nguoi dai dien',
  'dien thoai',
  'ngay dang ky',
  'ngay khoa',
]);

const HEADER_DETECT_SUBSTRINGS = [
  'ho va ten',
  'ngay sinh',
  'so ho chieu',
  'ngay den',
  'du kien tam tru',
  'ngay di thuc te',
  'thoi han duoc phep tam tru',
  'co so luu tru',
  'don vi quan ly',
  'nguoi dai dien',
  'ngay dang ky',
  'ngay khoa',
  'tre em di kem',
  'nguoi checkout',
];

const ICAO_COUNTRY_VI = {
  VNM: 'Việt Nam',
  VN: 'Việt Nam',
  VIETNAM: 'Việt Nam',
  'VIET NAM': 'Việt Nam',
  CHN: 'Trung Quốc',
  PRC: 'Trung Quốc',
  CHINA: 'Trung Quốc',
  KOR: 'Hàn Quốc',
  'SOUTH KOREA': 'Hàn Quốc',
  'REPUBLIC OF KOREA': 'Hàn Quốc',
  JPN: 'Nhật Bản',
  JAPAN: 'Nhật Bản',
  TWN: 'Đài Loan',
  TAIWAN: 'Đài Loan',
  USA: 'Hoa Kỳ',
  US: 'Hoa Kỳ',
  GBR: 'Anh',
  UK: 'Anh',
  FRA: 'Pháp',
  DEU: 'Đức',
  RUS: 'Nga',
  THA: 'Thái Lan',
  LAO: 'Lào',
  KHM: 'Campuchia',
  IND: 'Ấn Độ',
  SGP: 'Singapore',
  MYS: 'Malaysia',
  IDN: 'Indonesia',
  PHL: 'Philippines',
  AUS: 'Úc',
  CAN: 'Canada',
};

export function stripVietnameseAccents(str) {
  return String(str || '')
    .replace(/[\r\n\t]+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanSpaces(val) {
  return String(val ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeExcelDate(rawVal) {
  if (rawVal === null || rawVal === undefined || rawVal === '') {
    return { iso: '', valid: true };
  }

  if (rawVal instanceof Date && !Number.isNaN(rawVal.getTime())) {
    const y = rawVal.getFullYear();
    const m = String(rawVal.getMonth() + 1).padStart(2, '0');
    const d = String(rawVal.getDate()).padStart(2, '0');
    return { iso: `${y}-${m}-${d}`, valid: true };
  }

  if (typeof rawVal === 'number' || /^\d{5}(\.\d+)?$/.test(String(rawVal).trim())) {
    const serial = Number(rawVal);
    if (Number.isFinite(serial) && serial >= 1 && serial <= 95000) {
      const parsed = XLSX?.SSF?.parse_date_code ? XLSX.SSF.parse_date_code(serial) : null;
      if (parsed && parsed.y >= 1900 && parsed.y <= 2100) {
        const dt = new Date(parsed.y, parsed.m - 1, parsed.d);
        if (dt.getFullYear() === parsed.y && dt.getMonth() === parsed.m - 1 && dt.getDate() === parsed.d) {
          return {
            iso: `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`,
            valid: true,
          };
        }
      }
      const utcDt = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
      const y = utcDt.getUTCFullYear();
      const m = utcDt.getUTCMonth() + 1;
      const d = utcDt.getUTCDate();
      if (y >= 1900 && y <= 2100) {
        return {
          iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
          valid: true,
        };
      }
    }
  }

  const raw = cleanSpaces(rawVal);
  if (!raw) return { iso: '', valid: true };

  // YYYY-MM-DD hoặc YYYY/MM/DD
  const isoMatch = raw.slice(0, 10).match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const dt = new Date(y, m - 1, d);
    if (y >= 1900 && y <= 2100 && dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
      return { iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, valid: true };
    }
    return { iso: '', valid: false, raw };
  }

  // dd/mm/yyyy hoặc dd-mm-yyyy (kèm tùy chọn HH:mm[:ss])
  const viMatch = raw.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/);
  if (viMatch) {
    const d = Number(viMatch[1]);
    const m = Number(viMatch[2]);
    const y = Number(viMatch[3]);
    const dt = new Date(y, m - 1, d);
    if (y >= 1900 && y <= 2100 && dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
      return { iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, valid: true };
    }
    return { iso: '', valid: false, raw };
  }

  return { iso: '', valid: false, raw };
}

function normalizePhoneText(rawVal) {
  if (rawVal === null || rawVal === undefined || rawVal === '') return { value: '', warning: '' };
  let s = cleanSpaces(rawVal).replace(/[\s.\-]/g, '');
  if (/^\d+$/.test(s) && s.length === 9 && /^[35789]/.test(s)) {
    s = `0${s}`;
    return { value: s, warning: 'Đã tự khôi phục số 0 đầu cho SĐT' };
  }
  return { value: s, warning: '' };
}

function normalizeGenderValue(rawVal) {
  const s = stripVietnameseAccents(rawVal);
  if (!s) return 'Nam';
  if (s === 'nam' || s === 'm' || s === 'male') return 'Nam';
  if (s === 'nu' || s === 'f' || s === 'female') return 'Nữ';
  if (s === 'khac' || s === 'other') return 'Khác';
  return cleanSpaces(rawVal);
}

function normalizeNationalityInput(rawVal) {
  return normalizeNationalityDisplay(rawVal);
}

export function detectRowSubjectAndId(rawNationality, rawIdNumber) {
  const natNorm = stripVietnameseAccents(rawNationality);
  const normalizedNat = normalizeNationalityInput(rawNationality);
  const rawId = cleanSpaces(rawIdNumber).replace(/\s+/g, '').toUpperCase();

  const isVietnameseNat =
    natNorm === 'viet nam' || natNorm === 'vn' || natNorm === 'vnm' || natNorm === 'vietnam';

  const isEmptyNatWithVnDigits =
    !natNorm && /^\d+$/.test(rawId) && (rawId.length === 12 || rawId.length === 11 || rawId.length === 9);

  if (isVietnameseNat || isEmptyNatWithVnDigits) {
    let finalId = rawId;
    let warning = '';
    let error = '';
    if (!finalId) {
      error = 'Thiếu Số CCCD';
    } else if (/^\d+$/.test(finalId) && finalId.length === 11) {
      finalId = `0${finalId}`;
      warning = 'Excel làm mất số 0 đầu — đã tự bổ sung về đủ 12 số CCCD';
    } else if (/^\d+$/.test(finalId) && finalId.length !== 12 && finalId.length !== 9) {
      error = `Số CCCD "${finalId}" có ${finalId.length} chữ số (chuẩn phải đủ 12 số CCCD hoặc 9 số CMND).`;
    }
    return {
      subjectType: 'vietnamese',
      nationality: 'Việt Nam',
      idNumber: finalId,
      warning,
      idError: error,
      natError: '',
    };
  }

  if (!natNorm) {
    return {
      subjectType: 'foreigner',
      nationality: '',
      idNumber: rawId,
      warning: '',
      idError: rawId ? '' : 'Thiếu Số hộ chiếu / Số CCCD',
      natError: 'Thiếu Quốc tịch (hoặc nhập "Việt Nam" nếu là công dân VN)',
    };
  }

  return {
    subjectType: 'foreigner',
    nationality: normalizedNat,
    idNumber: rawId,
    warning: '',
    idError: rawId ? '' : 'Thiếu Số hộ chiếu',
    natError: '',
  };
}

export function parseExpectedStayDurationInfo(rawExpected) {
  if (rawExpected === null || rawExpected === undefined || rawExpected === '') {
    return { text: '', days: null, rangeEndIso: '', asDateIso: '' };
  }

  // Hỗ trợ nếu cột "Thời gian dự kiến tạm trú tại CSLT" trong file thực tế chứa ngày dd/mm/yyyy hoặc serial Excel
  if (typeof rawExpected === 'number' && rawExpected >= 20000 && rawExpected <= 95000) {
    const parsed = normalizeExcelDate(rawExpected);
    if (parsed.iso) {
      return { text: formatDate(parsed.iso), days: null, rangeEndIso: parsed.iso, asDateIso: parsed.iso };
    }
  }

  const text = cleanSpaces(rawExpected);
  if (!text) return { text: '', days: null, rangeEndIso: '', asDateIso: '' };

  const singleDate = normalizeExcelDate(text);
  if (singleDate.valid && singleDate.iso) {
    return {
      text: formatDate(singleDate.iso),
      days: null,
      rangeEndIso: singleDate.iso,
      asDateIso: singleDate.iso,
    };
  }

  const rangeMatch = text.match(
    /(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4})\s*(?:-|–|to|den|đến)\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4})/i
  );
  if (rangeMatch) {
    const start = normalizeExcelDate(rangeMatch[1]);
    const end = normalizeExcelDate(rangeMatch[2]);
    if (start.iso && end.iso && end.iso >= start.iso) {
      const [sy, sm, sd] = start.iso.split('-').map(Number);
      const [ey, em, ed] = end.iso.split('-').map(Number);
      const days = Math.max(
        0,
        Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000)
      );
      return { text, days, rangeStartIso: start.iso, rangeEndIso: end.iso, asDateIso: '' };
    }
  }

  const norm = stripVietnameseAccents(text);
  const numDay = norm.match(/^(\d+)\s*(ngay|day|days)?$/);
  if (numDay) {
    return { text, days: Number(numDay[1]), rangeEndIso: '', asDateIso: '' };
  }
  const numMonth = norm.match(/(\d+)\s*(thang|month|months)/);
  if (numMonth) {
    return { text, days: Number(numMonth[1]) * 30, rangeEndIso: '', asDateIso: '' };
  }
  const numYear = norm.match(/(\d+)\s*(nam|year|years)/);
  if (numYear) {
    return { text, days: Number(numYear[1]) * 365, rangeEndIso: '', asDateIso: '' };
  }

  return { text, days: null, rangeEndIso: '', asDateIso: '' };
}

function addDaysIsoLocal(isoStr, days) {
  if (!isoStr || !Number.isFinite(days)) return '';
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function hasWholePhrase(haystackNorm, needleNorm) {
  if (!haystackNorm || !needleNorm) return false;
  const escaped = needleNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(haystackNorm);
}

/**
 * Tự động khớp cột Khu vực / Địa chỉ / Phường xã với danh sách địa bàn hiện có,
 * hỗ trợ tự đánh dấu tạo mới địa bàn nếu bật `autoCreateAreas` hoặc fallback `defaultAreaId`.
 */
export function resolveAreaFromExcel({
  rawAreaName = '',
  rawAddress = '',
  rawWard = '',
  areas = [],
  defaultAreaId = '',
  autoCreateAreas = false,
  canManageAreas = false,
} = {}) {
  const areaColNorm = stripVietnameseAccents(rawAreaName);
  const addrNorm = stripVietnameseAccents(rawAddress);
  const wardNorm = stripVietnameseAccents(rawWard);
  const sortedAreas = [...areas].sort((a, b) => (b.name || '').length - (a.name || '').length);

  // 1. Khớp chính xác theo tên hoặc mã địa bàn từ cột Khu vực
  if (areaColNorm) {
    const exact = areas.find(
      (a) =>
        stripVietnameseAccents(a.name) === areaColNorm ||
        (a.code && stripVietnameseAccents(a.code) === areaColNorm)
    );
    if (exact) return { area: exact, matchedBy: 'exact' };

    // Khớp theo ranh giới từ (không để "TDP 14" khớp nhầm "TDP 1")
    const fuzzyAreaCol = sortedAreas.find(
      (a) =>
        hasWholePhrase(areaColNorm, stripVietnameseAccents(a.name)) ||
        (a.code && hasWholePhrase(areaColNorm, stripVietnameseAccents(a.code)))
    );
    if (fuzzyAreaCol) return { area: fuzzyAreaCol, matchedBy: 'fuzzy' };

    // Khớp theo số thứ tự Tổ / TDP (VD: "TDP 14" khớp "Tổ dân phố 14" / mã "TDP-14")
    const numColMatch = matchAreaFromAddress(rawAreaName, areas);
    if (numColMatch.area) return { area: numColMatch.area, matchedBy: 'fuzzy' };

    // Nếu cột Khu vực có tên mới (VD: "TDP 1", "TDP 14") và bật tự tạo địa bàn mới
    if (autoCreateAreas && canManageAreas) {
      return {
        area: { id: null, name: cleanSpaces(rawAreaName), isNew: true },
        matchedBy: 'will_create',
      };
    }
  }

  // 2. Thử khớp từ Địa chỉ / Phường xã nếu cột Khu vực trống (xử lý các dòng như "Số nhà 17, tổ 11" hoặc "Khu dân cư số 10, tổ 1")
  const combinedFallback = `${addrNorm} ${wardNorm}`.trim();
  if (!areaColNorm && combinedFallback) {
    const fuzzyFallback = sortedAreas.find(
      (a) =>
        hasWholePhrase(combinedFallback, stripVietnameseAccents(a.name)) ||
        (a.code && hasWholePhrase(combinedFallback, stripVietnameseAccents(a.code)))
    );
    if (fuzzyFallback) return { area: fuzzyFallback, matchedBy: 'fuzzy' };

    const addrRes = matchAreaFromAddress(rawAddress || rawWard, areas);
    if (addrRes.area) return { area: addrRes.area, matchedBy: 'fuzzy' };
    if (addrRes.detectedAreaName && autoCreateAreas && canManageAreas) {
      return {
        area: { id: null, name: addrRes.detectedAreaName, isNew: true },
        matchedBy: 'will_create',
      };
    }
  }

  // 3. Dùng địa bàn mặc định cho đợt nhập nếu cán bộ đã chọn
  if (defaultAreaId) {
    const def = areas.find((a) => String(a.id) === String(defaultAreaId));
    if (def) return { area: def, matchedBy: 'default' };
  }

  return { area: null, matchedBy: 'none' };
}

/**
 * Quét tối đa 30 dòng đầu tiên để tự động tìm dòng tiêu đề thực sự (bỏ qua tiêu đề văn bản phía trên).
 */
export function detectHeaderRowIndex(matrix = []) {
  const scanLimit = Math.min(30, matrix.length);
  let bestRowIdx = -1;
  let bestScore = 0;

  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r] || [];
    let score = 0;
    const seenCols = new Set();

    for (let c = 0; c < row.length; c++) {
      const norm = stripVietnameseAccents(row[c]);
      if (!norm) continue;
      if (HEADER_DETECT_EXACT.has(norm)) {
        if (!seenCols.has(norm)) {
          score += 2;
          seenCols.add(norm);
        }
        continue;
      }
      const subHit = HEADER_DETECT_SUBSTRINGS.find((kw) => norm.includes(kw));
      if (subHit && !seenCols.has(subHit)) {
        score += 2;
        seenCols.add(subHit);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestRowIdx = r;
    }
  }

  if (bestRowIdx !== -1 && bestScore >= 6) {
    return bestRowIdx;
  }

  // Fallback về dòng đầu tiên có dữ liệu nếu file không có dòng tiêu đề chuẩn
  for (let r = 0; r < scanLimit; r++) {
    if ((matrix[r] || []).some((cell) => cleanSpaces(cell) !== '')) {
      return r;
    }
  }
  return 0;
}

/**
 * Nhận diện nhanh sheet là Địa bàn (`areas`), Cơ sở lưu trú (`accommodations`) hay Nhân khẩu (`residents`).
 */
export function detectSheetKind(sheetName = '', headers = []) {
  const cleanName = stripVietnameseAccents(sheetName);
  const normHeaders = headers.map((h) => stripVietnameseAccents(h));

  const hasPersonCols =
    normHeaders.some((h) => h.includes('ho va ten') || h === 'ho ten') ||
    normHeaders.some((h) => h.includes('ho chieu') || h.includes('cccd') || h.includes('ngay sinh'));

  const hasCsltCols =
    normHeaders.some((h) => h.includes('co so luu tru') || h.includes('ten ho')) &&
    normHeaders.some(
      (h) =>
        h.includes('nguoi dai dien') ||
        h.includes('don vi quan ly') ||
        h.includes('ngay khoa') ||
        h.includes('tong so phong') ||
        h.includes('loai hinh')
    );

  const hasAreaCols =
    normHeaders.some(
      (h) =>
        h.includes('ten khu vuc') ||
        h.includes('ten dia ban') ||
        h === 'khu vuc dia ban' ||
        h === 'ma dia ban'
    ) && !normHeaders.some((h) => h.includes('dia chi') || h.includes('co so luu tru'));

  if (hasAreaCols && !hasPersonCols && !hasCsltCols) {
    return 'areas';
  }
  if (
    (cleanName.includes('dia ban') || cleanName === 'khu vuc') &&
    !hasPersonCols &&
    !hasCsltCols
  ) {
    return 'areas';
  }
  if (hasCsltCols && !hasPersonCols) {
    return 'accommodations';
  }
  if (
    (cleanName.includes('cslt') || cleanName.includes('co so luu tru') || cleanName.includes('ho cu tru')) &&
    !hasPersonCols
  ) {
    return 'accommodations';
  }
  return 'residents';
}

function containsWholePhraseBoundary(haystack, needle) {
  if (!haystack || !needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(haystack);
}

/**
 * Tự động nhận diện Khu vực địa bàn từ chuỗi Địa chỉ (hoặc tên cơ sở) cho CSLT.
 */
export function matchAreaFromAddress(addressText = '', areas = [], extraText = '') {
  const combinedNorm = stripVietnameseAccents(`${addressText} ${extraText}`);
  const addrNorm = stripVietnameseAccents(addressText);
  if (!combinedNorm) return { area: null, detectedAreaName: '' };

  const sortedAreas = [...areas].sort((a, b) => (b.name?.length || 0) - (a.name?.length || 0));
  for (const area of sortedAreas) {
    const aNorm = stripVietnameseAccents(area.name);
    const cNorm = stripVietnameseAccents(area.code);
    if (aNorm && containsWholePhraseBoundary(addrNorm, aNorm)) {
      return { area, detectedAreaName: area.name };
    }
    if (cNorm && cNorm.length >= 3 && containsWholePhraseBoundary(addrNorm, cNorm)) {
      return { area, detectedAreaName: area.name };
    }
  }

  const numRegex =
    /(?:tdp|to dan pho(?:\s+so)?|to(?:\s+so)?)\s*0*(\d{1,3})\b|^(?:tdp|to)\s*0*(\d{1,3})\b|\btdp0*(\d{1,3})\b|\bto0*(\d{1,3})\b/i;
  const numMatch = addrNorm.match(numRegex) || combinedNorm.match(/\btdp\s*0*(\d{1,3})\b/i);
  if (numMatch) {
    const num = Number(numMatch[1] || numMatch[2] || numMatch[3] || numMatch[4]);
    if (Number.isFinite(num) && num > 0) {
      const matched = areas.find((a) => {
        const an = stripVietnameseAccents(a.name);
        const ac = stripVietnameseAccents(a.code);
        const mName = an.match(/(?:tdp|to dan pho|to|cum)\s*(?:so\s*)?0*(\d{1,3})\b/);
        const mCode = ac.match(/(\d{1,3})$/);
        const areaNum = mName ? Number(mName[1]) : mCode ? Number(mCode[1]) : null;
        return areaNum === num;
      });
      const suggested = `Tổ dân phố ${num}`;
      return {
        area: matched || null,
        detectedAreaName: matched ? matched.name : suggested,
      };
    }
  }

  const rawAddr = cleanSpaces(addressText);
  const namedMatch = rawAddr.match(
    /(?:Tổ dân phố|TDP)\s+([A-ZÀ-Ỹa-zà-ỹ0-9\s]{2,28}?)(?:,|$|\bphường\b|\btỉnh\b|\btp\b)/i
  );
  if (namedMatch && namedMatch[1]) {
    const tail = cleanSpaces(namedMatch[1]);
    if (tail && !/^số$/i.test(tail)) {
      const tailNorm = stripVietnameseAccents(tail);
      const matchedNamed = areas.find((a) => stripVietnameseAccents(a.name).includes(tailNorm));
      return {
        area: matchedNamed || null,
        detectedAreaName: matchedNamed ? matchedNamed.name : `Tổ dân phố ${tail}`,
      };
    }
  }

  return { area: null, detectedAreaName: '' };
}

export function inferAccommodationType(name = '', explicitType = '') {
  const cleanExplicit = cleanSpaces(explicitType);
  if (cleanExplicit) {
    const found = HOUSEHOLD_TYPES.find(
      (t) => stripVietnameseAccents(t) === stripVietnameseAccents(cleanExplicit)
    );
    if (found) return found;
  }

  const s = stripVietnameseAccents(name);
  if (s.includes('khach san') || s.includes('hotel')) return 'Khách sạn';
  if (s.includes('nha nghi') || /\bnn\b/.test(s)) return 'Nhà nghỉ';
  if (s.includes('ky tuc xa') || /\bktx\b/.test(s) || s.includes('noi tru')) return 'Ký túc xá';
  if (s.includes('benh vien')) return 'Bệnh viện';
  if (s.includes('nha tro') || s.includes('xom tro') || s.includes('nhatro') || s.includes('phong tro')) {
    return 'Nhà trọ / Cho thuê';
  }
  if (s.includes('can ho') || s.includes('cho thue')) return 'Căn hộ cho thuê';
  if (
    s.includes('chung cu') ||
    s.includes('tecco') ||
    s.includes('teco') ||
    s.includes('elite') ||
    /^(ch|c|b|d|e)\s*\d{3,4}\b/.test(s)
  ) {
    return 'Chung cư';
  }
  if (s.includes('ho gia dinh') || s.includes('nha rieng') || /^ho\s+/.test(s)) {
    return 'Hộ gia đình';
  }
  return 'Cơ sở lưu trú khác';
}

/**
 * Khớp cột 2 vòng (ưu tiên khớp chính xác hoàn toàn trước, sau đó mới khớp cụm từ dài >= 4 ký tự).
 */
export function autoMapColumns(headers = [], mode = 'residents') {
  const defs =
    mode === 'areas'
      ? AREA_FIELD_DEFS
      : mode === 'accommodations'
      ? CSLT_FIELD_DEFS
      : STANDARD_FIELD_DEFS;
  const mapping = {};
  const usedCols = new Set();
  const normalizedHeaders = headers.map((h) => stripVietnameseAccents(h));

  // Vòng 1: Khớp chính xác 100% tên cột
  for (const def of defs) {
    const labelNorm = stripVietnameseAccents(def.label);
    const exactIdx = normalizedHeaders.findIndex(
      (hn, idx) =>
        !usedCols.has(idx) &&
        hn &&
        (hn === labelNorm || def.aliases.some((alias) => hn === alias))
    );
    if (exactIdx !== -1) {
      mapping[def.key] = exactIdx;
      usedCols.add(exactIdx);
    } else {
      mapping[def.key] = -1;
    }
  }

  // Vòng 2: Khớp linh hoạt theo cụm từ
  for (const def of defs) {
    if (mapping[def.key] !== -1) continue;
    const longAliases = [...def.aliases]
      .filter((a) => a.length >= 4)
      .sort((a, b) => b.length - a.length);

    const fuzzyIdx = normalizedHeaders.findIndex((hn, idx) => {
      if (usedCols.has(idx) || !hn) return false;
      return longAliases.some((alias) => hn.includes(alias) || (hn.length >= 5 && alias.includes(hn)));
    });
    if (fuzzyIdx !== -1) {
      mapping[def.key] = fuzzyIdx;
      usedCols.add(fuzzyIdx);
    }
  }

  return mapping;
}

function normalizeWorksheetRef(ws) {
  if (!ws || typeof ws !== 'object') return;
  let maxR = -1;
  let maxC = -1;
  let hasCells = false;

  for (const key of Object.keys(ws)) {
    if (key.startsWith('!')) continue;
    if (!/^[A-Z]+\d+$/.test(key)) continue;
    const addr = XLSX.utils.decode_cell(key);
    if (Number.isInteger(addr.r) && Number.isInteger(addr.c) && addr.r >= 0 && addr.c >= 0) {
      hasCells = true;
      if (addr.r > maxR) maxR = addr.r;
      if (addr.c > maxC) maxC = addr.c;
    }
  }

  if (hasCells) {
    const curRange = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : null;
    ws['!ref'] = XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: {
        r: Math.max(maxR, curRange ? curRange.e.r : 0),
        c: Math.max(maxC, curRange ? curRange.e.c : 0),
      },
    });
  }
}

export function readWorkbookInfo(arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: false, raw: true });
  const sheetNames = (wb.SheetNames || []).filter(
    (name) => stripVietnameseAccents(name) !== 'danh muc tham chieu'
  );
  const allSheets = {};

  for (const name of sheetNames.length > 0 ? sheetNames : wb.SheetNames || []) {
    const ws = wb.Sheets[name];
    normalizeWorksheetRef(ws);
    const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    if (!matrix || matrix.length === 0) {
      allSheets[name] = { headerRowNumber: 1, headers: [], rows: [] };
      continue;
    }

    const headerIdx = detectHeaderRowIndex(matrix);
    const headers = (matrix[headerIdx] || []).map((h) => cleanSpaces(h));
    const dataRows = [];

    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const rowArr = matrix[r] || [];
      const hasAnyValue = rowArr.some((cell) => cleanSpaces(cell) !== '');
      if (!hasAnyValue) continue;
      dataRows.push({
        excelRowNumber: r + 1,
        cells: rowArr,
      });
    }

    allSheets[name] = {
      headerRowNumber: headerIdx + 1,
      headers,
      rows: dataRows,
    };
  }

  return {
    sheetNames: Object.keys(allSheets),
    sheets: allSheets,
  };
}

export function validateAndBuildAccommodationPreviewRows({
  rawRows = [],
  columnMapping = {},
  areas = [],
  user = null,
  duplicatesMap = {},
  defaultAreaId = '',
  autoCreateAreas = false,
}) {
  const accessibleAreaIds = new Set();
  const areaById = new Map();
  const areaByNorm = new Map();

  for (const a of areas) {
    areaById.set(Number(a.id), a);
    areaByNorm.set(stripVietnameseAccents(a.name), a);
    if (a.code) areaByNorm.set(stripVietnameseAccents(a.code), a);
    if (
      user?.isAdmin ||
      user?.allowedAreas?.includes('ALL') ||
      (user?.allowedAreas || []).some((id) => Number(id) === Number(a.id))
    ) {
      accessibleAreaIds.add(Number(a.id));
    }
  }

  const canManageAreas = Boolean(user?.isAdmin || (user?.permissions || []).includes('manage_areas'));
  const defaultArea = defaultAreaId ? areaById.get(Number(defaultAreaId)) || null : null;

  const seenInFile = new Map();
  const previewRows = [];

  for (const item of rawRows) {
    const cells = item.cells || [];
    const getCell = (fieldKey) => {
      const colIdx = columnMapping[fieldKey];
      if (colIdx === undefined || colIdx === null || colIdx < 0) return '';
      return cells[colIdx] ?? '';
    };

    const name = cleanSpaces(getCell('name'));
    const address = cleanSpaces(getCell('address'));
    if (!name && !address) continue;

    const cellErrors = {};
    const warnings = [];

    if (!name) {
      cellErrors.name = 'Thiếu Tên cơ sở lưu trú';
    }
    if (!address) {
      cellErrors.address = 'Thiếu Địa chỉ';
    }

    const managementUnit = cleanSpaces(getCell('management_unit'));
    const representativeName = cleanSpaces(getCell('representative_name')) || name;
    const phoneParsed = normalizePhoneText(getCell('head_phone'));
    if (phoneParsed.warning) warnings.push(phoneParsed.warning);

    const regParsed = normalizeExcelDate(getCell('registered_date'));
    if (!regParsed.valid) {
      cellErrors.registered_date = `Ngày đăng ký "${regParsed.raw}" sai định dạng`;
    }

    const lockParsed = normalizeExcelDate(getCell('locked_date'));
    if (!lockParsed.valid) {
      cellErrors.locked_date = `Ngày khóa "${lockParsed.raw}" sai định dạng`;
    }

    const status = lockParsed.iso ? 'Đã khóa' : 'Đang hoạt động';
    const type = inferAccommodationType(name, getCell('type'));

    const rawCap = cleanSpaces(getCell('capacity'));
    let capacity = null;
    if (rawCap) {
      const capNum = Number(rawCap.replace(/[.,\s]/g, ''));
      if (Number.isFinite(capNum) && capNum > 0) {
        capacity = Math.round(capNum);
      } else {
        warnings.push(`Tổng số phòng "${rawCap}" chưa đúng định dạng số`);
      }
    }

    const explicitAreaRaw = cleanSpaces(getCell('area_name'));
    let matchedArea = explicitAreaRaw ? areaByNorm.get(stripVietnameseAccents(explicitAreaRaw)) || null : null;
    let detectedAreaName = '';
    let areaSource = 'matched';

    if (!matchedArea && address) {
      const res = matchAreaFromAddress(address, areas, name);
      matchedArea = res.area;
      detectedAreaName = res.detectedAreaName;
    }
    if (!matchedArea && !detectedAreaName && explicitAreaRaw) {
      detectedAreaName = explicitAreaRaw;
    }

    if (matchedArea) {
      if (!accessibleAreaIds.has(Number(matchedArea.id))) {
        cellErrors.area_name = `Tài khoản không có quyền nhập tại "${matchedArea.name}"`;
      }
    } else if (autoCreateAreas && canManageAreas && detectedAreaName) {
      areaSource = 'auto_create';
      warnings.push(`Sẽ tự tạo địa bàn mới "${detectedAreaName}"`);
    } else if (defaultArea) {
      matchedArea = defaultArea;
      areaSource = 'default';
      if (!accessibleAreaIds.has(Number(defaultArea.id))) {
        cellErrors.area_name = `Địa bàn mặc định "${defaultArea.name}" ngoài phạm vi phụ trách`;
      }
    } else {
      cellErrors.area_name = detectedAreaName
        ? `Chưa có địa bàn "${detectedAreaName}" — hãy chọn Địa bàn mặc định hoặc bật tự tạo`
        : 'Không nhận diện được tổ dân phố — vui lòng chọn Địa bàn mặc định';
    }

    const rawDupKey = `${cleanSpaces(name).toLowerCase()}||${cleanSpaces(address).toLowerCase()}`;
    const normDupKey = `${normalizeTextKey(name)}||${normalizeTextKey(address)}`;
    let duplicateInfo = null;
    if (name && address) {
      const dbMatch = duplicatesMap[normDupKey] || duplicatesMap[rawDupKey];
      if (dbMatch) {
        duplicateInfo = { source: 'db', matchLevel: 'exact', ...dbMatch };
      } else if (seenInFile.has(normDupKey)) {
        duplicateInfo = {
          source: 'file',
          matchLevel: 'exact',
          firstRowNumber: seenInFile.get(normDupKey),
          canOverwrite: false,
        };
      } else {
        seenInFile.set(normDupKey, item.excelRowNumber);
      }
    }

    const hhVal = validateHouseholdRecord(
      {
        name,
        address,
        head_phone: phoneParsed.value,
        registered_date: regParsed.iso || '',
        locked_date: lockParsed.iso || '',
        area_id: matchedArea ? matchedArea.id : null,
      },
      { skipAreaCheck: true }
    );
    for (const iss of hhVal.issues) {
      if (iss.severity === 'error' && !cellErrors[iss.field]) {
        cellErrors[iss.field] = iss.message;
      } else if (iss.severity === 'warning') {
        warnings.push(iss.message);
      }
    }

    const record = {
      rowNumber: item.excelRowNumber,
      code: cleanSpaces(getCell('code')).toUpperCase(),
      name,
      type,
      management_unit: managementUnit,
      representative_name: representativeName,
      head_name: representativeName,
      head_phone: phoneParsed.value,
      registered_date: regParsed.iso || '',
      locked_date: lockParsed.iso || '',
      status,
      area_id: matchedArea ? matchedArea.id : null,
      area_name: matchedArea ? matchedArea.name : detectedAreaName || '',
      detected_area_name: detectedAreaName,
      areaSource,
      address,
      capacity,
      notes: cleanSpaces(getCell('notes')),
    };

    const hasErrors = Object.keys(cellErrors).length > 0;
    const rowStatus = hasErrors ? 'error' : duplicateInfo ? 'duplicate' : 'valid';

    previewRows.push({
      rowNumber: item.excelRowNumber,
      status: rowStatus,
      cellErrors,
      warnings,
      duplicateInfo,
      record,
      rawCells: cells,
    });
  }

  return previewRows;
}

export function validateAndBuildPreviewRows({
  rawRows = [],
  columnMapping = {},
  areas = [],
  user = null,
  defaultAreaId = '',
  autoCreateAreas = false,
  duplicatesMap = {},
}) {
  const validVisaSet = new Set(VISA_SYMBOLS.map((s) => s.code));
  const accessibleAreaIds = new Set();
  const canManageAreas = Boolean(
    user?.isAdmin || (Array.isArray(user?.permissions) && user.permissions.includes('manage_areas'))
  );

  for (const a of areas) {
    if (
      user?.isAdmin ||
      user?.allowedAreas?.includes('ALL') ||
      (user?.allowedAreas || []).some((id) => Number(id) === Number(a.id))
    ) {
      accessibleAreaIds.add(Number(a.id));
    }
  }

  const exactByDocKey = duplicatesMap?.exactByDocKey || duplicatesMap || {};
  const suspectedByPersonKey = duplicatesMap?.suspectedByPersonKey || {};

  const seenIdInFile = new Map();
  const seenPersonInFile = new Map();
  const previewRows = [];

  for (const item of rawRows) {
    const cells = item.cells || [];
    const getCell = (fieldKey) => {
      const colIdx = columnMapping[fieldKey];
      if (colIdx === undefined || colIdx === null || colIdx < 0) return '';
      return cells[colIdx] ?? '';
    };

    const fullName = cleanSpaces(getCell('full_name'));
    const rawIdCell = cleanSpaces(getCell('id_number'));

    // Bỏ qua các dòng trống / dòng tổng kết ở cuối bảng khi không có cả Họ tên lẫn Số hộ chiếu/CCCD
    if (!fullName && !rawIdCell) {
      continue;
    }

    const cellErrors = {};
    const warnings = [];

    if (!fullName) {
      cellErrors.full_name = 'Thiếu Họ và tên';
    }

    const dobParsed = normalizeExcelDate(getCell('dob'));
    if (!dobParsed.valid) {
      cellErrors.dob = `Ngày sinh "${dobParsed.raw}" sai định dạng (dùng dd/mm/yyyy)`;
    } else if (!dobParsed.iso) {
      cellErrors.dob = 'Thiếu Ngày sinh';
    }

    const gender = normalizeGenderValue(getCell('gender'));
    const rawNatCell = cleanNormSpaces(getCell('nationality'));
    const detected = detectRowSubjectAndId(getCell('nationality'), getCell('id_number'));
    const subjectType = detected.subjectType;
    if (detected.natError) cellErrors.nationality = detected.natError;
    if (detected.idError) cellErrors.id_number = detected.idError;
    if (detected.warning) warnings.push(detected.warning);
    if (rawNatCell && detected.nationality && rawNatCell !== detected.nationality) {
      warnings.push(`Chuẩn hóa quốc tịch: "${rawNatCell}" → "${detected.nationality}"`);
    }

    const sysEntryParsed = normalizeExcelDate(getCell('system_entry_date'));
    if (!sysEntryParsed.valid) {
      cellErrors.system_entry_date = `Ngày nhập máy "${sysEntryParsed.raw}" sai định dạng`;
    }

    const regParsed = normalizeExcelDate(getCell('registration_date'));
    if (!regParsed.valid) {
      cellErrors.registration_date = `Ngày đến "${regParsed.raw}" sai định dạng`;
    }

    const actualDepParsed = normalizeExcelDate(getCell('actual_departure_date'));
    if (!actualDepParsed.valid) {
      cellErrors.actual_departure_date = `Ngày đi thực tế "${actualDepParsed.raw}" sai định dạng`;
    }

    const expiryParsed = normalizeExcelDate(getCell('expiry_date'));
    if (!expiryParsed.valid) {
      cellErrors.expiry_date = `Thời hạn tạm trú "${expiryParsed.raw}" sai định dạng`;
    }

    const expectedInfo = parseExpectedStayDurationInfo(getCell('expected_stay_duration'));
    const systemEntryDateIso = sysEntryParsed.iso || getTodayIso();
    const regDateIso = regParsed.iso || expectedInfo.rangeStartIso || getTodayIso();
    let expiryDateIso = expiryParsed.iso || expectedInfo.rangeEndIso || '';
    if (!expiryDateIso && expectedInfo.days !== null && regDateIso) {
      expiryDateIso = addDaysIsoLocal(regDateIso, expectedInfo.days);
    }

    const roomNumber = cleanSpaces(getCell('room_number'));
    const accommodationName = cleanSpaces(getCell('accommodation_name'));
    const rawAddress = cleanSpaces(getCell('address'));
    const ward = cleanSpaces(getCell('ward'));
    const province = cleanSpaces(getCell('province'));
    const rawAreaName = cleanSpaces(getCell('area_name'));
    const entryPurpose = cleanSpaces(getCell('entry_purpose'));
    const checkoutBy = cleanSpaces(getCell('checkout_by'));
    const notes = cleanSpaces(getCell('notes'));

    const rawChildVal = cleanSpaces(getCell('children_count'));
    let childrenCount = 0;
    let hasChildren = false;
    if (rawChildVal) {
      const parsedCount = Number(rawChildVal.replace(/[^\d]/g, ''));
      if (Number.isFinite(parsedCount) && parsedCount > 0) {
        hasChildren = true;
        childrenCount = Math.min(30, parsedCount);
      } else if (/^(co|có|yes|true|x)$/i.test(rawChildVal)) {
        hasChildren = true;
        childrenCount = 1;
      }
    }

    const phoneParsed = normalizePhoneText(getCell('phone'));
    if (phoneParsed.warning) warnings.push(phoneParsed.warning);

    const rawVisaSym = cleanSpaces(getCell('visa_symbol'))
      .toUpperCase()
      .replace(/^DT([1-4])$/, 'ĐT$1')
      .replace(/^LD([12])$/, 'LĐ$1');
    const visaSymbol = validVisaSet.has(rawVisaSym) ? rawVisaSym : '';

    // Khớp địa bàn từ cột Khu vực -> Địa chỉ / Phường xã -> Tự tạo mới / Địa bàn mặc định
    const areaMatch = resolveAreaFromExcel({
      rawAreaName,
      rawAddress,
      rawWard: ward,
      areas,
      defaultAreaId,
      autoCreateAreas,
      canManageAreas,
    });

    if (!areaMatch.area) {
      cellErrors.area_name = rawAreaName
        ? `Chưa có địa bàn "${rawAreaName}" — bật "Tự động tạo địa bàn mới" hoặc chọn Địa bàn mặc định`
        : 'Thiếu Khu vực địa bàn (chọn Địa bàn mặc định hoặc điền cột Khu vực)';
    } else if (areaMatch.matchedBy === 'will_create') {
      warnings.push(`Sẽ tự tạo địa bàn mới: ${areaMatch.area.name}`);
    } else if (!accessibleAreaIds.has(Number(areaMatch.area.id))) {
      cellErrors.area_name = `Tài khoản không có quyền nhập vào "${areaMatch.area.name}"`;
    } else if (areaMatch.matchedBy === 'default' && rawAreaName) {
      warnings.push(`Gán vào địa bàn mặc định: ${areaMatch.area.name}`);
    }

    const fullAddress =
      rawAddress ||
      [accommodationName, roomNumber ? `Phòng ${roomNumber}` : '', ward, province, rawAreaName]
        .filter(Boolean)
        .join(', ');
    if (!fullAddress) {
      cellErrors.address = 'Thiếu Địa chỉ / Cơ sở lưu trú';
    }

    const residenceType = 'Tạm trú';
    const foreignerCategory =
      subjectType === 'foreigner'
        ? inferForeignerCategory({
            visa_symbol: visaSymbol,
            residence_type: residenceType,
            sponsor_name: accommodationName,
            stay_reason: entryPurpose,
            registration_date: regDateIso,
            expiry_date: expiryDateIso,
          })
        : '';

    let stayDuration = null;
    if (subjectType === 'foreigner') {
      stayDuration = computeForeignerStayDurationClient({
        system_entry_date: systemEntryDateIso,
        registration_date: regDateIso,
        actual_departure_date: actualDepParsed.iso || null,
        expected_stay_duration: expectedInfo.text,
        expiry_date: expiryDateIso,
        residence_status: 'Đang cư trú',
      });
    }

    const record = {
      rowNumber: item.excelRowNumber,
      subject_type: subjectType,
      full_name: fullName,
      dob: dobParsed.iso,
      gender,
      nationality: detected.nationality,
      id_type: subjectType === 'foreigner' ? 'Hộ chiếu' : 'CCCD',
      id_number: detected.idNumber,
      phone: phoneParsed.value,
      area_id: areaMatch.area?.id || null,
      area_name: areaMatch.area?.name || rawAreaName,
      address: fullAddress,
      residence_type: residenceType,
      residence_status: 'Đang cư trú',
      system_entry_date: systemEntryDateIso,
      registration_date: regDateIso,
      expiry_date: expiryDateIso,
      expected_stay_duration: expectedInfo.text,
      actual_departure_date: actualDepParsed.iso || '',
      checkout_by: checkoutBy,
      room_number: roomNumber,
      accommodation_name: accommodationName,
      sponsor_name: subjectType === 'foreigner' ? accommodationName : '',
      household_name: accommodationName,
      ward,
      province,
      entry_purpose: entryPurpose,
      stay_reason: entryPurpose,
      visa_symbol: visaSymbol,
      foreigner_category: foreignerCategory,
      has_children: hasChildren,
      children_count: childrenCount,
      children: [],
      notes,
    };

    const sharedVal = validateResidentRecord(
      {
        ...record,
        area_id: areaMatch.area?.id || (areaMatch.matchedBy === 'will_create' ? 'AUTO' : null),
      },
      {
        skipAreaCheck: Boolean(areaMatch.area),
        skipAddressCheck: Boolean(fullAddress),
      }
    );
    for (const iss of sharedVal.issues) {
      if (iss.severity === 'error') {
        if (!cellErrors[iss.field]) {
          cellErrors[iss.field] = iss.message;
        } else if (!cellErrors[iss.field].includes(iss.message)) {
          cellErrors[iss.field] = `${cellErrors[iss.field]}; ${iss.message}`;
        }
      } else if (!warnings.includes(iss.message)) {
        warnings.push(iss.message);
      }
    }

    const docKey = normalizeDocNumberKey(detected.idNumber);
    const personKey = makePersonCompositeKey(fullName, dobParsed.iso, detected.nationality);

    let duplicateInfo = null;
    if (docKey) {
      const dbExact = exactByDocKey[docKey] || exactByDocKey[detected.idNumber];
      if (dbExact) {
        duplicateInfo = {
          source: 'db',
          matchLevel: 'exact',
          reason: 'Trùng Số hộ chiếu / CCCD với hồ sơ trong CSDL',
          ...dbExact,
        };
      } else if (seenIdInFile.has(docKey)) {
        duplicateInfo = {
          source: 'file',
          matchLevel: 'exact',
          reason: 'Trùng Số hộ chiếu / CCCD giữa các dòng trong file Excel',
          firstRowNumber: seenIdInFile.get(docKey),
          canOverwrite: false,
        };
      } else {
        seenIdInFile.set(docKey, item.excelRowNumber);
      }
    }

    if (!duplicateInfo && personKey) {
      const dbSuspectedList = Array.isArray(suspectedByPersonKey[personKey])
        ? suspectedByPersonKey[personKey].filter(
            (m) => (m.id_number_norm || normalizeDocNumberKey(m.id_number)) !== docKey
          )
        : [];
      if (dbSuspectedList.length > 0) {
        const firstDb = dbSuspectedList[0];
        duplicateInfo = {
          source: 'db',
          matchLevel: 'suspected',
          reason: `Nghi ngờ trùng (cùng Họ tên + Ngày sinh + Quốc tịch, khác số giấy tờ: ${firstDb.id_number})`,
          matches: dbSuspectedList,
          ...firstDb,
          canOverwrite: false,
        };
      } else if (seenPersonInFile.has(personKey)) {
        const prevRow = seenPersonInFile.get(personKey);
        if (prevRow.docKey !== docKey) {
          duplicateInfo = {
            source: 'file',
            matchLevel: 'suspected',
            reason: `Nghi ngờ trùng dòng #${prevRow.rowNumber} trong file (cùng Họ tên + Ngày sinh + Quốc tịch, khác số giấy tờ: ${prevRow.idNumber})`,
            firstRowNumber: prevRow.rowNumber,
            firstIdNumber: prevRow.idNumber,
            canOverwrite: false,
          };
        }
      } else {
        seenPersonInFile.set(personKey, {
          rowNumber: item.excelRowNumber,
          docKey,
          idNumber: detected.idNumber,
        });
      }
    }

    const hasErrors = Object.keys(cellErrors).length > 0;
    const status = hasErrors
      ? 'error'
      : duplicateInfo
      ? duplicateInfo.matchLevel === 'suspected'
        ? 'suspected_duplicate'
        : 'duplicate'
      : 'valid';

    previewRows.push({
      rowNumber: item.excelRowNumber,
      subjectType,
      status,
      cellErrors,
      warnings,
      duplicateInfo,
      stayDuration,
      areaMatchedBy: areaMatch.matchedBy,
      rawAreaName,
      record,
    });
  }

  return previewRows;
}

function applyTextFormatToColumns(ws, colIndexes = [], totalRows = 300) {
  for (let r = 1; r <= totalRows; r++) {
    for (const c of colIndexes) {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (!ws[ref]) {
        ws[ref] = { t: 's', v: '', z: '@' };
      } else {
        ws[ref].t = 's';
        ws[ref].v = ws[ref].v !== undefined && ws[ref].v !== null ? String(ws[ref].v) : '';
        ws[ref].z = '@';
      }
    }
  }
}

export function downloadExcelTemplate(areas = []) {
  const wb = XLSX.utils.book_new();
  const sampleArea1 = areas[0]?.name || 'TDP 1';
  const sampleArea2 = areas[1]?.name || sampleArea1;

  const headers18 = TEMPLATE_18_COLUMNS.map((c) => c.label);
  const sampleRows = [
    [
      1,
      'Nguyễn Văn Minh',
      '15/04/1992',
      'Nam',
      'Việt Nam',
      '019092004512',
      '01/12/2026',
      '01/06/2027',
      '',
      '01/06/2027',
      'P.204',
      'Nhà trọ Xanh Lá',
      'Số 28 Đường Quyết Thắng',
      'Phường Quyết Thắng',
      'Thái Nguyên',
      1,
      '',
      sampleArea1,
    ],
    [
      2,
      'Kenji Takahashi',
      '27/03/1986',
      'Nam',
      'Nhật Bản',
      'TK8849201',
      '16/11/2026',
      '15/05/2027',
      '',
      '15/05/2027',
      'P.402',
      'Khách sạn Hoàng Gia Thái Nguyên',
      'Số 88 Đường Z115',
      'Phường Quyết Thắng',
      'Thái Nguyên',
      0,
      '',
      sampleArea2,
    ],
  ];

  const wsMain = XLSX.utils.aoa_to_sheet([headers18, ...sampleRows]);
  wsMain['!cols'] = [
    { wch: 7 },  // STT
    { wch: 24 }, // Họ và tên
    { wch: 13 }, // Ngày sinh
    { wch: 10 }, // Giới tính
    { wch: 14 }, // Quốc tịch
    { wch: 22 }, // Số hộ chiếu/CCCD
    { wch: 13 }, // Ngày đến
    { wch: 26 }, // Thời gian dự kiến
    { wch: 14 }, // Ngày đi thực tế
    { wch: 24 }, // Thời hạn được phép tạm trú
    { wch: 11 }, // Số phòng
    { wch: 26 }, // Cơ sở lưu trú
    { wch: 28 }, // Địa chỉ
    { wch: 20 }, // Phường/xã
    { wch: 16 }, // Tỉnh thành
    { wch: 18 }, // Số lượng trẻ em đi kèm
    { wch: 18 }, // Người checkout
    { wch: 16 }, // Khu vực
  ];
  // Định dạng Text (@) cho cột Số hộ chiếu/Số CCCD (index 5)
  applyTextFormatToColumns(wsMain, [5], 300);
  XLSX.utils.book_append_sheet(wb, wsMain, 'Danh_Sach_Cu_Tru');

  const refRows = [
    ['DANH MỤC THAM CHIẾU & HƯỚNG DẪN NHẬP FILE EXCEL', '', '', ''],
    ['', '', '', ''],
    ['1. DANH SÁCH KHU VỰC ĐỊA BÀN HIỆN CÓ TRONG HỆ THỐNG', '', '', ''],
    ['STT', 'Tên khu vực địa bàn', 'Mã địa bàn', 'Mô tả'],
  ];
  if (areas.length === 0) {
    refRows.push([1, 'TDP 1', 'TDP-1', 'Chưa có địa bàn trên hệ thống']);
  } else {
    areas.forEach((a, idx) => {
      refRows.push([idx + 1, a.name || '', a.code || '', a.description || '']);
    });
  }

  refRows.push(['', '', '', '']);
  refRows.push(['2. BẢNG 26 KÝ HIỆU THỊ THỰC THAM KHẢO (NG1 .. SQ)', '', '', '']);
  refRows.push(['Ký hiệu', 'Mô tả đối tượng', '', '']);
  VISA_SYMBOLS.forEach((sym) => {
    refRows.push([sym.code, sym.description, '', '']);
  });

  const wsRef = XLSX.utils.aoa_to_sheet(refRows);
  wsRef['!cols'] = [{ wch: 26 }, { wch: 56 }, { wch: 16 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(wb, wsRef, 'Danh_Muc_Tham_Chieu');

  XLSX.writeFile(wb, 'mau-nhap-cu-tru-chuan-quyet-thang.xlsx', { cellStyles: true });
}

export function exportErrorRowsToExcel(errorRows = []) {
  if (!errorRows || errorRows.length === 0) return;

  const exportCols = TEMPLATE_18_COLUMNS.filter((c) => c.key !== '_stt');
  const headers = ['Dòng Excel gốc', ...exportCols.map((d) => d.label), 'Chi tiết lỗi cần sửa'];
  const rows = errorRows.map((item) => {
    const r = item.record || {};
    const errText = Object.values(item.cellErrors || {}).join(' | ');
    const vals = exportCols.map((d) => {
      if (
        d.key === 'dob' ||
        d.key === 'registration_date' ||
        d.key === 'actual_departure_date' ||
        d.key === 'expiry_date'
      ) {
        return r[d.key] ? formatDate(r[d.key]) : '';
      }
      if (d.key === 'area_name') {
        return item.rawAreaName || r.area_name || '';
      }
      return r[d.key] ?? '';
    });
    return [item.rowNumber, ...vals, errText];
  });

  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map((_, idx) => ({ wch: idx === headers.length - 1 ? 48 : 20 }));
  applyTextFormatToColumns(ws, [5], rows.length);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dong_Loi_Can_Sua');
  XLSX.writeFile(wb, 'dong-loi-nhap-excel.xlsx', { cellStyles: true });
}

export function downloadCsltExcelTemplate(areas = []) {
  const wb = XLSX.utils.book_new();
  const sampleArea1 = areas[0]?.name || 'TDP 1';
  const sampleArea2 = areas[1]?.name || sampleArea1;

  const headers = [
    'STT',
    'Tên hộ / Cơ sở lưu trú',
    'Loại hình',
    'Khu vực địa bàn',
    'Địa chỉ chi tiết',
    'Họ tên chủ hộ / Người đại diện',
    'Số điện thoại',
    'Tổng số phòng',
    'Ghi chú',
  ];
  const sample = [
    [
      1,
      'Nhà nghỉ Thiên Minh',
      'Nhà nghỉ',
      sampleArea1,
      'Số nhà 657 đường Quang Trung, phường Quyết Thắng',
      'TRẦN THÁI SƠN',
      '0326666333',
      18,
      'Cơ sở kinh doanh lưu trú',
    ],
    [
      2,
      'Nhà trọ Sinh Viên Xanh',
      'Nhà trọ',
      sampleArea2,
      'Ngõ 120 đường Z115, phường Quyết Thắng',
      'NGUYỄN VĂN AN',
      '0912345678',
      24,
      '',
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, ...sample]);
  ws['!cols'] = [
    { wch: 8 },
    { wch: 30 },
    { wch: 20 },
    { wch: 18 },
    { wch: 42 },
    { wch: 26 },
    { wch: 16 },
    { wch: 15 },
    { wch: 28 },
  ];
  applyTextFormatToColumns(ws, [6], 300);
  XLSX.utils.book_append_sheet(wb, ws, 'Co_So_Luu_Tru');

  const refRows = [
    ['DANH MỤC THAM CHIẾU CƠ SỞ LƯU TRÚ & ĐỊA BÀN', '', '', ''],
    ['', '', '', ''],
    ['1. LOẠI HÌNH HỘ / CƠ SỞ LƯU TRÚ HỖ TRỢ', '', '', ''],
    ['Hộ gia đình', 'Nhà trọ', 'Khách sạn - Nhà nghỉ', 'Chung cư'],
    ['Ký túc xá', 'Căn hộ cho thuê', 'Bệnh viện', 'Cơ sở lưu trú khác'],
    ['', '', '', ''],
    ['2. DANH SÁCH KHU VỰC ĐỊA BÀN HIỆN CÓ', '', '', ''],
    ['STT', 'Tên khu vực địa bàn', 'Mã địa bàn', 'Mô tả'],
  ];
  if (areas.length === 0) {
    refRows.push([1, 'TDP 1', 'TDP-01', 'Chưa có địa bàn trên hệ thống']);
  } else {
    areas.forEach((a, idx) => {
      refRows.push([idx + 1, a.name || '', a.code || '', a.description || '']);
    });
  }
  const wsRef = XLSX.utils.aoa_to_sheet(refRows);
  wsRef['!cols'] = [{ wch: 18 }, { wch: 28 }, { wch: 22 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(wb, wsRef, 'Danh_Muc_Tham_Chieu');

  XLSX.writeFile(wb, 'mau-nhap-co-so-luu-tru-cslt.xlsx', { cellStyles: true });
}

export function exportCsltErrorRowsToExcel(errorRows = []) {
  if (!errorRows || errorRows.length === 0) return;

  const defs = TEMPLATE_CSLT_COLUMNS;
  const headers = ['Dòng Excel gốc', ...defs.map((d) => d.label), 'Chi tiết lỗi cần sửa'];
  const rows = errorRows.map((item) => {
    const r = item.record || {};
    const errText = Object.values(item.cellErrors || {}).join(' | ');
    const vals = defs.map((d) => {
      if (d.key === 'registered_date' || d.key === 'locked_date') {
        return r[d.key] ? formatDate(r[d.key]) : '';
      }
      return r[d.key] ?? '';
    });
    return [item.rowNumber, ...vals, errText];
  });

  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map((_, idx) => ({ wch: idx === headers.length - 1 ? 48 : 22 }));
  applyTextFormatToColumns(ws, [4], rows.length);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dong_Loi_CSLT');
  XLSX.writeFile(wb, 'dong-loi-nhap-excel-cslt.xlsx', { cellStyles: true });
}

export function validateAndBuildAreaPreviewRows({
  dataRows = [],
  columnMapping = {},
  duplicatesMap = {},
}) {
  const seenInFile = new Map();
  const previewRows = [];

  for (const item of dataRows) {
    const cells = item.cells || [];
    const getCell = (fieldKey) => {
      const colIdx = columnMapping[fieldKey];
      if (colIdx === undefined || colIdx === null || colIdx < 0) return undefined;
      return cells[colIdx];
    };

    const rawName = cleanSpaces(getCell('name'));
    const rawCode = cleanSpaces(getCell('code')).toUpperCase();
    const rawDesc = cleanSpaces(getCell('description'));
    const rawSort = cleanSpaces(getCell('sort_order'));

    if (!rawName && !rawCode && !rawDesc) continue;
    const rawNameNorm = stripVietnameseAccents(rawName);
    if (/^(nguoi thuc hien|nguoi lap|tong cong|ngay \d+ thang \d+)/.test(rawNameNorm)) continue;

    const cellErrors = {};
    const warnings = [];
    if (!rawName) {
      cellErrors.name = 'Thiếu Tên khu vực / địa bàn';
    }

    const nameKey = stripVietnameseAccents(rawName);
    let duplicateInfo = null;
    if (nameKey) {
      const dbMatch = duplicatesMap[nameKey];
      if (dbMatch) {
        duplicateInfo = { source: 'db', ...dbMatch };
      } else if (seenInFile.has(nameKey)) {
        duplicateInfo = {
          source: 'file',
          firstRowNumber: seenInFile.get(nameKey),
          canOverwrite: false,
        };
      } else {
        seenInFile.set(nameKey, item.excelRowNumber);
      }
    }

    const sortNum = rawSort && Number.isFinite(Number(rawSort)) && Number(rawSort) > 0
      ? Math.round(Number(rawSort))
      : undefined;
    if (!rawCode) {
      warnings.push('Tự động sinh mã địa bàn khi lưu');
    }

    const record = {
      rowNumber: item.excelRowNumber,
      name: rawName,
      code: rawCode,
      description: rawDesc,
      sort_order: sortNum,
    };

    const hasErrors = Object.keys(cellErrors).length > 0;
    const rowStatus = hasErrors ? 'error' : duplicateInfo ? 'duplicate' : 'valid';

    previewRows.push({
      rowNumber: item.excelRowNumber,
      status: rowStatus,
      cellErrors,
      warnings,
      duplicateInfo,
      record,
      rawCells: cells,
    });
  }

  return previewRows;
}

export function downloadAreasExcelTemplate() {
  const wb = XLSX.utils.book_new();
  const headers = ['STT', 'Tên khu vực / địa bàn', 'Mã địa bàn', 'Mô tả / Ghi chú'];
  const sample = [
    [1, 'Tổ dân phố 1', 'TDP-01', 'Khu vực trung tâm phường'],
    [2, 'Tổ dân phố 2', 'TDP-02', 'Khu vực dọc đường Quang Trung'],
    [3, 'Tổ dân phố 3', 'TDP-03', ''],
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, ...sample]);
  ws['!cols'] = [{ wch: 8 }, { wch: 30 }, { wch: 16 }, { wch: 42 }];
  applyTextFormatToColumns(ws, [2], 200);
  XLSX.utils.book_append_sheet(wb, ws, 'Khu_Vuc_Dia_Ban');
  XLSX.writeFile(wb, 'mau-nhap-khu-vuc-dia-ban.xlsx', { cellStyles: true });
}

export function exportAreasErrorRowsToExcel(errorRows = []) {
  if (!errorRows || errorRows.length === 0) return;

  const headers = ['Dòng Excel gốc', 'Tên khu vực / địa bàn', 'Mã địa bàn', 'Mô tả / Ghi chú', 'Chi tiết lỗi cần sửa'];
  const rows = errorRows.map((item) => {
    const r = item.record || {};
    const errText = Object.values(item.cellErrors || {}).join(' | ');
    return [item.rowNumber, r.name || '', r.code || '', r.description || '', errText];
  });

  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = [{ wch: 16 }, { wch: 30 }, { wch: 16 }, { wch: 36 }, { wch: 48 }];
  applyTextFormatToColumns(ws, [2], rows.length);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dong_Loi_Dia_Ban');
  XLSX.writeFile(wb, 'dong-loi-nhap-excel-dia-ban.xlsx', { cellStyles: true });
}

export function exportResidentsToXlsx(rows = [], filename = 'danh-sach-nhan-khau.xlsx') {
  const headers = [
    'STT',
    'Đối tượng',
    'Họ và tên',
    'Ngày sinh',
    'Giới tính',
    'Quốc tịch',
    'Loại giấy tờ',
    'Số CCCD / Hộ chiếu',
    'Số điện thoại',
    'Khu vực địa bàn',
    'Hộ / Cơ sở lưu trú',
    'Địa chỉ cư trú',
    'Loại cư trú',
    'Trạng thái cư trú',
    'Ngày nhập máy',
    'Ngày đến / ĐK',
    'Ngày hết hạn tạm trú',
    'Diện NNN',
    'Loại giấy tờ NNN',
    'Ký hiệu thị thực',
    'Số thị thực / TRC',
    'Hạn thị thực / TRC',
    'Số ngày cư trú (Từ Ngày nhập máy)',
    'Số ngày đã ở thực tế',
    'Tình trạng hạn',
    'Cảnh báo / Lỗi rà soát',
  ];

  const dataRows = (rows || []).map((r, idx) => [
    idx + 1,
    r.subject_type === 'foreigner' ? 'Người nước ngoài' : 'Công dân Việt Nam',
    r.full_name || '',
    r.dob ? formatDate(r.dob) : '',
    r.gender || '',
    r.nationality_display || r.nationality || '',
    r.id_type || '',
    r.id_number || '',
    r.phone || '',
    r.area || r.area_name || '',
    r.household_name || r.accommodation_name || '',
    r.address || '',
    r.residence_type || '',
    r.residence_status || '',
    r.system_entry_date ? formatDate(r.system_entry_date) : '',
    r.registration_date ? formatDate(r.registration_date) : '',
    r.expiry_date ? formatDate(r.expiry_date) : '',
    r.foreigner_category || '',
    r.entry_doc_type || '',
    r.visa_symbol || '',
    r.visa_number || '',
    r.visa_expiry_date ? formatDate(r.visa_expiry_date) : '',
    r.subject_type === 'foreigner' && r.stay_duration_days !== null && r.stay_duration_days !== undefined
      ? r.stay_duration_days
      : '',
    r.subject_type === 'foreigner' &&
    r.stay_duration_elapsed_days !== null &&
    r.stay_duration_elapsed_days !== undefined
      ? r.stay_duration_elapsed_days
      : '',
    r.validity_label || '',
    (r.validation_issues || []).map((i) => i.message).join(' | '),
  ]);

  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 18 },
    { wch: 24 },
    { wch: 13 },
    { wch: 10 },
    { wch: 16 },
    { wch: 14 },
    { wch: 20 },
    { wch: 15 },
    { wch: 20 },
    { wch: 26 },
    { wch: 30 },
    { wch: 13 },
    { wch: 15 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 12 },
    { wch: 16 },
    { wch: 14 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 16 },
    { wch: 24 },
    { wch: 40 },
  ];
  applyTextFormatToColumns(ws, [7, 8], dataRows.length + 1);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Danh_Sach_Nhan_Khau');
  XLSX.writeFile(wb, filename, { cellStyles: true });
}
