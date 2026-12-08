import * as XLSXNamespace from 'xlsx';

const fallbackKey = 'default';
const XLSX = XLSXNamespace?.read ? XLSXNamespace : XLSXNamespace[fallbackKey] || XLSXNamespace;
import {
  DECLARATION_STATUSES,
  ENTRY_DOC_TYPES,
  FOREIGNER_RESIDENCE_TYPES,
  RESIDENCE_STATUSES,
  RESIDENCE_TYPES,
  VISA_SYMBOLS,
  WORK_PERMIT_STATUSES,
  inferForeignerCategory,
} from './constants.js';
import { computeForeignerStayDurationClient, formatDate, getTodayIso } from './format.js';

export const VN_FIELD_DEFS = [
  { key: 'full_name', label: 'Họ và tên', required: true, aliases: ['ho va ten', 'ho ten', 'ten cong dan', 'full name', 'name'] },
  { key: 'dob', label: 'Ngày sinh', required: true, aliases: ['ngay sinh', 'sinh ngay', 'dob', 'date of birth'] },
  { key: 'gender', label: 'Giới tính', aliases: ['gioi tinh', 'gender', 'sex'] },
  { key: 'id_number', label: 'Số CCCD', required: true, textFormat: true, aliases: ['so cccd', 'cccd', 'cccd cmnd', 'cmnd', 'so dinh danh', 'so giay to'] },
  { key: 'hometown', label: 'Quê quán', aliases: ['que quan', 'nguyen quan', 'hometown'] },
  { key: 'permanent_address', label: 'Nơi thường trú gốc', aliases: ['noi thuong tru goc', 'noi thuong tru', 'thuong tru goc', 'ho khau thuong tru'] },
  { key: 'phone', label: 'Số điện thoại', textFormat: true, aliases: ['so dien thoai', 'sdt', 'dien thoai', 'phone'] },
  { key: 'occupation', label: 'Nghề nghiệp', aliases: ['nghe nghiep', 'cong viec', 'occupation'] },
  { key: 'residence_type', label: 'Loại cư trú', aliases: ['loai cu tru', 'loai hinh cu tru', 'hinh thuc cu tru', 'residence type'] },
  { key: 'area_name', label: 'Khu vực địa bàn', required: true, aliases: ['khu vuc dia ban', 'dia ban', 'khu vuc', 'to dan pho', 'area'] },
  { key: 'address', label: 'Địa chỉ hiện tại', required: true, aliases: ['dia chi hien tai', 'dia chi cu tru', 'dia chi', 'cho o hien tai', 'address'] },
  { key: 'relationship', label: 'Quan hệ chủ hộ', aliases: ['quan he chu ho', 'quan he', 'relationship'] },
  { key: 'stay_reason', label: 'Lý do tạm trú', aliases: ['ly do tam tru', 'ly do', 'muc dich', 'muc dich cu tru'] },
  { key: 'registration_date', label: 'Ngày đến', aliases: ['ngay den', 'ngay dang ky', 'ngay khai bao', 'registration date'] },
  { key: 'expiry_date', label: 'Ngày hết hạn', aliases: ['ngay het han', 'han cu tru', 'han tam tru', 'expiry date'] },
  { key: 'has_children', label: 'Có trẻ em ở cùng', aliases: ['co tre em o cung', 'co tre em', 'tre em o cung'] },
  { key: 'children_text', label: 'Thông tin/Quốc tịch trẻ em', aliases: ['thong tin quoc tich tre em', 'thong tin tre em', 'danh sach tre em', 'tre em'] },
  { key: 'household_name', label: 'Hộ / Cơ sở lưu trú', aliases: ['ho co so luu tru', 'co so luu tru', 'ten ho', 'ma ho'] },
  { key: 'residence_status', label: 'Trạng thái cư trú', aliases: ['trang thai cu tru', 'trang thai'] },
  { key: 'notes', label: 'Ghi chú', aliases: ['ghi chu', 'note', 'notes'] },
];

export const FOREIGNER_FIELD_DEFS = [
  { key: 'full_name', label: 'Họ và tên', required: true, aliases: ['ho va ten', 'ho ten', 'full name', 'name'] },
  { key: 'dob', label: 'Ngày sinh', required: true, aliases: ['ngay sinh', 'sinh ngay', 'dob', 'date of birth'] },
  { key: 'gender', label: 'Giới tính', aliases: ['gioi tinh', 'gender', 'sex'] },
  { key: 'nationality', label: 'Quốc tịch', required: true, aliases: ['quoc tich', 'nationality', 'country'] },
  { key: 'id_number', label: 'Số hộ chiếu', required: true, textFormat: true, aliases: ['so ho chieu', 'ho chieu', 'passport', 'passport no', 'so giay to'] },
  { key: 'entry_doc_type', label: 'Loại giấy tờ', aliases: ['loai giay to', 'loai giay to nhap canh', 'giay to cu tru'] },
  { key: 'visa_symbol', label: 'Ký hiệu thị thực', aliases: ['ky hieu thi thuc', 'ky hieu visa', 'ky hieu', 'visa symbol'] },
  { key: 'visa_number', label: 'Số thị thực/Thẻ tạm trú', textFormat: true, aliases: ['so thi thuc the tam tru', 'so thi thuc', 'so the tam tru', 'so visa', 'visa number'] },
  { key: 'visa_issue_date', label: 'Ngày cấp', aliases: ['ngay cap', 'issue date'] },
  { key: 'visa_expiry_date', label: 'Ngày hết hạn giấy tờ', aliases: ['ngay het han giay to', 'thoi han thi thuc', 'han thi thuc', 'han the tam tru', 'visa expiry'] },
  { key: 'entry_date', label: 'Ngày nhập cảnh', aliases: ['ngay nhap canh', 'entry date'] },
  { key: 'entry_port', label: 'Cửa khẩu', aliases: ['cua khau', 'cua khau nhap canh', 'entry port'] },
  { key: 'stay_reason', label: 'Mục đích', aliases: ['muc dich', 'ly do tam tru', 'muc dich nhap canh', 'stay reason'] },
  { key: 'sponsor_name', label: 'Cơ sở lưu trú/Bảo lãnh', aliases: ['co so luu tru bao lanh', 'co so bao lanh', 'nguoi bao lanh', 'co quan moi', 'sponsor'] },
  { key: 'area_name', label: 'Khu vực địa bàn', required: true, aliases: ['khu vuc dia ban', 'dia ban', 'khu vuc', 'to dan pho', 'area'] },
  { key: 'address', label: 'Địa chỉ lưu trú', required: true, aliases: ['dia chi luu tru', 'dia chi cu tru', 'dia chi', 'address'] },
  { key: 'phone', label: 'SĐT', textFormat: true, aliases: ['sdt', 'so dien thoai', 'dien thoai', 'phone'] },
  { key: 'registration_date', label: 'Ngày đến', aliases: ['ngay den', 'ngay dang ky', 'ngay khai bao', 'registration date'] },
  { key: 'expiry_date', label: 'Ngày hết hạn tạm trú', aliases: ['ngay het han tam tru', 'ngay het han', 'han tam tru', 'expiry date'] },
  { key: 'has_children', label: 'Có trẻ em ở cùng', aliases: ['co tre em o cung', 'co tre em', 'tre em o cung'] },
  { key: 'children_text', label: 'Thông tin/Quốc tịch trẻ em', aliases: ['thong tin quoc tich tre em', 'thong tin tre em', 'danh sach tre em', 'tre em'] },
  { key: 'passport_expiry_date', label: 'Hạn hộ chiếu', aliases: ['han ho chieu', 'ngay het han ho chieu', 'passport expiry'] },
  { key: 'residence_type', label: 'Loại cư trú', aliases: ['loai cu tru', 'loai hinh cu tru'] },
  { key: 'foreigner_category', label: 'Diện NNN', aliases: ['dien nnn', 'phan loai dien', 'dien'] },
  { key: 'work_permit_status', label: 'Giấy phép lao động', aliases: ['giay phep lao dong', 'gpld'] },
  { key: 'workplace', label: 'Nơi làm việc', aliases: ['noi lam viec', 'co quan cong ty'] },
  { key: 'declaration_status', label: 'Trạng thái khai báo', aliases: ['trang thai khai bao'] },
  { key: 'residence_status', label: 'Trạng thái cư trú', aliases: ['trang thai cu tru', 'trang thai'] },
  { key: 'notes', label: 'Ghi chú', aliases: ['ghi chu', 'note', 'notes'] },
];

export const TEMPLATE_VN_COLUMNS = VN_FIELD_DEFS.slice(0, 17);
export const TEMPLATE_FOREIGNER_COLUMNS = FOREIGNER_FIELD_DEFS.slice(0, 21);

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

  // Hỗ trợ Excel serial date number (ví dụ: 45650 hoặc "45650")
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

  // dd/mm/yyyy hoặc dd-mm-yyyy hoặc dd.mm.yyyy
  const viMatch = raw.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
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

function normalizeIdNumberText(rawVal, subjectType) {
  if (rawVal === null || rawVal === undefined || rawVal === '') {
    return { value: '', warning: '', error: '' };
  }
  let s = String(rawVal).trim().replace(/\s+/g, '').toUpperCase();
  if (subjectType === 'vietnamese') {
    if (/^\d+$/.test(s) && s.length === 11) {
      s = `0${s}`;
      return {
        value: s,
        warning: 'Excel làm mất số 0 đầu — đã tự bổ sung về đủ 12 số CCCD',
        error: '',
      };
    }
    if (/^\d+$/.test(s) && s.length < 9) {
      return {
        value: s,
        warning: '',
        error: `Số CCCD/CMND "${s}" bị thiếu ký tự (cần 12 số CCCD hoặc 9 số CMND).`,
      };
    }
    if (/^\d+$/.test(s) && s.length !== 9 && s.length !== 12) {
      return {
        value: s,
        warning: '',
        error: `Số CCCD "${s}" có ${s.length} chữ số (chuẩn phải đủ 12 số).`,
      };
    }
  }
  return { value: s, warning: '', error: '' };
}

function normalizeGenderValue(rawVal) {
  const s = stripVietnameseAccents(rawVal);
  if (!s) return 'Nam';
  if (s === 'nam' || s === 'm' || s === 'male') return 'Nam';
  if (s === 'nu' || s === 'f' || s === 'female') return 'Nữ';
  if (s === 'khac' || s === 'other') return 'Khác';
  return cleanSpaces(rawVal);
}

function normalizeVisaSymbolClient(rawVal) {
  const s = cleanSpaces(rawVal).toUpperCase();
  if (!s) return '';
  return s.replace(/^DT([1-4])$/, 'ĐT$1').replace(/^LD([12])$/, 'LĐ$1');
}

function parseChildrenInput(hasChildrenRaw, childrenTextRaw, defaultNationality) {
  const text = cleanSpaces(childrenTextRaw);
  const flagNorm = stripVietnameseAccents(hasChildrenRaw);
  const hasFlag =
    Boolean(text) ||
    ['co', '1', 'true', 'yes', 'x', 'y'].includes(flagNorm);

  if (!hasFlag) {
    return { has_children: false, children_count: 0, children: [], error: '' };
  }

  if (!text) {
    return { has_children: true, children_count: 0, children: [], error: '' };
  }

  const parts = text
    .split(/[;|]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const children = [];
  for (const part of parts) {
    const tokens = part.split(/\s+-\s+|\s*,\s*/).map((t) => t.trim()).filter(Boolean);
    const fullName = tokens[0] || part;
    let dob = '';
    let gender = 'Nam';
    let nationality = defaultNationality || '';
    let relationshipNote = 'Con';

    for (let i = 1; i < tokens.length; i++) {
      const tk = tokens[i];
      const dRes = normalizeExcelDate(tk);
      if (dRes.iso) {
        dob = dRes.iso;
        continue;
      }
      const normTk = stripVietnameseAccents(tk);
      if (normTk === 'nam' || normTk === 'nu') {
        gender = normTk === 'nu' ? 'Nữ' : 'Nam';
        continue;
      }
      if (/^qt[:\s]/i.test(tk)) {
        nationality = tk.replace(/^qt[:\s]+/i, '').trim();
        continue;
      }
      if (i === tokens.length - 1 && !nationality) {
        nationality = tk;
      } else if (!nationality || nationality === defaultNationality) {
        nationality = tk;
      } else {
        relationshipNote = tk;
      }
    }

    children.push({
      full_name: fullName,
      dob,
      age: '',
      gender,
      nationality: nationality || defaultNationality || '',
      relationship_note: relationshipNote,
    });
  }

  return {
    has_children: true,
    children_count: children.length,
    children,
    error: '',
  };
}

export function detectSheetSubjectType(sheetName = '', headers = []) {
  const cleanName = stripVietnameseAccents(sheetName);
  if (cleanName.includes('nuoc ngoai') || cleanName.includes('foreigner') || cleanName.includes('nnn')) {
    return 'foreigner';
  }
  if (cleanName.includes('viet nam') || cleanName.includes('cong dan') || cleanName.includes('vietnamese')) {
    return 'vietnamese';
  }
  const joinedHeaders = headers.map(stripVietnameseAccents).join(' ');
  if (
    joinedHeaders.includes('ho chieu') ||
    joinedHeaders.includes('passport') ||
    joinedHeaders.includes('quoc tich') ||
    joinedHeaders.includes('ky hieu thi thuc')
  ) {
    return 'foreigner';
  }
  return 'vietnamese';
}

export function autoMapColumns(headers = [], subjectType = 'vietnamese') {
  const defs = subjectType === 'foreigner' ? FOREIGNER_FIELD_DEFS : VN_FIELD_DEFS;
  const mapping = {};
  const usedCols = new Set();

  for (const def of defs) {
    const labelNorm = stripVietnameseAccents(def.label);
    let matchedIdx = -1;

    // Ưu tiên khớp chính xác tiêu đề chuẩn trước
    matchedIdx = headers.findIndex((h, idx) => !usedCols.has(idx) && stripVietnameseAccents(h) === labelNorm);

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

export function validateAndBuildPreviewRows({
  rawRows = [],
  columnMapping = {},
  subjectType = 'vietnamese',
  areas = [],
  user = null,
  duplicatesMap = {},
}) {
  const validVisaSet = new Set(VISA_SYMBOLS.map((s) => s.code));
  const areaByNorm = new Map();
  const accessibleAreaIds = new Set();

  for (const a of areas) {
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
    const idParsed = normalizeIdNumberText(getCell('id_number'), subjectType);
    if (!idParsed.value) {
      cellErrors.id_number = subjectType === 'foreigner' ? 'Thiếu Số hộ chiếu' : 'Thiếu Số CCCD';
    } else if (idParsed.error) {
      cellErrors.id_number = idParsed.error;
    }
    if (idParsed.warning) warnings.push(idParsed.warning);

    const phoneParsed = normalizePhoneText(getCell('phone'));
    if (phoneParsed.warning) warnings.push(phoneParsed.warning);

    const rawAreaName = cleanSpaces(getCell('area_name'));
    const matchedArea = areaByNorm.get(stripVietnameseAccents(rawAreaName)) || null;
    if (!rawAreaName) {
      cellErrors.area_name = 'Thiếu Khu vực địa bàn';
    } else if (!matchedArea) {
      cellErrors.area_name = `Địa bàn "${rawAreaName}" không khớp danh mục`;
    } else if (!accessibleAreaIds.has(Number(matchedArea.id))) {
      cellErrors.area_name = `Tài khoản không có quyền nhập vào "${matchedArea.name}"`;
    }

    const address = cleanSpaces(getCell('address'));
    if (!address) {
      cellErrors.address = 'Thiếu Địa chỉ hiện tại / lưu trú';
    }

    const regParsed = normalizeExcelDate(getCell('registration_date'));
    if (!regParsed.valid) {
      cellErrors.registration_date = `Ngày đến "${regParsed.raw}" sai định dạng`;
    }

    const expiryParsed = normalizeExcelDate(getCell('expiry_date'));
    if (!expiryParsed.valid) {
      cellErrors.expiry_date = `Ngày hết hạn "${expiryParsed.raw}" sai định dạng`;
    }

    let residenceType = cleanSpaces(getCell('residence_type'));
    if (!residenceType) {
      residenceType = 'Tạm trú';
    } else {
      const allowedTypes = subjectType === 'foreigner' ? FOREIGNER_RESIDENCE_TYPES : RESIDENCE_TYPES;
      const foundType = allowedTypes.find(
        (t) => stripVietnameseAccents(t) === stripVietnameseAccents(residenceType)
      );
      if (foundType) {
        residenceType = foundType;
      } else if (subjectType === 'foreigner' && stripVietnameseAccents(residenceType) === 'thuong tru') {
        cellErrors.residence_type = 'Người nước ngoài chỉ chọn Tạm trú hoặc Lưu trú';
      } else {
        cellErrors.residence_type = `Loại cư trú "${residenceType}" không hợp lệ`;
      }
    }

    let residenceStatus = cleanSpaces(getCell('residence_status')) || 'Đang cư trú';
    const foundResStatus = RESIDENCE_STATUSES.find(
      (s) => stripVietnameseAccents(s) === stripVietnameseAccents(residenceStatus)
    );
    if (foundResStatus) residenceStatus = foundResStatus;

    let nationality = subjectType === 'foreigner' ? cleanSpaces(getCell('nationality')) : 'Việt Nam';
    let entryDocType = '';
    let visaSymbol = '';
    let visaNumber = '';
    let visaIssueParsed = { iso: '', valid: true };
    let visaExpParsed = { iso: '', valid: true };
    let passportExpParsed = { iso: '', valid: true };
    let entryDateParsed = { iso: '', valid: true };
    let entryPort = '';
    let sponsorName = '';
    let workPermitStatus = '';
    let foreignerCategory = '';
    let declarationStatus = 'Đã khai báo';

    if (subjectType === 'foreigner') {
      if (!nationality) {
        cellErrors.nationality = 'Thiếu Quốc tịch';
      }

      const rawDoc = cleanSpaces(getCell('entry_doc_type'));
      if (rawDoc) {
        const matchedDoc = ENTRY_DOC_TYPES.find(
          (d) => stripVietnameseAccents(d) === stripVietnameseAccents(rawDoc)
        );
        if (matchedDoc) entryDocType = matchedDoc;
        else cellErrors.entry_doc_type = `Loại giấy tờ "${rawDoc}" không khớp (Thẻ tạm trú / Thị thực / Miễn thị thực)`;
      }

      visaSymbol = normalizeVisaSymbolClient(getCell('visa_symbol'));
      if (visaSymbol && !validVisaSet.has(visaSymbol)) {
        cellErrors.visa_symbol = `Ký hiệu thị thực "${visaSymbol}" không nằm trong 26 ký hiệu chuẩn`;
      }

      visaNumber = cleanSpaces(getCell('visa_number')).toUpperCase();

      visaIssueParsed = normalizeExcelDate(getCell('visa_issue_date'));
      if (!visaIssueParsed.valid) {
        cellErrors.visa_issue_date = `Ngày cấp "${visaIssueParsed.raw}" sai định dạng`;
      }

      visaExpParsed = normalizeExcelDate(getCell('visa_expiry_date'));
      if (!visaExpParsed.valid) {
        cellErrors.visa_expiry_date = `Ngày hết hạn giấy tờ "${visaExpParsed.raw}" sai định dạng`;
      }

      passportExpParsed = normalizeExcelDate(getCell('passport_expiry_date'));
      if (!passportExpParsed.valid) {
        cellErrors.passport_expiry_date = `Hạn hộ chiếu "${passportExpParsed.raw}" sai định dạng`;
      }

      entryDateParsed = normalizeExcelDate(getCell('entry_date'));
      if (!entryDateParsed.valid) {
        cellErrors.entry_date = `Ngày nhập cảnh "${entryDateParsed.raw}" sai định dạng`;
      }

      entryPort = cleanSpaces(getCell('entry_port'));
      sponsorName = cleanSpaces(getCell('sponsor_name'));

      const rawWp = cleanSpaces(getCell('work_permit_status'));
      if (rawWp) {
        const matchedWp = WORK_PERMIT_STATUSES.find(
          (w) => stripVietnameseAccents(w) === stripVietnameseAccents(rawWp)
        );
        if (matchedWp) workPermitStatus = matchedWp;
      }

      const rawDecl = cleanSpaces(getCell('declaration_status'));
      if (rawDecl) {
        const matchedDecl = DECLARATION_STATUSES.find(
          (d) => stripVietnameseAccents(d) === stripVietnameseAccents(rawDecl)
        );
        if (matchedDecl) declarationStatus = matchedDecl;
      }

      foreignerCategory = cleanSpaces(getCell('foreigner_category')) || inferForeignerCategory({
        entry_doc_type: entryDocType,
        visa_symbol: visaSymbol,
        residence_type: residenceType,
        sponsor_name: sponsorName,
        stay_reason: cleanSpaces(getCell('stay_reason')),
      });
    }

    const childrenParsed = parseChildrenInput(
      getCell('has_children'),
      getCell('children_text'),
      nationality
    );

    const record = {
      rowNumber: item.excelRowNumber,
      subject_type: subjectType,
      full_name: fullName,
      dob: dobParsed.iso,
      gender,
      id_type: subjectType === 'foreigner' ? 'Hộ chiếu' : 'CCCD',
      id_number: idParsed.value,
      phone: phoneParsed.value,
      area_id: matchedArea ? matchedArea.id : null,
      area_name: matchedArea ? matchedArea.name : rawAreaName,
      address,
      residence_type: residenceType,
      residence_status: residenceStatus,
      registration_date: regParsed.iso || getTodayIso(),
      expiry_date: expiryParsed.iso || '',
      hometown: subjectType === 'vietnamese' ? cleanSpaces(getCell('hometown')) : '',
      permanent_address: subjectType === 'vietnamese' ? cleanSpaces(getCell('permanent_address')) : '',
      occupation: cleanSpaces(getCell('occupation')),
      relationship: subjectType === 'vietnamese' ? cleanSpaces(getCell('relationship')) || 'Thành viên' : 'Khách lưu trú',
      stay_reason: cleanSpaces(getCell('stay_reason')),
      household_name: cleanSpaces(getCell('household_name')),
      nationality,
      passport_expiry_date: passportExpParsed.iso || '',
      entry_doc_type: entryDocType,
      visa_symbol: visaSymbol,
      visa_number: visaNumber,
      visa_issue_date: visaIssueParsed.iso || '',
      visa_expiry_date: visaExpParsed.iso || '',
      entry_date: entryDateParsed.iso || '',
      entry_port: entryPort,
      sponsor_name: sponsorName,
      work_permit_status: workPermitStatus,
      declaration_status: declarationStatus,
      foreigner_category: foreignerCategory,
      has_children: childrenParsed.has_children,
      children_count: childrenParsed.children_count,
      children: childrenParsed.children,
      children_text: cleanSpaces(getCell('children_text')),
      notes: cleanSpaces(getCell('notes')),
    };

    const stayDuration =
      subjectType === 'foreigner'
        ? computeForeignerStayDurationClient({
            registration_date: record.registration_date,
            entry_date: record.entry_date,
            expiry_date: record.expiry_date,
            residence_status: record.residence_status,
          })
        : null;

    let duplicateInfo = null;
    if (idParsed.value) {
      if (duplicatesMap[idParsed.value]) {
        duplicateInfo = {
          source: 'db',
          ...duplicatesMap[idParsed.value],
        };
      } else if (seenIdInFile.has(idParsed.value)) {
        duplicateInfo = {
          source: 'file',
          firstRowNumber: seenIdInFile.get(idParsed.value),
          canOverwrite: false,
        };
      } else {
        seenIdInFile.set(idParsed.value, item.excelRowNumber);
      }
    }

    const hasErrors = Object.keys(cellErrors).length > 0;
    const status = hasErrors ? 'error' : duplicateInfo ? 'duplicate' : 'valid';

    previewRows.push({
      rowNumber: item.excelRowNumber,
      status,
      cellErrors,
      warnings,
      duplicateInfo,
      stayDuration,
      record,
      rawCells: cells,
    });
  }

  return previewRows;
}

function applyTextFormatToColumns(ws, colIndexes = [], totalRows = 200) {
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
  const sampleArea1 = areas[0]?.name || 'Tổ dân phố 1';
  const sampleArea2 = areas[1]?.name || sampleArea1;

  // Sheet 1: Cong_Dan_Viet_Nam
  const vnHeaders = TEMPLATE_VN_COLUMNS.map((c) => c.label);
  const vnSample = [
    [
      'Nguyễn Văn Minh',
      '15/04/1992',
      'Nam',
      '019092004512',
      'Phường Quyết Thắng, TP. Thái Nguyên',
      'Số 12 Ngõ 45 Đường Quyết Thắng, TP. Thái Nguyên',
      '0912345678',
      'Kỹ sư cơ khí',
      'Tạm trú',
      sampleArea1,
      'Số 28 Đường Quyết Thắng',
      'Người thuê trọ',
      'Thuê trọ đi làm',
      '01/12/2026',
      '01/06/2027',
      'Có',
      'Nguyễn Gia Bảo - 12/05/2018 - Nam - Việt Nam',
    ],
  ];
  const wsVn = XLSX.utils.aoa_to_sheet([vnHeaders, ...vnSample]);
  wsVn['!cols'] = [
    { wch: 24 }, { wch: 14 }, { wch: 10 }, { wch: 16 }, { wch: 28 }, { wch: 32 },
    { wch: 15 }, { wch: 18 }, { wch: 14 }, { wch: 20 }, { wch: 30 }, { wch: 16 },
    { wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 38 },
  ];
  // Định dạng Text (@) cho Số CCCD (col 3) & Số điện thoại (col 6)
  applyTextFormatToColumns(wsVn, [3, 6], 200);
  XLSX.utils.book_append_sheet(wb, wsVn, 'Cong_Dan_Viet_Nam');

  // Sheet 2: Nguoi_Nuoc_Ngoai
  const nnnHeaders = TEMPLATE_FOREIGNER_COLUMNS.map((c) => c.label);
  const nnnSample = [
    [
      'Kenji Takahashi',
      '27/03/1986',
      'Nam',
      'Nhật Bản',
      'TK8849201',
      'Thị thực',
      'LĐ2',
      'VN-LD2-90112',
      '10/11/2026',
      '10/11/2027',
      '15/11/2026',
      'Sân bay Nội Bài',
      'Chuyên gia chuyển giao công nghệ',
      'Công ty Cơ khí Phương Đông',
      sampleArea2,
      'Khách sạn Hoàng Gia Thái Nguyên, Đường Z115',
      '0905112200',
      '16/11/2026',
      '16/05/2027',
      'Không',
      '',
    ],
  ];
  const wsNnn = XLSX.utils.aoa_to_sheet([nnnHeaders, ...nnnSample]);
  wsNnn['!cols'] = [
    { wch: 24 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 16 }, { wch: 15 },
    { wch: 16 }, { wch: 20 }, { wch: 14 }, { wch: 18 }, { wch: 14 }, { wch: 20 },
    { wch: 28 }, { wch: 26 }, { wch: 20 }, { wch: 32 }, { wch: 15 }, { wch: 14 },
    { wch: 18 }, { wch: 16 }, { wch: 38 },
  ];
  // Định dạng Text (@) cho Số hộ chiếu (col 4), Số thị thực/Thẻ tạm trú (col 7), SĐT (col 16)
  applyTextFormatToColumns(wsNnn, [4, 7, 16], 200);
  XLSX.utils.book_append_sheet(wb, wsNnn, 'Nguoi_Nuoc_Ngoai');

  // Sheet 3: Danh_Muc_Tham_Chieu
  const refRows = [
    ['DANH MỤC THAM CHIẾU ĐỂ ĐIỀN FILE EXCEL CHUẨN', '', '', ''],
    ['', '', '', ''],
    ['1. DANH SÁCH KHU VỰC ĐỊA BÀN HIỆN CÓ TRONG HỆ THỐNG', '', '', ''],
    ['STT', 'Tên khu vực địa bàn (copy đúng tên này)', 'Mã địa bàn', 'Mô tả'],
  ];
  if (areas.length === 0) {
    refRows.push([1, 'Tổ dân phố 1', 'TDP-01', 'Chưa có địa bàn trên hệ thống']);
  } else {
    areas.forEach((a, idx) => {
      refRows.push([idx + 1, a.name || '', a.code || '', a.description || '']);
    });
  }

  refRows.push(['', '', '', '']);
  refRows.push(['2. BẢNG 26 KÝ HIỆU THỊ THỰC CHUẨN VIỆT NAM (NG1 .. SQ)', '', '', '']);
  refRows.push(['Ký hiệu', 'Mô tả đối tượng cấp thị thực', '', '']);
  VISA_SYMBOLS.forEach((sym) => {
    refRows.push([sym.code, sym.description, '', '']);
  });

  refRows.push(['', '', '', '']);
  refRows.push(['3. CÁC GIÁ TRỊ CHUẨN KHÁC & LƯU Ý NHẬP LIỆU', '', '', '']);
  refRows.push(['Loại cư trú (Việt Nam)', 'Thường trú | Tạm trú | Lưu trú', '', '']);
  refRows.push(['Loại cư trú (Người nước ngoài)', 'Tạm trú | Lưu trú', '', '']);
  refRows.push(['Loại giấy tờ (NNN)', 'Thẻ tạm trú | Thị thực | Miễn thị thực', '', '']);
  refRows.push(['Định dạng ngày tháng', 'dd/mm/yyyy (ví dụ: 06/12/2026) hoặc định dạng Date của Excel', '', '']);
  refRows.push(['Cột CCCD / Hộ chiếu / SĐT', 'Đã định dạng sẵn dạng Text (@) để giữ nguyên số 0 ở đầu', '', '']);
  refRows.push([
    'Cột Thông tin/Quốc tịch trẻ em',
    'Mẫu: Họ tên - dd/mm/yyyy - Giới tính - Quốc tịch (nhiều trẻ ngăn cách bằng dấu ; )',
    '',
    '',
  ]);

  const wsRef = XLSX.utils.aoa_to_sheet(refRows);
  wsRef['!cols'] = [{ wch: 28 }, { wch: 52 }, { wch: 18 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(wb, wsRef, 'Danh_Muc_Tham_Chieu');

  XLSX.writeFile(wb, 'mau-nhap-cu-tru-cong-an-quyet-thang.xlsx', { cellStyles: true });
}

export function exportErrorRowsToExcel(errorRows = [], subjectType = 'vietnamese') {
  if (!errorRows || errorRows.length === 0) return;

  const isForeigner = subjectType === 'foreigner';
  const defs = isForeigner ? TEMPLATE_FOREIGNER_COLUMNS : TEMPLATE_VN_COLUMNS;
  const headers = ['Dòng Excel gốc', ...defs.map((d) => d.label), 'Chi tiết lỗi cần sửa'];

  const rows = errorRows.map((item) => {
    const r = item.record || {};
    const errText = Object.values(item.cellErrors || {}).join(' | ');
    const vals = defs.map((d) => {
      if (d.key === 'dob' || d.key === 'registration_date' || d.key === 'expiry_date' || d.key === 'visa_issue_date' || d.key === 'visa_expiry_date' || d.key === 'entry_date') {
        return r[d.key] ? formatDate(r[d.key]) : '';
      }
      if (d.key === 'has_children') {
        return r.has_children ? 'Có' : 'Không';
      }
      return r[d.key] ?? '';
    });
    return [item.rowNumber, ...vals, errText];
  });

  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map((_, idx) => ({ wch: idx === headers.length - 1 ? 45 : 20 }));

  // Giữ định dạng Text (@) cho các cột CCCD / Hộ chiếu / SĐT / Số thị thực (cộng thêm 1 vì cột đầu là Dòng Excel gốc)
  const textCols = [];
  defs.forEach((d, idx) => {
    if (d.textFormat) textCols.push(idx + 1);
  });
  applyTextFormatToColumns(ws, textCols, rows.length);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    ws,
    isForeigner ? 'Dong_Loi_Nguoi_Nuoc_Ngoai' : 'Dong_Loi_Cong_Dan_VN'
  );
  XLSX.writeFile(wb, `dong-loi-nhap-excel-${isForeigner ? 'nnn' : 'vn'}.xlsx`, { cellStyles: true });
}
