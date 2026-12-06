export const SUBJECT_TYPES = [
  { key: 'vietnamese', label: 'Công dân Việt Nam' },
  { key: 'foreigner', label: 'Người nước ngoài' },
];

export const RESIDENCE_TYPES = ['Thường trú', 'Tạm trú', 'Lưu trú'];

export const FOREIGNER_RESIDENCE_TYPES = ['Tạm trú', 'Lưu trú'];

export const RESIDENCE_STATUSES = ['Đang cư trú', 'Tạm vắng', 'Đã chuyển đi'];

export const DECLARATION_STATUSES = [
  'Đã khai báo',
  'Chờ xác nhận',
  'Đã trả phòng - Xuất cảnh',
];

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
      'Cấp cho người nước ngoài làm việc tại Việt Nam có xác nhận không thuộc diện cấp giấy phép lao động (trừ trường hợp điều ước quốc tế mà Việt Nam là thành viên có quy định khác).',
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

export const VISA_TYPES = [
  'Thị thực DL',
  'Thị thực EV (Điện tử)',
  'Thị thực DN1',
  'Thị thực DN2',
  'Thị thực LĐ1',
  'Thị thực LĐ2',
  'Thị thực DH',
  'Thị thực TT',
  'Thẻ tạm trú (TRC)',
  'Miễn thị thực',
];

export const WORK_PERMIT_STATUSES = [
  'Có giấy phép lao động',
  'Không có giấy phép lao động',
  'Miễn giấy phép lao động',
];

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

export const FOREIGNER_CATEGORIES = [
  {
    code: 'Diện 1',
    shortTitle: 'Cư trú dài hạn theo cơ quan, doanh nghiệp, du học',
    description:
      'Người nước ngoài có cơ quan, tổ chức, doanh nghiệp mời, bảo lãnh, có thời gian cư trú, hoạt động dài trên địa bàn phường Quyết Thắng (lao động, du học, làm việc — thị thực LĐ1, LĐ2, DN1, DN2, DH).',
    visaHint: 'LĐ1, LĐ2, DN1, DN2, DH, TRC',
  },
  {
    code: 'Diện 2',
    shortTitle: 'Cư trú dài hạn có yếu tố gia đình',
    description:
      'Người nước ngoài cư trú dài hạn có yếu tố gia đình (thị thực ký hiệu TT, miễn thị thực).',
    visaHint: 'TT, Miễn thị thực',
  },
  {
    code: 'Diện 3',
    shortTitle: 'Ngắn hạn có cơ quan mời, bảo lãnh hoặc tiếp xúc làm việc',
    description:
      'Người nước ngoài vào địa bàn trong thời gian ngắn, có cơ quan mời, bảo lãnh hoặc tiếp xúc làm việc cụ thể.',
    visaHint: 'DN1, DN2 (ngắn hạn)',
  },
  {
    code: 'Diện 4',
    shortTitle: 'Ngắn hạn không có cơ quan bảo lãnh / Mục đích khác (EV, DL)',
    description:
      'Người nước ngoài vào địa bàn không có cơ quan mời, bảo lãnh, với mục đích khác, thời gian cư trú, hoạt động ngắn (thị thực ký hiệu còn lại, đặc biệt là EV, DL).',
    visaHint: 'EV, DL và các loại khác',
  },
];

export function inferForeignerCategory({
  visa_type = '',
  visa_symbol = '',
  entry_doc_type = '',
  residence_type = '',
  sponsor_name = '',
  stay_reason = '',
} = {}) {
  const sym = String(visa_symbol || '').trim().toUpperCase();
  const v = `${String(visa_type || '').toUpperCase()} ${sym}`.trim();
  const docType = String(entry_doc_type || '').toUpperCase();
  const reason = String(stay_reason || '').toLowerCase();
  const hasSponsor = Boolean(String(sponsor_name || '').trim());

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
  if (sym === 'DL' || sym === 'SQ' || v.includes('EV') || v.includes('DL')) {
    return 'Diện 4';
  }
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
    return residence_type === 'Lưu trú' ? 'Diện 3' : sym === 'VR' && !hasSponsor ? 'Diện 4' : 'Diện 1';
  }
  return hasSponsor ? (residence_type === 'Lưu trú' ? 'Diện 3' : 'Diện 1') : 'Diện 4';
}

export const HOUSEHOLD_TYPES = [
  'Hộ gia đình',
  'Chung cư',
  'Căn hộ cho thuê',
  'Nhà trọ / Cho thuê',
  'Khách sạn',
  'Nhà nghỉ',
  'Ký túc xá',
  'Bệnh viện',
  'Cơ sở lưu trú khác',
];

export const EVENT_TYPES = [
  'Đăng ký mới',
  'Gia hạn',
  'Tạm vắng',
  'Chuyển đi',
  'Trở lại cư trú',
  'Cập nhật thông tin',
];

export const RELATIONSHIPS = [
  'Chủ hộ',
  'Vợ',
  'Chồng',
  'Con',
  'Con dâu',
  'Con rể',
  'Bố / Mẹ',
  'Người thuê trọ',
  'Khách lưu trú',
  'Thành viên tập thể',
  'Người đại diện',
  'Thành viên',
];

export const PERMISSION_LABELS = {
  view: 'Xem dữ liệu',
  create: 'Thêm mới',
  edit: 'Chỉnh sửa',
  renew: 'Gia hạn / Đổi trạng thái',
  delete: 'Xóa hồ sơ',
  export: 'Xuất báo cáo / CSV',
  manage_areas: 'Quản trị khu vực địa bàn',
  manage_users: 'Quản trị tài khoản & phân quyền',
};
