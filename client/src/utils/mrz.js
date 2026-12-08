const COUNTRY_VI_MAP = {
  CHN: 'Trung Quốc',
  PRC: 'Trung Quốc',
  KOR: 'Hàn Quốc',
  PRK: 'Triều Tiên',
  JPN: 'Nhật Bản',
  TWN: 'Đài Loan',
  HKG: 'Hồng Kông',
  MAC: 'Ma Cao',
  USA: 'Hoa Kỳ',
  GBR: 'Anh',
  FRA: 'Pháp',
  DEU: 'Đức',
  D: 'Đức',
  RUS: 'Nga',
  THA: 'Thái Lan',
  LAO: 'Lào',
  KHM: 'Campuchia',
  IND: 'Ấn Độ',
  SGP: 'Singapore',
  MYS: 'Malaysia',
  IDN: 'Indonesia',
  PHL: 'Philippines',
  MMR: 'Myanmar',
  BRN: 'Brunei',
  TLS: 'Đông Timor',
  AUS: 'Úc',
  NZL: 'New Zealand',
  CAN: 'Canada',
  NLD: 'Hà Lan',
  ITA: 'Ý',
  ESP: 'Tây Ban Nha',
  PRT: 'Bồ Đào Nha',
  BEL: 'Bỉ',
  CHE: 'Thụy Sĩ',
  SWE: 'Thụy Điển',
  NOR: 'Na Uy',
  DNK: 'Đan Mạch',
  FIN: 'Phần Lan',
  AUT: 'Áo',
  POL: 'Ba Lan',
  CZE: 'Séc',
  HUN: 'Hungary',
  ROU: 'Romania',
  BGR: 'Bulgaria',
  UKR: 'Ukraina',
  BLR: 'Belarus',
  IRL: 'Ireland',
  GRC: 'Hy Lạp',
  TUR: 'Thổ Nhĩ Kỳ',
  ISR: 'Israel',
  ARE: 'UAE',
  SAU: 'Ả Rập Xê Út',
  QAT: 'Qatar',
  EGY: 'Ai Cập',
  ZAF: 'Nam Phi',
  NGA: 'Nigeria',
  BRA: 'Brazil',
  ARG: 'Argentina',
  MEX: 'Mexico',
  CHL: 'Chile',
  COL: 'Colombia',
  PER: 'Peru',
  CUB: 'Cuba',
  BGD: 'Bangladesh',
  PAK: 'Pakistan',
  LKA: 'Sri Lanka',
  NPL: 'Nepal',
  MNG: 'Mông Cổ',
  KAZ: 'Kazakhstan',
  UZB: 'Uzbekistan',
  VNM: 'Việt Nam',
};

function parseMrzYyMmDd(yyMmDd, mode = 'dob') {
  if (!/^\d{6}$/.test(yyMmDd || '')) return '';
  const yy = Number(yyMmDd.slice(0, 2));
  const mm = Number(yyMmDd.slice(2, 4));
  const dd = Number(yyMmDd.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return '';
  const currentTwoDigitYear = new Date().getFullYear() % 100;
  let fullYear;
  if (mode === 'dob') {
    fullYear = yy > currentTwoDigitYear ? 1900 + yy : 2000 + yy;
  } else {
    fullYear = yy >= 70 ? 1900 + yy : 2000 + yy;
  }
  const dt = new Date(fullYear, mm - 1, dd);
  if (dt.getFullYear() !== fullYear || dt.getMonth() !== mm - 1 || dt.getDate() !== dd) {
    return '';
  }
  return `${fullYear}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/**
 * Giải mã chuỗi MRZ 2 dòng chuẩn ICAO TD3 (44 ký tự/dòng ở đáy trang nhân thân hộ chiếu) hoàn toàn cục bộ trên trình duyệt.
 */
export function parseTd3MrzClient(mrzRaw) {
  if (!mrzRaw) return null;
  const lines = String(mrzRaw)
    .split(/\r?\n/)
    .map((l) => l.trim().toUpperCase().replace(/\s+/g, ''))
    .filter((l) => l.length >= 28);

  if (lines.length < 2) return null;
  const line1 = lines[lines.length - 2].padEnd(44, '<').slice(0, 44);
  const line2 = lines[lines.length - 1].padEnd(44, '<').slice(0, 44);

  if (!line1.startsWith('P')) return null;

  const nameSection = line1.slice(5);
  const [rawSurname = '', rawGiven = ''] = nameSection.split('<<');
  const surname = rawSurname.replace(/<+/g, ' ').trim();
  const given = rawGiven.replace(/<+/g, ' ').trim();
  const fullName = [surname, given].filter(Boolean).join(' ').trim();

  const passportNumber = line2.slice(0, 9).replace(/</g, '').trim();
  const natCode = line2.slice(10, 13).replace(/</g, '').trim();
  const dobRaw = line2.slice(13, 19);
  const sexRaw = line2.slice(20, 21);
  const expRaw = line2.slice(21, 27);

  const dateOfBirth = parseMrzYyMmDd(dobRaw, 'dob');
  const passportExpiryDate = parseMrzYyMmDd(expRaw, 'expiry');
  const gender = sexRaw === 'M' ? 'Nam' : sexRaw === 'F' ? 'Nữ' : '';
  const nationality = COUNTRY_VI_MAP[natCode] || natCode;

  if (!fullName && !passportNumber && !dateOfBirth) return null;

  return {
    full_name: fullName,
    passport_number: passportNumber,
    nationality,
    date_of_birth: dateOfBirth,
    gender,
    passport_expiry_date: passportExpiryDate,
  };
}
