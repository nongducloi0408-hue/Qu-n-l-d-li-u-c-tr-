/**
 * Các hàm chuẩn hóa khóa đối chiếu dữ liệu dùng chung cho kiểm tra trùng lặp,
 * chuẩn hóa quốc tịch/giới tính và tối ưu truy vấn.
 */

export const COUNTRY_CANONICAL_MAP = {
  VNM: 'Việt Nam',
  VN: 'Việt Nam',
  VIETNAM: 'Việt Nam',
  'VIET NAM': 'Việt Nam',
  CHN: 'Trung Quốc',
  PRC: 'Trung Quốc',
  CHINA: 'Trung Quốc',
  'TRUNG QUOC': 'Trung Quốc',
  KOR: 'Hàn Quốc',
  KR: 'Hàn Quốc',
  'SOUTH KOREA': 'Hàn Quốc',
  'REPUBLIC OF KOREA': 'Hàn Quốc',
  KOREA: 'Hàn Quốc',
  'HAN QUOC': 'Hàn Quốc',
  JPN: 'Nhật Bản',
  JP: 'Nhật Bản',
  JAPAN: 'Nhật Bản',
  'NHAT BAN': 'Nhật Bản',
  TWN: 'Đài Loan',
  TW: 'Đài Loan',
  TAIWAN: 'Đài Loan',
  TAIPEI: 'Đài Loan',
  'DAI LOAN': 'Đài Loan',
  USA: 'Hoa Kỳ',
  US: 'Hoa Kỳ',
  AMERICA: 'Hoa Kỳ',
  'UNITED STATES': 'Hoa Kỳ',
  'HOA KY': 'Hoa Kỳ',
  GBR: 'Anh',
  UK: 'Anh',
  ENGLAND: 'Anh',
  'UNITED KINGDOM': 'Anh',
  ANH: 'Anh',
  FRA: 'Pháp',
  FR: 'Pháp',
  FRANCE: 'Pháp',
  PHAP: 'Pháp',
  DEU: 'Đức',
  DE: 'Đức',
  GERMANY: 'Đức',
  DUC: 'Đức',
  RUS: 'Nga',
  RU: 'Nga',
  RUSSIA: 'Nga',
  NGA: 'Nga',
  THA: 'Thái Lan',
  TH: 'Thái Lan',
  THAILAND: 'Thái Lan',
  'THAI LAN': 'Thái Lan',
  LAO: 'Lào',
  LA: 'Lào',
  LAOS: 'Lào',
  KHM: 'Campuchia',
  KH: 'Campuchia',
  CAMBODIA: 'Campuchia',
  CAMPUCHIA: 'Campuchia',
  IND: 'Ấn Độ',
  IN: 'Ấn Độ',
  INDIA: 'Ấn Độ',
  'AN DO': 'Ấn Độ',
  SGP: 'Singapore',
  SG: 'Singapore',
  SINGAPORE: 'Singapore',
  MYS: 'Malaysia',
  MALAYSIA: 'Malaysia',
  IDN: 'Indonesia',
  ID: 'Indonesia',
  INDONESIA: 'Indonesia',
  PHL: 'Philippines',
  PH: 'Philippines',
  PHILIPPINES: 'Philippines',
  AUS: 'Úc',
  AU: 'Úc',
  AUSTRALIA: 'Úc',
  UC: 'Úc',
  CAN: 'Canada',
  CA: 'Canada',
  CANADA: 'Canada',
  MMR: 'Myanmar',
  MM: 'Myanmar',
  MYANMAR: 'Myanmar',
  PRK: 'Triều Tiên',
  'NORTH KOREA': 'Triều Tiên',
  'TRIEU TIEN': 'Triều Tiên',
  ITA: 'Ý',
  ITALY: 'Ý',
  ESP: 'Tây Ban Nha',
  SPAIN: 'Tây Ban Nha',
  'TAY BAN NHA': 'Tây Ban Nha',
  NLD: 'Hà Lan',
  NETHERLANDS: 'Hà Lan',
  'HA LAN': 'Hà Lan',
  CHE: 'Thụy Sĩ',
  SWITZERLAND: 'Thụy Sĩ',
  'THUY SI': 'Thụy Sĩ',
  SWE: 'Thụy Điển',
  SWEDEN: 'Thụy Điển',
  'THUY DIEN': 'Thụy Điển',
  POL: 'Ba Lan',
  POLAND: 'Ba Lan',
  'BA LAN': 'Ba Lan',
  UKR: 'Ukraine',
  UKRAINE: 'Ukraine',
  UCRAINA: 'Ukraine',
  NZL: 'New Zealand',
  'NEW ZEALAND': 'New Zealand',
  PAK: 'Pakistan',
  PAKISTAN: 'Pakistan',
  BGD: 'Bangladesh',
  BANGLADESH: 'Bangladesh',
  NPL: 'Nepal',
  NEPAL: 'Nepal',
  LKA: 'Sri Lanka',
  'SRI LANKA': 'Sri Lanka',
};

export function cleanSpaces(val) {
  return String(val ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripDiacriticsUpper(str) {
  return String(str || '')
    .replace(/[\r\n\t]+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase();
}

/**
 * Chuẩn hóa Số hộ chiếu / Số CCCD làm khóa đối chiếu:
 * viết hoa, bỏ toàn bộ dấu, khoảng trắng và ký tự thừa.
 */
export function normalizeDocNumberKey(raw) {
  return stripDiacriticsUpper(raw).replace(/[^A-Z0-9]/g, '');
}

/**
 * Chuẩn hóa Họ tên làm khóa đối chiếu:
 * viết hoa không dấu, loại bỏ ký tự thừa và khoảng trắng dư.
 */
export function normalizeNameKey(raw) {
  return stripDiacriticsUpper(raw)
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chuẩn hóa chuỗi địa chỉ / tên cơ sở để so sánh không dấu, viết thường.
 */
export function normalizeTextKey(raw) {
  return normalizeNameKey(raw).toLowerCase();
}

/**
 * Chuẩn hóa Quốc tịch về dạng hiển thị chuẩn tiếng Việt (nếu khớp từ điển)
 * và gọn khoảng trắng.
 */
export function normalizeNationalityDisplay(raw) {
  const cleaned = cleanSpaces(raw);
  if (!cleaned) return '';

  // Phân biệt "Mỹ" (Hoa Kỳ) với mã "MY"
  if (/^m[ỹy]$/i.test(cleaned)) {
    return 'Hoa Kỳ';
  }
  const upperRaw = cleaned.toUpperCase();
  if (COUNTRY_CANONICAL_MAP[upperRaw]) {
    return COUNTRY_CANONICAL_MAP[upperRaw];
  }
  const noAccentKey = normalizeNameKey(cleaned);
  if (noAccentKey === 'MY' && /ỹ/i.test(cleaned)) {
    return 'Hoa Kỳ';
  }
  if (COUNTRY_CANONICAL_MAP[noAccentKey]) {
    return COUNTRY_CANONICAL_MAP[noAccentKey];
  }

  // Nếu người dùng nhập toàn chữ thường hoặc toàn chữ hoa dài > 3 ký tự -> Title Case gọn
  if (cleaned.length > 3 && (cleaned === cleaned.toLowerCase() || cleaned === cleaned.toUpperCase())) {
    return cleaned
      .toLowerCase()
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  return cleaned;
}

/**
 * Chuẩn hóa Quốc tịch thành khóa so sánh duy nhất (viết hoa không dấu, gộp từ đồng nghĩa).
 */
export function normalizeNationalityKey(raw) {
  const display = normalizeNationalityDisplay(raw);
  if (!display) return '';
  return normalizeNameKey(display);
}

/**
 * Chuẩn hóa Giới tính về 'Nam', 'Nữ', 'Khác' nếu nhận diện được; ngược lại giữ nguyên trimmed.
 */
export function normalizeGenderDisplay(raw) {
  const cleaned = cleanSpaces(raw);
  if (!cleaned) return '';
  const key = normalizeNameKey(cleaned);
  if (key === 'NAM' || key === 'M' || key === 'MALE') return 'Nam';
  if (key === 'NU' || key === 'F' || key === 'FEMALE') return 'Nữ';
  if (key === 'KHAC' || key === 'OTHER') return 'Khác';
  return cleaned;
}

/**
 * Tạo khóa định danh nghi ngờ trùng: Họ tên chuẩn hóa + Ngày sinh ISO + Quốc tịch chuẩn hóa.
 */
export function makePersonCompositeKey(fullName, dobIso, nationality) {
  const n = normalizeNameKey(fullName);
  const d = String(dobIso || '').slice(0, 10).trim();
  const nat = normalizeNationalityKey(nationality);
  if (!n || !d || !nat) return '';
  return `${n}||${d}||${nat}`;
}

/**
 * Chuẩn hóa SĐT để kiểm tra định dạng (loại bỏ khoảng trắng, chấm, gạch ngang, ngoặc).
 */
export function normalizePhoneRaw(raw) {
  const s = cleanSpaces(raw).replace(/[\s.\-()]/g, '');
  if (!s) return '';
  if (s.startsWith('+84') && s.length >= 11) {
    return `0${s.slice(3)}`;
  }
  return s;
}
