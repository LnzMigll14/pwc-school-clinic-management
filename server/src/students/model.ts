import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const guardianSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    relationship: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
  },
  { _id: false },
);

const studentSchema = new Schema(
  {
    studentNumber: { type: String, required: true, unique: true, trim: true },
    firstName: { type: String, required: true, trim: true },
    middleName: { type: String, trim: true },
    lastName: { type: String, required: true, trim: true },
    sex: { type: String, enum: ['F', 'M'], required: true },
    birthDate: { type: Date, required: true },
    program: { type: String, required: true, trim: true },
    yearLevel: { type: Number, required: true, min: 1, max: 5 },
    contactNumber: { type: String, trim: true },
    guardian: { type: guardianSchema, required: true },
    allergies: { type: [String], default: [] },
    conditions: { type: [String], default: [] },
  },
  { timestamps: true, toJSON: { versionKey: false } },
);
studentSchema.index({ lastName: 1, firstName: 1 });

export type StudentDoc = HydratedDocument<InferSchemaType<typeof studentSchema>>;
export const Student = model('Student', studentSchema);
