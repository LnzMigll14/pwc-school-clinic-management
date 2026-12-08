import { Schema, model } from 'mongoose';
import { COMPLAINT_CATEGORIES, OUTCOMES, VISIT_STATUSES } from './constants.js';

const vitalsSchema = new Schema(
  { bpSystolic: Number, bpDiastolic: Number, temperatureC: Number, pulse: Number, respiratoryRate: Number },
  { _id: false },
);

const visitMedicineSchema = new Schema(
  {
    medicine: { type: Schema.Types.ObjectId, ref: 'Medicine', required: true },
    quantity: { type: Number, required: true, min: 1 },
    // Which batches the units came from, so corrections return them to the right place.
    allocations: [new Schema({ batch: { type: Schema.Types.ObjectId, ref: 'StockBatch', required: true }, quantity: { type: Number, required: true, min: 1 } }, { _id: false })],
  },
  { _id: false },
);

const visitSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    handledBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    timeIn: { type: Date, required: true },
    timeOut: Date,
    complaintCategory: { type: String, enum: COMPLAINT_CATEGORIES, required: true },
    complaintText: { type: String, required: true, trim: true },
    vitals: vitalsSchema,
    assessment: { type: String, trim: true },
    treatment: { type: String, trim: true },
    outcome: { type: String, enum: OUTCOMES },
    referralNote: { type: String, trim: true },
    medicines: { type: [visitMedicineSchema], default: [] },
    status: { type: String, enum: VISIT_STATUSES, default: 'open' },
    voidReason: String,
    voidedAt: Date,
    voidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, toJSON: { versionKey: false } },
);
visitSchema.index({ student: 1, timeIn: -1 });
visitSchema.index({ timeIn: -1 });

export const Visit = model('Visit', visitSchema);
export type VisitDoc = InstanceType<typeof Visit>;
