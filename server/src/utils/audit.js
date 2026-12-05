import { execute } from '../db/adapter.js';
import { getNowTimestamp } from './status.js';

export async function logAudit({
  user,
  action,
  entityType,
  entityId = null,
  entityLabel = '',
  areaName = '',
  details = '',
}) {
  try {
    await execute(
      `INSERT INTO audit_logs (user_id, username, full_name, action, entity_type, entity_id, entity_label, area_name, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user?.id ?? null,
        user?.username ?? 'system',
        user?.full_name ?? 'Hệ thống',
        action,
        entityType,
        entityId,
        entityLabel,
        areaName,
        typeof details === 'string' ? details : JSON.stringify(details),
        getNowTimestamp(),
      ]
    );
  } catch (err) {
    console.error('Lỗi ghi audit log:', err);
  }
}
