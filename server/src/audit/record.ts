import { isDeepStrictEqual } from 'node:util';
import type { ClientSession, Types } from 'mongoose';
import { AuditLog, type AuditEntityType } from './model.js';

export type Changes = Record<string, { from: unknown; to: unknown }>;
const NEVER_AUDITED = new Set(['passwordHash']);

// Normalise ObjectIds/Dates/subdocs to plain JSON values so comparison and storage are stable.
const plain = (v: unknown): unknown => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

export function computeChanges(before: object | null, after: object, fields: string[]): Changes {
  const changes: Changes = {};
  for (const f of fields) {
    if (NEVER_AUDITED.has(f)) continue;
    const from = before ? plain((before as Record<string, unknown>)[f]) : null;
    const to = plain((after as Record<string, unknown>)[f]);
    if (!isDeepStrictEqual(from, to)) changes[f] = { from, to };
  }
  return changes;
}

export async function recordAudit(
  entry: { actorId: Types.ObjectId; action: string; entityType: AuditEntityType; entityId: Types.ObjectId; changes: Changes; note?: string },
  session: ClientSession,
): Promise<void> {
  await AuditLog.create(
    [{ actor: entry.actorId, action: entry.action, entityType: entry.entityType, entityId: entry.entityId, changes: entry.changes, note: entry.note }],
    { session },
  );
}
