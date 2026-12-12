import { execScript, execute, isPostgres, queryAll, runTransaction } from './adapter.js';
import {
  normalizeDocNumberKey,
  normalizeNameKey,
  normalizeNationalityKey,
  normalizeTextKey,
} from '../utils/normalization.js';
import {
  computeStoredStayFields,
  extractDateIsoFromValue,
  getTodayIso,
  inferEntryDocType,
  inferForeignerCategory,
  inferVisaSymbolFromType,
  normalizeDateToIso,
} from '../utils/status.js';

async function ensureColumns() {
  const pg = isPostgres();
  const residentExtraCols = [
    { name: 'job_position', def: "TEXT DEFAULT ''" },
    { name: 'workplace', def: "TEXT DEFAULT ''" },
    { name: 'workplace_address', def: "TEXT DEFAULT ''" },
    { name: 'work_permit_status', def: "TEXT DEFAULT ''" },
    { name: 'foreigner_category', def: "TEXT DEFAULT ''" },
    { name: 'visa_symbol', def: "TEXT DEFAULT ''" },
    { name: 'entry_doc_type', def: "TEXT DEFAULT ''" },
    { name: 'visa_issue_date', def: 'TEXT DEFAULT NULL' },
    { name: 'has_children', def: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'children_count', def: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'children_json', def: "TEXT NOT NULL DEFAULT '[]'" },
    { name: 'room_number', def: "TEXT DEFAULT ''" },
    { name: 'expected_stay_duration', def: "TEXT DEFAULT ''" },
    { name: 'accommodation_name', def: "TEXT DEFAULT ''" },
    { name: 'ward', def: "TEXT DEFAULT ''" },
    { name: 'province', def: "TEXT DEFAULT ''" },
    { name: 'entry_purpose', def: "TEXT DEFAULT ''" },
    { name: 'actual_departure_date', def: 'TEXT DEFAULT NULL' },
    { name: 'checkout_by', def: "TEXT DEFAULT ''" },
    { name: 'stay_days', def: 'INTEGER DEFAULT NULL' },
    { name: 'is_stay_60_plus', def: pg ? 'BOOLEAN NOT NULL DEFAULT FALSE' : 'BOOLEAN NOT NULL DEFAULT 0' },
    { name: 'id_number_norm', def: "TEXT DEFAULT ''" },
    { name: 'full_name_norm', def: "TEXT DEFAULT ''" },
    { name: 'nationality_norm', def: "TEXT DEFAULT ''" },
    { name: 'system_entry_date', def: 'TEXT DEFAULT NULL' },
  ];

  const householdExtraCols = [
    { name: 'has_children', def: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'children_count', def: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'children_json', def: "TEXT NOT NULL DEFAULT '[]'" },
    { name: 'room_number', def: "TEXT DEFAULT ''" },
    { name: 'expected_stay_duration', def: "TEXT DEFAULT ''" },
    { name: 'accommodation_name', def: "TEXT DEFAULT ''" },
    { name: 'ward', def: "TEXT DEFAULT ''" },
    { name: 'province', def: "TEXT DEFAULT ''" },
    { name: 'entry_purpose', def: "TEXT DEFAULT ''" },
    { name: 'actual_departure_date', def: 'TEXT DEFAULT NULL' },
    { name: 'checkout_by', def: "TEXT DEFAULT ''" },
    { name: 'management_unit', def: "TEXT DEFAULT ''" },
    { name: 'representative_name', def: "TEXT DEFAULT ''" },
    { name: 'registered_date', def: 'TEXT DEFAULT NULL' },
    { name: 'locked_date', def: 'TEXT DEFAULT NULL' },
    { name: 'status', def: "TEXT NOT NULL DEFAULT 'Đang hoạt động'" },
    { name: 'name_norm', def: "TEXT DEFAULT ''" },
    { name: 'address_norm', def: "TEXT DEFAULT ''" },
  ];

  if (pg) {
    for (const col of residentExtraCols) {
      await execScript(`ALTER TABLE residents ADD COLUMN IF NOT EXISTS ${col.name} ${col.def};`);
    }
    for (const col of householdExtraCols) {
      await execScript(`ALTER TABLE households ADD COLUMN IF NOT EXISTS ${col.name} ${col.def};`);
    }
  } else {
    const existingRes = await queryAll('PRAGMA table_info(residents)');
    const resColNames = new Set(existingRes.map((c) => c.name));
    for (const col of residentExtraCols) {
      if (!resColNames.has(col.name)) {
        await execScript(`ALTER TABLE residents ADD COLUMN ${col.name} ${col.def};`);
      }
    }

    const existingHh = await queryAll('PRAGMA table_info(households)');
    const hhColNames = new Set(existingHh.map((c) => c.name));
    for (const col of householdExtraCols) {
      if (!hhColNames.has(col.name)) {
        await execScript(`ALTER TABLE households ADD COLUMN ${col.name} ${col.def};`);
      }
    }
  }

  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_foreigner_cat ON residents(foreigner_category);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_visa_symbol ON residents(visa_symbol);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_has_children ON residents(has_children);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_id_number ON residents(id_number);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_upper_id_number ON residents(upper(id_number));');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_subject_area ON residents(subject_type, area_id);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_full_name ON residents(full_name);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_status ON residents(residence_status);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_stay_days ON residents(stay_days);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_stay_60_plus ON residents(subject_type, is_stay_60_plus, stay_days);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_households_name ON households(name);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_households_lower_name ON households(lower(name));');
  await execScript('CREATE INDEX IF NOT EXISTS idx_households_status ON households(status);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_id_norm ON residents(id_number_norm);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_person_norm ON residents(full_name_norm, dob, nationality_norm);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_nat_norm ON residents(subject_type, nationality_norm);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_gender ON residents(gender);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_residents_system_entry_date ON residents(system_entry_date);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_households_name_norm ON households(name_norm);');
  await execScript('CREATE INDEX IF NOT EXISTS idx_households_addr_norm ON households(address_norm);');

  // Đồng bộ các cột khóa chuẩn hóa (*_norm) cho dữ liệu nhân khẩu & cơ sở lưu trú hiện có
  const missingNormRes = await queryAll(
    `SELECT id, id_number, full_name, nationality, subject_type, id_number_norm, full_name_norm, nationality_norm
     FROM residents
     WHERE id_number_norm IS NULL OR id_number_norm = ''
        OR full_name_norm IS NULL OR full_name_norm = ''
        OR (nationality IS NOT NULL AND nationality != '' AND (nationality_norm IS NULL OR nationality_norm = ''))`
  );
  if (missingNormRes.length > 0) {
    await runTransaction(async () => {
      const updates = [];
      for (const r of missingNormRes) {
        const idNorm = normalizeDocNumberKey(r.id_number);
        const nameNorm = normalizeNameKey(r.full_name);
        const natNorm = normalizeNationalityKey(
          r.nationality || (r.subject_type === 'vietnamese' ? 'Việt Nam' : '')
        );
        if (
          idNorm !== (r.id_number_norm || '') ||
          nameNorm !== (r.full_name_norm || '') ||
          natNorm !== (r.nationality_norm || '')
        ) {
          updates.push({ id: Number(r.id), idNorm, nameNorm, natNorm });
        }
      }
      if (pg && updates.length > 0) {
        const CHUNK = 200;
        for (let i = 0; i < updates.length; i += CHUNK) {
          const batch = updates.slice(i, i + CHUNK);
          const tuples = batch.map(() => '(CAST(? AS INTEGER), CAST(? AS TEXT), CAST(? AS TEXT), CAST(? AS TEXT))').join(', ');
          const params = [];
          for (const u of batch) {
            params.push(u.id, u.idNorm, u.nameNorm, u.natNorm);
          }
          await execute(
            `UPDATE residents AS r
             SET id_number_norm = v.id_norm, full_name_norm = v.name_norm, nationality_norm = v.nat_norm
             FROM (VALUES ${tuples}) AS v(id, id_norm, name_norm, nat_norm)
             WHERE r.id = v.id`,
            params
          );
        }
      } else {
        for (const u of updates) {
          await execute(
            'UPDATE residents SET id_number_norm = ?, full_name_norm = ?, nationality_norm = ? WHERE id = ?',
            [u.idNorm, u.nameNorm, u.natNorm, u.id]
          );
        }
      }
    });
  }

  const missingNormHh = await queryAll(
    `SELECT id, name, address, name_norm, address_norm
     FROM households
     WHERE name_norm IS NULL OR name_norm = '' OR address_norm IS NULL OR address_norm = ''`
  );
  if (missingNormHh.length > 0) {
    await runTransaction(async () => {
      for (const h of missingNormHh) {
        const nameNorm = normalizeTextKey(h.name);
        const addrNorm = normalizeTextKey(h.address);
        if (nameNorm !== (h.name_norm || '') || addrNorm !== (h.address_norm || '')) {
          await execute('UPDATE households SET name_norm = ?, address_norm = ? WHERE id = ?', [
            nameNorm,
            addrNorm,
            h.id,
          ]);
        }
      }
    });
  }

  // Tự động phân loại Diện 1..4 cho các hồ sơ người nước ngoài cũ chưa có foreigner_category
  const missingCatRows = await queryAll(
    `SELECT id, visa_type, visa_symbol, entry_doc_type, residence_type, sponsor_name, stay_reason, registration_date, expiry_date
     FROM residents
     WHERE subject_type = 'foreigner' AND (foreigner_category IS NULL OR foreigner_category = '')`
  );
  for (const r of missingCatRows) {
    const inferred = inferForeignerCategory(r);
    await execute('UPDATE residents SET foreigner_category = ? WHERE id = ?', [inferred, r.id]);
  }

  // Tự động đồng bộ entry_doc_type và visa_symbol cho dữ liệu người nước ngoài cũ (chỉ điền nếu đang trống)
  const missingDocRows = await queryAll(
    `SELECT id, visa_type, visa_number, visa_symbol, entry_doc_type
     FROM residents
     WHERE subject_type = 'foreigner'
       AND ((visa_symbol IS NULL OR visa_symbol = '') OR (entry_doc_type IS NULL OR entry_doc_type = ''))`
  );
  for (const r of missingDocRows) {
    const nextSym = r.visa_symbol || inferVisaSymbolFromType(r.visa_type);
    const nextDoc = r.entry_doc_type || inferEntryDocType({ ...r, visa_symbol: nextSym });
    if (nextSym !== (r.visa_symbol || '') || nextDoc !== (r.entry_doc_type || '')) {
      await execute('UPDATE residents SET visa_symbol = ?, entry_doc_type = ? WHERE id = ?', [
        nextSym,
        nextDoc,
        r.id,
      ]);
    }
  }

  // Backfill Ngày nhập máy (system_entry_date) cho hồ sơ cũ dựa trên ngày của created_at (fallback registration_date)
  const missingEntryDateRows = await queryAll(
    `SELECT id, system_entry_date, created_at, registration_date
     FROM residents
     WHERE system_entry_date IS NULL OR system_entry_date = ''`
  );
  if (missingEntryDateRows.length > 0) {
    const fallbackToday = getTodayIso();
    const entryUpdates = missingEntryDateRows.map((r) => ({
      id: Number(r.id),
      dt: extractDateIsoFromValue(r.created_at) || normalizeDateToIso(r.registration_date) || fallbackToday,
    }));
    await runTransaction(async () => {
      if (pg) {
        const CHUNK = 200;
        for (let i = 0; i < entryUpdates.length; i += CHUNK) {
          const batch = entryUpdates.slice(i, i + CHUNK);
          const tuples = batch.map(() => '(CAST(? AS INTEGER), CAST(? AS TEXT))').join(', ');
          const params = [];
          for (const u of batch) {
            params.push(u.id, u.dt);
          }
          await execute(
            `UPDATE residents AS r
             SET system_entry_date = v.dt
             FROM (VALUES ${tuples}) AS v(id, dt)
             WHERE r.id = v.id`,
            params
          );
        }
      } else {
        for (const u of entryUpdates) {
          await execute('UPDATE residents SET system_entry_date = ? WHERE id = ?', [u.dt, u.id]);
        }
      }
    });
  }

  // Tự động đồng bộ tính lại stay_days và is_stay_60_plus cho toàn bộ hồ sơ Người nước ngoài theo Ngày nhập máy
  const foreignerStayRows = await queryAll(
    `SELECT id, subject_type, system_entry_date, created_at, registration_date, entry_date,
            actual_departure_date, expected_stay_duration, expiry_date, residence_status, stay_days, is_stay_60_plus
     FROM residents
     WHERE subject_type = 'foreigner'`
  );
  const toSyncStay = [];
  for (const r of foreignerStayRows) {
    const computed = computeStoredStayFields(r);
    const curDays = r.stay_days === null || r.stay_days === undefined ? null : Number(r.stay_days);
    const curFlag = Boolean(r.is_stay_60_plus);
    if (curDays !== computed.stay_days || curFlag !== computed.is_stay_60_plus) {
      toSyncStay.push({
        id: Number(r.id),
        stay_days: computed.stay_days,
        is_stay_60_plus: pg ? computed.is_stay_60_plus : computed.is_stay_60_plus ? 1 : 0,
      });
    }
  }
  if (toSyncStay.length > 0) {
    await runTransaction(async () => {
      if (pg) {
        const CHUNK = 200;
        for (let i = 0; i < toSyncStay.length; i += CHUNK) {
          const batch = toSyncStay.slice(i, i + CHUNK);
          const tuples = batch
            .map(() => '(CAST(? AS INTEGER), CAST(? AS INTEGER), CAST(? AS BOOLEAN))')
            .join(', ');
          const params = [];
          for (const item of batch) {
            params.push(item.id, item.stay_days, item.is_stay_60_plus);
          }
          await execute(
            `UPDATE residents AS r
             SET stay_days = v.stay_days, is_stay_60_plus = v.is_stay_60_plus
             FROM (VALUES ${tuples}) AS v(id, stay_days, is_stay_60_plus)
             WHERE r.id = v.id`,
            params
          );
        }
      } else {
        for (const item of toSyncStay) {
          await execute('UPDATE residents SET stay_days = ?, is_stay_60_plus = ? WHERE id = ?', [
            item.stay_days,
            item.is_stay_60_plus,
            item.id,
          ]);
        }
      }
    });
  }
}

/**
 * Khởi tạo toàn bộ lược đồ bảng cho Hệ thống Quản lý Cư trú (tương thích cả SQLite & PostgreSQL).
 */
export async function createSchema() {
  const pg = isPostgres();
  const idCol = pg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  const tsDefault = pg ? 'CURRENT_TIMESTAMP' : "(datetime('now', 'localtime'))";
  const tsType = pg ? 'TIMESTAMP' : 'TEXT';

  await execScript(`
    CREATE TABLE IF NOT EXISTS areas (
      id ${idCol},
      name TEXT NOT NULL UNIQUE,
      code TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      description TEXT DEFAULT '',
      created_at ${tsType} NOT NULL DEFAULT ${tsDefault},
      updated_at ${tsType} NOT NULL DEFAULT ${tsDefault}
    );

    CREATE TABLE IF NOT EXISTS roles (
      id ${idCol},
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      is_admin INTEGER NOT NULL DEFAULT 0,
      permissions_json TEXT NOT NULL DEFAULT '["view"]',
      default_areas_json TEXT NOT NULL DEFAULT '["ALL"]',
      created_at ${tsType} NOT NULL DEFAULT ${tsDefault},
      updated_at ${tsType} NOT NULL DEFAULT ${tsDefault}
    );

    CREATE TABLE IF NOT EXISTS users (
      id ${idCol},
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL,
      allowed_permissions_json TEXT DEFAULT NULL,
      allowed_areas_json TEXT DEFAULT NULL,
      note TEXT DEFAULT '',
      last_login_at ${tsType} DEFAULT NULL,
      created_at ${tsType} NOT NULL DEFAULT ${tsDefault},
      updated_at ${tsType} NOT NULL DEFAULT ${tsDefault}
    );

    CREATE TABLE IF NOT EXISTS households (
      id ${idCol},
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      head_name TEXT NOT NULL,
      head_phone TEXT DEFAULT '',
      area_id INTEGER REFERENCES areas(id) ON DELETE RESTRICT,
      address TEXT NOT NULL,
      capacity INTEGER DEFAULT NULL,
      has_children INTEGER NOT NULL DEFAULT 0,
      children_count INTEGER NOT NULL DEFAULT 0,
      children_json TEXT NOT NULL DEFAULT '[]',
      management_unit TEXT DEFAULT '',
      representative_name TEXT DEFAULT '',
      registered_date TEXT DEFAULT NULL,
      locked_date TEXT DEFAULT NULL,
      status TEXT NOT NULL DEFAULT 'Đang hoạt động',
      notes TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at ${tsType} NOT NULL DEFAULT ${tsDefault},
      updated_at ${tsType} NOT NULL DEFAULT ${tsDefault}
    );

    CREATE TABLE IF NOT EXISTS residents (
      id ${idCol},
      subject_type TEXT NOT NULL DEFAULT 'vietnamese',
      household_id INTEGER REFERENCES households(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      dob TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT 'Nam',
      id_type TEXT NOT NULL DEFAULT 'CCCD',
      id_number TEXT NOT NULL UNIQUE,
      phone TEXT DEFAULT '',
      area_id INTEGER REFERENCES areas(id) ON DELETE RESTRICT,
      address TEXT NOT NULL,
      residence_type TEXT NOT NULL,
      residence_status TEXT NOT NULL DEFAULT 'Đang cư trú',
      registration_date TEXT NOT NULL,
      expiry_date TEXT DEFAULT NULL,
      notes TEXT DEFAULT '',

      -- Trường chuyên biệt Công dân Việt Nam
      hometown TEXT DEFAULT '',
      permanent_address TEXT DEFAULT '',
      occupation TEXT DEFAULT '',
      relationship TEXT DEFAULT 'Thành viên',
      stay_reason TEXT DEFAULT '',

      -- Trường chuyên biệt Người nước ngoài
      nationality TEXT DEFAULT '',
      passport_expiry_date TEXT DEFAULT NULL,
      entry_doc_type TEXT DEFAULT '',
      visa_type TEXT DEFAULT '',
      visa_symbol TEXT DEFAULT '',
      visa_number TEXT DEFAULT '',
      visa_issue_date TEXT DEFAULT NULL,
      visa_expiry_date TEXT DEFAULT NULL,
      entry_date TEXT DEFAULT NULL,
      entry_port TEXT DEFAULT '',
      sponsor_name TEXT DEFAULT '',
      sponsor_phone TEXT DEFAULT '',
      declaration_status TEXT DEFAULT 'Đã khai báo',
      job_position TEXT DEFAULT '',
      workplace TEXT DEFAULT '',
      workplace_address TEXT DEFAULT '',
      work_permit_status TEXT DEFAULT '',
      foreigner_category TEXT DEFAULT '',
      has_children INTEGER NOT NULL DEFAULT 0,
      children_count INTEGER NOT NULL DEFAULT 0,
      children_json TEXT NOT NULL DEFAULT '[]',
      room_number TEXT DEFAULT '',
      expected_stay_duration TEXT DEFAULT '',
      accommodation_name TEXT DEFAULT '',
      ward TEXT DEFAULT '',
      province TEXT DEFAULT '',
      entry_purpose TEXT DEFAULT '',
      actual_departure_date TEXT DEFAULT NULL,
      checkout_by TEXT DEFAULT '',
      stay_days INTEGER DEFAULT NULL,
      is_stay_60_plus ${pg ? 'BOOLEAN NOT NULL DEFAULT FALSE' : 'BOOLEAN NOT NULL DEFAULT 0'},
      system_entry_date TEXT DEFAULT NULL,

      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at ${tsType} NOT NULL DEFAULT ${tsDefault},
      updated_at ${tsType} NOT NULL DEFAULT ${tsDefault}
    );

    CREATE TABLE IF NOT EXISTS residence_events (
      id ${idCol},
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      household_id INTEGER REFERENCES households(id) ON DELETE SET NULL,
      area_id INTEGER REFERENCES areas(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      event_date TEXT NOT NULL,
      previous_expiry TEXT DEFAULT NULL,
      new_expiry TEXT DEFAULT NULL,
      description TEXT DEFAULT '',
      performed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      performed_by_name TEXT DEFAULT '',
      created_at ${tsType} NOT NULL DEFAULT ${tsDefault}
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id ${idCol},
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      username TEXT NOT NULL,
      full_name TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER DEFAULT NULL,
      entity_label TEXT DEFAULT '',
      area_name TEXT DEFAULT '',
      details TEXT DEFAULT '',
      created_at ${tsType} NOT NULL DEFAULT ${tsDefault}
    );

    CREATE INDEX IF NOT EXISTS idx_areas_sort ON areas(sort_order, id);
    CREATE INDEX IF NOT EXISTS idx_residents_subject ON residents(subject_type);
    CREATE INDEX IF NOT EXISTS idx_residents_area ON residents(area_id);
    CREATE INDEX IF NOT EXISTS idx_residents_type ON residents(residence_type);
    CREATE INDEX IF NOT EXISTS idx_residents_expiry ON residents(expiry_date);
    CREATE INDEX IF NOT EXISTS idx_residents_visa_expiry ON residents(visa_expiry_date);
    CREATE INDEX IF NOT EXISTS idx_residents_household ON residents(household_id);
    CREATE INDEX IF NOT EXISTS idx_households_area ON households(area_id);
    CREATE INDEX IF NOT EXISTS idx_events_resident ON residence_events(resident_id);
    CREATE INDEX IF NOT EXISTS idx_events_date ON residence_events(event_date);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
  `);

  await ensureColumns();
}

export async function dropAllTables() {
  await execScript(`
    DROP TABLE IF EXISTS audit_logs;
    DROP TABLE IF EXISTS residence_events;
    DROP TABLE IF EXISTS residents;
    DROP TABLE IF EXISTS households;
    DROP TABLE IF EXISTS users;
    DROP TABLE IF EXISTS roles;
    DROP TABLE IF EXISTS areas;
  `);
}
