import * as XLSXNamespace from 'xlsx';
import {
  VISA_SYMBOLS,
  inferForeignerCategory,
} from './constants.js';
import {
  classifyForeignerStayGroupClient,
  computeForeignerStayDurationClient,
  formatDate,
  getTodayIso,
} from './format.js';

const fallbackKey = 'default';
const XLSX = XLSXNamespace?.read ? XLSXNamespace : XLSXNamespace[fallbackKey] || XLSXNamespace;

/**
 * Thứ tự 15 cột chuẩn bắt buộc theo biểu mẫu thống nhất:
 * 1. Họ và tên | 2. Ngày sinh | 3. Giới tính | 4. Quốc tịch | 5. Số hộ chiếu/Số CCCD
 * 6. Ngày đến | 7. Thời gian dự kiến tạm trú tại CSLT | 8. Thời hạn được phép tạm trú
 * 9. Số phòng | 10. Cơ sở lưu trú | 11. Khu vực/địa chỉ | 12. Phường/xã
 * 13. Tỉnh thành | 14. Mục đích nhập cảnh | 15. Ghi chú
 */
export const STANDARD_15_FIELD_DEFS = [
  {
    key: 'full_name',
    label: 'Họ và tên',
    required: true,
    aliases: ['ho va ten', 'ho ten', 'ten khach', 'ten cong dan', 'full name', 'name'],
  },
  {
    key: 'dob',
    label: 'Ngày sinh',
    required: true,
    aliases: ['ngay sinh', 'sinh ngay', 'dob', 'date of birth'],
  },
  {
    key: 'gender',
    label: 'Giới tính',
    aliases: ['gioi tinh', 'gender', 'sex'],
  },
  {
    key: 'nationality',
    label: 'Quốc tịch',
    aliases: ['quoc tich', 'nationality', 'country'],
  },
  {
    key: 'id_number',
    label: 'Số hộ chiếu/Số CCCD',
    required: true,
    textFormat: true,
    aliases: [
      'so ho chieu so cccd',
      'so ho chieu cccd',
      'so cccd so ho chieu',
      'so ho chieu',
      'so cccd',
      'cccd',
      'ho chieu',
      'passport',
      'passport no',
      'so giay to',
    ],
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
      'thoi gian du kien',
      'expected stay',
    ],
  },
  {
    key: 'expiry_date',
    label: 'Thời hạn được phép tạm trú',
    aliases: [
      'thoi han duoc phep tam tru',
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
    aliases: ['so phong', 'phong', 'phong so', 'room', 'room number'],
  },
  {
    key: 'accommodation_name',
    label: 'Cơ sở lưu trú',
    aliases: ['co so luu tru', 'ten co so luu tru', 'cslt', 'nha tro', 'khach san', 'ho gia dinh'],
  },
  {
    key: 'area_address',
    label: 'Khu vực/địa chỉ',
    required: true,
    aliases: [
      'khu vuc dia chi',
      'khu vuc dia ban',
      'dia chi hien tai',
      'dia chi luu tru',
      'dia chi',
      'khu vuc',
      'dia ban',
      'to dan pho',
      'address',
    ],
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
    key: 'entry_purpose',
    label: 'Mục đích nhập cảnh',
    aliases: ['muc dich nhap canh', 'muc dich', 'ly do tam tru', 'ly do', 'stay reason', 'purpose'],
  },
  {
    key: 'notes',
    label: 'Ghi chú',
    aliases: ['ghi chu', 'note', 'notes'],
  },
  // Cột mở rộng tùy chọn nếu file có sẵn thêm SĐT / Ký hiệu thị thực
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

export const TEMPLATE_15_COLUMNS = STANDARD_15_FIELD_DEFS.filter((f) => !f.optionalExtra);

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
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function cleanSpaces(val) {
  return String(val ?? '')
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

  // Hỗ trợ Excel serial date number (ví dụ: 45650 hoặc "45650.5")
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

  // YYYY-MM-DD hoặc YYYY/MM/DD (có thể kèm HH:mm)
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

  // dd/mm/yyyy hoặc dd-mm-yyyy hoặc dd.mm.yyyy (kèm tùy chọn HH:mm hoặc HH:mm:ss)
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
  let s = String(rawVal).trim().replace(/[\s.\-]/g, '');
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
  const cleaned = cleanSpaces(rawVal);
  if (!cleaned) return '';
  const upper = cleaned.toUpperCase();
  if (ICAO_COUNTRY_VI[upper]) return ICAO_COUNTRY_VI[upper];
  const noAccentUpper = stripVietnameseAccents(cleaned).toUpperCase();
  if (ICAO_COUNTRY_VI[noAccentUpper]) return ICAO_COUNTRY_VI[noAccentUpper];
  return cleaned;
}

/**
 * Tự động phân loại Công dân Việt Nam / Người nước ngoài dựa vào Quốc tịch và Số hộ chiếu / CCCD.
 */
export function detectRowSubjectAndId(rawNationality, rawIdNumber) {
  const natNorm = stripVietnameseAccents(rawNationality);
  const normalizedNat = normalizeNationalityInput(rawNationality);
  const rawId = String(rawIdNumber ?? '').trim().replace(/\s+/g, '').toUpperCase();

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

  // Trường hợp Quốc tịch trống và số giấy tờ không phải CCCD VN (ví dụ có chữ cái như hộ chiếu)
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

/**
 * Phân tích cột "Thời gian dự kiến tạm trú tại CSLT" (số ngày, số tháng/năm hoặc khoảng ngày dd/mm/yyyy - dd/mm/yyyy).
 */
export function parseExpectedStayDurationInfo(rawExpected = '') {
  const text = cleanSpaces(rawExpected);
  if (!text) return { text: '', days: null, rangeEndIso: '' };

  // Khoảng ngày: "01/12/2026 - 15/12/2026" hoặc "01/12/2026 đến 15/12/2026"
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
      return { text, days, rangeStartIso: start.iso, rangeEndIso: end.iso };
    }
  }

  const norm = stripVietnameseAccents(text);
  const numDay = norm.match(/^(\d+)\s*(ngay|day|days)?$/);
  if (numDay) {
    return { text, days: Number(numDay[1]), rangeEndIso: '' };
  }
  const numMonth = norm.match(/(\d+)\s*(thang|month|months)/);
  if (numMonth) {
    return { text, days: Number(numMonth[1]) * 30, rangeEndIso: '' };
  }
  const numYear = norm.match(/(\d+)\s*(nam|year|years)/);
  if (numYear) {
    return { text, days: Number(numYear[1]) * 365, rangeEndIso: '' };
  }

  return { text, days: null, rangeEndIso: '' };
}

function addDaysIsoLocal(isoStr, days) {
  if (!isoStr || !Number.isFinite(days)) return '';
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

/**
 * Tự động khớp Khu vực/địa chỉ với danh sách địa bàn hệ thống (hỗ trợ khớp gần đúng & địa bàn mặc định).
 */
export function resolveAreaFromExcel(rawAreaAddr = '', rawWard = '', areas = [], defaultAreaId = '') {
  const areaNorm = stripVietnameseAccents(rawAreaAddr);
  const wardNorm = stripVietnameseAccents(rawWard);
  const combinedNorm = `${areaNorm} ${wardNorm}`.trim();

  // 1. Khớp chính xác theo tên hoặc mã địa bàn
  for (const a of areas) {
    const nNorm = stripVietnameseAccents(a.name);
    const cNorm = stripVietnameseAccents(a.code);
    if (areaNorm && (areaNorm === nNorm || (cNorm && areaNorm === cNorm))) {
      return { area: a, matchedBy: 'exact' };
    }
  }

  // 2. Khớp gần đúng: chuỗi Khu vực/địa chỉ (hoặc Phường/xã) chứa tên hoặc mã địa bàn (ưu tiên tên dài hơn trước)
  if (combinedNorm) {
    const sorted = [...areas].sort((a, b) => (b.name || '').length - (a.name || '').length);
    for (const a of sorted) {
      const nNorm = stripVietnameseAccents(a.name);
      const cNorm = stripVietnameseAccents(a.code);
      if (nNorm && combinedNorm.includes(nNorm)) {
        return { area: a, matchedBy: 'fuzzy' };
      }
      if (cNorm && combinedNorm.includes(cNorm)) {
        return { area: a, matchedBy: 'fuzzy' };
      }
    }

    // Thử khớp rút gọn (ví dụ "Tổ 1" <-> "Tổ dân phố 1", "Tòa D" <-> "Tòa D Tecco")
    const areaTokens = new Set(combinedNorm.split(' ').filter((t) => t.length >= 1));
    let bestArea = null;
    let bestScore = 0;
    for (const a of areas) {
      const nameTokens = stripVietnameseAccents(a.name).split(' ').filter(Boolean);
      if (nameTokens.length === 0) continue;
      let hit = 0;
      for (const tk of nameTokens) {
        if (areaTokens.has(tk)) hit++;
      }
      const ratio = hit / nameTokens.length;
      if (hit >= 2 && ratio >= 0.6 && ratio > bestScore) {
        bestScore = ratio;
        bestArea = a;
      }
    }
    if (bestArea) {
      return { area: bestArea, matchedBy: 'fuzzy' };
    }
  }

  // 3. Dùng địa bàn mặc định cho đợt nhập nếu cán bộ đã chọn
  if (defaultAreaId) {
    const def = areas.find((a) => String(a.id) === String(defaultAreaId));
    if (def) return { area: def, matchedBy: 'default' };
  }

  return { area: null, matchedBy: 'none' };
}

export function autoMap15Columns(headers = []) {
  const mapping = {};
  const usedCols = new Set();

  for (const def of STANDARD_15_FIELD_DEFS) {
    const labelNorm = stripVietnameseAccents(def.label);
    let matchedIdx = headers.findIndex(
      (h, idx) => !usedCols.has(idx) && stripVietnameseAccents(h) === labelNorm
    );

    if (matchedIdx === -1) {
      matchedIdx = headers.findIndex((h, idx) => {
        if (usedCols.has(idx)) return false;
        const hn = stripVietnameseAccents(h);
        if (!hn) return false;
        return def.aliases.some((alias) => hn === alias || hn.includes(alias) || alias.includes(hn));
      });
    }

    if (matchedIdx !== -1) {
      mapping[def.key] = matchedIdx;
      usedCols.add(matchedIdx);
    } else {
      mapping[def.key] = -1;
    }
  }

  // Fallback theo đúng thứ tự 15 cột chuẩn nếu file có đúng >= 14 cột mà chưa khớp hết tên tiêu đề
  const hasAnyMapped = Object.values(mapping).some((v) => v >= 0);
  if (!hasAnyMapped && headers.length >= 10) {
    TEMPLATE_15_COLUMNS.forEach((def, idx) => {
      if (idx < headers.length) mapping[def.key] = idx;
    });
  }

  return mapping;
}

export function readWorkbookInfo(arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: false, raw: true });
  const sheetNames = (wb.SheetNames || []).filter(
    (name) => stripVietnameseAccents(name) !== 'danh muc tham chieu'
  );
  const allSheets = {};

  for (const name of sheetNames.length > 0 ? sheetNames : wb.SheetNames || []) {
    const ws = wb.Sheets[name];
    const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    if (!matrix || matrix.length === 0) {
      allSheets[name] = { headers: [], rows: [] };
      continue;
    }
    const headers = (matrix[0] || []).map((h) => cleanSpaces(h));
    const dataRows = [];
    for (let r = 1; r < matrix.length; r++) {
      const rowArr = matrix[r] || [];
      const hasAnyValue = rowArr.some((cell) => cleanSpaces(cell) !== '');
      if (!hasAnyValue) continue;
      dataRows.push({
        excelRowNumber: r + 1,
        cells: rowArr,
      });
    }
    allSheets[name] = { headers, rows: dataRows };
  }

  return {
    sheetNames: Object.keys(allSheets),
    sheets: allSheets,
  };
}

export function validateAndBuildPreviewRows15({
  rawRows = [],
  columnMapping = {},
  areas = [],
  user = null,
  defaultAreaId = '',
  duplicatesMap = {},
}) {
  const validVisaSet = new Set(VISA_SYMBOLS.map((s) => s.code));
  const accessibleAreaIds = new Set();
  for (const a of areas) {
    if (
      user?.isAdmin ||
      user?.allowedAreas?.includes('ALL') ||
      (user?.allowedAreas || []).some((id) => Number(id) === Number(a.id))
    ) {
      accessibleAreaIds.add(Number(a.id));
    }
  }

  const seenIdInFile = new Map();
  const previewRows = [];

  for (const item of rawRows) {
    const cells = item.cells || [];
    const getCell = (fieldKey) => {
      const colIdx = columnMapping[fieldKey];
      if (colIdx === undefined || colIdx === null || colIdx < 0) return '';
      return cells[colIdx] ?? '';
    };

    const cellErrors = {};
    const warnings = [];

    const fullName = cleanSpaces(getCell('full_name'));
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

    const detected = detectRowSubjectAndId(getCell('nationality'), getCell('id_number'));
    const subjectType = detected.subjectType;
    if (detected.natError) cellErrors.nationality = detected.natError;
    if (detected.idError) cellErrors.id_number = detected.idError;
    if (detected.warning) warnings.push(detected.warning);

    const regParsed = normalizeExcelDate(getCell('registration_date'));
    if (!regParsed.valid) {
      cellErrors.registration_date = `Ngày đến "${regParsed.raw}" sai định dạng`;
    }

    const expiryParsed = normalizeExcelDate(getCell('expiry_date'));
    if (!expiryParsed.valid) {
      cellErrors.expiry_date = `Thời hạn tạm trú "${expiryParsed.raw}" sai định dạng`;
    }

    const expectedInfo = parseExpectedStayDurationInfo(getCell('expected_stay_duration'));
    const regDateIso = regParsed.iso || expectedInfo.rangeStartIso || getTodayIso();
    let expiryDateIso = expiryParsed.iso || expectedInfo.rangeEndIso || '';
    if (!expiryDateIso && expectedInfo.days !== null && regDateIso) {
      expiryDateIso = addDaysIsoLocal(regDateIso, expectedInfo.days);
    }

    const roomNumber = cleanSpaces(getCell('room_number'));
    const accommodationName = cleanSpaces(getCell('accommodation_name'));
    const rawAreaAddress = cleanSpaces(getCell('area_address'));
    const ward = cleanSpaces(getCell('ward'));
    const province = cleanSpaces(getCell('province'));
    const entryPurpose = cleanSpaces(getCell('entry_purpose'));
    const notes = cleanSpaces(getCell('notes'));

    const phoneParsed = normalizePhoneText(getCell('phone'));
    if (phoneParsed.warning) warnings.push(phoneParsed.warning);

    const rawVisaSym = cleanSpaces(getCell('visa_symbol')).toUpperCase().replace(/^DT([1-4])$/, 'ĐT$1').replace(/^LD([12])$/, 'LĐ$1');
    const visaSymbol = validVisaSet.has(rawVisaSym) ? rawVisaSym : '';

    // Khớp địa bàn từ cột Khu vực/địa chỉ -> Phường/xã -> Địa bàn mặc định
    const areaMatch = resolveAreaFromExcel(rawAreaAddress, ward, areas, defaultAreaId);
    if (!areaMatch.area) {
      cellErrors.area_address = rawAreaAddress
        ? `Không khớp "${rawAreaAddress}" với địa bàn nào — hãy chọn "Địa bàn mặc định" ở trên`
        : 'Thiếu Khu vực/địa chỉ (hoặc chưa chọn Địa bàn mặc định)';
    } else if (!accessibleAreaIds.has(Number(areaMatch.area.id))) {
      cellErrors.area_address = `Tài khoản không có quyền nhập vào "${areaMatch.area.name}"`;
    } else if (areaMatch.matchedBy === 'default' && rawAreaAddress) {
      warnings.push(`Gán vào địa bàn mặc định: ${areaMatch.area.name}`);
    }

    // Ghép địa chỉ lưu trú đầy đủ
    const fullAddress =
      rawAreaAddress ||
      [accommodationName, roomNumber ? `Phòng ${roomNumber}` : '', ward, province]
        .filter(Boolean)
        .join(', ');
    if (!fullAddress) {
      cellErrors.area_address = cellErrors.area_address || 'Thiếu Khu vực/địa chỉ';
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
        registration_date: regDateIso,
        expiry_date: expiryDateIso,
        residence_status: 'Đang cư trú',
      });
      if (!stayDuration && expectedInfo.days !== null) {
        const grp = classifyForeignerStayGroupClient(expectedInfo.days);
        stayDuration = {
          days: expectedInfo.days,
          ymd: { fullLabel: `${expectedInfo.days} ngày`, shortLabel: `${expectedInfo.days} ngày` },
          group: grp,
          startIso: regDateIso,
          endIso: expiryDateIso || regDateIso,
          usedToday: false,
        };
      }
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
      area_id: areaMatch.area ? areaMatch.area.id : null,
      area_name: areaMatch.area ? areaMatch.area.name : '',
      address: fullAddress,
      residence_type: residenceType,
      residence_status: 'Đang cư trú',
      registration_date: regDateIso,
      expiry_date: expiryDateIso,
      expected_stay_duration: expectedInfo.text,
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
      notes,
    };

    let duplicateInfo = null;
    if (detected.idNumber) {
      if (duplicatesMap[detected.idNumber]) {
        duplicateInfo = {
          source: 'db',
          ...duplicatesMap[detected.idNumber],
        };
      } else if (seenIdInFile.has(detected.idNumber)) {
        duplicateInfo = {
          source: 'file',
          firstRowNumber: seenIdInFile.get(detected.idNumber),
          canOverwrite: false,
        };
      } else {
        seenIdInFile.set(detected.idNumber, item.excelRowNumber);
      }
    }

    const hasErrors = Object.keys(cellErrors).length > 0;
    const status = hasErrors ? 'error' : duplicateInfo ? 'duplicate' : 'valid';

    previewRows.push({
      rowNumber: item.excelRowNumber,
      subjectType,
      status,
      cellErrors,
      warnings,
      duplicateInfo,
      stayDuration,
      expectedInfo,
      rawAreaAddress,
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

/**
 * Tải file Excel mẫu đúng 15 cột chuẩn + sheet Danh_Muc_Tham_Chieu.
 */
export function downloadExcelTemplate(areas = []) {
  const wb = XLSX.utils.book_new();
  const sampleArea1 = areas[0]?.name || 'Tổ dân phố 1';
  const sampleArea2 = areas[1]?.name || sampleArea1;

  const headers15 = TEMPLATE_15_COLUMNS.map((c) => c.label);
  const sampleRows = [
    [
      'Nguyễn Văn Minh',
      '15/04/1992',
      'Nam',
      'Việt Nam',
      '019092004512',
      '01/12/2026',
      '6 tháng',
      '01/06/2027',
      'P.204',
      'Nhà trọ Xanh Lá',
      `Số 28 Đường Quyết Thắng, ${sampleArea1}`,
      'Phường Quyết Thắng',
      'Thái Nguyên',
      'Thuê trọ đi làm',
      'Số CCCD bắt đầu bằng 0 giữ nguyên định dạng Text',
    ],
    [
      'Kenji Takahashi',
      '27/03/1986',
      'Nam',
      'Nhật Bản',
      'TK8849201',
      '16/11/2026',
      '180 ngày',
      '15/05/2027',
      'P.402',
      'Khách sạn Hoàng Gia Thái Nguyên',
      `Số 88 Đường Z115, ${sampleArea2}`,
      'Phường Quyết Thắng',
      'Thái Nguyên',
      'Chuyên gia chuyển giao công nghệ',
      'Tự động nhận diện là Người nước ngoài từ cột Quốc tịch',
    ],
  ];

  const wsMain = XLSX.utils.aoa_to_sheet([headers15, ...sampleRows]);
  wsMain['!cols'] = [
    { wch: 24 }, // 1. Họ và tên
    { wch: 13 }, // 2. Ngày sinh
    { wch: 11 }, // 3. Giới tính
    { wch: 15 }, // 4. Quốc tịch
    { wch: 22 }, // 5. Số hộ chiếu/Số CCCD
    { wch: 13 }, // 6. Ngày đến
    { wch: 28 }, // 7. Thời gian dự kiến tạm trú tại CSLT
    { wch: 24 }, // 8. Thời hạn được phép tạm trú
    { wch: 12 }, // 9. Số phòng
    { wch: 26 }, // 10. Cơ sở lưu trú
    { wch: 34 }, // 11. Khu vực/địa chỉ
    { wch: 20 }, // 12. Phường/xã
    { wch: 16 }, // 13. Tỉnh thành
    { wch: 26 }, // 14. Mục đích nhập cảnh
    { wch: 30 }, // 15. Ghi chú
  ];
  // Định dạng sẵn cột 5 (index 4: Số hộ chiếu/Số CCCD) dạng Text (@)
  applyTextFormatToColumns(wsMain, [4], 300);
  XLSX.utils.book_append_sheet(wb, wsMain, 'Danh_Sach_Cu_Tru');

  // Sheet 2: Danh_Muc_Tham_Chieu
  const refRows = [
    ['DANH MỤC THAM CHIẾU & HƯỚNG DẪN ĐIỀN BIỂU MẪU 15 CỘT', '', '', ''],
    ['', '', '', ''],
    ['1. DANH SÁCH KHU VỰC ĐỊA BÀN HIỆN CÓ TRONG HỆ THỐNG', '', '', ''],
    ['STT', 'Tên khu vực địa bàn', 'Mã địa bàn', 'Mô tả'],
  ];
  if (areas.length === 0) {
    refRows.push([1, 'Tổ dân phố 1', 'TDP-01', 'Chưa có địa bàn trên hệ thống']);
  } else {
    areas.forEach((a, idx) => {
      refRows.push([idx + 1, a.name || '', a.code || '', a.description || '']);
    });
  }

  refRows.push(['', '', '', '']);
  refRows.push(['2. QUY TẮC TỰ ĐỘNG PHÂN LOẠI (VIỆT NAM / NƯỚC NGOÀI)', '', '', '']);
  refRows.push([
    'Công dân Việt Nam',
    'Điền Quốc tịch là "Việt Nam" (hoặc để trống nếu Số giấy tờ là 12 chữ số CCCD)',
    '',
    '',
  ]);
  refRows.push([
    'Người nước ngoài',
    'Điền Quốc tịch nước ngoài (VD: Nhật Bản, Hàn Quốc, Trung Quốc, JPN, KOR...)',
    '',
    '',
  ]);
  refRows.push([
    'Cột Số hộ chiếu/Số CCCD',
    'Đã định dạng sẵn dạng Text (@) để Excel không làm mất số 0 ở đầu',
    '',
    '',
  ]);
  refRows.push([
    'Định dạng ngày tháng',
    'dd/mm/yyyy (hoặc dd/mm/yyyy HH:mm, hoặc kiểu Date của Excel)',
    '',
    '',
  ]);

  refRows.push(['', '', '', '']);
  refRows.push(['3. BẢNG 26 KÝ HIỆU THỊ THỰC THAM KHẢO (NG1 .. SQ)', '', '', '']);
  refRows.push(['Ký hiệu', 'Mô tả đối tượng', '', '']);
  VISA_SYMBOLS.forEach((sym) => {
    refRows.push([sym.code, sym.description, '', '']);
  });

  const wsRef = XLSX.utils.aoa_to_sheet(refRows);
  wsRef['!cols'] = [{ wch: 28 }, { wch: 56 }, { wch: 16 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(wb, wsRef, 'Danh_Muc_Tham_Chieu');

  XLSX.writeFile(wb, 'mau-nhap-cu-tru-15-cot-quyet-thang.xlsx', { cellStyles: true });
}

export function exportErrorRowsToExcel(errorRows = []) {
  if (!errorRows || errorRows.length === 0) return;

  const headers = ['Dòng Excel gốc', ...TEMPLATE_15_COLUMNS.map((d) => d.label), 'Chi tiết lỗi cần sửa'];
  const rows = errorRows.map((item) => {
    const r = item.record || {};
    const errText = Object.values(item.cellErrors || {}).join(' | ');
    const vals = TEMPLATE_15_COLUMNS.map((d) => {
      if (d.key === 'dob' || d.key === 'registration_date' || d.key === 'expiry_date') {
        return r[d.key] ? formatDate(r[d.key]) : '';
      }
      if (d.key === 'area_address') {
        return item.rawAreaAddress || r.address || '';
      }
      return r[d.key] ?? '';
    });
    return [item.rowNumber, ...vals, errText];
  });

  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map((_, idx) => ({ wch: idx === headers.length - 1 ? 48 : 20 }));
  // Cột 5 của biểu 15 cột nằm ở index 5 (sau cột Dòng Excel gốc)
  applyTextFormatToColumns(ws, [5], rows.length);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dong_Loi_Can_Sua');
  XLSX.writeFile(wb, 'dong-loi-nhap-excel-15-cot.xlsx', { cellStyles: true });
}
