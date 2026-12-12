import bcrypt from 'bcryptjs';
import { closeDb, execute, isPostgres, queryOne, runTransaction } from './adapter.js';
const toDbBool = (val) => (isPostgres() ? Boolean(val) : val ? 1 : 0);
import { createSchema, dropAllTables } from './schema.js';
import {
  normalizeDocNumberKey,
  normalizeNameKey,
  normalizeNationalityKey,
  normalizeTextKey,
} from '../utils/normalization.js';
import {
  computeStoredStayFields,
  getNowTimestamp,
  getTodayIso,
  inferForeignerCategory,
} from '../utils/status.js';

function offsetDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function offsetMonths(months, day = 12) {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const safeDay = String(Math.min(day, 28)).padStart(2, '0');
  return `${y}-${m}-${safeDay}`;
}

export async function seedDatabase({ reset = false } = {}) {
  if (reset) {
    await dropAllTables();
  }
  await createSchema();

  const existingUser = await queryOne('SELECT id FROM users LIMIT 1');
  const existingArea = await queryOne('SELECT id FROM areas LIMIT 1');
  if ((existingUser || existingArea) && !reset) {
    return;
  }

  const now = getNowTimestamp();

  await runTransaction(async () => {
    // 1. Khởi tạo 5 khu vực địa bàn động (Phường Quyết Thắng, TP. Thái Nguyên)
    const areasSeed = [
      { code: 'TDP-01', name: 'Tổ dân phố 1', sort_order: 1, description: 'Khu vực trung tâm phường Quyết Thắng' },
      { code: 'TDP-02', name: 'Tổ dân phố 2', sort_order: 2, description: 'Tuyến đường Z115 và khu dân cư phía Đông' },
      { code: 'TDP-03', name: 'Tổ dân phố 3', sort_order: 3, description: 'Khu vực gần trường ĐH CNTT & Truyền thông' },
      { code: 'TDP-04', name: 'Tổ dân phố 4', sort_order: 4, description: 'Khu nhà trọ công nhân và cụm tiểu thủ công nghiệp' },
      { code: 'CDC-05', name: 'Cụm dân cư Tân Lập', sort_order: 5, description: 'Khu đô thị mới & cơ sở lưu trú du lịch' },
    ];

    const areaMap = {};
    for (const a of areasSeed) {
      const res = await execute(
        `INSERT INTO areas (name, code, sort_order, is_active, description, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, ?, ?)`,
        [a.name, a.code, a.sort_order, a.description, now, now]
      );
      areaMap[a.code] = { id: res.lastInsertRowid, name: a.name };
    }

    // 2. Tạo các nhóm vai trò mặc định
    const rolesData = [
      {
        code: 'admin',
        name: 'Quản trị viên (Admin)',
        description: 'Toàn quyền quản lý dữ liệu cư trú, địa bàn không giới hạn, duyệt tài khoản và phân quyền.',
        is_admin: 1,
        permissions: ['view', 'create', 'edit', 'renew', 'delete', 'export', 'manage_areas', 'manage_users'],
        default_areas: ['ALL'],
      },
      {
        code: 'area_officer',
        name: 'Cán bộ địa bàn',
        description: 'Xem, thêm mới, chỉnh sửa, gia hạn và xuất báo cáo các hồ sơ thuộc khu vực địa bàn được giao.',
        is_admin: 0,
        permissions: ['view', 'create', 'edit', 'renew', 'export'],
        default_areas: [areaMap['TDP-01'].id, areaMap['TDP-02'].id],
      },
      {
        code: 'foreigner_officer',
        name: 'Cán bộ tiếp nhận hồ sơ người nước ngoài',
        description: 'Quản lý, tiếp nhận khai báo tạm trú, gia hạn cư trú/Visa và xuất báo cáo trên toàn phường.',
        is_admin: 0,
        permissions: ['view', 'create', 'edit', 'renew', 'export'],
        default_areas: ['ALL'],
      },
      {
        code: 'reporter',
        name: 'Cán bộ tổng hợp báo cáo',
        description: 'Xem số liệu thống kê, tra cứu hồ sơ và xuất báo cáo CSV / In ấn; không chỉnh sửa dữ liệu.',
        is_admin: 0,
        permissions: ['view', 'export'],
        default_areas: ['ALL'],
      },
      {
        code: 'viewer',
        name: 'Người chỉ xem',
        description: 'Chỉ xem danh sách và hồ sơ chi tiết trong địa bàn được phân công.',
        is_admin: 0,
        permissions: ['view'],
        default_areas: [areaMap['TDP-01'].id],
      },
    ];

    const roleIds = {};
    for (const r of rolesData) {
      const res = await execute(
        `INSERT INTO roles (code, name, description, is_admin, permissions_json, default_areas_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          r.code,
          r.name,
          r.description,
          r.is_admin,
          JSON.stringify(r.permissions),
          JSON.stringify(r.default_areas),
          now,
          now,
        ]
      );
      roleIds[r.code] = res.lastInsertRowid;
    }

    // 3. Tạo tài khoản Admin mặc định, 3 tài khoản thành viên mẫu và 1 tài khoản Chờ duyệt
    const adminPass = bcrypt.hashSync('Admin@123', 10);
    const memberPass = bcrypt.hashSync('Member@123', 10);

    const adminId = (
      await execute(
        `INSERT INTO users (username, email, full_name, phone, password_hash, status, role_id, allowed_areas_json, note, created_at, updated_at)
         VALUES ('admin', 'admin@quyetthang.ca.vn', 'Trung tá Nguyễn Văn Quản Trị', '0901000001', ?, 'active', ?, NULL, 'Quản trị viên Công an phường Quyết Thắng', ?, ?)`,
        [adminPass, roleIds.admin, now, now]
      )
    ).lastInsertRowid;

    const officerId = (
      await execute(
        `INSERT INTO users (username, email, full_name, phone, password_hash, status, role_id, allowed_areas_json, note, created_at, updated_at)
         VALUES ('canbo_diaban1', 'diaban1@quyetthang.ca.vn', 'Đại úy Trần Thị Minh Châu', '0902345678', ?, 'active', ?, ?, 'Cán bộ địa bàn phụ trách Tổ 1 & Tổ 2', ?, ?)`,
        [memberPass, roleIds.area_officer, JSON.stringify([areaMap['TDP-01'].id, areaMap['TDP-02'].id]), now, now]
      )
    ).lastInsertRowid;

    await execute(
      `INSERT INTO users (username, email, full_name, phone, password_hash, status, role_id, allowed_areas_json, note, created_at, updated_at)
       VALUES ('canbo_nnn', 'nnn@quyetthang.ca.vn', 'Thượng úy Lê Hoàng Nam', '0903456789', ?, 'active', ?, ?, 'Cán bộ tiếp nhận hồ sơ người nước ngoài', ?, ?)`,
      [memberPass, roleIds.foreigner_officer, JSON.stringify(['ALL']), now, now]
    );

    await execute(
      `INSERT INTO users (username, email, full_name, phone, password_hash, status, role_id, allowed_areas_json, note, created_at, updated_at)
       VALUES ('canbo_baocao', 'baocao@quyetthang.ca.vn', 'Thiếu tá Phạm Thu Trang', '0904567890', ?, 'active', ?, ?, 'Cán bộ tổng hợp báo cáo toàn phường', ?, ?)`,
      [memberPass, roleIds.reporter, JSON.stringify(['ALL']), now, now]
    );

    await execute(
      `INSERT INTO users (username, email, full_name, phone, password_hash, status, role_id, allowed_areas_json, note, created_at, updated_at)
       VALUES ('nguyenvan_cho', 'cho@quyetthang.ca.vn', 'Bùi Quốc Bảo', '0909888777', ?, 'pending', NULL, NULL, 'Xin cấp quyền cán bộ địa bàn Tổ 3', ?, ?)`,
      [memberPass, now, now]
    );

    // 4. Tạo 10 hộ gia đình / cơ sở lưu trú trên 5 địa bàn
    const householdsData = [
      {
        code: 'HG-101',
        name: 'Hộ ông Nguyễn Văn An',
        type: 'Hộ gia đình',
        head_name: 'Nguyễn Văn An',
        head_phone: '0912111222',
        areaCode: 'TDP-01',
        address: 'Số 12, Ngõ 45 Đường Quyết Thắng, Tổ dân phố 1',
        capacity: 6,
        has_children: 1,
        children: [
          { full_name: 'Nguyễn Gia Hân', dob: '2014-03-19', id_number: '019314009911' },
        ],
        notes: 'Hộ thường trú lâu năm',
      },
      {
        code: 'NT-102',
        name: 'Nhà trọ Xanh Lá',
        type: 'Nhà trọ / Cho thuê',
        head_name: 'Bà Trần Thị Thu Hà',
        head_phone: '0913222333',
        areaCode: 'TDP-01',
        address: 'Số 28 Đường Quyết Thắng, Tổ dân phố 1',
        capacity: 20,
        notes: 'Khu trọ 12 phòng khép kín',
      },
      {
        code: 'HG-201',
        name: 'Hộ bà Lê Thị Bích Ngọc',
        type: 'Hộ gia đình',
        head_name: 'Lê Thị Bích Ngọc',
        head_phone: '0914333444',
        areaCode: 'TDP-02',
        address: 'Số 05 Đường Z115, Tổ dân phố 2',
        capacity: 6,
        notes: 'Hộ gia đình kết hợp người thân tạm trú',
      },
      {
        code: 'KS-202',
        name: 'Khách sạn Hoàng Gia Thái Nguyên',
        type: 'Khách sạn',
        head_name: 'Ông Võ Thành Long',
        head_phone: '0915444555',
        areaCode: 'TDP-02',
        address: 'Số 88 Đường Z115, Tổ dân phố 2',
        capacity: 40,
        notes: 'Cơ sở lưu trú tiếp nhận khách du lịch và chuyên gia nước ngoài',
      },
      {
        code: 'NT-301',
        name: 'Khu trọ Sinh Viên ICTU',
        type: 'Nhà trọ / Cho thuê',
        head_name: 'Ông Đặng Minh Tuấn',
        head_phone: '0916555666',
        areaCode: 'TDP-03',
        address: 'Số 104 Đường Z115 (gần ĐH CNTT), Tổ dân phố 3',
        capacity: 30,
        notes: 'Nhà trọ sinh viên và thực tập sinh',
      },
      {
        code: 'HG-302',
        name: 'Hộ ông Hoàng Đức Mạnh',
        type: 'Hộ gia đình',
        head_name: 'Hoàng Đức Mạnh',
        head_phone: '0917666777',
        areaCode: 'TDP-03',
        address: 'Số 19 Ngõ 8, Tổ dân phố 3',
        capacity: 6,
        notes: '',
      },
      {
        code: 'KTX-401',
        name: 'Ký túc xá Công ty Cơ khí Phương Đông',
        type: 'Ký túc xá',
        head_name: 'Bà Vũ Thị Mai Phương',
        head_phone: '0918777888',
        areaCode: 'TDP-04',
        address: 'Lô B2 Khu tập thể Công nghiệp, Tổ dân phố 4',
        capacity: 50,
        notes: 'Khu tập thể kỹ sư, công nhân và chuyên gia nước ngoài',
      },
      {
        code: 'HG-402',
        name: 'Hộ ông Phan Thanh Hải',
        type: 'Hộ gia đình',
        head_name: 'Phan Thanh Hải',
        head_phone: '0919888999',
        areaCode: 'TDP-04',
        address: 'Số 72 Đường Bắc Sơn kéo dài, Tổ dân phố 4',
        capacity: 5,
        notes: '',
      },
      {
        code: 'KS-501',
        name: 'Căn hộ dịch vụ Tân Lập',
        type: 'Căn hộ cho thuê',
        head_name: 'Bà Nguyễn Thị Kim Liên',
        head_phone: '0988111333',
        areaCode: 'CDC-05',
        address: 'Lô LK-15 Khu đô thị Tân Lập, Cụm dân cư Tân Lập',
        capacity: 35,
        notes: 'Căn hộ cho chuyên gia và giảng viên nước ngoài thuê dài hạn',
      },
      {
        code: 'HG-502',
        name: 'Hộ ông Dương Văn Thắng',
        type: 'Chung cư',
        head_name: 'Dương Văn Thắng',
        head_phone: '0988222444',
        areaCode: 'CDC-05',
        address: 'Căn hộ 1206 Chung cư Tân Lập, Cụm dân cư Tân Lập',
        capacity: 6,
        has_children: 1,
        children: [
          { full_name: 'Dương Minh Anh', dob: '2017-09-10', id_number: '' },
          { full_name: 'Dương Bảo Long', dob: '2020-02-14', id_number: '' },
        ],
        notes: 'Gia đình có 2 con nhỏ ở cùng',
      },
    ];

    const householdMap = {};
    for (const h of householdsData) {
      const areaObj = areaMap[h.areaCode];
      const childrenList = Array.isArray(h.children) ? h.children : [];
      const hasChildren = h.has_children ? 1 : 0;
      const res = await execute(
        `INSERT INTO households (
          code, name, type, head_name, head_phone, area_id, address, capacity,
          has_children, children_count, children_json,
          notes, name_norm, address_norm, created_by, updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          h.code,
          h.name,
          h.type,
          h.head_name,
          h.head_phone,
          areaObj.id,
          h.address,
          h.capacity,
          hasChildren,
          hasChildren ? childrenList.length : 0,
          JSON.stringify(childrenList),
          h.notes,
          normalizeTextKey(h.name),
          normalizeTextKey(h.address),
          adminId,
          adminId,
          now,
          now,
        ]
      );
      householdMap[h.code] = { id: res.lastInsertRowid, area_id: areaObj.id, area_name: areaObj.name, ...h };
    }

    // 5. Tạo 20 Công dân Việt Nam + 10 Người nước ngoài = 30 nhân khẩu mẫu
    const residentsData = [
      // === 20 CÔNG DÂN VIỆT NAM ===
      {
        hh: 'HG-101', subject_type: 'vietnamese', full_name: 'Nguyễn Văn An', dob: '1972-04-15', gender: 'Nam',
        id_type: 'CCCD', id_number: '019072004512', hometown: 'Phường Quyết Thắng, TP. Thái Nguyên',
        permanent_address: 'Số 12, Ngõ 45 Đường Quyết Thắng, TP. Thái Nguyên', occupation: 'Kỹ sư xây dựng',
        phone: '0912111222', relationship: 'Chủ hộ', residence_type: 'Thường trú', residence_status: 'Đang cư trú',
        stay_reason: 'Sinh sống ổn định lâu dài', registration_date: '2018-05-10', expiry_date: null,
        notes: 'Chủ hộ thường trú',
      },
      {
        hh: 'HG-101', subject_type: 'vietnamese', full_name: 'Phạm Thị Lan Hương', dob: '1976-09-22', gender: 'Nữ',
        id_type: 'CCCD', id_number: '019176008931', hometown: 'Huyện Đại Từ, Thái Nguyên',
        permanent_address: 'Số 12, Ngõ 45 Đường Quyết Thắng, TP. Thái Nguyên', occupation: 'Giáo viên',
        phone: '0912111225', relationship: 'Vợ', residence_type: 'Thường trú', residence_status: 'Đang cư trú',
        stay_reason: 'Sinh sống cùng gia đình', registration_date: '2018-05-10', expiry_date: null, notes: '',
      },
      {
        hh: 'HG-101', subject_type: 'vietnamese', full_name: 'Nguyễn Minh Khôi', dob: '2003-11-08', gender: 'Nam',
        id_type: 'CCCD', id_number: '019203012345', hometown: 'TP. Thái Nguyên, Thái Nguyên',
        permanent_address: 'Số 12, Ngõ 45 Đường Quyết Thắng, TP. Thái Nguyên', occupation: 'Sinh viên',
        phone: '0987112233', relationship: 'Con', residence_type: 'Thường trú', residence_status: 'Tạm vắng',
        stay_reason: 'Thực tập tại Hà Nội', registration_date: '2018-05-10', expiry_date: null,
        notes: 'Đang khai báo tạm vắng đi thực tập 3 tháng',
      },
      {
        hh: 'HG-101', subject_type: 'vietnamese', full_name: 'Nguyễn Gia Hân', dob: '2014-03-19', gender: 'Nữ',
        id_type: 'CCCD', id_number: '019314009911', hometown: 'TP. Thái Nguyên, Thái Nguyên',
        permanent_address: 'Số 12, Ngõ 45 Đường Quyết Thắng, TP. Thái Nguyên', occupation: 'Học sinh',
        phone: '', relationship: 'Con', residence_type: 'Thường trú', residence_status: 'Đang cư trú',
        stay_reason: 'Ở cùng cha mẹ', registration_date: '2018-05-10', expiry_date: null, notes: '',
      },
      {
        hh: 'NT-102', subject_type: 'vietnamese', full_name: 'Trần Quốc Việt', dob: '1995-07-12', gender: 'Nam',
        id_type: 'CCCD', id_number: '036095007712', hometown: 'Huyện Hoằng Hóa, Thanh Hóa',
        permanent_address: 'Thôn 4, Hoằng Đức, Hoằng Hóa, Thanh Hóa', occupation: 'Nhân viên kinh doanh',
        phone: '0978223344', relationship: 'Người thuê trọ', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        stay_reason: 'Làm việc tại TP. Thái Nguyên', registration_date: offsetMonths(-4, 5), expiry_date: offsetDays(14),
        notes: 'Phòng 102 - Cần nhắc gia hạn trước 14 ngày',
      },
      {
        hh: 'NT-102', subject_type: 'vietnamese', full_name: 'Lê Thị Mỹ Linh', dob: '1998-02-25', gender: 'Nữ',
        id_type: 'CCCD', id_number: '040198004421', hometown: 'TP. Vinh, Nghệ An',
        permanent_address: 'Khối 7, Phường Bến Thủy, TP. Vinh, Nghệ An', occupation: 'Kế toán',
        phone: '0978223355', relationship: 'Người thuê trọ', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        stay_reason: 'Làm việc tại công ty trên địa bàn', registration_date: offsetMonths(-5, 10), expiry_date: offsetDays(-7),
        notes: 'Phòng 104 - Quá hạn 7 ngày, đã nhắc chủ trọ',
      },
      {
        hh: 'NT-102', subject_type: 'vietnamese', full_name: 'Đỗ Hoàng Phúc', dob: '2001-12-03', gender: 'Nam',
        id_type: 'CCCD', id_number: '030201001188', hometown: 'Huyện Gia Lộc, Hải Dương',
        permanent_address: 'Thị trấn Gia Lộc, Hải Dương', occupation: 'Lập trình viên',
        phone: '0978223366', relationship: 'Người thuê trọ', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        stay_reason: 'Làm việc công nghệ thông tin', registration_date: offsetMonths(-2, 18), expiry_date: offsetDays(180),
        notes: 'Phòng 201',
      },
      {
        hh: 'NT-102', subject_type: 'vietnamese', full_name: 'Ngô Thị Thanh Thảo', dob: '2000-06-14', gender: 'Nữ',
        id_type: 'CCCD', id_number: '042300005522', hometown: 'TP. Hà Tĩnh, Hà Tĩnh',
        permanent_address: 'Phường Nam Hà, TP. Hà Tĩnh', occupation: 'Điều dưỡng',
        phone: '0978223377', relationship: 'Người thuê trọ', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        stay_reason: 'Công tác tại cơ sở y tế', registration_date: offsetMonths(-3, 2), expiry_date: offsetDays(24),
        notes: 'Phòng 203 - Sắp hết hạn tạm trú',
      },
      {
        hh: 'NT-102', subject_type: 'vietnamese', full_name: 'Vũ Anh Tú', dob: '1993-08-30', gender: 'Nam',
        id_type: 'CCCD', id_number: '031093006633', hometown: 'Quận Lê Chân, Hải Phòng',
        permanent_address: 'Số 18 Hàng Kênh, Lê Chân, Hải Phòng', occupation: 'Tài xế công nghệ',
        phone: '0978223388', relationship: 'Người thuê trọ', residence_type: 'Lưu trú', residence_status: 'Đang cư trú',
        stay_reason: 'Lưu trú ngắn ngày làm việc', registration_date: offsetDays(-10), expiry_date: offsetDays(20),
        notes: 'Phòng 205 - Lưu trú 30 ngày',
      },
      {
        hh: 'HG-201', subject_type: 'vietnamese', full_name: 'Lê Thị Bích Ngọc', dob: '1963-01-18', gender: 'Nữ',
        id_type: 'CCCD', id_number: '019163002244', hometown: 'TP. Thái Nguyên, Thái Nguyên',
        permanent_address: 'Số 05 Đường Z115, Tổ dân phố 2, Quyết Thắng', occupation: 'Cán bộ hưu trí',
        phone: '0914333444', relationship: 'Chủ hộ', residence_type: 'Thường trú', residence_status: 'Đang cư trú',
        stay_reason: 'Hộ thường trú', registration_date: '2015-03-01', expiry_date: null, notes: '',
      },
      {
        hh: 'HG-201', subject_type: 'vietnamese', full_name: 'Nguyễn Thành Đạt', dob: '1991-05-09', gender: 'Nam',
        id_type: 'CCCD', id_number: '019091003355', hometown: 'TP. Thái Nguyên, Thái Nguyên',
        permanent_address: 'Số 05 Đường Z115, Tổ dân phố 2, Quyết Thắng', occupation: 'Kiến trúc sư',
        phone: '0914333446', relationship: 'Con', residence_type: 'Thường trú', residence_status: 'Đang cư trú',
        stay_reason: 'Sinh sống cùng gia đình', registration_date: '2015-03-01', expiry_date: null, notes: '',
      },
      {
        hh: 'HG-201', subject_type: 'vietnamese', full_name: 'Trần Ngọc Diệp', dob: '1994-10-11', gender: 'Nữ',
        id_type: 'CCCD', id_number: '026194007788', hometown: 'TP. Vĩnh Yên, Vĩnh Phúc',
        permanent_address: 'Phường Liên Bảo, TP. Vĩnh Yên, Vĩnh Phúc', occupation: 'Chuyên viên nhân sự',
        phone: '0914333449', relationship: 'Con dâu', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        stay_reason: 'Ở cùng gia đình chồng', registration_date: offsetMonths(-1, 15), expiry_date: offsetDays(320),
        notes: 'Đang chuẩn bị làm thủ tục nhập thường trú',
      },
      {
        hh: 'NT-301', subject_type: 'vietnamese', full_name: 'Bùi Văn Hùng', dob: '1989-12-20', gender: 'Nam',
        id_type: 'CCCD', id_number: '024089004561', hometown: 'Huyện Hiệp Hòa, Bắc Giang',
        permanent_address: 'Xã Mai Trung, Hiệp Hòa, Bắc Giang', occupation: 'Công nhân cơ khí',
        phone: '0961223311', relationship: 'Người thuê trọ', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        stay_reason: 'Thuê trọ đi làm', registration_date: offsetMonths(-5, 4), expiry_date: offsetDays(-18),
        notes: 'Phòng 11 - Quá hạn 18 ngày',
      },
      {
        hh: 'NT-301', subject_type: 'vietnamese', full_name: 'Triệu Thị Hoa', dob: '1996-04-02', gender: 'Nữ',
        id_type: 'CCCD', id_number: '020196008811', hometown: 'Huyện Phú Lương, Thái Nguyên',
        permanent_address: 'Thị trấn Đu, Phú Lương, Thái Nguyên', occupation: 'Sinh viên cao học',
        phone: '0961223312', relationship: 'Người thuê trọ', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        stay_reason: 'Học tập tại ĐH CNTT', registration_date: offsetMonths(-3, 14), expiry_date: offsetDays(11),
        notes: 'Phòng 12 - Sắp hết hạn',
      },
      {
        hh: 'NT-301', subject_type: 'vietnamese', full_name: 'Phùng Văn Sơn', dob: '1999-08-19', gender: 'Nam',
        id_type: 'CCCD', id_number: '025099002299', hometown: 'TP. Việt Trì, Phú Thọ',
        permanent_address: 'Phường Gia Cẩm, TP. Việt Trì, Phú Thọ', occupation: 'Nhân viên kho',
        phone: '0961223313', relationship: 'Người thuê trọ', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        stay_reason: 'Thuê trọ làm việc', registration_date: offsetMonths(-1, 20), expiry_date: offsetDays(210),
        notes: 'Phòng 15',
      },
      {
        hh: 'NT-301', subject_type: 'vietnamese', full_name: 'Đinh Thị Thu Trang', dob: '2002-01-29', gender: 'Nữ',
        id_type: 'CCCD', id_number: '037302003344', hometown: 'TP. Ninh Bình, Ninh Bình',
        permanent_address: 'Phường Tân Thành, TP. Ninh Bình', occupation: 'Sinh viên năm cuối',
        phone: '0961223314', relationship: 'Người thuê trọ', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        stay_reason: 'Học tập tại ĐH CNTT & Truyền thông', registration_date: offsetMonths(-4, 8), expiry_date: offsetDays(28),
        notes: 'Phòng 18 - Cần gia hạn trong tháng này',
      },
      {
        hh: 'HG-302', subject_type: 'vietnamese', full_name: 'Hoàng Đức Mạnh', dob: '1980-06-07', gender: 'Nam',
        id_type: 'CCCD', id_number: '019080005577', hometown: 'TP. Thái Nguyên, Thái Nguyên',
        permanent_address: 'Số 19 Ngõ 8, Tổ dân phố 3, Quyết Thắng', occupation: 'Kinh doanh tự do',
        phone: '0917666777', relationship: 'Chủ hộ', residence_type: 'Thường trú', residence_status: 'Đang cư trú',
        stay_reason: 'Hộ thường trú', registration_date: '2016-08-20', expiry_date: null, notes: '',
      },
      {
        hh: 'KTX-401', subject_type: 'vietnamese', full_name: 'Lương Văn Thắng', dob: '1997-02-11', gender: 'Nam',
        id_type: 'CCCD', id_number: '015097001122', hometown: 'TP. Yên Bái, Yên Bái',
        permanent_address: 'Phường Đồng Tâm, TP. Yên Bái', occupation: 'Kỹ thuật viên CNC',
        phone: '0933445511', relationship: 'Thành viên tập thể', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        stay_reason: 'Làm việc tại KCN', registration_date: offsetMonths(-5, 15), expiry_date: offsetDays(-26),
        notes: 'Quá hạn 26 ngày',
      },
      {
        hh: 'HG-402', subject_type: 'vietnamese', full_name: 'Phan Thanh Hải', dob: '1958-12-02', gender: 'Nam',
        id_type: 'CCCD', id_number: '019058001199', hometown: 'TP. Thái Nguyên, Thái Nguyên',
        permanent_address: 'Số 72 Đường Bắc Sơn kéo dài, Tổ dân phố 4', occupation: 'Hưu trí',
        phone: '0919888999', relationship: 'Chủ hộ', residence_type: 'Thường trú', residence_status: 'Đang cư trú',
        stay_reason: 'Hộ thường trú', registration_date: '2010-01-15', expiry_date: null, notes: '',
      },
      {
        hh: 'HG-502', subject_type: 'vietnamese', full_name: 'Dương Văn Thắng', dob: '1982-08-14', gender: 'Nam',
        id_type: 'CCCD', id_number: '019082004411', hometown: 'TP. Thái Nguyên, Thái Nguyên',
        permanent_address: 'Số 24 Khu đô thị Tân Lập, Quyết Thắng', occupation: 'Giảng viên đại học',
        phone: '0988222444', relationship: 'Chủ hộ', residence_type: 'Thường trú', residence_status: 'Đang cư trú',
        stay_reason: 'Hộ thường trú', registration_date: '2021-06-01', expiry_date: null, notes: '',
      },

      // === 10 NGƯỜI NƯỚC NGOÀI (Đủ 4 Diện quản lý & GPLĐ) ===
      {
        hh: 'KS-202', subject_type: 'foreigner', full_name: 'Kenji Takahashi', dob: '1986-03-27', gender: 'Nam',
        id_type: 'Hộ chiếu', id_number: 'TK8849201', nationality: 'Nhật Bản',
        passport_expiry_date: offsetDays(420), visa_type: 'Thị thực LĐ2', visa_number: 'VN-LD2-90112',
        visa_expiry_date: offsetDays(16), entry_date: offsetDays(-40), entry_port: 'Sân bay Nội Bài',
        stay_reason: 'Chuyên gia chuyển giao dây chuyền tự động hóa', sponsor_name: 'Công ty Cơ khí Phương Đông',
        sponsor_phone: '0915444555', declaration_status: 'Đã khai báo',
        occupation: 'Kỹ sư tự động hóa', job_position: 'Chuyên gia kỹ thuật', workplace: 'Công ty Cơ khí Phương Đông',
        workplace_address: 'Lô B2 KCN Quyết Thắng, TP. Thái Nguyên', work_permit_status: 'Có giấy phép lao động',
        foreigner_category: 'Diện 1',
        phone: '0905112200', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        registration_date: offsetDays(-12), expiry_date: offsetDays(6),
        notes: 'Phòng 402 - Sắp hết hạn tạm trú (6 ngày) & Visa (16 ngày)',
      },
      {
        hh: 'KS-202', subject_type: 'foreigner', full_name: 'Park Ji Hoon', dob: '1984-09-12', gender: 'Nam',
        id_type: 'Hộ chiếu', id_number: 'M77341902', nationality: 'Hàn Quốc',
        passport_expiry_date: offsetDays(600), visa_type: 'Thẻ tạm trú (TRC)', visa_number: 'TRC-KR-22841',
        visa_expiry_date: offsetDays(240), entry_date: offsetMonths(-4, 2), entry_port: 'Sân bay Nội Bài',
        stay_reason: 'Giám sát kỹ thuật nhà máy điện tử', sponsor_name: 'Công ty TNHH SamSung Vina Partner',
        sponsor_phone: '0915444555', declaration_status: 'Đã trả phòng - Xuất cảnh',
        occupation: 'Kỹ sư điện tử', job_position: 'Trưởng nhóm giám sát', workplace: 'Công ty TNHH SamSung Vina Partner',
        workplace_address: 'KCN Yên Bình, Thái Nguyên', work_permit_status: 'Có giấy phép lao động',
        foreigner_category: 'Diện 1',
        phone: '0905112209', residence_type: 'Lưu trú', residence_status: 'Đã chuyển đi',
        registration_date: offsetMonths(-2, 1), expiry_date: offsetMonths(-1, 15),
        notes: 'Đã kết thúc đợt công tác và khai báo rời khỏi địa bàn',
      },
      {
        hh: 'KS-202', subject_type: 'foreigner', full_name: 'Zhang Wei', dob: '1990-05-19', gender: 'Nam',
        id_type: 'Hộ chiếu', id_number: 'EB4491028', nationality: 'Trung Quốc',
        passport_expiry_date: offsetDays(510), visa_type: 'Thị thực DN1', visa_number: 'VN-DN1-77310',
        visa_expiry_date: offsetDays(-4), entry_date: offsetDays(-34), entry_port: 'Cửa khẩu Hữu Nghị',
        stay_reason: 'Lắp đặt, nghiệm thu thiết bị ngắn ngày', sponsor_name: 'Công ty CP Thiết bị Công nghiệp TN',
        sponsor_phone: '0915444555', declaration_status: 'Đã khai báo',
        occupation: 'Kỹ thuật viên cơ khí', job_position: 'Chuyên viên lắp đặt', workplace: 'Công ty CP Thiết bị Công nghiệp TN',
        workplace_address: 'Số 105 Đường Z115, Phường Quyết Thắng', work_permit_status: 'Miễn giấy phép lao động',
        foreigner_category: 'Diện 3',
        phone: '0905112215', residence_type: 'Lưu trú', residence_status: 'Đang cư trú',
        registration_date: offsetDays(-28), expiry_date: offsetDays(5),
        notes: 'Visa đã quá hạn 4 ngày — cần phối hợp kiểm tra gia hạn ngay',
      },
      {
        hh: 'KTX-401', subject_type: 'foreigner', full_name: 'Lin Chia-Hao', dob: '1988-11-04', gender: 'Nam',
        id_type: 'Hộ chiếu', id_number: '312908441', nationality: 'Đài Loan',
        passport_expiry_date: offsetDays(700), visa_type: 'Thẻ tạm trú (TRC)', visa_number: 'TRC-TW-44109',
        visa_expiry_date: offsetDays(190), entry_date: offsetMonths(-3, 5), entry_port: 'Sân bay Nội Bài',
        stay_reason: 'Quản lý chất lượng sản phẩm cơ khí', sponsor_name: 'Công ty Cơ khí Phương Đông',
        sponsor_phone: '0918777888', declaration_status: 'Đã khai báo',
        occupation: 'Kỹ sư quản lý chất lượng', job_position: 'Phó quản đốc', workplace: 'Công ty Cơ khí Phương Đông',
        workplace_address: 'Lô B2 Khu tập thể Công nghiệp, Tổ dân phố 4', work_permit_status: 'Có giấy phép lao động',
        foreigner_category: 'Diện 1',
        phone: '0933445590', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        registration_date: offsetMonths(-2, 10), expiry_date: offsetDays(150),
        notes: 'Khu chuyên gia tầng 3',
      },
      {
        hh: 'KS-501', subject_type: 'foreigner', full_name: 'Oliver James Bennett', dob: '1983-07-21', gender: 'Nam',
        id_type: 'Hộ chiếu', id_number: 'UK55019283', nationality: 'Anh',
        passport_expiry_date: offsetDays(850), visa_type: 'Thẻ tạm trú (TRC)', visa_number: 'TRC-UK-10294',
        visa_expiry_date: offsetDays(120), entry_date: offsetMonths(-5, 1), entry_port: 'Sân bay Nội Bài',
        stay_reason: 'Giảng viên tiếng Anh bản ngữ', sponsor_name: 'Trung tâm Ngoại ngữ Quốc tế TN',
        sponsor_phone: '0988111333', declaration_status: 'Đã khai báo',
        occupation: 'Giáo viên', job_position: 'Giảng viên tiếng Anh', workplace: 'Trung tâm Ngoại ngữ Quốc tế TN',
        workplace_address: 'Số 52 Đường Lương Ngọc Quyến, TP. Thái Nguyên', work_permit_status: 'Có giấy phép lao động',
        foreigner_category: 'Diện 1',
        phone: '0988111350', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        registration_date: offsetMonths(-4, 15), expiry_date: offsetDays(22),
        notes: 'Căn hộ 502 - Sắp hết hạn tạm trú sau 22 ngày',
      },
      {
        hh: 'KS-501', subject_type: 'foreigner', full_name: 'Claire Sophie Moreau', dob: '1992-02-14', gender: 'Nữ',
        id_type: 'Hộ chiếu', id_number: 'FR99201451', nationality: 'Pháp',
        passport_expiry_date: offsetDays(480), visa_type: 'Thị thực TT', visa_number: 'VN-TT-55102',
        visa_expiry_date: offsetDays(85), entry_date: offsetMonths(-1, 20), entry_port: 'Sân bay Tân Sơn Nhất',
        stay_reason: 'Thăm thân và sinh sống cùng chồng là công dân Việt Nam', sponsor_name: 'Nguyễn Minh Quân (chồng)',
        sponsor_phone: '0988111333', declaration_status: 'Đã khai báo',
        occupation: 'Biên dịch viên tự do', job_position: 'Cộng tác viên', workplace: 'Làm việc từ xa',
        workplace_address: 'Lô LK-15 Khu đô thị Tân Lập, Quyết Thắng', work_permit_status: 'Miễn giấy phép lao động',
        foreigner_category: 'Diện 2',
        phone: '0988111352', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        registration_date: offsetMonths(-1, 18), expiry_date: offsetDays(85),
        notes: 'Căn hộ 304',
      },
      {
        hh: 'KS-501', subject_type: 'foreigner', full_name: 'Rajesh Kumar Sharma', dob: '1987-09-30', gender: 'Nam',
        id_type: 'Hộ chiếu', id_number: 'IN77823104', nationality: 'Ấn Độ',
        passport_expiry_date: offsetDays(390), visa_type: 'Thị thực DN2', visa_number: 'VN-DN2-33018',
        visa_expiry_date: offsetDays(19), entry_date: offsetDays(-20), entry_port: 'Sân bay Nội Bài',
        stay_reason: 'Hội thảo & chuyển giao phần mềm ERP trong 3 tuần', sponsor_name: 'Công ty Giải pháp Số Thái Nguyên',
        sponsor_phone: '0988111333', declaration_status: 'Đã khai báo',
        occupation: 'Kỹ sư phần mềm', job_position: 'Chuyên gia tư vấn ERP', workplace: 'Công ty Giải pháp Số Thái Nguyên',
        workplace_address: 'Tầng 4 Tòa nhà ICT, Phường Quyết Thắng', work_permit_status: 'Miễn giấy phép lao động',
        foreigner_category: 'Diện 3',
        phone: '0988111355', residence_type: 'Lưu trú', residence_status: 'Đang cư trú',
        registration_date: offsetDays(-18), expiry_date: offsetDays(12),
        notes: 'Căn hộ 401 - Diện công tác ngắn hạn có cơ quan mời',
      },
      {
        hh: 'NT-301', subject_type: 'foreigner', full_name: 'Somchai Prasert', dob: '2001-01-12', gender: 'Nam',
        id_type: 'Hộ chiếu', id_number: 'TH66412098', nationality: 'Thái Lan',
        passport_expiry_date: offsetDays(620), visa_type: 'Thị thực DH', visa_number: 'VN-DH-88120',
        visa_expiry_date: offsetDays(140), entry_date: offsetMonths(-3, 1), entry_port: 'Sân bay Nội Bài',
        stay_reason: 'Du học sinh trao đổi tại ĐH CNTT & Truyền thông', sponsor_name: 'Trường ĐH CNTT & Truyền thông Thái Nguyên',
        sponsor_phone: '0916555666', declaration_status: 'Đã khai báo',
        occupation: 'Sinh viên', job_position: 'Sinh viên trao đổi', workplace: 'Trường ĐH CNTT & Truyền thông',
        workplace_address: 'Đường Z115, Xã Quyết Thắng, TP. Thái Nguyên', work_permit_status: 'Không có giấy phép lao động',
        foreigner_category: 'Diện 1',
        phone: '0961223390', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        registration_date: offsetMonths(-2, 22), expiry_date: offsetDays(140),
        notes: 'Phòng 24',
      },
      {
        hh: 'NT-301', subject_type: 'foreigner', full_name: 'Khamla Vongphachanh', dob: '2002-06-25', gender: 'Nữ',
        id_type: 'Hộ chiếu', id_number: 'LA22091844', nationality: 'Lào',
        passport_expiry_date: offsetDays(540), visa_type: 'Thị thực DH', visa_number: 'VN-DH-88145',
        visa_expiry_date: offsetDays(-10), entry_date: offsetMonths(-5, 1), entry_port: 'Cửa khẩu Cầu Treo',
        stay_reason: 'Sinh viên đại học theo diện hợp tác đào tạo', sponsor_name: 'Trường ĐH CNTT & Truyền thông Thái Nguyên',
        sponsor_phone: '0916555666', declaration_status: 'Chờ xác nhận',
        occupation: 'Sinh viên', job_position: 'Lưu học sinh', workplace: 'Trường ĐH CNTT & Truyền thông',
        workplace_address: 'Đường Z115, Phường Quyết Thắng, TP. Thái Nguyên', work_permit_status: 'Không có giấy phép lao động',
        foreigner_category: 'Diện 1',
        phone: '0961223391', residence_type: 'Tạm trú', residence_status: 'Đang cư trú',
        registration_date: offsetMonths(-4, 25), expiry_date: offsetDays(-5),
        notes: 'Quá hạn tạm trú 5 ngày & Visa quá hạn 10 ngày - Đang chờ trường xác nhận gia hạn',
      },
      {
        hh: 'KS-501', subject_type: 'foreigner', full_name: 'Emily Grace Carter', dob: '1995-04-08', gender: 'Nữ',
        id_type: 'Hộ chiếu', id_number: 'US540198221', nationality: 'Hoa Kỳ',
        passport_expiry_date: offsetDays(900), visa_type: 'Thị thực EV (Điện tử)', visa_number: 'VN-EV-61920',
        visa_expiry_date: offsetDays(27), entry_date: offsetDays(-15), entry_port: 'Sân bay Nội Bài',
        stay_reason: 'Du lịch tự túc, tham quan Thái Nguyên', sponsor_name: '',
        sponsor_phone: '', declaration_status: 'Đã khai báo',
        occupation: 'Nhiếp ảnh gia tự do', job_position: '', workplace: '',
        workplace_address: '', work_permit_status: 'Không có giấy phép lao động',
        foreigner_category: 'Diện 4',
        phone: '0988111360', residence_type: 'Lưu trú', residence_status: 'Đang cư trú',
        registration_date: offsetDays(-15), expiry_date: offsetDays(27),
        notes: 'Căn hộ 205 - Lưu trú ngắn ngày thị thực EV',
      },
    ];

    const residentIds = [];
    const todayIso = getTodayIso();
    for (const r of residentsData) {
      const hh = householdMap[r.hh];
      const natVal = r.subject_type === 'foreigner' ? r.nationality : 'Việt Nam';
      const systemEntryDate = todayIso;
      const stayComputed = computeStoredStayFields({
        ...r,
        system_entry_date: systemEntryDate,
      });
      const res = await execute(
        `INSERT INTO residents (
          subject_type, household_id, full_name, dob, gender, id_type, id_number, phone,
          area_id, address, residence_type, residence_status, registration_date, expiry_date, notes,
          hometown, permanent_address, occupation, relationship, stay_reason,
          nationality, passport_expiry_date, visa_type, visa_number, visa_expiry_date,
          entry_date, entry_port, sponsor_name, sponsor_phone, declaration_status,
          job_position, workplace, workplace_address, work_permit_status, foreigner_category,
          id_number_norm, full_name_norm, nationality_norm,
          system_entry_date, stay_days, is_stay_60_plus,
          created_by, updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          r.subject_type,
          hh.id,
          r.full_name,
          r.dob,
          r.gender,
          r.id_type,
          r.id_number,
          r.phone || '',
          hh.area_id,
          hh.address,
          r.residence_type,
          r.residence_status,
          r.registration_date,
          r.expiry_date,
          r.notes || '',
          r.hometown || '',
          r.permanent_address || '',
          r.occupation || '',
          r.relationship || 'Thành viên',
          r.stay_reason || '',
          natVal,
          r.passport_expiry_date || null,
          r.visa_type || '',
          r.visa_number || '',
          r.visa_expiry_date || null,
          r.entry_date || null,
          r.entry_port || '',
          r.sponsor_name || '',
          r.sponsor_phone || '',
          r.declaration_status || 'Đã khai báo',
          r.job_position || '',
          r.workplace || '',
          r.workplace_address || '',
          r.work_permit_status || '',
          r.subject_type === 'foreigner' ? r.foreigner_category || inferForeignerCategory(r) : '',
          normalizeDocNumberKey(r.id_number),
          normalizeNameKey(r.full_name),
          normalizeNationalityKey(natVal),
          systemEntryDate,
          stayComputed.stay_days,
          toDbBool(stayComputed.is_stay_60_plus),
          adminId,
          adminId,
          now,
          now,
        ]
      );

      const residentId = res.lastInsertRowid;
      residentIds.push({ id: residentId, ...r, area_id: hh.area_id, area_name: hh.area_name, household_id: hh.id });

      await execute(
        `INSERT INTO residence_events (
          resident_id, household_id, area_id, event_type, event_date, previous_expiry, new_expiry, description, performed_by, performed_by_name, created_at
        ) VALUES (?, ?, ?, 'Đăng ký mới', ?, NULL, ?, ?, ?, ?, ?)`,
        [
          residentId,
          hh.id,
          hh.area_id,
          r.registration_date,
          r.expiry_date,
          r.subject_type === 'foreigner'
            ? `Khai báo tạm trú người nước ngoài (${r.nationality}) tại ${hh.name}`
            : `Đăng ký ${r.residence_type} tại ${hh.name}`,
          hh.areaCode === 'TDP-01' || hh.areaCode === 'TDP-02' ? officerId : adminId,
          hh.areaCode === 'TDP-01' || hh.areaCode === 'TDP-02'
            ? 'Đại úy Trần Thị Minh Châu'
            : 'Trung tá Nguyễn Văn Quản Trị',
          now,
        ]
      );
    }

    // 6. Bổ sung sự kiện biến động gần đây
    const extraEvents = [
      {
        name: 'Nguyễn Minh Khôi',
        event_type: 'Tạm vắng',
        event_date: offsetMonths(-1, 10),
        prev: null,
        next: null,
        desc: 'Khai báo tạm vắng đi thực tập tại Hà Nội',
      },
      {
        name: 'Đỗ Hoàng Phúc',
        event_type: 'Gia hạn',
        event_date: offsetMonths(-1, 20),
        prev: offsetMonths(-1, 25),
        next: offsetDays(180),
        desc: 'Gia hạn tạm trú thêm 6 tháng tại Nhà trọ Xanh Lá',
      },
      {
        name: 'Trần Ngọc Diệp',
        event_type: 'Gia hạn',
        event_date: offsetMonths(0, 2),
        prev: offsetDays(10),
        next: offsetDays(320),
        desc: 'Gia hạn tạm trú 12 tháng theo hộ gia đình',
      },
      {
        name: 'Park Ji Hoon',
        event_type: 'Chuyển đi',
        event_date: offsetMonths(-1, 14),
        prev: offsetMonths(-1, 15),
        next: offsetMonths(-1, 15),
        desc: 'Kết thúc thời gian công tác, làm thủ tục trả phòng & xuất cảnh',
      },
      {
        name: 'Phùng Văn Sơn',
        event_type: 'Gia hạn',
        event_date: offsetMonths(-1, 22),
        prev: offsetMonths(-1, 20),
        next: offsetDays(210),
        desc: 'Gia hạn hợp đồng thuê trọ và đăng ký tạm trú',
      },
      {
        name: 'Lin Chia-Hao',
        event_type: 'Gia hạn',
        event_date: offsetMonths(-1, 12),
        prev: offsetMonths(-1, 10),
        next: offsetDays(150),
        desc: 'Gia hạn tạm trú chuyên gia nước ngoài tại Ký túc xá Phương Đông',
      },
    ];

    for (const ev of extraEvents) {
      const target = residentIds.find((r) => r.full_name === ev.name);
      if (!target) continue;
      await execute(
        `INSERT INTO residence_events (
          resident_id, household_id, area_id, event_type, event_date, previous_expiry, new_expiry, description, performed_by, performed_by_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          target.id,
          target.household_id,
          target.area_id,
          ev.event_type,
          ev.event_date,
          ev.prev,
          ev.next,
          ev.desc,
          adminId,
          'Trung tá Nguyễn Văn Quản Trị',
          now,
        ]
      );
    }

    // 7. Nhật ký thao tác khởi tạo
    await execute(
      `INSERT INTO audit_logs (user_id, username, full_name, action, entity_type, entity_id, entity_label, area_name, details, created_at)
       VALUES (?, 'admin', 'Trung tá Nguyễn Văn Quản Trị', 'CREATE', 'area', 1, 'Khởi tạo dữ liệu Công an phường Quyết Thắng', 'Tổ dân phố 1', 'Khởi tạo 5 khu vực địa bàn, 10 hộ/cơ sở, 20 Công dân Việt Nam và 10 Người nước ngoài', ?)`,
      [adminId, now]
    );
    await execute(
      `INSERT INTO audit_logs (user_id, username, full_name, action, entity_type, entity_id, entity_label, area_name, details, created_at)
       VALUES (?, 'canbo_diaban1', 'Đại úy Trần Thị Minh Châu', 'RENEW', 'resident', 7, 'Đỗ Hoàng Phúc', 'Tổ dân phố 1', 'Gia hạn tạm trú đến ${offsetDays(180)}', ?)`,
      [officerId, now]
    );
  });

  console.log('Khởi tạo cơ sở dữ liệu Công an phường Quyết Thắng thành công!');
}

const isMain = process.argv[1] && process.argv[1].endsWith('init.js');
if (isMain) {
  const reset = process.argv.includes('--reset');
  seedDatabase({ reset })
    .then(() => closeDb())
    .catch((err) => {
      console.error('Lỗi khởi tạo DB:', err);
      process.exit(1);
    });
}
