import { Schema, model } from 'mongoose';

export const MEDICINE_FORMS = ['tablet', 'capsule', 'syrup', 'suspension', 'sachet', 'ointment', 'cream', 'solution', 'drops', 'nebule', 'other'] as const;
export const MOVEMENT_TYPES = ['restock', 'dispense', 'return', 'adjustment'] as const;

const medicineSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    strength: { type: String, required: true, trim: true },
    form: { type: String, enum: MEDICINE_FORMS, required: true },
    unit: { type: String, required: true, trim: true },
    lowStockThreshold: { type: Number, required: true, min: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: { versionKey: false } },
);
// "Paracetamol" and "PARACETAMOL" 500 mg tablet are the same medicine.
medicineSchema.index({ name: 1, strength: 1, form: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
export const Medicine = model('Medicine', medicineSchema);

const batchSchema = new Schema(
  {
    medicine: { type: Schema.Types.ObjectId, ref: 'Medicine', required: true },
    batchNo: { type: String, trim: true },
    initialQuantity: { type: Number, required: true, min: 1 },
    quantity: { type: Number, required: true, min: 0 },
    expiryDate: { type: Date, required: true }, // Manila start of day; usable through that day
    receivedAt: { type: Date, default: () => new Date() },
  },
  { toJSON: { versionKey: false } },
);
batchSchema.index({ medicine: 1, expiryDate: 1 });
export const StockBatch = model('StockBatch', batchSchema);

const movementSchema = new Schema(
  {
    medicine: { type: Schema.Types.ObjectId, ref: 'Medicine', required: true },
    batch: { type: Schema.Types.ObjectId, ref: 'StockBatch' },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    quantity: { type: Number, required: true }, // signed: + into stock, − out
    visit: { type: Schema.Types.ObjectId, ref: 'Visit' },
    reason: String,
    actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, default: () => new Date() },
  },
  { toJSON: { versionKey: false } },
);
movementSchema.index({ medicine: 1, at: -1 });
movementSchema.index({ visit: 1 });
export const StockMovement = model('StockMovement', movementSchema);
