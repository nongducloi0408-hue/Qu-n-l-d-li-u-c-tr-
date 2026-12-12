import {
  cleanSpaces,
  normalizeGenderDisplay,
  normalizeNationalityDisplay,
  normalizeNationalityKey,
  normalizePhoneRaw,
} from './normalization.js';

function getTodayIsoLocal() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDateStrict(val) {
  if (!val) return null;
  const raw = String(val).trim();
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
  if (y < 1850 || y > 2150 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function addDaysIso(isoStr, days) {
  if (!isoStr || !Number.isFinite(days)) return null;
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function calcAgeAt(dobIso, todayIso) {
  if (!dobIso) return null;
  const [dy, dm, dd] = dobIso.split('-').map(Number);
  const [ty, tm, td] = todayIso.split('-').map(Number);
  let age = ty - dy;
  if (tm < dm || (tm === dm && td < dd)) age--;
  return age;
}

/**
 * Trích xuất ngày đi dự kiến (ISO) từ trường expected_stay_duration nếu có thể phân tích được.
 */
export function resolveExpectedEndDateIso(expectedStayDuration, regIso) {
  const raw = cleanSpaces(expectedStayDuration);
  if (!raw) return null;

  const single = parseIsoDateStrict(raw);
  if (single) return single;

  const rangeMatch = raw.match(
    /(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4})\s*(?:-|–|to|den|đến)\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4})/i
  );
  if (rangeMatch) {
    const end = parseIsoDateStrict(rangeMatch[2]);
    if (end) return end;
  }

  if (regIso) {
    const norm = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const numDay = norm.match(/^(\d+)\s*(ngay|day|days)?$/);
    if (numDay) return addDaysIso(regIso, Number(numDay[1]));
    const numMonth = norm.match(/^(\d+)\s*(thang|month|months)$/);
    if (numMonth) return addDaysIso(regIso, Number(numMonth[1]) * 30);
    const numYear = norm.match(/^(\d+)\s*(nam|year|years)$/);
    if (numYear) return addDaysIso(regIso, Number(numYear[1]) * 365);
  }
  return null;
}

export function isValidPhoneNumber(raw) {
  const p = normalizePhoneRaw(raw);
  if (!p) return true;
  return /^(0[235789]\d{8}|02\d{9}|1[89]00\d{4,6}|\+[1-9]\d{7,14})$/.test(p);
}

/**
 * Bộ kiểm tra tính hợp lệ dùng chung cho Form nhập tay, Nhập Excel và Rà soát dữ liệu đang có.
 */
export function validateResidentRecord(record = {}, options = {}) {
  const { todayIso = getTodayIsoLocal(), skipAreaCheck = false, skipAddressCheck = false } = options;
  const issues = [];
  const addIssue = (code, field, severity, message) => {
    issues.push({ code, field, severity, message });
  };

  const subjectType = record.subject_type === 'foreigner' ? 'foreigner' : 'vietnamese';
  const fullName = cleanSpaces(record.full_name);
  if (!fullName) {
    addIssue('MISSING_NAME', 'full_name', 'error', 'Thiếu Họ và tên');
  }

  // 1. Kiểm tra Ngày sinh & Tuổi
  const rawDob = record.dob;
  const dobIso = parseIsoDateStrict(rawDob);
  if (!rawDob || !String(rawDob).trim()) {
    addIssue('MISSING_DOB', 'dob', 'error', 'Thiếu Ngày sinh');
  } else if (!dobIso) {
    addIssue('INVALID_DOB', 'dob', 'error', `Ngày sinh "${rawDob}" không hợp lệ`);
  } else if (dobIso > todayIso) {
    addIssue('FUTURE_DOB', 'dob', 'error', 'Ngày sinh nằm ở tương lai');
  } else {
    const age = calcAgeAt(dobIso, todayIso);
    if (age !== null && (age > 120 || age < 0)) {
      addIssue('UNREALISTIC_AGE', 'dob', 'error', `Tuổi bất hợp lý (${age} tuổi, vượt quá 120)`);
    }
  }

  // 2. Kiểm tra Số giấy tờ (CCCD VN / Hộ chiếu NNN)
  const rawId = String(record.id_number ?? '').trim();
  const idType = cleanSpaces(record.id_type);
  const noSpaceId = rawId.replace(/\s+/g, '');
  if (!rawId) {
    addIssue(
      'MISSING_ID_NUMBER',
      'id_number',
      'error',
      subjectType === 'foreigner' ? 'Thiếu Số hộ chiếu' : 'Thiếu Số CCCD'
    );
  } else if (subjectType === 'vietnamese') {
    if (idType.toUpperCase() === 'CMND' && /^\d{9}$/.test(noSpaceId)) {
      addIssue(
        'LEGACY_CMND',
        'id_number',
        'warning',
        'Đang dùng CMND 9 số — nên cập nhật sang CCCD 12 chữ số'
      );
    } else if (!/^\d{12}$/.test(noSpaceId)) {
      addIssue(
        'INVALID_CCCD',
        'id_number',
        'error',
        `Số CCCD Việt Nam phải đúng 12 chữ số (hiện có ${noSpaceId.length} ký tự)`
      );
    } else if (/\s/.test(rawId)) {
      addIssue(
        'UNNORMALIZED_DOC',
        'id_number',
        'warning',
        'Số CCCD có khoảng trắng thừa cần chuẩn hóa'
      );
    }
  } else {
    if (noSpaceId.length < 5) {
      addIssue(
        'INVALID_PASSPORT_SHORT',
        'id_number',
        'error',
        `Số hộ chiếu quá ngắn (${noSpaceId.length} < 5 ký tự)`
      );
    } else if (/[^A-Za-z0-9]/.test(noSpaceId)) {
      addIssue(
        'INVALID_PASSPORT_CHARS',
        'id_number',
        'error',
        'Số hộ chiếu chứa ký tự lạ (chỉ cho phép chữ cái không dấu và số)'
      );
    } else if (/\s/.test(rawId)) {
      addIssue(
        'UNNORMALIZED_DOC',
        'id_number',
        'warning',
        'Số hộ chiếu có khoảng trắng thừa cần chuẩn hóa'
      );
    }
  }

  // 3. Kiểm tra SĐT
  if (record.phone && !isValidPhoneNumber(record.phone)) {
    addIssue('INVALID_PHONE', 'phone', 'error', `Số điện thoại "${cleanSpaces(record.phone)}" không đúng chuẩn`);
  }
  if (record.sponsor_phone && !isValidPhoneNumber(record.sponsor_phone)) {
    addIssue(
      'INVALID_SPONSOR_PHONE',
      'sponsor_phone',
      'warning',
      `SĐT cơ sở/bảo lãnh "${cleanSpaces(record.sponsor_phone)}" không đúng chuẩn`
    );
  }

  // 4. Trường bắt buộc theo đối tượng & địa bàn
  if (!skipAreaCheck && !record.area_id) {
    addIssue('MISSING_AREA', 'area_id', 'error', 'Thiếu Khu vực địa bàn quản lý');
  }
  if (!skipAddressCheck && !cleanSpaces(record.address)) {
    addIssue('MISSING_ADDRESS', 'address', 'error', 'Thiếu Địa chỉ cư trú');
  }

  const rawNat = String(record.nationality ?? '');
  const trimmedNat = cleanSpaces(rawNat);
  if (subjectType === 'foreigner') {
    if (!trimmedNat) {
      addIssue('MISSING_FOREIGNER_NATIONALITY', 'nationality', 'error', 'Người nước ngoài thiếu Quốc tịch');
    } else if (normalizeNationalityKey(trimmedNat) === 'VIET NAM') {
      addIssue(
        'INVALID_FOREIGNER_NATIONALITY',
        'nationality',
        'error',
        'Hồ sơ Người nước ngoài nhưng Quốc tịch đang ghi Việt Nam'
      );
    } else {
      const canonicalNat = normalizeNationalityDisplay(rawNat);
      if (rawNat !== canonicalNat) {
        addIssue(
          'UNNORMALIZED_NATIONALITY',
          'nationality',
          'warning',
          `Quốc tịch chưa chuẩn hóa ("${trimmedNat}" → gợi ý "${canonicalNat}")`
        );
      }
    }
  }

  // 5. Chuẩn hóa giới tính
  const rawGender = String(record.gender ?? '');
  const cleanGender = cleanSpaces(rawGender);
  if (!cleanGender || !['Nam', 'Nữ', 'Khác'].includes(cleanGender)) {
    const suggested = normalizeGenderDisplay(cleanGender);
    addIssue(
      'UNNORMALIZED_GENDER',
      'gender',
      'warning',
      cleanGender
        ? `Giới tính "${cleanGender}" chưa chuẩn hóa${suggested && ['Nam', 'Nữ', 'Khác'].includes(suggested) ? ` (gợi ý "${suggested}")` : ''}`
        : 'Thiếu Giới tính (Nam / Nữ / Khác)'
    );
  }

  // 6. Logic thời gian
  const regIso = parseIsoDateStrict(record.registration_date);
  const expiryIso = parseIsoDateStrict(record.expiry_date);
  const entryIso = parseIsoDateStrict(record.entry_date);
  const visaIssueIso = parseIsoDateStrict(record.visa_issue_date);
  const visaExpiryIso = parseIsoDateStrict(record.visa_expiry_date);
  const passportExpiryIso = parseIsoDateStrict(record.passport_expiry_date);
  const actualDepIso = parseIsoDateStrict(record.actual_departure_date);
  const expectedEndIso = resolveExpectedEndDateIso(record.expected_stay_duration, regIso);

  if (dobIso && regIso && regIso < dobIso) {
    addIssue('ARRIVAL_BEFORE_DOB', 'registration_date', 'error', 'Ngày đến nhỏ hơn Ngày sinh');
  }
  if (dobIso && entryIso && entryIso < dobIso) {
    addIssue('ENTRY_BEFORE_DOB', 'entry_date', 'error', 'Ngày nhập cảnh nhỏ hơn Ngày sinh');
  }
  if (regIso && expiryIso && expiryIso < regIso) {
    addIssue('EXPIRY_BEFORE_ARRIVAL', 'expiry_date', 'error', 'Ngày hết hạn tạm trú nhỏ hơn Ngày đến');
  }
  if (regIso && expectedEndIso && expectedEndIso < regIso) {
    addIssue(
      'EXPECTED_DEPARTURE_BEFORE_ARRIVAL',
      'expected_stay_duration',
      'error',
      'Ngày đi dự kiến nhỏ hơn Ngày đến'
    );
  }
  if (visaIssueIso && visaExpiryIso && visaIssueIso > visaExpiryIso) {
    addIssue(
      'VISA_ISSUE_AFTER_EXPIRY',
      'visa_issue_date',
      'error',
      'Ngày cấp thẻ/thị thực lớn hơn Ngày hết hạn'
    );
  }
  if (regIso && actualDepIso && actualDepIso < regIso) {
    addIssue(
      'DEPARTURE_BEFORE_ARRIVAL',
      'actual_departure_date',
      'error',
      'Ngày đi thực tế nhỏ hơn Ngày đến'
    );
  }

  // 7. Cảnh báo lệch hạn
  if (subjectType === 'foreigner') {
    if (expiryIso && visaExpiryIso && expiryIso > visaExpiryIso) {
      addIssue(
        'STAY_EXCEEDS_VISA',
        'expiry_date',
        'warning',
        'Lệch hạn: Hạn tạm trú tại địa bàn vượt quá Hạn Thị thực / Thẻ tạm trú'
      );
    }
    if (expectedEndIso && expiryIso && expectedEndIso > expiryIso) {
      addIssue(
        'EXPECTED_EXCEEDS_PERMIT',
        'expected_stay_duration',
        'warning',
        'Lệch hạn: Thời gian dự kiến tạm trú tại CSLT vượt quá Thời hạn được phép tạm trú'
      );
    }
    if (expectedEndIso && visaExpiryIso && expectedEndIso > visaExpiryIso) {
      addIssue(
        'EXPECTED_EXCEEDS_VISA',
        'expected_stay_duration',
        'warning',
        'Lệch hạn: Thời gian dự kiến tạm trú tại CSLT vượt quá Hạn Thị thực / Thẻ tạm trú'
      );
    }
    if (expiryIso && passportExpiryIso && expiryIso > passportExpiryIso) {
      addIssue(
        'STAY_EXCEEDS_PASSPORT',
        'passport_expiry_date',
        'warning',
        'Lệch hạn: Thời hạn tạm trú vượt quá Ngày hết hạn Hộ chiếu'
      );
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  const cellErrors = {};
  const warnings = [];
  for (const iss of issues) {
    if (iss.severity === 'error') {
      cellErrors[iss.field] = cellErrors[iss.field] ? `${cellErrors[iss.field]}; ${iss.message}` : iss.message;
    } else {
      warnings.push(iss.message);
    }
  }

  return {
    issues,
    errorCount,
    warningCount,
    hasIssues: issues.length > 0,
    cellErrors,
    warnings,
  };
}

export function validateHouseholdRecord(record = {}, options = {}) {
  const { skipAreaCheck = false } = options;
  const issues = [];
  const addIssue = (code, field, severity, message) => {
    issues.push({ code, field, severity, message });
  };

  if (!cleanSpaces(record.name)) {
    addIssue('MISSING_HH_NAME', 'name', 'error', 'Thiếu Tên hộ / Cơ sở lưu trú');
  }
  if (!cleanSpaces(record.address)) {
    addIssue('MISSING_HH_ADDRESS', 'address', 'error', 'Thiếu Địa chỉ');
  }
  if (!skipAreaCheck && !record.area_id) {
    addIssue('MISSING_HH_AREA', 'area_id', 'error', 'Thiếu Khu vực địa bàn');
  }
  if (record.head_phone && !isValidPhoneNumber(record.head_phone)) {
    addIssue(
      'INVALID_PHONE',
      'head_phone',
      'error',
      `SĐT liên hệ "${cleanSpaces(record.head_phone)}" không đúng chuẩn`
    );
  }
  const regIso = parseIsoDateStrict(record.registered_date);
  const lockIso = parseIsoDateStrict(record.locked_date);
  if (regIso && lockIso && lockIso < regIso) {
    addIssue('LOCKED_BEFORE_REGISTERED', 'locked_date', 'error', 'Ngày khóa nhỏ hơn Ngày đăng ký');
  }

  return {
    issues,
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
    hasIssues: issues.length > 0,
  };
}
