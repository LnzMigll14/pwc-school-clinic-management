import { Schema, model } from 'mongoose';

export const AUDIT_ENTITY_TYPES = ['user', 'student', 'visit', 'medicine'] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

const auditSchema = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true },
  entityType: { type: String, enum: AUDIT_ENTITY_TYPES, required: true },
  entityId: { type: Schema.Types.ObjectId, required: true },
  changes: { type: Schema.Types.Mixed, default: {} },
  note: String,
  at: { type: Date, default: () => new Date() },
});
auditSchema.index({ entityType: 1, entityId: 1, at: -1 });

export const AuditLog = model('AuditLog', auditSchema);
