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
