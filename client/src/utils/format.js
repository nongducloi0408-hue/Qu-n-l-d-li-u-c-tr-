import { FOREIGNER_STAY_GROUPS } from './constants.js';
import { resolveExpectedEndDateIso } from './validation.js';

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const raw = String(dateStr).trim();
  const ddmmyyyy = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (ddmmyyyy) {
    return `${ddmmyyyy[1].padStart(2, '0')}/${ddmmyyyy[2].padStart(2, '0')}/${ddmmyyyy[3]}`;
  }
  const yyyymmdd = raw.slice(0, 10).match(/^(\d{4})[\/\-](\d{2})[\/\-](\d{2})$/);
  if (yyyymmdd) {
    return `${yyyymmdd[3]}/${yyyymmdd[2]}/${yyyymmdd[1]}`;
  }
  return raw;
}

export function formatDateTime(dtStr) {
  if (!dtStr) return '—';
  const d = new Date(String(dtStr).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return dtStr;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIso(baseIso, days) {
  const start = baseIso ? new Date(`${baseIso}T00:00:00`) : new Date();
  const target = Number.isNaN(start.getTime()) ? new Date() : start;
  target.setDate(target.getDate() + days);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calcAgeFromIso(dobIso) {
  if (!dobIso) return '';
  const d = new Date(`${String(dobIso).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) {
    age--;
  }
  return age >= 0 ? String(age) : '';
}

export function hasPerm(user, perm) {
  if (!user) return false;
  if (user.isAdmin) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
}

export function canEditArea(user, areaId) {
  if (!user) return false;
  if (user.isAdmin) return true;
  if (!Array.isArray(user.allowedAreas)) return false;
  if (user.allowedAreas.includes('ALL')) return true;
  return user.allowedAreas.some((id) => Number(id) === Number(areaId));
}

export function getEditableAreas(user, allAreas = []) {
  if (!user) return [];
  if (user.isAdmin || user.allowedAreas?.includes('ALL')) return allAreas;
  return allAreas.filter((a) => user.allowedAreas?.some((id) => Number(id) === Number(a.id)));
}

export function getValidityBadgeClass(status) {
  switch (status) {
    case 'valid':
    case 'no_expiry':
      return 'badge badge-valid';
    case 'expiring':
      return 'badge badge-warning';
    case 'expired':
      return 'badge badge-danger';
    default:
      return 'badge badge-neutral';
  }
}

export function getResidenceStatusBadgeClass(status) {
  switch (status) {
    case 'Đang cư trú':
      return 'badge badge-valid';
    case 'Tạm vắng':
      return 'badge badge-warning';
    case 'Đã chuyển đi':
      return 'badge badge-neutral';
    default:
      return 'badge badge-neutral';
  }
}

function normalizeIsoSimple(dateStr) {
  if (!dateStr) return null;
  const raw = String(dateStr).trim();
  const isoMatch = raw.slice(0, 10).match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }
  const viMatch = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (viMatch) {
    const d = Number(viMatch[1]);
    const m = Number(viMatch[2]);
    const y = Number(viMatch[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  return null;
}

function isoToUtcMs(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function calcCalendarYmdClient(startIso, endIso) {
  if (!startIso || !endIso || endIso < startIso) {
    return { years: 0, months: 0, days: 0, fullLabel: '0 năm 0 tháng 0 ngày', shortLabel: '0 ngày' };
  }
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);

  let years = ey - sy;
  let months = em - sm;
  let days = ed - sd;

  if (days < 0) {
    months -= 1;
    const daysInPrevMonth = new Date(Date.UTC(ey, em - 1, 0)).getUTCDate();
    days += daysInPrevMonth;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const fullLabel = `${years} năm ${months} tháng ${days} ngày`;
  const parts = [];
  if (years > 0) parts.push(`${years} năm`);
  if (months > 0) parts.push(`${months} tháng`);
  if (days > 0 || parts.length === 0) parts.push(`${days} ngày`);

  return { years, months, days, fullLabel, shortLabel: parts.join(' ') };
}

export function classifyForeignerStayGroupClient(days) {
  if (days === null || days === undefined || !Number.isFinite(days)) return null;
  if (days < 16) return FOREIGNER_STAY_GROUPS[0];
  if (days <= 30) return FOREIGNER_STAY_GROUPS[1];
  if (days <= 90) return FOREIGNER_STAY_GROUPS[2];
  if (days <= 180) return FOREIGNER_STAY_GROUPS[3];
  if (days <= 365) return FOREIGNER_STAY_GROUPS[4];
  return FOREIGNER_STAY_GROUPS[5];
}

export function extractDateIsoSimple(val) {
  if (!val) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return normalizeIsoSimple(val);
}

export function resolveSystemEntryDateClient(resident) {
  if (!resident) return null;
  return (
    extractDateIsoSimple(resident.system_entry_date) ||
    extractDateIsoSimple(resident.created_at) ||
    normalizeIsoSimple(resident.registration_date) ||
    normalizeIsoSimple(resident.entry_date) ||
    null
  );
}

export function computeForeignerStayDurationClient({
  system_entry_date,
  created_at,
  registration_date,
  entry_date,
  actual_departure_date,
  expected_stay_duration,
  expiry_date,
  residence_status,
} = {}) {
  const todayIso = getTodayIso();
  const startIso =
    normalizeIsoSimple(system_entry_date) ||
    extractDateIsoSimple(created_at) ||
    normalizeIsoSimple(registration_date) ||
    normalizeIsoSimple(entry_date) ||
    todayIso;
  const regOrStartIso = normalizeIsoSimple(registration_date) || startIso;
  const actualEndIso = normalizeIsoSimple(actual_departure_date);
  const expectedEndIso = resolveExpectedEndDateIso(expected_stay_duration, regOrStartIso);
  const expiryEndIso = normalizeIsoSimple(expiry_date);

  let explicitEndIso = null;
  let endKind = null;
  if (actualEndIso) {
    explicitEndIso = actualEndIso;
    endKind = 'actual_departure';
  } else if (expectedEndIso) {
    explicitEndIso = expectedEndIso;
    endKind = 'expected_stay';
  } else if (expiryEndIso) {
    explicitEndIso = expiryEndIso;
    endKind = 'expiry_date';
  }

  const usedToday = !explicitEndIso && residence_status !== 'Đã chuyển đi';
  const endIso = explicitEndIso || (usedToday ? todayIso : null);
  if (usedToday) endKind = 'today';

  const elapsedEndIso =
    residence_status === 'Đã chuyển đi' && actualEndIso && actualEndIso < todayIso
      ? actualEndIso
      : todayIso;
  const elapsedDays = startIso
    ? Math.max(0, Math.round((isoToUtcMs(elapsedEndIso) - isoToUtcMs(startIso)) / 86400000))
    : null;

  if (!startIso || !endIso) {
    return null;
  }

  const diffDays = Math.max(0, Math.round((isoToUtcMs(endIso) - isoToUtcMs(startIso)) / 86400000));
  const ymd = calcCalendarYmdClient(startIso, endIso);
  const group = classifyForeignerStayGroupClient(diffDays);

  return {
    days: diffDays,
    ymd,
    group,
    startIso,
    endIso,
    endKind,
    usedToday,
    elapsedDays,
  };
}
