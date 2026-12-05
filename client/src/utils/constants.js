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
  residence_type = '',
  sponsor_name = '',
  stay_reason = '',
} = {}) {
  const v = String(visa_type || '').toUpperCase();
  const reason = String(stay_reason || '').toLowerCase();
  const hasSponsor = Boolean(String(sponsor_name || '').trim());

  if (
    v.includes('TT') ||
    v.includes('MIỄN THỊ THỰC') ||
    reason.includes('kết hôn') ||
    reason.includes('thăm thân') ||
    reason.includes('gia đình')
  ) {
    return 'Diện 2';
  }
  if (v.includes('EV') || v.includes('DL')) {
    return 'Diện 4';
  }
  if (v.includes('LĐ1') || v.includes('LĐ2') || v.includes('DH') || v.includes('TRC')) {
    return 'Diện 1';
  }
  if (v.includes('DN1') || v.includes('DN2')) {
    return residence_type === 'Lưu trú' ? 'Diện 3' : 'Diện 1';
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
