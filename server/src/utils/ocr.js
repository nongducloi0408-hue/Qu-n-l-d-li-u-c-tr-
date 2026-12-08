import dns from 'node:dns/promises';
import { config } from '../config.js';
import { ENTRY_DOC_TYPES, normalizeDateToIso, normalizeVisaSymbol, VISA_SYMBOLS } from './status.js';

const COUNTRY_VI_MAP = {
  // ICAO 3-letter codes & common English names
  CHN: 'Trung Quốc',
  CHINA: 'Trung Quốc',
  'PEOPLE S REPUBLIC OF CHINA': 'Trung Quốc',
  PRC: 'Trung Quốc',
  KOR: 'Hàn Quốc',
  'SOUTH KOREA': 'Hàn Quốc',
  'REPUBLIC OF KOREA': 'Hàn Quốc',
  KOREA: 'Hàn Quốc',
  PRK: 'Triều Tiên',
  JPN: 'Nhật Bản',
  JAPAN: 'Nhật Bản',
  TWN: 'Đài Loan',
  TAIWAN: 'Đài Loan',
  HKG: 'Hồng Kông',
  MAC: 'Ma Cao',
  USA: 'Hoa Kỳ',
  US: 'Hoa Kỳ',
  'UNITED STATES': 'Hoa Kỳ',
  'UNITED STATES OF AMERICA': 'Hoa Kỳ',
  GBR: 'Anh',
  UK: 'Anh',
  'UNITED KINGDOM': 'Anh',
  BRITISH: 'Anh',
  FRA: 'Pháp',
  FRANCE: 'Pháp',
  DEU: 'Đức',
  D: 'Đức',
  GERMANY: 'Đức',
  RUS: 'Nga',
  RUSSIA: 'Nga',
  'RUSSIAN FEDERATION': 'Nga',
  THA: 'Thái Lan',
  THAILAND: 'Thái Lan',
  LAO: 'Lào',
  LAOS: 'Lào',
  KHM: 'Campuchia',
  CAMBODIA: 'Campuchia',
  IND: 'Ấn Độ',
  INDIA: 'Ấn Độ',
  SGP: 'Singapore',
  SINGAPORE: 'Singapore',
  MYS: 'Malaysia',
  MALAYSIA: 'Malaysia',
  IDN: 'Indonesia',
  INDONESIA: 'Indonesia',
  PHL: 'Philippines',
  PHILIPPINES: 'Philippines',
  MMR: 'Myanmar',
  MYANMAR: 'Myanmar',
  BRN: 'Brunei',
  TLS: 'Đông Timor',
  AUS: 'Úc',
  AUSTRALIA: 'Úc',
  NZL: 'New Zealand',
  CAN: 'Canada',
  CANADA: 'Canada',
  NLD: 'Hà Lan',
  NETHERLANDS: 'Hà Lan',
  ITA: 'Ý',
  ITALY: 'Ý',
  ESP: 'Tây Ban Nha',
  SPAIN: 'Tây Ban Nha',
  PRT: 'Bồ Đào Nha',
  PORTUGAL: 'Bồ Đào Nha',
  BEL: 'Bỉ',
  BELGIUM: 'Bỉ',
  CHE: 'Thụy Sĩ',
  SWITZERLAND: 'Thụy Sĩ',
  SWE: 'Thụy Điển',
  SWEDEN: 'Thụy Điển',
  NOR: 'Na Uy',
  NORWAY: 'Na Uy',
  DNK: 'Đan Mạch',
  DENMARK: 'Đan Mạch',
  FIN: 'Phần Lan',
  FINLAND: 'Phần Lan',
  AUT: 'Áo',
  AUSTRIA: 'Áo',
  POL: 'Ba Lan',
  POLAND: 'Ba Lan',
  CZE: 'Séc',
  'CZECH REPUBLIC': 'Séc',
  CZECHIA: 'Séc',
  HUN: 'Hungary',
  ROU: 'Romania',
  BGR: 'Bulgaria',
  UKR: 'Ukraina',
  UKRAINE: 'Ukraina',
  BLR: 'Belarus',
  IRL: 'Ireland',
  GRC: 'Hy Lạp',
  TUR: 'Thổ Nhĩ Kỳ',
  TURKEY: 'Thổ Nhĩ Kỳ',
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
  VIETNAM: 'Việt Nam',
};

export function normalizeNationalityVi(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const upper = s.toUpperCase().replace(/[^A-ZÀ-Ỹ\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (COUNTRY_VI_MAP[upper]) return COUNTRY_VI_MAP[upper];
  // Nếu đã có tiếng Việt (chứa dấu hoặc tên chuẩn), giữ nguyên viết hoa chữ đầu
  return s;
}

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
  return normalizeDateToIso(`${fullYear}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`) || '';
}

export function parseTd3Mrz(mrzRaw) {
  if (!mrzRaw) return null;
  const lines = String(mrzRaw)
    .split(/\r?\n/)
    .map((l) => l.trim().toUpperCase().replace(/\s+/g, ''))
    .filter((l) => l.length >= 30);

  if (lines.length < 2) return null;
  const line1 = lines[lines.length - 2].padEnd(44, '<').slice(0, 44);
  const line2 = lines[lines.length - 1].padEnd(44, '<').slice(0, 44);

  if (!line1.startsWith('P')) return null;

  // Line 1: P<ISSUING_STATE<SURNAME<<GIVEN<NAMES...
  const nameSection = line1.slice(5);
  const [rawSurname = '', rawGiven = ''] = nameSection.split('<<');
  const surname = rawSurname.replace(/<+/g, ' ').trim();
  const given = rawGiven.replace(/<+/g, ' ').trim();
  const fullName = [surname, given].filter(Boolean).join(' ').trim();

  // Line 2: PASSPORT_NO(9) + CD(1) + NAT(3) + DOB(6) + CD(1) + SEX(1) + EXP(6) + CD(1)
  const passportNo = line2.slice(0, 9).replace(/</g, '').trim();
  const natCode = line2.slice(10, 13).replace(/</g, '').trim();
  const dobRaw = line2.slice(13, 19);
  const sexRaw = line2.slice(20, 21);
  const expRaw = line2.slice(21, 27);

  const dob = parseMrzYyMmDd(dobRaw, 'dob');
  const passportExpiry = parseMrzYyMmDd(expRaw, 'expiry');
  const gender = sexRaw === 'M' ? 'Nam' : sexRaw === 'F' ? 'Nữ' : '';

  return {
    full_name: fullName,
    passport_number: passportNo,
    nationality: normalizeNationalityVi(natCode),
    date_of_birth: dob,
    gender,
    passport_expiry_date: passportExpiry,
  };
}

function normalizeGender(raw) {
  const g = String(raw || '').trim().toLowerCase();
  if (!g) return '';
  if (g === 'nam' || g === 'm' || g === 'male') return 'Nam';
  if (g === 'nữ' || g === 'nu' || g === 'f' || g === 'female') return 'Nữ';
  return '';
}

const VALID_VISA_SYMBOL_SET = new Set(VISA_SYMBOLS.map((s) => s.code));

const OCR_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    readable: { type: 'BOOLEAN' },
    confidence_note: { type: 'STRING' },
    full_name: { type: 'STRING' },
    date_of_birth: { type: 'STRING' },
    gender: { type: 'STRING' },
    nationality: { type: 'STRING' },
    passport_number: { type: 'STRING' },
    passport_expiry_date: { type: 'STRING' },
    document_type: { type: 'STRING' },
    visa_symbol: { type: 'STRING' },
    visa_number: { type: 'STRING' },
    document_issue_date: { type: 'STRING' },
    document_expiry_date: { type: 'STRING' },
    entry_date: { type: 'STRING' },
    entry_port: { type: 'STRING' },
    mrz_raw: { type: 'STRING' },
    uncertain_fields: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: [
    'readable',
    'full_name',
    'date_of_birth',
    'gender',
    'nationality',
    'passport_number',
    'document_type',
    'visa_symbol',
    'visa_number',
    'document_issue_date',
    'document_expiry_date',
    'entry_date',
    'entry_port',
    'uncertain_fields',
  ],
};

const OCR_PROMPT = `Bạn là trợ lý nghiệp vụ Quản lý xuất nhập cảnh & cư trú của Công an Việt Nam.
Hãy đọc toàn bộ các ảnh giấy tờ đính kèm (có thể gồm trang nhân thân Hộ chiếu, Thị thực Việt Nam, Thẻ tạm trú, Giấy miễn thị thực, và/hoặc Dấu kiểm chứng nhập cảnh).

Quy tắc bắt buộc để trích xuất chính xác tuyệt đối:
1. ƯU TIÊN đọc và đối chiếu mã MRZ 2 dòng ở cuối trang nhân thân Hộ chiếu (nếu có) để lấy chính xác từng ký tự cho: Họ và tên, Số hộ chiếu, Quốc tịch (3 chữ cái ICAO), Ngày sinh, Giới tính, Ngày hết hạn hộ chiếu. Ghi nguyên văn 2 dòng MRZ vào "mrz_raw" (nếu nhìn thấy).
2. Định dạng ngày tháng: Mọi ngày tháng phải chuyển về chuẩn ISO "YYYY-MM-DD" (ví dụ 2026-12-06). Lưu ý phân biệt định dạng DD/MM/YYYY trên giấy tờ Việt Nam và hộ chiếu. Nếu không có hoặc không đọc được thì trả chuỗi rỗng "".
3. gender: Chỉ trả "Nam" hoặc "Nữ" (hoặc "" nếu không rõ).
4. nationality: Quy đổi sang tên tiếng Việt chuẩn (ví dụ: CHN -> Trung Quốc, KOR -> Hàn Quốc, JPN -> Nhật Bản, USA -> Hoa Kỳ, GBR -> Anh, FRA -> Pháp, DEU -> Đức, TWN -> Đài Loan, THA -> Thái Lan, LAO -> Lào, IND -> Ấn Độ, RUS -> Nga, AUS -> Úc, SGP -> Singapore...).
5. document_type: Chỉ chọn 1 trong 3 giá trị nếu nhận diện được giấy tờ cư trú/nhập cảnh: "Thẻ tạm trú", "Thị thực", "Miễn thị thực" (hoặc "" nếu chỉ có ảnh hộ chiếu).
6. visa_symbol: Chỉ khớp với 1 trong 26 ký hiệu chuẩn Việt Nam: NG1, NG2, NG3, NG4, LV1, LV2, LS, ĐT1, ĐT2, ĐT3, ĐT4, DN1, DN2, NN1, NN2, NN3, DH, HN, PV1, PV2, LĐ1, LĐ2, DL, TT, VR, SQ (lưu ý chữ Đ hoa tiếng Việt trong ĐT1..ĐT4, LĐ1..LĐ2; nếu không có trả "").
7. visa_number: Số hiệu của Thẻ tạm trú / Thị thực / Giấy miễn thị thực.
8. document_issue_date và document_expiry_date: Ngày cấp và Ngày hết hạn (Valid until / Có giá trị đến ngày) của Thẻ tạm trú / Thị thực / Giấy miễn thị thực (KHÔNG nhầm với ngày hết hạn của hộ chiếu).
9. entry_date và entry_port: Đọc từ dấu đóng kiểm chứng nhập cảnh gần nhất (nếu có trong ảnh, ví dụ Sân bay Nội Bài, Tân Sơn Nhất, Hữu Nghị...).
10. Nếu ảnh quá mờ, bị chói, cắt mất chữ hoặc không phải giấy tờ tùy thân: đặt readable = false.
11. uncertain_fields: Liệt kê tên key các trường mà chữ bị mờ/nghi ngờ cần cán bộ đối chiếu lại (ví dụ ["visa_number", "entry_date"]). Không bịa đặt thông tin không có trong ảnh.`;

const DEFAULT_FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];

function normalizeModelName(name) {
  return String(name || '')
    .trim()
    .replace(/^models\//i, '');
}

function buildInitialModelCandidates() {
  const configured = normalizeModelName(config.geminiModel || process.env.GEMINI_MODEL);
  return Array.from(new Set([configured, ...DEFAULT_FALLBACK_MODELS].filter(Boolean)));
}

async function callGenerateContent(modelName, requestBody, apiKey, fetchFn) {
  const cleanModel = normalizeModelName(modelName);
  return fetchFn(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(28000),
    }
  );
}

async function discoverFlashModels(apiKey, alreadyTriedSet, fetchFn) {
  try {
    const res = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error(`[Gemini OCR] Không thể liệt kê /v1beta/models (${res.status}):`, errBody);
      return [];
    }

    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models : [];

    const eligible = models
      .filter((m) => {
        const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        const shortName = normalizeModelName(m?.name);
        if (!methods.includes('generateContent')) return false;
        if (!shortName || alreadyTriedSet.has(shortName)) return false;
        if (/embedding|imagen|veo|tts|aqa/i.test(shortName)) return false;
        return /flash/i.test(shortName);
      })
      .map((m) => normalizeModelName(m.name));

    // Ưu tiên các phiên bản mới (3.x -> 2.x -> 1.5 -> latest)
    eligible.sort((a, b) => {
      const score = (s) => {
        if (/flash-latest/i.test(s)) return 50;
        const m = s.match(/gemini-(\d+(?:\.\d+)?)/i);
        const ver = m ? parseFloat(m[1]) : 0;
        return ver * 100 - (/lite/i.test(s) ? 5 : 0) - (/preview|exp/i.test(s) ? 10 : 0);
      };
      return score(b) - score(a);
    });

    console.info('[Gemini OCR] Đã tìm thấy các model flash khả dụng từ API:', eligible);
    return eligible.slice(0, 4);
  } catch (err) {
    console.error('[Gemini OCR] Lỗi khi gọi /v1beta/models:', err?.message || err);
    return [];
  }
}

async function checkInternetReachable(timeoutMs = 1500) {
  let timer;
  try {
    await Promise.race([
      dns.lookup('generativelanguage.googleapis.com'),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('DNS_TIMEOUT')), timeoutMs);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isNetworkOfflineError(err) {
  const code = String(err?.code || err?.cause?.code || '').toUpperCase();
  const name = String(err?.name || '');
  const msg = String(err?.message || '');
  if (
    ['ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNREFUSED', 'ETIMEDOUT'].includes(code)
  ) {
    return true;
  }
  if (name === 'TimeoutError' || name === 'AbortError') return true;
  return /fetch failed|network|enotfound|eai_again|enetunreach|timed?\s*out/i.test(msg);
}

const OFFLINE_OCR_RESULT = {
  offline: true,
  message: 'Đang ở chế độ ngoại tuyến, vui lòng nhập thông tin thủ công.',
  data: null,
};

export async function extractForeignerDocsWithGemini(files = [], { fetchFn = fetch } = {}) {
  if (!Array.isArray(files) || files.length === 0) {
    const err = new Error('Vui lòng chọn hoặc chụp ít nhất 1 ảnh giấy tờ.');
    err.statusCode = 400;
    throw err;
  }

  if (!config.geminiApiKey) {
    if (config.isOffline || !(await checkInternetReachable())) {
      return OFFLINE_OCR_RESULT;
    }
    const err = new Error(
      'Hệ thống chưa được cấu hình khóa API đọc ảnh (GEMINI_API_KEY). Vui lòng nhập thông tin thủ công hoặc liên hệ Quản trị viên.'
    );
    err.statusCode = 503;
    throw err;
  }

  if (!(await checkInternetReachable())) {
    return OFFLINE_OCR_RESULT;
  }

  const parts = files.map((file) => ({
    inline_data: {
      mime_type: file.mimetype === 'image/jpg' ? 'image/jpeg' : file.mimetype,
      data: file.buffer.toString('base64'),
    },
  }));
  parts.push({ text: OCR_PROMPT });

  const requestBody = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: OCR_RESPONSE_SCHEMA,
    },
  };

  const candidates = buildInitialModelCandidates();
  const tried = new Set();
  let response = null;
  let lastStatus = 0;
  let lastErrorText = '';

  const tryModels = async (modelList) => {
    for (const modelName of modelList) {
      if (tried.has(modelName)) continue;
      tried.add(modelName);
      try {
        const res = await callGenerateContent(modelName, requestBody, config.geminiApiKey, fetchFn);
        if (res.ok) {
          response = res;
          return 'ok';
        }
        lastStatus = res.status;
        lastErrorText = await res.text().catch(() => '');
        console.error(`[Gemini OCR] Model "${modelName}" trả về lỗi ${res.status}:`, lastErrorText);
        if (res.status !== 404) {
          return 'fatal';
        }
      } catch (networkErr) {
        console.warn(`[Gemini OCR] Lỗi kết nối với model "${modelName}":`, networkErr?.message || networkErr);
        if (isNetworkOfflineError(networkErr)) {
          return 'offline';
        }
        const err = new Error(
          'Không thể kết nối tới dịch vụ nhận diện ảnh Gemini Vision (quá thời gian hoặc lỗi mạng). Vui lòng thử lại hoặc nhập tay.'
        );
        err.statusCode = 502;
        throw err;
      }
    }
    return 'all_404';
  };

  let outcome = await tryModels(candidates);

  if (outcome === 'offline') {
    return OFFLINE_OCR_RESULT;
  }

  if (outcome === 'all_404') {
    const discovered = await discoverFlashModels(config.geminiApiKey, tried, fetchFn);
    if (discovered.length > 0) {
      outcome = await tryModels(discovered);
      if (outcome === 'offline') {
        return OFFLINE_OCR_RESULT;
      }
    }
  }

  if (!response || !response.ok) {
    let apiStatusMsg = `Dịch vụ nhận diện ảnh tạm thời không phản hồi (${lastStatus || 502}).`;
    if (lastStatus === 400 || lastStatus === 401 || lastStatus === 403) {
      apiStatusMsg =
        'Khóa API nhận diện ảnh (GEMINI_API_KEY) không hợp lệ hoặc chưa được cấp quyền. Vui lòng kiểm tra cấu hình hoặc nhập thông tin thủ công.';
    } else if (lastStatus === 429) {
      apiStatusMsg = 'Dịch vụ đọc ảnh đang quá tải lượt gọi. Vui lòng chờ giây lát rồi thử lại hoặc nhập thủ công.';
    } else if (lastStatus === 404) {
      apiStatusMsg =
        'Không tìm thấy model Gemini Flash khả dụng cho khóa API hiện tại (404). Vui lòng kiểm tra lại GEMINI_API_KEY hoặc cấu hình GEMINI_MODEL trên máy chủ.';
    }
    const err = new Error(apiStatusMsg);
    err.statusCode = 502;
    throw err;
  }

  const payload = await response.json();
  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!rawText) {
    const err = new Error('Không nhận được kết quả đọc ảnh từ AI. Vui lòng thử chụp ảnh rõ nét hơn.');
    err.statusCode = 422;
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const err = new Error('Kết quả đọc ảnh không đúng định dạng. Vui lòng thử lại hoặc nhập thủ công.');
    err.statusCode = 422;
    throw err;
  }

  if (parsed.readable === false) {
    const err = new Error(
      parsed.confidence_note ||
        'Ảnh quá mờ, lóa sáng hoặc không rõ thông tin giấy tờ. Vui lòng chụp lại rõ nét hơn hoặc nhập thủ công.'
    );
    err.statusCode = 422;
    throw err;
  }

  // Đối chiếu chéo với MRZ 2 dòng nếu đọc được
  const mrzData = parseTd3Mrz(parsed.mrz_raw);

  const fullName = String(parsed.full_name || mrzData?.full_name || '').trim();
  const dob = normalizeDateToIso(parsed.date_of_birth) || mrzData?.date_of_birth || '';
  const gender = normalizeGender(parsed.gender) || mrzData?.gender || '';
  const nationality = normalizeNationalityVi(parsed.nationality || mrzData?.nationality || '');
  const passportNumber = String(parsed.passport_number || mrzData?.passport_number || '')
    .trim()
    .toUpperCase();
  const passportExpiryDate =
    normalizeDateToIso(parsed.passport_expiry_date) || mrzData?.passport_expiry_date || '';

  const docType = ENTRY_DOC_TYPES.includes(String(parsed.document_type || '').trim())
    ? String(parsed.document_type).trim()
    : '';

  const rawSym = normalizeVisaSymbol(parsed.visa_symbol);
  const visaSymbol = VALID_VISA_SYMBOL_SET.has(rawSym) ? rawSym : '';

  const visaNumber = String(parsed.visa_number || '').trim().toUpperCase();
  const documentIssueDate = normalizeDateToIso(parsed.document_issue_date) || '';
  const documentExpiryDate = normalizeDateToIso(parsed.document_expiry_date) || '';
  const entryDate = normalizeDateToIso(parsed.entry_date) || '';
  const entryPort = String(parsed.entry_port || '').trim();

  const hasAnyExtracted = Boolean(
    fullName ||
      dob ||
      nationality ||
      passportNumber ||
      visaSymbol ||
      visaNumber ||
      documentExpiryDate ||
      entryDate
  );

  if (!hasAnyExtracted) {
    const err = new Error(
      'Không trích xuất được thông tin hợp lệ từ ảnh. Vui lòng chụp rõ trang nhân thân hộ chiếu hoặc mặt thị thực / thẻ tạm trú.'
    );
    err.statusCode = 422;
    throw err;
  }

  return {
    full_name: fullName,
    date_of_birth: dob,
    gender,
    nationality,
    passport_number: passportNumber,
    passport_expiry_date: passportExpiryDate,
    document_type: docType,
    visa_symbol: visaSymbol,
    visa_number: visaNumber,
    document_issue_date: documentIssueDate,
    document_expiry_date: documentExpiryDate,
    entry_date: entryDate,
    entry_port: entryPort,
    uncertain_fields: Array.isArray(parsed.uncertain_fields) ? parsed.uncertain_fields : [],
    confidence_note: String(parsed.confidence_note || '').trim(),
  };
}
