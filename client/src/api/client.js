const TOKEN_KEY = 'qlct_jwt_token';
const rawApiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const API_BASE = rawApiUrl
  ? rawApiUrl.endsWith('/api')
    ? rawApiUrl
    : `${rawApiUrl}/api`
  : '/api';

let globalAuthFailureHandler = null;

export function setAuthFailureHandler(handler) {
  globalAuthFailureHandler = typeof handler === 'function' ? handler : null;
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      qs.set(k, String(v));
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : '';
}

function handlePossibleAuthInvalid(path, status, data, onUnauthorized) {
  const isAuthEndpoint = path === '/auth/login' || path === '/auth/register';
  if (isAuthEndpoint) return;

  // Chỉ đăng xuất khi token thực sự hết hạn hoặc không hợp lệ (401).
  // Tuyệt đối KHÔNG đăng xuất khi gặp lỗi 403 (thiếu quyền thao tác), lỗi mạng hoặc lỗi server 500.
  if (status !== 401) return;

  if (onUnauthorized) {
    onUnauthorized(data?.message, data?.code);
  } else if (globalAuthFailureHandler) {
    globalAuthFailureHandler(data?.message, data?.code);
  }
}

export async function apiRequest(path, { method = 'GET', body, params, onUnauthorized } = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}${buildQuery(params)}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  handlePossibleAuthInvalid(path, res.status, data, onUnauthorized);

  if (!res.ok) {
    const err = new Error(data?.message || `Lỗi máy chủ (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }

  return data;
}

export async function apiUpload(path, formData, { onUnauthorized } = {}) {
  const token = getStoredToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers,
    body: formData,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  handlePossibleAuthInvalid(path, res.status, data, onUnauthorized);

  if (!res.ok) {
    const err = new Error(data?.message || `Lỗi máy chủ (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }

  return data;
}

export async function downloadCsv(path, params = {}, fallbackName = 'export.csv') {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}${path}${buildQuery(params)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    let message = 'Không thể xuất file CSV.';
    let data = null;
    try {
      data = await res.json();
      if (data?.message) message = data.message;
    } catch {
      // ignore
    }
    handlePossibleAuthInvalid(path, res.status, data);
    throw new Error(message);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
