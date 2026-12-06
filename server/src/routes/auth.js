import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { execute, queryAll, queryOne } from '../db/adapter.js';
import { authenticateToken, loadUserWithRole } from '../middleware/auth.js';
import { ALL_PERMISSIONS } from '../middleware/rbac.js';
import { logAudit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validateStrongPassword } from '../utils/security.js';
import { getNowTimestamp } from '../utils/status.js';

const router = express.Router();

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message:
      'Quá nhiều lần đăng nhập không thành công (tối đa 8 lần / 15 phút). Vui lòng thử lại sau 15 phút.',
  },
});

const registerRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'Quá nhiều yêu cầu đăng ký liên tiếp. Vui lòng thử lại sau 15 phút.',
  },
});

function signToken(userId) {
  return jwt.sign({ userId }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

router.post(
  '/register',
  registerRateLimiter,
  asyncHandler(async (req, res) => {
    const { username, email, full_name, phone = '', password, note = '' } = req.body || {};

    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(full_name || '').trim();
    const cleanPhone = String(phone || '').trim();

    if (!cleanUsername || cleanUsername.length < 3) {
      return res.status(400).json({ message: 'Tên đăng nhập phải có ít nhất 3 ký tự.' });
    }
    if (!/^[a-z0-9_.-]+$/.test(cleanUsername)) {
      return res.status(400).json({ message: 'Tên đăng nhập chỉ gồm chữ thường, số và ký tự _ . -' });
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Email không hợp lệ.' });
    }
    if (!cleanName) {
      return res.status(400).json({ message: 'Vui lòng nhập họ và tên.' });
    }

    const pwdCheck = validateStrongPassword(password);
    if (!pwdCheck.valid) {
      return res.status(400).json({ message: pwdCheck.message });
    }

    const existing = await queryOne(
      'SELECT id, username, email FROM users WHERE lower(username) = ? OR lower(email) = ?',
      [cleanUsername, cleanEmail]
    );
    if (existing) {
      return res.status(409).json({
        message:
          existing.username.toLowerCase() === cleanUsername
            ? 'Tên đăng nhập đã được sử dụng.'
            : 'Email đã được đăng ký.',
      });
    }

    const passwordHash = bcrypt.hashSync(String(password), 10);
    const now = getNowTimestamp();
    const result = await execute(
      `INSERT INTO users (username, email, full_name, phone, password_hash, status, role_id, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', NULL, ?, ?, ?)`,
      [cleanUsername, cleanEmail, cleanName, cleanPhone, passwordHash, String(note || '').trim(), now, now]
    );

    const createdUser = await loadUserWithRole(result.lastInsertRowid);
    const token = signToken(createdUser.id);

    await logAudit({
      user: createdUser,
      action: 'REGISTER',
      entityType: 'user',
      entityId: createdUser.id,
      entityLabel: `${createdUser.full_name} (${createdUser.username})`,
      details: 'Tài khoản tự đăng ký mới, đang ở trạng thái Chờ Admin duyệt.',
    });

    return res.status(201).json({
      message: 'Đăng ký thành công. Tài khoản đang ở trạng thái Chờ Admin duyệt và phân quyền.',
      token,
      user: createdUser,
    });
  })
);

router.post(
  '/login',
  loginRateLimiter,
  asyncHandler(async (req, res) => {
    const { identifier, password } = req.body || {};
    const cleanId = String(identifier || '').trim().toLowerCase();

    if (!cleanId || !password) {
      return res.status(400).json({ message: 'Vui lòng nhập tên đăng nhập/email và mật khẩu.' });
    }

    const row = await queryOne(
      'SELECT id, password_hash FROM users WHERE lower(username) = ? OR lower(email) = ?',
      [cleanId, cleanId]
    );

    if (!row || !bcrypt.compareSync(String(password), row.password_hash)) {
      return res.status(401).json({ message: 'Tên đăng nhập hoặc mật khẩu không chính xác.' });
    }

    await execute('UPDATE users SET last_login_at = ? WHERE id = ?', [getNowTimestamp(), row.id]);
    const user = await loadUserWithRole(row.id);
    const token = signToken(user.id);

    return res.json({
      token,
      user,
    });
  })
);

router.get(
  '/me',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const areas = await queryAll(
      'SELECT id, name, code, sort_order, is_active FROM areas WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
    );
    return res.json({
      user: req.user,
      meta: {
        areas,
        permissions: ALL_PERMISSIONS,
      },
    });
  })
);

export default router;
