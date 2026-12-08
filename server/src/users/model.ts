import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const STAFF_TITLES = ['Doctor', 'Head Nurse', 'Nurse'] as const;

const userSchema = new Schema(
  {
    role: { type: String, enum: ['staff', 'student'], required: true },
    name: { type: String, required: true, trim: true },
    title: { type: String, enum: STAFF_TITLES },
    email: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
    studentNumber: { type: String, trim: true, unique: true, sparse: true },
    student: { type: Schema.Types.ObjectId, ref: 'Student' },
    passwordHash: { type: String, required: true },
    mustChangePassword: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    // Bumped on password change; tokens carrying an older value are refused.
    tokenVersion: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.passwordHash;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
      },
    },
  },
);

export type UserFields = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<UserFields>;
export const User = model('User', userSchema);
