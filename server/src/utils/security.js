export function validateStrongPassword(password) {
  const pwd = String(password || '');
  if (pwd.length < 8) {
    return { valid: false, message: 'Mật khẩu phải có tối thiểu 8 ký tự.' };
  }
  if (!/[A-Z]/.test(pwd)) {
    return { valid: false, message: 'Mật khẩu phải chứa ít nhất 1 chữ cái viết hoa (A-Z).' };
  }
  if (!/[a-z]/.test(pwd)) {
    return { valid: false, message: 'Mật khẩu phải chứa ít nhất 1 chữ cái viết thường (a-z).' };
  }
  if (!/[0-9]/.test(pwd)) {
    return { valid: false, message: 'Mật khẩu phải chứa ít nhất 1 chữ số (0-9).' };
  }
  if (pwd.length > 128) {
    return { valid: false, message: 'Mật khẩu không được vượt quá 128 ký tự.' };
  }
  return { valid: true };
}

export function parsePositiveIntId(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function stripSensitiveUserFields(user) {
  if (!user || typeof user !== 'object') return user;
  const { password_hash, passwordHash, ...safe } = user;
  return safe;
}
